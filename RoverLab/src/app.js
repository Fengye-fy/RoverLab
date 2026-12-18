import {hardware,captureDue} from './hardware.js'
import {lab} from './lab.js'
let testing
async function openState(p){
 if(p?.kind!=='RoverLab'||p.version!==1||!['line','manual','fusion'].includes(p.settings?.policy)||![p.settings.speed,p.settings.stop].every(Number.isFinite)||!p.vehicle||!p.track)throw Error('工程清单或参数错误')
 if(p.track.scene&&inspect(p.track.scene).errors.length)throw Error('场景版本或参数不合法')
 await load(p.vehicle,p.track,rules(p.race),p.settings)
}
import {blocks,checkBlocks} from './blocks.js'
let editor,focusPoint,undo=[],redo=[],previous,restoring=false
function checkpoint(){
 if(!v||restoring)return
 const state=JSON.stringify(project())
 if(previous&&state!==previous){undo.push(previous);while(undo.length>1&&(undo.length>60||undo.reduce((n,x)=>n+x.length,0)>24e6))undo.shift();redo=[];testing?.persist()}
 previous=state
}
async function restore(from,to){
 checkpoint()
 if(!from.length||restoring)return
 restoring=true
 try{
  const p=JSON.parse(from.pop());to.push(previous)
  await openState(p);testing.setCode(p.script??null);testing.persist()
 }finally{restoring=false;previous=JSON.stringify(project())}
}
import {inspect,pack,unpack} from './exchange.js'
async function previewScene(f,existing){
 pause()
 let result,meta
 try{
  const pkg=await unpack(f);meta=pkg.meta;result=inspect(meta,pkg.model)
  if(result.track&&existing?.asset)result.track.asset=existing.asset
  if(result.track)dispose(buildTrack(result.track,await meshes(result.track)).group)
 }catch(e){result={errors:[{field:'file',location:'/',expected:'有效 manifest.json、路线和内嵌 GLB',actual:e.message}]}}
 const {errors,track:t,config}=result,bad=!!errors.length,d=$('preview')
 $('plan').hidden=$('acceptScene').hidden=bad;$('errorFile').hidden=!bad
 $('errorFile').onclick=()=>download('errors.json',{errors})
 $('details').textContent=bad?JSON.stringify({errors},null,2):[meta.name,meta.extent.join(' × ')+' mm',meta.checks+' 个检查点',meta.limit+' s',meta.collision].join(' · ')
 if(!bad){
  const c=$('plan').getContext('2d'),scale=Math.min(440/meta.extent[0],200/meta.extent[1])
  c.setTransform(scale,0,0,scale,240,115);c.clearRect(-240/scale,-115/scale,480/scale,230/scale)
  c.strokeStyle='#aae3d5';c.lineWidth=3/scale;c.beginPath()
  for(const [x,z] of config.gated?[[0,0],...meta.gates]:meta.points)c.lineTo(x,z)
  c.stroke();c.fillStyle='#e39256'
  for(const [x,z] of config.gated?meta.gates:meta.signs.map(([i])=>meta.points[i]))c.fillRect(x-4/scale,z-4/scale,8/scale,8/scale)
  const [sx,sz]=meta.start;c.beginPath();c.arc(sx,sz,6/scale,0,Math.PI*2);c.fill()
  for(const {center:[x,y,z],size:[w,h,l]} of meta.obstacles)c.fillRect(x-w/2,z-l/2,w,l)
 }
 $('cancelScene').onclick=()=>d.close()
 $('acceptScene').onclick=async()=>{
  try{await load(null,t,config);d.close();panel('race');toast(air(v)!==config.gated?'请切换到匹配的整机类型':'已加载 '+meta.name)}
  catch(e){$('details').textContent=e.message}
 }
 d.showModal()
}
import {initPhysics,collisionWorld} from './physics.js'
import {makeAirRace} from './airrace.js'
import {Session,rules,DT,validateRecording} from './session.js'
import {setupRacePanel,showRules,scores,preset} from './racePanel.js'
import {LocalController,stateFrame} from './connection.js'
import {workshop} from './workshop.js'
import {batteryWh,makeBench,air,buildModules,animateModules,defaultPoint,slots,checkBuild,mass,fly} from './assembly.js'
let renderWork,nodes=[]
import {initLibrary} from './library.js'
import {setupOpener,remember,MESH,extOf} from './opener.js'
import {prune,describe} from './profiles.js'
import * as T from 'three'
import {vehicle,course,meshes,roles,params,validate,carNames,courses,encode} from './assets.js'
import {box,vec,buildTrack,dispose,nearest} from './course.js'
import {W,H,labels,initial,enabled,mount,recognize,distance,perception,obstacle,advance,readLine} from './control.js'
import {scenery,tone} from './scenery.js'
import {setupChrome,fillRanges} from './chrome.js'
const $=id=>document.getElementById(id),$$=q=>[...document.querySelectorAll(q)]
const option=(el,key,text)=>el.add(new Option(text,key))
let toastTimer
const warning=/失败|错误|超出|无法|缺少|不兼容|过近|最多|范围|请先|请点击|请选择|尚未|未绑定|格式/
function toast(msg,ms=3800){
 const el=$('toast')
 el.textContent=msg;el.classList.toggle('warn',!/^已/.test(msg)&&warning.test(msg))
 el.classList.remove('out');el.hidden=true;void el.offsetWidth;el.hidden=false
 clearTimeout(toastTimer);toastTimer=setTimeout(hideToast,ms)
}
function hideToast(){
 const el=$('toast')
 if(el.hidden)return
 el.classList.add('out');clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>{el.hidden=true;el.classList.remove('out')},170)
}
const canvas=$('world'),renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75))
const scene=new T.Scene(),camera=new T.PerspectiveCamera(46,1,.003,500),top=new T.OrthographicCamera(-1,1,1,-1,.01,600),eye=new T.PerspectiveCamera(60,W/H,.003,100)
const look=scenery(scene)
const bench=makeBench(),markers=[new T.BoxHelper(undefined,tone('jade-line')),new T.BoxHelper(undefined,tone('jade-line'))]
scene.add(bench,...markers);look.bench(bench)
for(const marker of markers)marker.visible=false
let marked,deskOrbit
const target=new T.WebGLRenderTarget(W,H,{colorSpace:T.SRGBColorSpace})
const feed=$('feed').getContext('2d')
let raw,image,model,newImage
function bridgeImage(){
 if(model.width===W&&model.height===H)return image.data
 const data=new Uint8Array(W*H*4)
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=4*(Math.floor(y*model.height/H)*model.width+Math.floor(x*model.width/W))
  data.set(image.data.subarray(i,i+4),4*(y*W+x))
 }
 return data
}
let v,o,car,parts=[],track,items=[],s,mounts,playing=false,view='orbit',tab='race',selection=null,history=[]
let settings={policy:'fusion',speed:.46,stop:.31},keys=new Set(),dirty=true
let orbit,flight,flyYaw,flyPitch,drag,last=performance.now(),acc=0
const clip=(x,min,max)=>Math.min(max,Math.max(min,x))
const emptyKeys=new Set()
let session,race=rules(),collider,route,live,replaying=false,replayTime,stepUntil,sampled,command
let nativeDigest
const buildToken=new URLSearchParams(location.hash.slice(1)).get('build')
if(buildToken)window.history.replaceState(null,'',location.href.split('#')[0])
const bridge=new LocalController(label=>{
 if(!bridge.ws)nativeDigest=null
 $('buildLog').textContent=label
 $('status').textContent=label;$('link').textContent=bridge.ws?'断开连接':'连接本机'
},message=>{
 if(race.pilot==='external'&&s&&!live){pause();command=null;log(message,'bridge')}
 toast(message)
})
function log(text,kind,details){
 session.event(s,text,kind,details)
 renderEvent(session.events.at(-1))
}
function renderEvent(event){
 const row=document.createElement('div')
 row.textContent=event.time.toFixed(2)+' s　'+event.message
 if(['gate','checkpoint','collision','miss','finish'].includes(event.kind)){
  row.className='jump '+event.kind;row.title='回放此处'
  row.onclick=()=>{
   if(session.frames.length<2)return
   panel('race');replaying=false
   const i=session.frames.findIndex(f=>f.t>=event.time)
   reviewFrame(i<0?session.frames.length-1:i)
  }
 }
 $('log').prepend(row)
 if($('log').childElementCount>160)$('log').lastChild.remove()
 $('logCount').textContent=session.events.length
}
function pose(){
 car.position.set(s.x,track.base+.005+(s.alt||0),s.z)
 car.rotation.set(s.pitch||0,-s.a,s.roll||0,'YXZ')
 animateModules(nodes,s,v)
 parts.forEach((m,i)=>{
  const r=v.bindings[i]
  if(r==='left'||r==='right')m.rotation.x=-(r==='left'?s.l:s.r)*1000/v.radius
 })
 car.updateMatrixWorld(true)
 if(mounts.camera){
  eye.position.copy(mounts.camera).applyMatrix4(car.matrixWorld)
  eye.quaternion.copy(car.quaternion);eye.rotateY(-model.cameraYaw);eye.rotateX(-v.tilt*Math.PI/180)
 }
}
function sense(consume=true,capture=true,rangeDue=true){
 pose()
 const {width:W,height:H}=model
 if(capture){
 let frame=null
 if(mounts.camera){
   car.visible=false;look.sensor(true);renderer.setRenderTarget(target);renderer.render(scene,eye);look.sensor(false)
   renderer.readRenderTargetPixels(target,0,0,W,H,raw);renderer.setRenderTarget(null);car.visible=true
   for(let y=0;y<H;y++)image.data.set(raw.subarray((H-1-y)*W*4,(H-y)*W*4),y*W*4)
   feed.putImageData(image,0,0);frame=recognize(image.data,W,H)
   if(frame){feed.strokeStyle=tone('text');feed.lineWidth=1;feed.strokeRect(frame.x-2,frame.y-2,frame.w+4,frame.h+4)}
 }else feed.clearRect(0,0,W,H)
 s.seen=frame?.type||null
 $('sight').textContent=frame?labels[frame.type]+' · '+frame.size+' px':mounts.camera?'无标志':'未绑定'
 if(consume)perception(s,settings.policy==='fusion'?frame:null,log)
 }
 if(!rangeDue)return
 track.group.updateMatrixWorld(true)
 s.threshold=settings.stop
 if(air(v)){
  const range=s.dist=distance(car,route?{obstacles:[...track.obstacles,...route.obstacles]}:track,mounts.range,v.hardware?.range?.params)
  $('airRange').textContent=!mounts.range?'未连接':Number.isFinite(range)?range.toFixed(2)+' m':'超出量程'
 }
 if(!air(v)&&!consume)s.dist=distance(car,track,mounts.range,v.hardware?.range?.params)
 if(consume)obstacle(s,car,track,mounts.range,v.hardware?.range?.params)
}
function reset(){
 playing=false;acc=0;sampled=-1;stepUntil=0;
 $('live').textContent='返回现场';$('report').hidden=false;command=null;live=null;replaying=false
 $('log').replaceChildren();$('logCount').textContent=''
 collider?.dispose();if(route)dispose(route.group)
 const flying=air(v)
 route=flying&&race.gated?makeAirRace(track,race.gates,race.size):null
 if(route)scene.add(route.group)
 $('sceneName').textContent=o.name+(route?'  /  '+race.gates.length+' 道门':track.length?'  /  '+track.length.toFixed(1)+' m':'')
 session=new Session(race,track,route)
 if(o.scene&&!flying)session.checks=o.scene.checks
 bridge.reset(session.id)
 s={...initial(track),passed:0,contacts:0,penalty:0,outcome:''}
 if(o.scene&&!flying)s.a=o.scene.start[2]*Math.PI/180
 keys.clear()
 nodes=buildModules(v,car);editor?.render();checkpoint()
 if(flying)Object.assign(s,{x:0,z:0,a:0,alt:0,goal:1,roll:0,pitch:0,vx:0,vz:0,vy:0,mass:mass(v),phase:0,throttle:0,energy:batteryWh(v)})
 $('roadControls').hidden=$('driveControls').hidden=flying;$('airControls').hidden=$('land').hidden=!flying
 const names=flying?['高度 m','地速 m/s','升速 m/s','航向 °','电量 %']:['里程 m','左轮 m/s','右轮 m/s','偏移 mm','前距 m']
 names.forEach(metricName)
 if(tab==='work')renderWork?.()
 for(const g of track.gates){g.t=0;g.arm.position.y=.086}
 for(const m of parts)m.rotation.x=0
 mounts=Object.fromEntries(['camera','range','line'].map(r=>[r,mount(v,parts,r)]))
 model=hardware(v,mass(v));newImage=false
 if(!flying&&model.wh)s.energy=model.wh
 if(mounts.line)mounts.line.yaw=model.lineYaw
 if(mounts.range)mounts.range.yaw=model.rangeYaw
 target.setSize(model.width,model.height)
 raw=new Uint8Array(model.width*model.height*4)
 feed.canvas.width=model.width;feed.canvas.height=model.height;feed.canvas.style.aspectRatio=model.width+'/'+model.height
 image=feed.createImageData(model.width,model.height)
 eye.aspect=model.width/model.height
 eye.fov=v.fov;eye.updateProjectionMatrix()
 $('cameraStatus').textContent=mounts.camera?model.width+' × '+model.height+' · '+Number(model.fps.toFixed(2))+' fps':'未连接'
 if(view==='eye'&&!mounts.camera)setView('orbit')
 collider=race.collision==='off'?null:collisionWorld(v,car,track,route?.obstacles)
 if(!track.path.length)s.msg='请导入含循迹线的场景。'
 else if(!mounts.camera)s.msg='未绑定相机，视觉规则不生效。可在硬件面板添加虚拟相机。'
 if(!mounts.range&&track.gates.length)s.msg+=' 未绑定测距，无法自动避障。'
 if(flying)s.msg=checkBuild(v).join(' · ')||'准备起飞 · 目标高度 1 m'
 if(!flying)readLine(s,v,track,mounts)
 showRules(v,o,race,settings)
 $('sceneInfo').textContent=o.name+' · '+o.extent.join(' × ')+' m · '+(route?race.gates.length+' 道门':track.length.toFixed(2)+' m')
 $('available').textContent='整机接口 · '+[...new Set(Object.values(v.bindings))].join(', ')
 testing?.bind();testing?.tune()
 sense(false);session.record(s,null);dirty=true;stats()
}
function ready(){
 testing.bind()
 if(testing.script()?.native&&(!testing.ready()||nativeDigest!==testing.script().digest||race.pilot!=='external')){
  panel('software');toast('请检查所需接口并重新编译本机控制器，或恢复内置控制器');return false
 }
 if(race.pilot==='auto'&&!air(v)&&!testing.ready()){panel('software');toast('请修复代码绑定，或恢复内置控制器');return false}
 if(o.scene&&air(v)!==(o.scene.finish==='gates')){toast('场景与平台不匹配，请切换整机');return false}
 if(race.pilot==='external'&&!bridge.ready){panel('race');toast('请先启动并连接本机算法');return false}
 const issues=checkBuild(v,race.pilot!=='auto')
 if(issues.length){panel('work');toast(issues.join(' · '));return false}
 if(air(v))return true
 if(!enabled(v,'left')||!enabled(v,'right')){toast('请先绑定左右驱动轮，也可选择虚拟挂点');panel('bind');return false}
 if(!testing.script()&&race.pilot==='auto'&&(!mounts.line||!track.path.length)){toast('自动模式需要路线和循迹探头');return false}
 return true
}
function pause(){
 playing=false;stepUntil=0;acc=0;bridge.cancel();keys.clear();dirty=true
}
function sendState(withImage){
 pose()
 const next=route?race.gates[s.passed]:null
 bridge.send(stateFrame(s,v,mounts,car,next,withImage&&mounts.camera?bridgeImage():null,bridge.last),car)
}
function step(){
 if(s.done)return false
 const external=race.pilot==='external',flying=air(v)
 const capture=captureDue(session.tick,model.fps),rangeDue=session.tick%10===0
 if((capture||rangeDue)&&sampled!==session.tick){
   sense(!flying&&!external,capture,rangeDue);sampled=session.tick
   if(capture&&mounts.camera){newImage=true;s.captures=(s.captures||0)+1}
 }
 if(external&&(session.tick%5===0||!command)){
   if(bridge.pending===null){sendState(newImage);newImage=false}
   command=bridge.take()
   if(!command)return false
 }else if(!external)command=route&&race.pilot==='auto'?route.command(s):null
 if(!flying&&race.pilot==='auto'&&testing.script()){
  try{command=testing.command(s,settings)}catch(e){pause();toast(e.message);return false}
 }
 if(flying)fly(s,v,view==='free'?emptyKeys:keys,DT,log,command)
 else advance(s,v,track,mounts,settings,keys,DT,log,command,v.instances?.length?model:null)
 session.advanceClock(s)
 if(!flying)readLine(s,v,track,mounts)
 const stop=session.judge(s,collider?.detect(s),log)
 session.record(s,command)
 if(s.done){
   testing.finish(s,session,model)
   sense(false)
   if(external)sendState(false)
 }
 if(stop||s.done||session.tick===stepUntil)pause()
 dirty=true
 return true
}
function reviewFrame(index){
 const snapshot=session.frames[index]
 if(!snapshot)return
 if(!live){
  pause()
  live={state:s,arms:track.gates.map(g=>g.arm.position.y)}
 }
 s={...snapshot}
 $('scrub').value=index
 showFrame(snapshot.arms)
}
function showFrame(arms){
 track.gates.forEach((g,i)=>g.arm.position.y=arms[i])
 route?.setProgress(s.passed)
 sense(false);dirty=true
}
function resumeLive(){
 if(!live)return
 if(session.imported){reset();return}
 replaying=false;s=live.state
 showFrame(live.arms);live=null
}
function replayTick(dt){
 replayTime+=dt*parseFloat($('rate').value)
 let i=+$('scrub').value
 while(i+1<session.frames.length&&session.frames[i+1].t<=replayTime)i++
 if(i!==+$('scrub').value)reviewFrame(i)
 if(i===session.frames.length-1){replaying=false;dirty=true}
}
function stats(){
 scores(s,session,playing,live,replaying)
 $('play').textContent=playing?'Ⅱ　暂停':s.done?'▶　重跑':s.t?'▶　继续':'▶　运行'
 $('clock').textContent=s.t.toFixed(2)+' s'
 $('state').textContent=live?'轨迹回放':!playing&&s.t&&!s.done?'已暂停':s.mode
 $('state').classList.toggle('live',playing)
 fillRanges()
 $('reason').textContent=s.done?s.mode: s.msg
 $('powerReadout').hidden=!v.instances?.length
 $('powerReadout').textContent=model.grams+' g'+(s.energy!=null?' · '+s.energy.toFixed(3)+' Wh · '+(s.watts||0).toFixed(2)+' W':'')
 if(air(v)){
   if(!s.t&&!playing)$('play').textContent='▶　起飞'
   $('land').disabled=!!live||!s.t||s.done||!!s.landing
   $('progress').textContent=route?(s.passed===race.gates.length?'全门通过 · 降落':'目标门 '+(s.passed+1)+' / '+race.gates.length):'离起点 '+Math.hypot(s.x,s.z).toFixed(1)+' m'
   ;[s.alt,Math.hypot(s.vx,s.vz),s.vy,(s.a*180/Math.PI%360+360)%360,100*s.energy/(batteryWh(v)||1)].forEach((n,i)=>$('m'+i).textContent=n.toFixed(i<3?2:1))
   return
 }
 $('progress').textContent=track.path.length?'路线进度　'+(s.outcome==='完赛'?100:s.t?100*s.i/(track.path.length-1):0).toFixed(1)+' %':'无路线'
 ;[s.meters.toFixed(2),s.vl.toFixed(2),s.vr.toFixed(2),(s.error*1000).toFixed(1),Number.isFinite(s.dist)?s.dist.toFixed(2):mounts.range?'> '+(v.hardware?.range?.params.maxM??3):'—'].forEach((n,i)=>$('m'+i).textContent=n)
 s.bars.forEach((n,i)=>$('s'+i).style.background='linear-gradient(to top,var(--jade-line) '+100*n+'%,var(--hair-2) '+100*n+'%)')
}
function metricName(name,i){
 const cut=name.lastIndexOf(' '),span=$('metrics').children[i].querySelector('span')
 span.firstChild.nodeValue=cut<0?name:name.slice(0,cut);span.lastChild.textContent=cut<0?'':name.slice(cut+1)
}
function overview(){
 const extent=[...o.extent]
 if(route)for(const gate of race.gates){
  for(const i of [0,1])extent[i]=Math.max(extent[i],2*Math.abs(gate[i])+race.size+.6)
 }
 return extent
}
function home(){
 focusPoint=null
 const [w,d]=overview()
 deskOrbit={yaw:2.53,pitch:.48,r:air(v)?.56:v.stock===3?.48:Math.max(.52,v.span*.003)}
 orbit=route?{yaw:0,pitch:.34,r:1.68}:{yaw:.57,pitch:.49,r:air(v)?.86:Math.max(.82,v.span*.005)}
 flight=vec(0,Math.max(d,w/camera.aspect)*.99,d*.77);flyYaw=0;flyPitch=-Math.atan2(flight.y,d*.77)
 dirty=true
}
function setView(mode){
 if(mode==='eye'&&!mounts?.camera)return toast('此车尚未绑定摄像头')
 view=mode;keys.clear();drag=null;dirty=true
 $$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view))
 indicators()
 $('mini').hidden=mode==='top'
}
function studio(){return tab==='work'&&view==='orbit'&&!playing}
const ink={route:tone('jade-40'),done:tone('jade-line'),trace:tone('text-2'),gate:tone('text'),ink:tone('surface-0'),red:tone('danger'),yellow:tone('warn'),green:tone('jade-line')}
function draw(){
 pose()
 const desk=studio(),extent=overview()
 $('mini').hidden=desk||view==='top'
 const w=canvas.clientWidth,h=canvas.clientHeight
 if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false)
 camera.aspect=w/h;camera.fov=route&&!desk&&view==='orbit'?58:46;camera.updateProjectionMatrix()
 if(view==='top'){
   const hh=Math.max(extent[1],extent[0]/camera.aspect)*.61
   top.left=-hh*camera.aspect;top.right=-top.left;top.top=hh;top.bottom=-hh
   top.position.set(0,300,0);top.up.set(0,0,-1);top.lookAt(0,0,0);top.updateProjectionMatrix()
 }else if(view==='free'){
   camera.position.copy(flight);camera.rotation.set(flyPitch,flyYaw,0,'YXZ')
 }else{
   const rot=desk?deskOrbit:orbit
   const yaw=rot.yaw-s.a,r=rot.r*Math.cos(rot.pitch),aim=car.position.clone().add(vec(0,air(v)?.053:.066,0))
   if(desk&&focusPoint)aim.copy(car.localToWorld(focusPoint.clone()))
   camera.position.set(Math.sin(yaw)*r,Math.sin(rot.pitch)*rot.r,Math.cos(yaw)*r).add(aim)
   if(route&&!desk)aim.y+=rot.r*Math.cos(rot.pitch)*(.115+.225*Math.max(0,1-s.alt))
   camera.lookAt(aim)
   if(desk){
     bench.position.copy(car.position);bench.rotation.y=-s.a
     track.group.visible=false;if(route)route.group.visible=false;bench.visible=true
     const pieces=car.children.filter(m=>marked&&m.userData.slot===marked)
     markers.forEach((m,i)=>{if(pieces[i]){m.setFromObject(pieces[i]);m.visible=true}})
   }
 }
 car.visible=view!=='eye'
 look.frame(view,car,track.base)
 if(view==='eye'){eye.aspect=w/h;eye.updateProjectionMatrix()}
 renderer.render(scene,view==='top'?top:view==='eye'?eye:camera)
 if(desk){track.group.visible=true;if(route)route.group.visible=true;bench.visible=false;for(const m of markers)m.visible=false}
 if(view==='eye'){eye.aspect=model.width/model.height;eye.updateProjectionMatrix()}
 car.visible=true
 const c=$('map').getContext('2d'),k=Math.min(395/extent[0],256/extent[1])
 c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,410,274);c.translate(205,137);c.scale(k,k)
 c.lineWidth=5/k;c.lineCap='round';c.strokeStyle=ink.route;c.beginPath()
 for(const p of track.path)c.lineTo(p.x,p.z)
 c.stroke();c.beginPath();c.strokeStyle=ink.done
 for(let j=0;j<=s.i&&j<track.path.length;j++)c.lineTo(track.path[j].x,track.path[j].z)
 c.stroke()
 for(const [i,type] of o.signs){
   const [x,z]=o.points[i];c.fillStyle=ink[type];c.beginPath();c.arc(x,z,5/k,0,Math.PI*2);c.fill()
 }
 if(route){
   c.beginPath();c.moveTo(0,0)
   for(const [x,z] of race.gates)c.lineTo(x,z)
   c.strokeStyle=ink.route;c.lineWidth=2/k;c.stroke()
   c.font='600 '+13/k+'px '+tone('sans');c.textAlign='center';c.textBaseline='middle'
   race.gates.forEach(([x,z],i)=>{
    c.beginPath();c.arc(x,z,11/k,0,Math.PI*2)
    c.fillStyle=i<s.passed?ink.done:i===s.passed?ink.yellow:ink.gate;c.fill()
    c.fillStyle=ink.ink;c.fillText(i+1,x,z)
   })
 }
 if(live){
   const frames=session.frames
   c.beginPath();c.strokeStyle=ink.trace;c.lineWidth=3/k
   for(let i=0;i<frames.length&&frames[i].t<=s.t;i+=Math.max(1,Math.ceil(frames.length/2000)))c.lineTo(frames[i].x,frames[i].z)
   c.lineTo(s.x,s.z);c.stroke()
 }
 c.translate(s.x,s.z);c.rotate(s.a);c.fillStyle=ink.gate;c.beginPath();c.moveTo(0,-12/k);c.lineTo(9/k,9/k);c.lineTo(-9/k,9/k);c.fill()
 stats();dirty=false
}
let lastDraw=0
function tick(now){
 const dt=clip((now-last)/1000,0,.12);last=now
 if(replaying)replayTick(dt)
 if(playing){
  acc=Math.min(.48,acc+dt*parseFloat($('rate').value))
  while(acc>=DT&&playing){
   if(!step()){acc=Math.min(.05,acc);break}
   acc=Math.max(0,acc-DT)
  }
 }
 if(view==='free'&&keys.size){
   const axis=(a,b)=>(+keys.has(a)-Number(keys.has(b)))*dt*(keys.has('ShiftLeft')?4:1.3)
   flight.add(vec(axis('KeyD','KeyA'),0,axis('KeyS','KeyW')).applyQuaternion(camera.quaternion))
   flight.y=Math.max(.015,flight.y+axis('KeyE','KeyQ'));dirty=true
 }
 if(dirty&&(!playing&&!replaying||now-lastDraw>=1000/60-1)){draw();lastDraw=now}
 requestAnimationFrame(tick)
}
function panel(name){
 if(name==='tuning')testing.tune()
 if(name==='work'){pause();replaying=false;setView('orbit')}
 $('railTitle').textContent=({work:'硬件组装',models:'场景导入',software:'控制代码',race:'仿真测试',results:'测试报告',bind:'接口绑定',watch:'感知数据',tuning:'运行参数'})[name]
 document.querySelector('.panels').scrollTop=0
 $('drawer').hidden=name!=='work'
 tab=name
 if(name==='work')renderWork?.()
 $$('.panel').forEach(el=>el.hidden=el.id!==(name==='results'?'summaryPanel':name))
 $$('[data-tab]').forEach(el=>{el.classList.toggle('active',el.dataset.tab===name);el.setAttribute('aria-selected',el.dataset.tab===name)})
 const step=({bind:'work',watch:'race',tuning:'race'})[name]||name
 for(const el of $$('#flow button'))el.classList.toggle('active',el.dataset.tab===step)
 indicators()
 if(selection)selection.visible=name==='bind'
 dirty=true
}
function selectPart(id){
 $('part').value=id
 $('role').value=v.bindings[id]||(/^\d+$/.test(id)?'body':id)
 selection?.removeFromParent();selection?.geometry.dispose();selection?.material.dispose();selection=null
 const m=parts[id]
 if(m){
  selection=new T.Box3Helper(m.geometry.boundingBox,0xff4e24)
  m.add(selection);selection.visible=tab==='bind'
 }
 dirty=true
}
function assignPart(id,r,profile,add=false){
  if(!add&&!parts[id]&&r!==id&&r!=='body')return toast('请选择对应的虚拟挂点')
  if(add){
    const point=defaultPoint(v,r)
    if(parts[id]&&(!Object.hasOwn(slots,r)||v.platform==='x4')){
      const part=parts[id],a=part.position
      const h=part.geometry.boundingBox.max.y
      const loc=[a.x,a.y+h,-a.z].map(n=>Math.round(n*1000))
      if(loc.some(n=>Math.abs(n)>3000))return toast('所选零件超出安装范围')
      point.splice(0,3,...loc)
    }
    v.install??={};v.install[r]=point;id=r
    const key={camera:'height',line:'ahead',range:'rangeY'}[r]
    if(key){v[key]=r==='line'?145:0;$('p'+key).value=v[key]}
  }else if(v.install?.[r])delete v.install[r]
  if(v.bench&&r==='power')delete v.bench.battery
  if(v.bench&&/^m[1-4]$/.test(r))delete v.bench.motor
  const same=v.bindings[id]===r
  for(const [key,val] of Object.entries(v.bindings))if(val===r&&(!['left','right'].includes(r)||key===r||id===r))delete v.bindings[key]
  if(r==='body')delete v.bindings[id];else v.bindings[id]=r
  if(r==='line'&&!same){v.ahead=parts[id]?0:145;$('pahead').value=v.ahead}
  if(profile){
    v.hardware??={}
    v.hardware[r]=profile
    for(const k of ['fov','pitch'])if(Object.hasOwn(profile.params,k)){
      v[k]=profile.params[k];$('p'+k).value=v[k]
    }
    panel(add?'work':'bind')
    toast((add?'已安装 ':'已绑定 ' )+profile.name+' v'+profile.version+' · 请保存工程')
  }
  $('part').value=id;bindings();reset()
  if(add)renderWork(r)
}
function bindings(){
 prune(v)
 $('profileList').replaceChildren()
 for(const [role,p] of Object.entries(v.hardware||{})){
   const line=document.createElement('div'),btn=document.createElement('button'),label=document.createElement('span')
   line.className='profile'
   const changed=['fov','pitch'].some(k=>Object.hasOwn(p.params,k)&&v[k]!==p.params[k])
   label.textContent=roles[role]+' · '+p.name+' v'+p.version+' · '+describe(p)+(changed?'（已手动覆盖）':'')
   btn.textContent='移除';btn.title='移除型号，保留功能与可编辑参数'
   btn.onclick=()=>{delete v.hardware[role];bindings();reset();toast('已移除型号，挂点和手动可调参数保留')}
   line.append(label,btn);$('profileList').append(line)
 }
 $('bindingList').replaceChildren()
 for(const [id,r] of Object.entries(v.bindings)){
   const line=document.createElement('div'),btn=document.createElement('button')
   btn.textContent='×';btn.title='解除绑定';btn.onclick=()=>{delete v.bindings[id];bindings();reset()}
   line.append(btn,(parts[id]?.name||'虚拟挂点')+' → '+roles[r]);$('bindingList').append(line)
 }
 selectPart($('part').value)
}
function setupCar(){
 $('project').textContent=v.name
 $('part').replaceChildren()
 parts.forEach((m,i)=>option($('part'),i,m.name))
 $('role').replaceChildren()
 const available=air(v)?['camera','range',...Object.keys(slots)]:['left','right','camera','range','line']
 for(const r of available)option($('part'),r,'虚拟挂点 · '+roles[r])
 for(const r of ['body',...available])option($('role'),r,roles[r])
 $('geometry').hidden=air(v)
 document.querySelector('[data-view=orbit]').textContent=air(v)?'环绕跟随':'环绕跟车'
 document.querySelector('[data-view=eye]').textContent=air(v)?'机载视觉':'车载视觉'
 indicators()
 for(const k of ['span','radius','slip','gainL','gainR','ahead','pitch'])$('p'+k).parentElement.hidden=air(v)
 for(const k of Object.keys(params))$('p'+k).value=v[k]
 bindings()
}
function rebuild(){
 const fresh=buildTrack(o,items)
 if(track)dispose(track.group)
 track=fresh;scene.add(track.group);look.track(track.group)
 reset()
}
const library={vehicle:new Map(),course:new Map()}
function updateSelect(id,index,name){
 const el=$(id)
 if(index!==undefined){el.value=index;return}
 const data=id==='vehicle'?v:o
 let key=[...library[id]].find(([,obj])=>obj===data)?.[0]
 if(!key){key='item'+library[id].size;option(el,key,name);library[id].set(key,data)}
 el.value=key;el.selectedOptions[0].textContent=name
}
async function load(nv,no,config,nextSettings){
 pause();resumeLive()
 if(nv){checkBlocks(nv);validate(nv,'vehicle')}
 if(no){
  if(no.scene){
   const checked=inspect(no.scene)
   if(checked.errors.length)throw Error('场景字段错误 '+checked.errors.map(x=>x.location).join(', '))
   Object.assign(no,checked.track);no.decor=false
   if(!config)config=checked.config
  }
  validate(no,'track')
 }
 const newParts=nv?await meshes(nv):null,newItems=no?await meshes(no):null
 if(nv)for(const id of Object.keys(nv.bindings))if(/^\d+$/.test(id)&&!newParts[id])throw Error('找不到绑定零件 #'+id)
 if(no){
   const test=buildTrack(no,newItems);test.group.remove(...newItems);dispose(test.group)
 }
 if(nextSettings)settings=nextSettings
 if(nv&&!no&&!config&&o?.scene)config=inspect(o.scene).config
 if(nv||config){
  const flying=air(nv||v)
  race=config??rules({pilot:flying||settings.policy==='manual'?'manual':'auto'})
  if(!flying)race.gated=false
  if(flying&&!race.gated&&race.pilot==='auto')race.pilot='manual'
  if(!flying&&race.pilot==='manual')settings.policy='manual'
  if(!flying&&race.pilot==='auto'&&settings.policy==='manual')settings.policy='fusion'
  sync()
 }
 if(nv){
   if(car)dispose(car)
   parts=newParts;car=new T.Group();car.add(...parts);scene.add(car);v=nv;selection=null
   for(const [i,m] of parts.entries()){
    if(v.stock!==0&&v.stock!==1)break
    if(stock[v.stock][i][2]===0x212b35&&stock[v.stock][i][3]){
      for(let k=0;k<24;k++){const a=k*Math.PI/12;box(m,0,.032*Math.cos(a),.032*Math.sin(a),.024,.0014,.003,0x374553).rotation.x=a}
    }
   }
   setupCar();updateSelect('vehicle',v.stock,v.name)
 }
 if(no){
   o=no;items=newItems;
   updateSelect('course',courses.indexOf(o.name)>=0&&!o.scene&&!o.asset?courses.indexOf(o.name):undefined,o.name)
 }
 rebuild();home();setView('orbit')
}
function sync(){
 $('policy').value=settings.policy;$('speed').value=settings.speed;$('stop').value=settings.stop
 $('spdVal').textContent=settings.speed.toFixed(2)+' m/s';$('stopVal').textContent=settings.stop.toFixed(2)+' m'
}
function download(name,data){
 const url=URL.createObjectURL(new Blob([typeof data==='string'||ArrayBuffer.isView(data)?data:JSON.stringify(data)],{type:'application/octet-stream'}))
 const a=document.createElement('a');a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)
}
function project(){return {kind:'RoverLab',version:1,vehicle:v,track:o,settings,race,script:testing?.script()}}
let fileType=null,opening=false
function file(type){
 pause();resumeLive();fileType=type;$('file').value=''
 $('file').accept=type?'.rlpart,.rlproj,.rlrig,.rlscene,.step,.stp,.stl,.obj,.glb,.gltf,.json':'.rlpart,.rlproj,.rlrig,.rlscene,.json,.step,.stp,.stl,.obj,.glb,.gltf';$('file').click()
}
function busy(name){
 const el=$('loading')
 if(name){$('loadingText').textContent='正在打开 '+name+'…';el.classList.remove('fade');el.hidden=false;return}
 el.classList.add('fade');setTimeout(()=>{if(el.classList.contains('fade'))el.hidden=true},220)
}
const title=(vehicleName,trackName)=>vehicleName+' · '+trackName
async function importFile(f,type,opts){
 if(!f||opening)return
 const ext=extOf(f.name),mesh=MESH.includes(ext)
 if(ext==='rlproj'){
  const {meta,read}=await unpack(f)
  if(meta.kind!=='project'||meta.version!==1)throw Error('工程版本错误')
  await testing.open({project:read('project.json'),script:read('code.json'),runs:read('runs.json'),stars:read('stars.json'),history:read('history.json')})
  remember({type:'project',title:title(v.name,o.name),name:f.name,size:f.size,blob:f});panel('race');toast('已恢复工程');return
 }
 if(ext==='rlrig'){
  const {meta}=await unpack(f)
  if(meta.version!==1||meta.kind!=='rig')throw Error('需要版本 1 的整机清单')
  await load(meta.vehicle,null,o.scene?inspect(o.scene).config:undefined);panel('work');return
 }
 if(type==='track'||ext==='rlscene')return previewScene(f)
 if(ext==='rlpart'){panel('work');return editor.importPart(f)}
 if(!mesh&&ext!=='json')throw Error('不支持 .'+ext+' 文件，请选择 JSON、STEP、GLB、OBJ 或 STL')
 if(f.size>(mesh?64:192)*1024*1024)throw Error(mesh?'模型超过 64 MB，请先简化':'文件超过 192 MB')
 if(mesh&&!['vehicle','x4'].includes(type))throw Error('请选择模型用作小车或 X4 机架')
 opening=true;pause();resumeLive();busy(f.name)
 try{
  await new Promise(r=>setTimeout(r,40))
  let kind=type,name=f.name
  if(!mesh){
   let data
   try{data=JSON.parse(await f.text())}catch{throw Error('文件不是有效的 JSON')}
   if(data?.kind==='scene'||data?.manual)return previewScene(f)
   if(data?.kind==='RoverLab'||data?.kind==='RoverLabRun'){
    const recording=data.kind==='RoverLabRun'
    const p=recording?data.project:data
    if(p?.kind!=='RoverLab'||p.version!==1||!p.vehicle||!p.track||!['manual','line','fusion'].includes(p.settings?.policy)||!Number.isFinite(p.settings.speed)||p.settings.speed<.1||p.settings.speed>.75||!Number.isFinite(p.settings.stop)||p.settings.stop<.12||p.settings.stop>.65)throw Error('工程格式或参数错误')
    const config=p.race?rules(p.race):rules({pilot:air(p.vehicle)||p.settings.policy==='manual'?'manual':'auto',collision:'off'})
    if(recording)validateRecording(data,air(p.vehicle),config)
    await load(p.vehicle,p.track,config,p.settings);testing.setCode(p.script??null);checkpoint();panel('race')
    if(recording){
     session.imported=true;session.frames=[];session.rows=[]
     for(const frame of data.frames)session.append(frame)
     session.events=data.events
     for(const event of data.events.slice(-160))renderEvent(event)
     $('logCount').textContent=data.events.length
     $('live').textContent='退出并复位';$('report').hidden=true
     reviewFrame(0)
    }
    kind='project';name=(recording?'赛况 · ':'')+title(p.vehicle.name,p.track.name)
   }else if(data?.kind==='vehicle'||data?.kind==='track'){
    if(f.size>90*1024*1024)throw Error('平台或赛道 JSON 超过 90 MB')
    if(data.kind==='track')return previewScene(f)
    kind=data.kind;await place(validate(data,kind),kind)
   }else throw Error('无法识别：需要 RoverLab 工程、赛况、平台或赛道 JSON')
  }else{
   opts??={unit:$('unit').value,axis:$('axis').value,yaw:+$('yaw').value}
   const yup=['obj','glb','gltf'].includes(ext)
   const asset={ext,data:encode(new Uint8Array(await f.arrayBuffer())),axis:opts.axis==='auto'?(yup?'Y':'Z'):opts.axis,unit:opts.unit==='auto'?(yup?1:.001):+opts.unit,yaw:+opts.yaw}
   const label=f.name.slice(0,100)
   const obj={...vehicle(),asset,name:label,bindings:{left:'left',right:'right',line:'line',camera:'camera',range:'range'}};delete obj.stock
    if(type==='x4'){obj.platform='x4';obj.bindings={};obj.tilt=14}
   await place(obj,'vehicle')
  }
  remember({type:kind,title:name,name:f.name,size:f.size,blob:f,opts})
  toast('已打开 '+name)
 }finally{opening=false;busy(null)}
}
async function place(obj,kind){
 if(kind==='vehicle'){await load(obj,null);panel(air(obj)?'work':'bind')}

}
function clickScene(e){
 if(studio()&&editor.pick(e))return
 const r=canvas.getBoundingClientRect(),ray=new T.Raycaster()
 ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),view==='top'?top:camera)
 if(view==='orbit'){
   const hit=ray.intersectObjects([...parts,...car.children.filter(c=>c.userData.slot)],true).find(h=>h.object.isMesh)
   let obj=hit?.object
   while(obj&&obj.parent!==car)obj=obj.parent
   if(obj?.userData.slot){panel('work');renderWork(obj.userData.slot);return}
   if(hit){panel('bind');selectPart(String(parts.indexOf(obj)))}
 }
}
function slide(host,active){
 if(!host||!active)return
 host.style.setProperty('--x',active.offsetLeft+'px');host.style.setProperty('--w',active.offsetWidth+'px')
 host.classList.add('slid')
}
function indicators(){
 slide(document.querySelector('nav'),document.querySelector('nav .active'))
 slide($('views'),document.querySelector('#views .active'))
}
const viewKeys={Digit1:'orbit',Digit2:'eye',Digit3:'free',Digit4:'top'}
function hotkey(e){
 if(document.body.inert)return true
 if(e.key==='?'){e.preventDefault();$('keymap').togglePopover();return true}
 const press=id=>{if(!e.repeat)$(id).click()}
 const act=e.code==='Space'?()=>press('play'):e.code==='Period'?()=>press('step'):e.code==='Home'?()=>press('reset'):
  e.code==='BracketLeft'||e.code==='BracketRight'?()=>{
   const r=$('rate'),i=Math.max(0,Math.min(r.options.length-1,r.selectedIndex+(e.code==='BracketRight'?1:-1)))
   if(i!==r.selectedIndex){r.selectedIndex=i;toast('仿真倍速 '+r.value,1200)}
  }:viewKeys[e.code]&&!e.shiftKey?()=>{if(!e.repeat)setView(viewKeys[e.code])}:null
 if(!act)return false
 e.preventDefault();act();return true
}
function initUI(){
 testing=lab({project,load:openState,save:download,checkpoint,history:h=>{if(h){undo=h.slice(-60);redo=[]}return undo},sync,rerun:()=>{reset();$('play').click()},pause,toast})
 editor=blocks({current:()=>[v,car],refresh:()=>{validate(v,'vehicle');setupCar();reset()},toast,save:download,canvas,camera,redraw:()=>dirty=true,focus:p=>{focusPoint=p;deskOrbit.r=.23;dirty=true},desk:studio})
 $('loadVisual').onclick=()=>$('visual').click()
 $('backEdit').onclick=()=>restore(undo,redo);$('forwardEdit').onclick=()=>restore(redo,undo)
 window.addEventListener('keydown',e=>{
  if(e.ctrlKey&&['z','y'].includes(e.key)&&!e.target.matches('input,textarea')){
   e.preventDefault();$(e.key==='z'?'backEdit':'forwardEdit').click()
  }
 })
 document.addEventListener('change',()=>queueMicrotask(checkpoint))
 carNames.forEach((name,i)=>option($('vehicle'),i,name));courses.forEach((name,i)=>option($('course'),i,name))
 for(const [key,name] of Object.entries(roles))option($('role'),key,name)
 for(const [k,[name,min,max]] of Object.entries(params))$('params').insertAdjacentHTML('beforeend','<label>'+name+'<input type="number" step="any" min="'+min+'" max="'+max+'" id="p'+k+'"></label>')
 ;['里程 m','左轮 m/s','右轮 m/s','偏移 mm','前距 m'].forEach((name,i)=>{$('metrics').insertAdjacentHTML('beforeend','<div><b id="m'+i+'"></b><span> <i></i></span></div>');metricName(name,i)})
 for(let i=0;i<7;i++)$('sensors').insertAdjacentHTML('beforeend','<span><i id="s'+i+'"></i>S'+(i+1)+'</span>')
 $$('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view))
 $$('[data-tab]').forEach(b=>b.onclick=()=>panel(b.dataset.tab))
 $('home').onclick=home;$('mini').onclick=()=>setView('top')
 $('vehicle').onchange=e=>{load(library.vehicle.get(e.target.value)??vehicle(+e.target.value),null).catch(err=>toast(err.message))}
 $('course').onchange=e=>{
  const next=library.course.get(e.target.value)
  if(next?.scene){previewScene(new File([JSON.stringify(next.scene)],'scene.json'),next);return}
  load(null,next??course(+e.target.value),rules({pilot:air(v)?'manual':'auto'})).catch(err=>toast(err.message))
 }
 setupRacePanel({
   choose:async k=>{
    
    try{testing.setCode(null);await load(...preset(k));panel('race')}
    catch(e){toast(e.message)}
   },
   config:()=>race,toast,
   change:next=>{
    const cameraChange=race.gated!==next.gated
    race=next
    if(!air(v)){
     if(race.pilot==='manual')settings.policy='manual'
     else if(settings.policy==='manual')settings.policy=mounts.camera?'fusion':'line'
    }
    sync();reset();if(cameraChange)home()
   }
 })
 $('link').onclick=()=>bridge.connect()
 function external(){
  $('pilot').value='external';$('pilot').onchange({target:$('pilot')})
  if(!bridge.ws)bridge.connect()
 }
 $('connectROS').onclick=()=>{testing.setCode(null);external()}
 $('nativeBuild').onclick=async()=>{
  const out=$('buildLog')
  if(!buildToken)return out.textContent='请先运行 bridge/start-build.cmd，在它打开的工作台中编译。'
  pause();if(bridge.ws)bridge.close('重新编译')
  $('nativeBuild').disabled=true;out.textContent='本机编译中…'
  try{
   const result=await new Promise((ok,fail)=>{
    const ws=new WebSocket('ws://127.0.0.1:8767/'+buildToken)
    ws.onopen=()=>ws.send('build')
    ws.onmessage=e=>{try{ok(JSON.parse(e.data))}catch(err){fail(err)}finally{ws.close()}}
    ws.onclose=()=>fail(Error('请重新启动本机编译器'))
   })
   if(result.error)throw Error(result.error)
   nativeDigest=result.digest
   testing.setCode({native:true,name:result.name,digest:result.digest,roles:result.roles.flatMap(s=>s.trim().split(/ +/))})
   external();checkpoint()
  }catch(err){out.textContent=err.message}
  finally{$('nativeBuild').disabled=false}
 }
 $('play').onclick=()=>{
  if(playing)return pause()
  if(!ready())return
  if(s.done)reset()
  playing=true;stepUntil=0;acc=0
  if(['work','models','software','bind','results'].includes(tab))panel('race')
  dirty=true
 }
 $('step').onclick=()=>{
   if(!ready()||s.done)return
   if(['work','models','software','bind','results'].includes(tab))panel('race')
   playing=true;stepUntil=session.tick+10;acc=.101;dirty=true
 }
 $('scrub').oninput=e=>{replaying=false;reviewFrame(+e.target.value)}
 $('replay').onclick=()=>{
  if(!live||+$('scrub').value>=session.frames.length-1)reviewFrame(0)
  replaying=!replaying;replayTime=s.t;dirty=true
 }
 $('live').onclick=resumeLive
 $('report').onclick=()=>download('RoverLab-run.json',session.report(live?.state??s,project()))
 $('reset').onclick=reset
 $('part').onchange=e=>selectPart(e.target.value)
 $('geometry').onclick=()=>{
  const left=[],right=[],radii=[]
  parts.forEach((m,i)=>{
    const role=v.bindings[i]
    if(role!=='left'&&role!=='right')return
    const dim=m.geometry.boundingBox.getSize(vec())
    ;(role==='left'?left:right).push(m.position.x)
    radii.push(Math.max(dim.y,dim.z)*500)
  })
  if(!left.length||!right.length)return toast('请先把左右轮分别绑定到真实网格')
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
  $('pspan').value=Math.round(Math.abs(mean(left)-mean(right))*10000)/10
  $('pradius').value=Math.round(Math.max(...radii)*10)/10
  toast('已按轮心和最大轮径估算，请核对后应用')
 }
 $('assign').onclick=()=>assignPart($('part').value,$('role').value)
 const showLibrary=initLibrary(()=>v,assignPart,download,(kind,config)=>{
   v.bench??={};v.bench[kind]=structuredClone(config)
   reset();panel('work');toast('已应用性能数据，保存工程可离线保留。')
 })
 renderWork=workshop({current:()=>v,create:async k=>{
   
   try{await load(vehicle(k),null,o.scene?inspect(o.scene).config:undefined);panel('work')}
   catch(e){toast(e.message)}
 },mark:r=>{marked=r;dirty=true},refresh:id=>{setupCar();reset();renderWork(id)},choose,save:download,toast,model:()=>car,manual:()=>race.pilot!=='auto'})
 $('workshopOpen').onclick=()=>{;panel('work');setView('orbit')}
 $('land').onclick=()=>{if(air(v)&&s.t&&!s.done){s.landing=true;playing=true;stepUntil=0;keys.clear();dirty=true}}
 function choose(role){
   
   pause();resumeLive();showLibrary(role)
 }
 $('partsOpen').onclick=()=>choose()
 $('pickHardware').onclick=()=>choose($('role').value)
 $('apply').onclick=()=>{
   const next={...v}
   for(const k of Object.keys(params))next[k]=$('p'+k).valueAsNumber
   try{Object.assign(v,validate(next,'vehicle'));bindings();reset();toast('参数已应用')}catch(e){toast(e.message)}
 }
 $('policy').onchange=e=>{settings.policy=e.target.value;race.pilot=settings.policy==='manual'?'manual':'auto';keys.clear();reset()}
 for(const k of ['speed','stop'])$(k).oninput=e=>{settings[k]=+e.target.value;sync()}
 $('legacySave').onclick=()=>download('RoverLab.json',project())
 $('exportCar').onclick=()=>download('vehicle.json',v)

 const opener=setupOpener({open:(f,type,opts)=>importFile(f,type,opts).catch(err=>toast('打开失败 · '+err.message,7000)),pick:()=>file(null)})
 $('importAir').onclick=()=>{;$('importPlatform').value='x4';file('x4')}
 $('open').onclick=()=>{;pause();opener.show()}
 $('carFile').onclick=()=>file($('importPlatform').value==='x4'?'x4':'vehicle');$('trackFile').onclick=()=>file('track')
 $('file').onchange=e=>{const f=e.target.files[0];if(f)opener.route(f,fileType)}
 $('csv').onclick=()=>download('run.csv',(air(v)?'\ufefftime,x,z,yaw,alt_m,vx,vy,vz,pitch,roll,thrust_fraction,wh,state,passed,collisions,penalty_s,outcome\n':'\ufefftime,x,z,yaw,left_mps,right_mps,error_m,vision,range_m,state,S1,S2,S3,S4,S5,S6,S7,passed,collisions,penalty_s,outcome\n')+session.rows.map(row=>row.join(',')).join('\n'))
 canvas.onpointerdown=e=>{canvas.focus();canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,dist:0}}
 canvas.onpointermove=e=>{
   if(!drag)return
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y
   drag.dist+=Math.abs(dx)+Math.abs(dy);drag.x=e.clientX;drag.y=e.clientY
   if(view==='orbit'){const rot=studio()?deskOrbit:orbit;rot.yaw-=dx*.008;rot.pitch=clip(rot.pitch+dy*.006,studio()?-1.55:.02,1.56)}
   if(view==='free'){flyYaw-=dx*.005;flyPitch=clip(flyPitch-dy*.005,-1.56,1.56)}
   dirty=true
 }
 canvas.onpointerup=e=>{if(drag&&drag.dist<5)clickScene(e);drag=null}
 canvas.onpointercancel=()=>drag=null
 canvas.addEventListener('wheel',e=>{
   if(!['orbit','free'].includes(view))return
   e.preventDefault()
   if(view==='orbit'){const rot=studio()?deskOrbit:orbit;rot.r=clip(rot.r*Math.exp(clip(e.deltaY,-200,200)*.0018),.1,40)}
   else{flight.add(vec(0,0,e.deltaY*.002).applyQuaternion(camera.quaternion));flight.y=Math.max(.015,flight.y)}
   dirty=true
 },{passive:false})
 window.onkeydown=e=>{
   if(document.querySelector('dialog[open]'))return
   if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&(e.code==='KeyS'||e.code==='KeyO')){
     e.preventDefault();if(!e.repeat)$(e.code==='KeyS'?'save':'open').click();return
   }
   if(e.target.matches?.('input,select,textarea')||e.ctrlKey||e.metaKey||e.altKey)return
   if(hotkey(e))return
   if(e.code.startsWith('Arrow')&&settings.policy==='manual')e.preventDefault()
   keys.add(e.code)
 }
 window.onkeyup=e=>{
   keys.delete(e.code)
   if(e.code==='Space'&&!$('partsDialog').open&&!$('openDialog').open&&!e.target.matches?.('input,select,textarea'))e.preventDefault()
 }
 $('toast').onclick=hideToast
 const events=$('events')
 try{events.open=localStorage.getItem('roverlab.ui.log')==='open'}catch{}
 events.ontoggle=()=>{try{localStorage.setItem('roverlab.ui.log',events.open?'open':'closed')}catch{}}
 window.onblur=()=>{keys.clear();if(v&&race.pilot==='manual')pause()}
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)pause()})
 window.onresize=()=>{dirty=true;indicators()}
 new ResizeObserver(()=>{dirty=true;indicators()}).observe($('stage'))
 setupChrome()
 document.fonts?.ready.then(indicators)
 sync()
}
initUI()
document.body.inert=true
initPhysics().then(()=>load(...preset(0))).then(()=>{document.body.inert=false;busy(null)}).then(()=>requestAnimationFrame(tick)).catch(err=>{console.error(err);$('loading').querySelector('.spinner').remove();$('loadingText').textContent='载入失败 · '+err.message+'。请用支持 WebGL 的桌面 Chrome 或 Edge 重新打开。';toast(err.message,60000)})


