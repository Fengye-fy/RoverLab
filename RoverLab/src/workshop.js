import {zipSync,strToU8} from 'three/examples/jsm/libs/fflate.module.js'
import * as T from 'three'
import {component,saveGLB,slots,air,checkBuild,defaultPoint,populate,mass} from './assembly.js'
import {roles} from './assets.js'
import {dispose} from './course.js'
import {describe} from './profiles.js'
const $=id=>document.getElementById(id)
function tag(name,text,cls){
 const item=document.createElement(name);if(text)item.textContent=text;if(cls)item.className=cls;return item
}
function button(text,fn){
 const b=tag('button',text);b.onclick=fn;return b
}
let preview
function showModel(profile){
 if(!preview)preview=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
 const r=preview,scene=new T.Scene(),object=component(profile),cam=new T.PerspectiveCamera(35,2.45,.0001,5)
 const box=new T.Box3().setFromObject(object),center=box.getCenter(new T.Vector3())
 object.position.sub(center)
 const sun=new T.DirectionalLight(0xffffff,2.5)
 sun.position.set(1,2,-3);scene.add(object,sun,new T.HemisphereLight(0xffffff,0xb2c9eb,2))
 r.setSize(588,240,false);const c=r.domElement;c.className='preview3d'
 let yaw=.48,pitch=.42,drag=null
 const radius=box.getSize(new T.Vector3()).length()*1.42
 function draw(){
   cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(radius)
   cam.lookAt(0,0,0);r.render(scene,cam)
 }
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);drag=e}
 c.onpointermove=e=>{if(drag){yaw-=(e.clientX-drag.clientX)*.01;pitch=Math.min(1.56,Math.max(-1.56,pitch+(e.clientY-drag.clientY)*.01));drag=e;draw()}}
 c.onlostpointercapture=()=>drag=null
 draw()
 const observer=new MutationObserver(()=>{if(!c.isConnected||c.parentElement!==host){observer.disconnect();dispose(object)}})
 const host=tag('div',null,'previewHost')
 host.append(c)
 observer.observe(document.body,{childList:true,subtree:true})
 return host
}
export function kitInfo(p,save,show=true){
 const k=p.kit,wrap=tag('div',null,'kitinfo')
 if(show)wrap.append(showModel(p))
 const d=tag('details'),summary=tag('summary','接口定义与驱动 · '+k.pins.length+' 项')
 d.append(summary,tag('p',k.platform))
 for(const [pin,val] of k.pins){
  const row=tag('div',null,'pin')
  row.append(tag('b',pin),tag('span',val));d.append(row)
 }
 d.append(tag('pre',k.code))
 wrap.append(d)
 const group=tag('div',null,'pair')
 group.append(button('模型 GLB',()=>saveGLB(component(p),save,p.id)),
  button('引脚表',()=>save(p.id+'-pins.json',{name:p.name,version:p.version,platform:k.platform,pins:k.pins})),
  button('驱动源码',()=>save(k.file,k.code)))
 wrap.append(group);return wrap
}
export function workshop({current,create,refresh,choose,save,toast,model,manual,mark}){
 let selected
 $('newRover').onclick=()=>create(3)
 $('newQuad').onclick=()=>create(4)
 $('addKit').onclick=()=>choose('kits')
 $('preset').onclick=()=>{
  const v=current()
  if((Object.keys(v.hardware||{}).length||Object.keys(v.bindings).length)&&!confirm('将替换当前平台的装配。继续？'))return
  populate(v);refresh()
 }
 $('partsZip').onclick=()=>{
   const v=current(),records=[],files={}
   for(const [role,p] of Object.entries(v.hardware||{})){
     const folder=role+'-'+p.id+'/'
     const k=p.kit
     records.push({role,label:roles[role],id:p.id,name:p.name,version:p.version,quantity:p.kind==='drive'&&v.stock===3?2:1,
      mount_mm:v.install?.[role],bindings:Object.keys(v.bindings).filter(id=>v.bindings[id]===role),bus:p.bus,parameters:p.params,
      platform:k?.platform,source:k?folder+k.file:null,note:p.note})
     if(!k)continue
     files[folder+'pins.json']=strToU8(JSON.stringify(k.pins,null,2))
     files[folder+k.file]=strToU8(k.code)
   }
   if(v.bench)files['performance.json']=strToU8(JSON.stringify(v.bench,null,2))
   files['manifest.json']=strToU8(JSON.stringify({name:v.name,axes:['right','up','forward'],parts:records},null,2))
   files['README.txt']=strToU8('RoverLab · 组件清单，不包含机架和底板。每个挂点单独存放引脚表和参考源码。仅供审阅，使用前核对来源、供电、接线、依赖和实物版本。四旋翼为纯仿真，禁止用于实飞。')
   save('RoverLab-Parts.zip',zipSync(files))
 }
 $('exportAssembly').onclick=()=>{
  const root=model().clone()
  root.position.set(0,0,0);root.rotation.set(0,0,0);root.visible=true
  root.traverse(m=>{if(m.isLine)m.visible=false})
  saveGLB(root,save,'RoverLab-Assembly')
 }
 function render(id){
  const v=current(),isAir=air(v),blank=isAir||v.stock===3
  $('preset').hidden=!blank
  $('workTitle').textContent=v.name
  $('workCheck').textContent=blank?(checkBuild(v,manual()).join(' · ')||'基础配置齐全')+'　·　约 '+mass(v)+' g':''
  const mounts=$('benchMount');mounts.replaceChildren()
  for(const [k,b] of Object.entries(v.bench||{})){
   const row=tag('div',null,'profile')
   const note=k==='motor'?b.curve.label+' · 单桨上限 '+(b.curve.rows.at(-1)[1]*.00980665).toFixed(2)+' N':b.wh+' Wh · '+b.grams+' g'
   row.append(tag('span','性能覆盖 · '+b.name+' · '+note),button('还原',()=>{delete v.bench[k];refresh()}))
   mounts.append(row)
  }
  const list=$('installed'),panel=$('moduleEdit')
  list.replaceChildren();panel.replaceChildren()
  const all=Object.keys(v.hardware||{}).filter(k=>!v.instanceRoles?.includes(k))
  if(isAir){
    const order=[...Object.keys(slots),'camera','range']
    all.sort((a,b)=>order.indexOf(a)-order.indexOf(b))
  }
  $('partsZip').disabled=!all.length
  selected=id||selected
  if(!all.includes(selected))selected=all[0]
  for(const role of all){
   const p=v.hardware[role]
   const btn=button(roles[role]+'　'+p.name,()=>render(role))
   btn.className='moduleRow'+(role===selected?' active':'')
   list.append(btn)
  }
  mark(selected)
  if(!selected)return
  const active=list.querySelector('.active')
  if(active.offsetTop-list.offsetTop<list.scrollTop||active.offsetTop-list.offsetTop+active.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=active.offsetTop-list.offsetTop
  const p=v.hardware[selected],xyz=v.install?.[selected]
  panel.append(tag('h3',roles[selected]+' · '+p.name),tag('p',describe(p)+' · v'+p.version))
  if(xyz){
   const fields=tag('div',null,'xyz')
   for(const [i,k] of ['右 X','高 Y','前 −Z'].entries()){
    const label=tag('label',k+' mm'),input=tag('input')
    input.type='number';input.step='1';input.value=xyz[i];input.id='mount'+i
    label.append(input);fields.append(label)
   }
   const actions=tag('div',null,'pair')
   actions.append(button('应用位置',()=>{
     const next=[0,1,2].map(i=>$('mount'+i).valueAsNumber)
     if(!next.every(n=>Number.isFinite(n)&&Math.abs(n)<=3000))return toast('位置范围 ±3000 mm')
     v.install[selected]=next;refresh(selected)
   }),button('标准挂点',()=>{v.install[selected]=defaultPoint(v,selected);refresh(selected)}))
   panel.append(fields,actions)
  }
  if(p.kit)panel.append(kitInfo(p,save,false))
  const rm=button(xyz?'拆下组件':'移除参数包',()=>{
    delete v.hardware[selected]
    if(xyz){delete v.install[selected];delete v.bindings[selected]}
    refresh()
  })
  rm.className='wide';panel.append(rm)
 }
 return render
}

