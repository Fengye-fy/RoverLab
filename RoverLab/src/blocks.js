import {dimensions,snapPoints,inspectFit} from './fit.js'
import * as T from 'three'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {firstKits,air} from './assembly.js'
import {vec,dispose} from './course.js'
import {meshes,encode} from './assets.js'
import {pack,unpack} from './exchange.js'
const $=id=>document.getElementById(id)
const families={
 board:['主控板',[55,10,42],{MHz:168,cyclesPerFrame:1000000},'I2C',5,[0,75,0],'quad-fc'],
 motor:['驱动电机',[32,24,38],{rpm:200,torqueNm:.15,tauMs:55},'PWM',5,[-52,32.5,-68],'tt-200'],
 wheel:['轮子',[22,65,65],{diameter:65,friction:.8},null,0,[-85,32.5,-68]],
 camera:['摄像头',[26,24,15],{fov:60,pixelsX:192,pixelsY:112,fps:10},'CSI',3.3,[0,132,-101],'pi-cam3'],
 range:['测距模块',[22,12,6],{maxM:3,cone:18},'I2C',5,[0,58,-136],'vl53l1x'],
 line:['循迹传感器',[90,6,18],{pitch:12.7},'ADC',5,[0,13,-145],'lc4-line'],
 battery:['电池',[60,20,34],{volts:14.8,mAh:1500,grams:168},'DC',14.8,[0,28,0],'quad-pack'],
 chassis:['底盘',[132,5,230],{grams:190},null,0,[0,46,0]],
 prop:['桨叶与旋翼',[127,6,16],{thrust:8,spin:1},'PWM',5,[-110,63,-110],'rotor-cw'],
 frame:['无人机机架',[320,12,16],{grams:240},null,0,[0,51,0]]
}
function seed(family){
 const [name,[width,height,depth],params,bus,V,point]=families[family]
 const ports=family==='board'?[['I2C',5],['PWM',5],['PWM',5],['PWM',5],['PWM',5],['ADC',5],['CSI',3.3],['DC',14.8]]:bus?[[bus,V]]:[]
 const mounts=family==='chassis'?[-1,1].flatMap(x=>[-68,68].map(z=>[52*x,-13.5,z])):family==='frame'?[-1,1].flatMap(x=>[-110,110].map(z=>[110*x,12,z])):[[0,height/2,0]]
 return {name,family,params:{width,height,depth,...params,...dimensions[family]},ports,mounts,position:[...point],rotation:0}
}
const valid3=a=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<=3000)
export function checkBlocks(v){
 const ids=new Set()
 if(v.instanceRoles&&!Array.isArray(v.instanceRoles))throw Error('零件功能表必须为数组')
 if(!Array.isArray(v.instances??[])||v.instances?.length>250)throw Error('整机最多 250 个零件')
 for(const p of v.instances||[]){
  if(!Object.hasOwn(families,p.family)||typeof p.name!=='string'||!/^p[\w-]+$/.test(p.id)||ids.has(p.id)||!valid3(p.position)||!Number.isFinite(p.rotation))throw Error('请检查零件 ID、类型和位姿')
  ids.add(p.id)
  const ref=seed(p.family)
  if(p.family==='board'&&p.params)p.params.cyclesPerFrame??=1000000
  if(p.family==='camera'){
   for(const [k,min,max] of [['pixelsX',16,1280],['pixelsY',12,720],['fps',1,100]]){
    const n=p.params?.[k]
    if(!Number.isInteger(n)||n<min||n>max)throw Error(k+' 需要 '+min+'–'+max+' 的整数')
   }
  }
  if(p.params)for(const [k,x] of Object.entries(dimensions[p.family]||{}))p.params[k]??=x
  if(!p.params||typeof p.params!=='object'||Object.keys(p.params).some(k=>!Object.hasOwn(ref.params,k)))throw Error('未知零件参数')
  if(!Array.isArray(p.ports)||p.ports.length!==ref.ports.length||!p.ports.every(x=>Array.isArray(x)&&typeof x[0]==='string'&&Number.isFinite(x[1]))||!p.mounts?.every(valid3))throw Error('接口或挂点格式错误')
  for(const k in ref.params)if(!Number.isFinite(p.params?.[k])||p.params[k]>(k==='cyclesPerFrame'?1e9:100000)||!(p.params[k]>0||k==='spin'&&p.params[k]===-1))throw Error(p.name+' · '+k+' 参数无效')
  if(p.visual&&(!Array.isArray(p.visual)||!p.visual.every(a=>Array.isArray(a)&&a.length%9===0&&a.every(Number.isFinite))))throw Error('外观顶点错误')
 }
 if(!Array.isArray(v.wires??[])||v.wires?.some(w=>!Array.isArray(w)||w.length!==2||w.some(x=>typeof x!=='string'||!ids.has(x.split(':')[0]))))throw Error('连线端点不存在')
}
function shape(p){
 const g=new T.Group(),{width:w,height:h,depth:d,diameter}=p.params
 const box=(x,y,z,color,geometry=new T.BoxGeometry(x,y,z))=>{
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.58}))
  g.add(mesh);return mesh
 }
 if(p.visual)for(const pts of p.visual){
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.computeVertexNormals()
  box(w,h,d,0x699c99,geo)
 }
 else if(diameter){
  for(const [r,len,c] of [[diameter/2,w,0x202c36],[diameter*.31,w+2,0xc78d47]])box(0,0,0,c,new T.CylinderGeometry(r,r,len,36)).rotation.z=Math.PI/2
 }else if(p.family==='frame'){
  for(const a of [-1,1])box(w,h,d,0x305064).rotation.y=a*Math.PI/4
 }else{
  box(w,h,d,['motor','battery','prop'].includes(p.family)?0xc78947:0x257568)
  if(['range','camera','line'].includes(p.family)){
   const count=p.family==='line'?7:1
   for(let i=0;i<count;i++)box(w/(count*2),h*.66,3,0x11202a).position.set((i-(count-1)/2)*(p.params.pitch||0),0,-d/2)
  }
 }
 g.scale.setScalar(.001)
 return g
}
// Resolve one functional device per simulator slot. Spare instances remain physical.
function bind(v){
 for(const r of v.instanceRoles||[]){delete v.hardware[r];delete v.install[r];delete v.bindings[r]}
 v.instanceRoles=[]
 v.hardware??={};v.install??={}
 for(const p of v.instances){
  const [x,y,z]=p.position,f=p.family,q=p.params
  if(f==='battery')p.ports[0][1]=q.volts
  const r=({camera:'camera',line:'line',range:'range',motor:x<0?'left':'right',board:'fc',battery:'power',prop:z<0?x<0?'m1':'m2':x<0?'m4':'m3'})[f]
  if(f==='wheel'&&!air(v)&&p===v.instances.find(a=>a.family==='wheel'))v.radius=q.diameter/2
  if(!r||v.instanceRoles.includes(r)||air(v)&&['left','right','line'].includes(r)||!air(v)&&['fc','power','m1','m2','m3','m4'].includes(r))continue
  const item=structuredClone(firstKits.find(k=>k.id===families[f][6]))
  for(const k in item.params)if(k in q)item.params[k]=q[k]
  if(f==='camera')v.fov=q.fov
  if(f==='line'){v.pitch=q.pitch;v.ahead=145}
  if(f==='battery'){item.params.wh=q.volts*q.mAh/1000;item.kit.grams=q.grams}
  item.name=p.name;v.hardware[r]=item;v.install[r]=[x,y,-z];v.bindings[r]=r;v.instanceRoles.push(r)
 }
}
export function blocks({current,refresh,toast,save,canvas,camera,redraw,focus,desk}){
 let selected=[],drag,ghost,target,helper,objects=[],origin,custom=[]
 const platform=()=>get()?.stock===3?seed('chassis'):get()?.stock===4?seed('frame'):null
 const get=()=>current()[0],all=()=>get()?.instances||[],chosen=()=>all().filter(p=>selected.includes(p.id))
 const database=new Promise((ok,fail)=>{
  const req=indexedDB.open('rover-blocks',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('parts',{keyPath:'name'})
  req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)
 })
 async function catalog(){
  try{const req=(await database).transaction('parts').objectStore('parts').getAll()
   req.onsuccess=()=>{custom=req.result;list()}
  }catch{toast('本地零件库不可用')}
 }
 function list(){
  $('shelf').replaceChildren()
  let category
  for(const p of [...Object.keys(families).map(seed),...custom]){
   if(!(p.name+families[p.family][0]).toLowerCase().includes($('findPart').value.toLowerCase()))continue
   const next=custom.includes(p)?'自建':({board:'控制',motor:'驱动',wheel:'驱动',camera:'感知',range:'感知',line:'感知',battery:'供电',chassis:'结构与飞行',prop:'结构与飞行',frame:'结构与飞行'})[p.family]
   if(category!==next){const label=document.createElement('small');label.textContent=category=next;$('shelf').append(label)}
   const b=document.createElement('button');b.textContent=p.name;b.className='wide';b.draggable=true
   b.onclick=()=>add(p,p.position)
   b.ondragstart=e=>{drag=p;e.dataTransfer.setData('text/plain',p.family)}
   b.ondragend=clear;$('shelf').append(b)
  }
 }
 function commit(fn){
  const v=get(),old=structuredClone(v)
  try{
   v.instances??=[];v.wires??=[];fn(v)
   v.wires=v.wires.filter(w=>w.every(x=>v.instances.some(p=>p.id===x.split(':')[0])))
   checkBlocks(v);bind(v);refresh()
  }catch(e){for(const k in v)delete v[k];Object.assign(v,old);refresh();toast(e.message)}
 }
 const id=()=> 'p'+crypto.randomUUID()
 function add(p,position){
  const instance={...structuredClone(p),id:id(),position:[...position]}
  selected=[instance.id];commit(v=>v.instances.push(instance))
  if(chosen().length)toast('已放置 '+p.name+' · '+position.join(', ')+' mm')
 }
 function clear(){
  if(ghost)dispose(ghost);helper?.removeFromParent();helper?.geometry.dispose();helper?.material.dispose()
  ghost=helper=target=drag=null;redraw()
 }
 canvas.addEventListener('dragover',e=>{
  if(!drag||!desk())return
  e.preventDefault()
  const car=current()[1],ray=pointer(e).ray.applyMatrix4(car.matrixWorld.clone().invert())
  const y=drag.position[1],hit=ray.intersectPlane(new T.Plane(vec(0,1,0),-y/1000),vec())
  if(!hit)return
  if(!ghost){
   ghost=shape(drag);ghost.traverse(m=>{if(m.material){m.material.transparent=true;m.material.opacity=.52}})
   helper=new T.BoxHelper(ghost,0x54efb1);car.add(ghost);car.parent.add(helper)
  }
  const points=[...all(),platform()].filter(Boolean).flatMap(p=>snapPoints(p,drag))
  if(!points.length)points.push(drag.position,[-drag.position[0],y,drag.position[2]])
  const pos=hit.multiplyScalar(1000).toArray().map(Math.round)
  const dist=a=>hit.distanceTo(vec(...a))
  const best=points.sort((a,b)=>dist(a)-dist(b))[0]
  helper.visible=dist(best)<24
  target=helper.visible?best:pos
  const conflict=inspectFit([...all(),{...drag,position:target}],platform()).bad.has(all().length)
  helper.visible||=conflict
  helper.material.color.setHex(conflict?0xf05448:0x54efb1)
  ghost.rotation.y=drag.rotation*Math.PI/180
  ghost.position.copy(vec(...target).multiplyScalar(.001));helper.update();redraw()
 })
 canvas.addEventListener('drop',e=>{if(drag&&target){e.preventDefault();const p=drag,a=target;clear();add(p,a)}})
 function pointer(e){
  const b=canvas.getBoundingClientRect(),ray=new T.Raycaster()
  ray.setFromCamera(new T.Vector2((e.clientX-b.x)*2/b.width-1,1-(e.clientY-b.y)*2/b.height),camera)
  return ray
 }
 function choose(p,multi){
  selected=multi?[...new Set([...selected,p.id])]:all().filter(a=>a===p||p.group&&a.group===p.group).map(a=>a.id)
  render()
 }
 function zoom(p){if(p)focus(vec(...p.position).multiplyScalar(.001))}
 canvas.addEventListener('dblclick',()=>zoom(chosen()[0]))
 canvas.addEventListener('pointerdown',e=>{
  if(!desk())return
  if(e.shiftKey){origin=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);e.stopImmediatePropagation()}
 },true)
 canvas.addEventListener('pointermove',e=>{
  if(!origin)return
  const [x,y]=origin,el=$('marquee')
  el.hidden=false
  Object.assign(el.style,{left:Math.min(x,e.clientX)+'px',top:Math.min(y,e.clientY)+'px',width:Math.abs(x-e.clientX)+'px',height:Math.abs(y-e.clientY)+'px'})
 })
 canvas.addEventListener('pointercancel',()=>{origin=null;$('marquee').hidden=true})
 canvas.addEventListener('pointerup',e=>{
  if(!origin)return
  $('marquee').hidden=true
  const r=canvas.getBoundingClientRect(),[x,y]=origin;origin=null
  selected=objects.filter(g=>{
   const a=g.getWorldPosition(vec()).project(camera),u=r.x+(1+a.x)*r.width/2,w=r.y+(1-a.y)*r.height/2
   return (u-x)*(u-e.clientX)<=0&&(w-y)*(w-e.clientY)<=0
  }).map(g=>g.userData.block)
  render()
 })
 function pick(e){
  const hit=pointer(e).intersectObjects(objects,true)[0]
  if(!hit)return false
  choose(all().find(p=>p.id===hit.object.parent.userData.block),e.ctrlKey);return true
 }
 function render(){
  const [v,car]=current()
  for(const g of [...car.children])if(g.userData.block||g.userData.overlay)dispose(g)
  const {errors:issues,bad}=inspectFit(all(),platform()),boxes=[]
  objects=all().map(p=>{
   const g=shape(p);g.userData.block=p.id;g.position.copy(vec(...p.position).multiplyScalar(.001));g.rotation.y=p.rotation*Math.PI/180
   boxes.push(new T.Box3().setFromObject(g));car.add(g);return g
  })
  $('tree').replaceChildren()
  const endpoints=['fromPin','toPin'].map(k=>[$(k),$(k).value])
  for(const [el] of endpoints)el.replaceChildren()
  for(const [i,p] of all().entries()){
   const active=selected.includes(p.id),b=document.createElement('button')
   b.className='moduleRow'+(active?' active':'');b.textContent=(i+1)+' · '+p.name+(p.group?' / 组':'')
   b.onclick=e=>choose(p,e.ctrlKey);b.ondblclick=()=>zoom(p);$('tree').append(b)
   p.ports.forEach(([bus,V],j)=>{for(const k of ['fromPin','toPin'])$(k).add(new Option((i+1)+' · '+bus+' '+V+'V #'+j,p.id+':'+j))})
   if(active||bad.has(i)){
    const edge=new T.Box3Helper(boxes[i],bad.has(i)?0xf05448:0x57cfa9);edge.userData.overlay=true;car.add(edge)
   }
  }
  for(const [el,x] of endpoints)if([...el.options].some(o=>o.value===x))el.value=x
  $('issues').style.whiteSpace='pre-line'
  $('issues').textContent=issues.join('\n')
  $('wires').replaceChildren()
  for(const [i,w] of (v.wires||[]).entries()){
   const pair=w.map(x=>all().findIndex(p=>p.id===x.split(':')[0]))
   const pts=pair.map(j=>objects[j].position)
   const line=new T.Line(new T.BufferGeometry().setFromPoints([pts[0],pts[0].clone().lerp(pts[1],.5).add(vec(0,.04,0)),pts[1]]),new T.LineBasicMaterial({color:0xf2b45a}))
   line.userData.overlay=true;car.add(line)
   const b=document.createElement('button');b.textContent=pair.map((n,j)=>n+1+' #'+w[j].split(':')[1]).join(' — ')+' · 断开';b.onclick=()=>commit(()=>v.wires.splice(i,1));$('wires').append(b)
  }
  const p=chosen()[0],host=$('fields');host.replaceChildren();$('blockTools').hidden=!p;redraw()
  if(!p)return
  function field(k,obj,key,type='number'){
   const l=document.createElement('label'),a=document.createElement('input')
   l.textContent=k;a.type=type;a.step='any';a.value=obj[key];a.onchange=()=>commit(()=>obj[key]=type==='number'?a.valueAsNumber:a.value)
   l.append(a);host.append(l)
  }
  field('名称',p,'name','text')
  ;['X mm','Y mm','Z mm'].forEach((k,i)=>field(k,p.position,i))
  field('旋转 Y °',p,'rotation')
  const labels={shaft:'轴径 mm',shaftLength:'轴长 mm',bore:'轮孔直径 mm',holePitch:'孔距 mm',width:'宽度 mm',height:'高度 mm',depth:'纵深 mm',diameter:'直径 mm',friction:'附着系数',torqueNm:'扭矩 N·m',tauMs:'响应 ms',rpm:'转速 rpm',pitch:'间距 mm',fov:'视场 °',maxM:'量程 m',cone:'视场 °',pixelsX:'水平 px',pixelsY:'垂直 px',fps:'帧率 fps',grams:'质量 g',volts:'电压 V',mAh:'容量 mAh',thrust:'推力 N',spin:'旋向 ±1',MHz:'主频 MHz',cyclesPerFrame:'每帧周期数'}
  for(const k of Object.keys(p.params))field(labels[k]||k,p.params,k)
 }
 $('wire').onclick=()=>{
  const w=[$('fromPin').value,$('toPin').value]
  if(!w[0]||w[0].split(':')[0]===w[1].split(':')[0])return toast('请选两个不同零件的接口')
  const [a,b]=w.map(x=>{const [id,j]=x.split(':');return all().find(p=>p.id===id).ports[j]})
  if(a[1]!==b[1])return toast('电压不匹配 '+a[1]+' / '+b[1]+' V')
  if(a[0]!==b[0])return toast('协议不匹配 '+a[0]+' / '+b[0])
  if(w.some(x=>get().wires?.flat().includes(x)))return toast('接口已占用，请先断开')
  commit(v=>v.wires.push(w))
 }
 $('findPart').oninput=list;list();catalog()
 $('rotatePart').onclick=e=>{
  const angle=e.altKey?Number(prompt('旋转角度 °','0')):e.shiftKey?15:90
  if(Number.isFinite(angle))commit(()=>chosen().forEach(p=>p.rotation+=angle))
 }
 $('groupParts').onclick=()=>commit(()=>{const group=id();chosen().forEach(p=>p.group=group)})
 $('cutPart').onclick=()=>commit(v=>v.instances=all().filter(p=>!selected.includes(p.id)))
 for(const k of ['copyPart','mirrorPart','arrayPart'])$(k).onclick=()=>commit(v=>{
  const next=[]
  for(const p of chosen())for(let j=1;j<=(k==='arrayPart'?3:1);j++){
   const a=structuredClone(p);a.id=id();delete a.group
   if(k==='mirrorPart'){a.position[0]*=-1;a.rotation*=-1}else a.position[2]+=j*(p.params.depth+8)
   v.instances.push(a);next.push(a.id)
  }
  selected=next
 })
 $('storePart').onclick=async()=>{
  try{const req=(await database).transaction('parts','readwrite').objectStore('parts').put(chosen()[0])
   req.onsuccess=()=>{catalog();toast('已存入本地零件库')};req.onerror=()=>toast('入库失败，请检查存储空间')
  }catch(e){toast(e.message)}
 }
 $('partPack').onclick=async()=>{
  const p=chosen()[0],data=await new GLTFExporter().parseAsync(shape(p),{binary:true})
  save('component.rlpart',pack('part',{part:{...p,generated:!p.visual}},{'model.glb':new Uint8Array(data)}))
 }
 $('rig').onclick=()=>save('assembly.rlrig',pack('rig',{vehicle:get()}))
 $('visual').onchange=e=>importPart(e.target.files[0])
 async function geometry(ext,bytes){
   const y=['obj','glb','gltf'].includes(ext)
   const parts=await meshes({asset:{data:encode(bytes),ext,axis:y?'Y':'Z',yaw:0,unit:y?1:.001}})
   const box=new T.Box3();parts.forEach(m=>box.expandByObject(m))
   const c=box.getCenter(vec()),visual=parts.map(m=>{
    const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry
    return [...g.translate(...m.position.clone().sub(c).toArray()).scale(1000,1000,1000).attributes.position.array]
   })
   for(const m of parts){m.geometry.dispose();m.material.dispose()}
   return visual
 }
 async function importPart(f){
  if(!f)return
  try{
   if(f.size>8*1024**2)throw Error('请简化到 8 MB 内')
   if(f.name.toLowerCase().endsWith('.rlpart')){
    const {meta,model}=await unpack(f)
    if(meta.kind!=='part'||meta.version!==1||!model)throw Error('缺少零件清单或模型')
    const p=meta.part
    if(!p?.position||!Object.hasOwn(families,p.family))throw Error('缺少零件类型或安装位置')
    if(!p.generated&&!p.visual)p.visual=await geometry('glb',model)
    return add(p,p.position)
   }
   const p=chosen()[0],ext=f.name.split('.').pop().toLowerCase()
   if(!p)throw Error('请先选中零件')
   const visual=await geometry(ext,new Uint8Array(await f.arrayBuffer()))
   commit(()=>p.visual=visual)
  }catch(err){toast(err.message)}
 }
 window.addEventListener('keydown',e=>{
  if(!desk()||!chosen().length||!e.key.startsWith('Arrow')||e.target.matches('input,textarea,select'))return
  e.preventDefault();e.stopImmediatePropagation()
  commit(()=>chosen().forEach(p=>p.position[/Left|Right/.test(e.key)?0:e.shiftKey?1:2]+=/Left|Up/.test(e.key)?-1:1))
 },true)
 return {render,pick,importPart}
}
