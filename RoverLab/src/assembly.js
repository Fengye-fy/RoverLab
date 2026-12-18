import {atThrust} from './performance.js'
import * as T from 'three'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import kits from '../catalog/kits.json'
import {dispose,vec} from './course.js'
export const firstKits=kits.filter(p=>['pi-cam3','pi-cam3-wide','tt-200','vl53l1x','lc4-line','rotor-cw','rotor-ccw','quad-fc','quad-pack'].includes(p.id))
export const air=v=>v.stock===4||v.platform==='x4'
export const slots={m1:'M1 左前 CW',m2:'M2 右前 CCW',m3:'M3 右后 CW',m4:'M4 左后 CCW',fc:'飞控',power:'动力电源'}
export const motors=['m1','m2','m3','m4']
export function frameMeshes(drone,add){
 function part(name,x,y,z,w,h,d,color,angle=0){
  const g=new T.BoxGeometry(w,h,d)
  g.rotateY(angle);g.translate(x,y,z);add(g,color,name)
 }
 if(!drone){
  part('主板',0,46,-16,133,4,233,0x1d4656)
  part('控制器',0,54,8,69,12,78,0x137967)
  part('主控',0,62,8,26,5,34,0x19212b)
  for(const side of [-1,1]){
   part('边梁',side*58,51,-16,6,7,220,0xf6ae32)
   for(let i=0;i<4;i++)part('端子',side*28,62,32-i*15,7,6,8,0xe9c061)
  }
  part('测距支架',0,53,-130,20,17,5,0x455367)
  for(const side of [-1,1]){
   part('控制板排针',side*18,61,7,4,3,48,0x202839)
   for(let n=0;n<12;n++)part('引脚',side*18,63,n*4-15,1.7,4,1.7,0xf9c066)
   for(const z of [-68,68])part('电机固定座',side*57,43,z,13,3,26,0x293c49)
   for(const z of [-113,-74,70])part('固定螺钉',side*58,55,z,4,2,4,0xb4c8ce,Math.PI/4)
  }
  part('串口',0,62,43,12,6,10,0xb8cace)
  part('相机支架',0,96,-93,14,96,10,0x324251)
  for(const side of [-1,1])part('探头架',side*29,29,-134,6,30,11,0x485367)
 }else{
  for(const s of [-1,1]){
   part('碳纤维臂',0,51,0,322,13,18,0x273544,s*Math.PI/4)
   for(const t of [-1,1]){
    part('电机座',s*110,60,t*110,31,5,31,t<0?0xf3a728:0x2479a7)
    part('支脚',s*35,22,t*36,6,44,6,0x273544)
   }
   part('滑橇',s*35,3,0,9,6,128,0x22465e)
  }
  part('下层板',0,42,0,91,5,110,0x344657)
  part('上层板',0,60,0,91,5,110,0x147565)
  for(const x of [-38,38])for(const z of [-43,43]){
   part('隔离柱',x,51,z,5,17,5,0xbc8c40)
   part('锁紧螺帽',x,63,z,7,3,7,0xb3c4c7,Math.PI/4)
  }
  for(const x of [-31,31]){
   part('总线',x,64,0,7,4,51,0x202839)
   for(let i=0;i<9;i++)part('排针',x,67,i*5-20,3,3,2,0xf1c974)
  }
  part('机头',0,66,-50,55,8,9,0xf9a72b)
 }
}
export function defaultPoint(v,r){
 const drone=air(v)
 const points={m1:[-110,63,110],m2:[110,63,110],m3:[110,63,-110],m4:[-110,63,-110],fc:[0,66,0],power:[0,29,0],camera:drone?[0,64,57]:[0,132,101],range:drone?[0,47,59]:[0,58,136],line:[0,13,145],left:[-v.span/2,v.radius,68],right:[v.span/2,v.radius,68]}
 return points[r].slice()
}
export function populate(v){
 delete v.instances;delete v.wires;delete v.instanceRoles
 delete v.bench
 const map=air(v)?{m1:'rotor-cw',m2:'rotor-ccw',m3:'rotor-cw',m4:'rotor-ccw',fc:'quad-fc',power:'quad-pack','camera':'pi-cam3-wide'}:
  {left:'tt-200',right:'tt-200',line:'lc4-line',range:'vl53l1x',camera:'pi-cam3'}
 v.bindings={};v.hardware={};v.install={}
 for(const [role,id] of Object.entries(map)){
   const item=structuredClone(firstKits.find(p=>p.id===id))
   v.hardware[role]=item;v.bindings[role]=role;v.install[role]=defaultPoint(v,role)
   if(role==='camera')v.fov=item.params.fov
 }
 v.pitch=12.7;v.height=0;v.rangeY=0;v.tilt=air(v)?14:6;v.ahead=145
}
export function component(profile){
 const root=new T.Group(),moving=new T.Group()
 root.name=profile.name;root.add(moving);root.scale.setScalar(.001)
 for(const [type,x,y,z,w,h,d,color] of profile.kit.shapes){
  const flat=type==='box'||type==='blade'
  const geo=flat?new T.BoxGeometry(w,h,d):new T.CylinderGeometry(w/2,w/2,h,32)
  if(type==='wheel'||type==='x')geo.rotateZ(Math.PI/2)
  if(type==='z')geo.rotateX(Math.PI/2)
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.57,metalness:.12}))
  mesh.position.set(x,y,z)
  if(type==='blade'&&w>50)mesh.rotation.x=.17*profile.params.spin
  ;(type==='blade'||type==='wheel'?moving:root).add(mesh)
 }
 return root
}
export function attachment(v,role){
 const [x,y,front]=v.install[role]
 const pos=vec(x,y,-front)
 if(role==='camera')pos.y+=v.height
 if(role==='range')pos.y+=v.rangeY
 if(role==='line')pos.z-=v.ahead-145
 return pos.multiplyScalar(.001)
}
export function buildModules(v,car){
 for(const child of [...car.children])if(child.userData.slot)dispose(child)
 const moving=[]
 for(const role of Object.keys(v.install||{})){
  if(v.instanceRoles?.includes(role))continue
  const profile=v.hardware[role],drive=profile.kind==='drive'
  const count=v.stock===3&&drive?2:1
  for(let j=0;j<count;j++){
   const g=component(profile)
   g.userData.slot=role
   g.position.copy(attachment(v,role))
   if(j)g.position.z+=.136
   if(role==='camera')g.rotation.x=-v.tilt*Math.PI/180
   if(role==='left')g.scale.x*=-1
   if(drive&&j)g.scale.z*=-1
   if(drive)g.children[0].scale.set(1,v.radius/32.5,v.radius/32.5)
   if(role==='line')g.scale.x*=v.pitch/profile.params.pitch
   car.add(g);moving.push({role,node:g.children[0],spin:profile.params.spin})
  }
 }
 return moving
}
export function animateModules(nodes,s,v){
 for(const {node,role,spin} of nodes){
   if(spin)node.rotation.y=-spin*(s.phase||0)
   else if(role==='left'||role==='right')node.rotation.x=-Math.sign(node.parent.scale.z)*(role==='left'?s.l:s.r)*1000/v.radius
 }
}
export const batteryWh=v=>v.bench?.battery?.wh??v.hardware?.power?.params.wh??0
export const capacityN=v=>v.bench?.motor?v.bench.motor.curve.rows.at(-1)[1]*.00980665*4:motors.reduce((n,k)=>n+v.hardware[k].params.thrust,0)
export const mass=v=>{
 const parts=v.instances||[]
 const base=parts.find(p=>p.family===(air(v)?'frame':'chassis'))?.params.grams??(air(v)?240:190)
 const pack=air(v)?0:parts.find(p=>p.family==='battery')?.params.grams??0
 return Object.values(v.hardware||{}).reduce((g,p)=>g+(p.kind==='power'&&v.bench?.battery?v.bench.battery.grams:(p.kit?.grams||0))*(p.kind==='drive'&&v.stock===3?2:1),base+pack)
}
export function checkBuild(v,manual=false){
 const issues=[]
 if(air(v)){
  for(const r of Object.keys(slots)){
    if(!v.install?.[r])issues.push('缺少 '+slots[r])
    else if(motors.includes(r)){
     if(v.hardware[r].params.spin!==(['m1','m3'].includes(r)?1:-1))issues.push(slots[r]+' 旋向错误')
     if(v.platform==='x4'){
       const [x,y,f]=v.install[r],d=defaultPoint(v,r)
       if(x*d[0]<=0||f*d[2]<=0)issues.push(slots[r]+' 象限错误')
     }else if(v.install[r].some((n,i)=>Math.abs(n-defaultPoint(v,r)[i])>6))issues.push(r.toUpperCase()+' 偏离电机座')
    }
  }
  if(v.platform==='x4'&&!issues.length){
    const pos=motors.map(k=>v.install[k])
    const [x,y,z]=pos[0]
    if(pos.some(([a,b,c])=>Math.abs(Math.abs(a)-Math.abs(x))>8||Math.abs(Math.abs(c)-Math.abs(z))>8||Math.abs(b-y)>8))issues.push('四个电机座需同高且左右、前后对称')
    if(pos.some(([a,,c],i)=>pos.slice(i+1).some(([u,,w])=>Math.hypot(a-u,c-w)<130)))issues.push('五寸桨间距不足 130 mm')
  }
  const series=v.bench?.motor?.curve.cells,pack=v.bench?.battery?.cells??(v.hardware?.power?.id==='quad-pack'?'4S':null)
  if(series&&pack&&series!==pack)issues.push('电机测试工况 '+series+' 与电池 '+pack+' 不匹配')
  if(!issues.length&&capacityN(v)<mass(v)*.012)issues.push('推力余量不足')
 }else if(v.stock===3){
  for(const r of manual?['left','right']:['left','right','line'])if(!v.install?.[r])issues.push('缺少'+({left:'左驱动',right:'右驱动',line:'循迹板'})[r])
 }
 return issues
}
export function fly(s,v,keys,dt,log,cmd=null){
 const h=v.hardware,fc=h.fc.params
 const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
 const clamp=(n,l)=>Math.min(l,Math.max(-l,n))
 const input=(n,l)=>Number.isFinite(n)?clamp(n,l):0
 if(cmd?.land)s.landing=true
 const up=cmd?input(cmd.up,1.5):axis('KeyR','KeyF')
 if(!s.landing)s.goal=Math.max(.18,Math.min(6,s.goal+up*dt))
 else s.goal=0
 const prev=s.mode
 s.mode=s.landing?'降落中':Math.abs(s.alt-s.goal)>.08?'调整高度':'悬停'
 const f=s.landing?0:cmd?input(cmd.forward,6):axis('KeyW','KeyS')
 const r=s.landing?0:cmd?-input(cmd.left,6):axis('KeyD','KeyA')
 const tilt=fc.tilt*Math.PI/180,yaw=fc.yaw*Math.PI/180
 if(!s.landing)s.a+=(cmd?-input(cmd.yaw,yaw):axis('KeyE','KeyQ')*yaw)*dt
 const ca=Math.cos(s.a),sa=Math.sin(s.a)
 let pitch=-f*tilt,roll=-r*tilt
 if(cmd&&!s.landing){
  // FLU body speeds → horizontal acceleration, compensating for linear drag.
  const af=2.1*f+4*(f-(s.vx*sa-s.vz*ca))
  const ar=2.1*r+4*(r-(s.vx*ca+s.vz*sa))
  const a=Math.hypot(af,ar)
  const gain=a?Math.min(tilt,Math.atan2(a,9.81))/a:0
  pitch=-af*gain;roll=-ar*gain
 }
 s.roll+=(roll-s.roll)*dt*5;s.pitch+=(pitch-s.pitch)*dt*5
 const ceiling=capacityN(v)
 const kg=s.mass/1000
 const cos=Math.cos(s.roll)*Math.cos(s.pitch)
 const lift=Math.max(0,Math.min(ceiling,(9.81+clamp(5*(s.goal-s.alt)-3.6*s.vy,4))*kg/cos))
 s.vy+=(lift*cos/kg-9.81)*dt
 s.alt=Math.max(0,s.alt+s.vy*dt)
 const forward=-Math.sin(s.pitch)*Math.cos(s.roll)*lift/kg,right=-Math.sin(s.roll)*lift/kg
 s.vx+=(forward*sa+right*ca-2.1*s.vx)*dt
 s.vz+=(-forward*ca+right*sa-2.1*s.vz)*dt
 if(Math.hypot(f,r)>.02)s.mode='平移'
 s.x+=s.vx*dt;s.z+=s.vz*dt
 s.meters+=Math.hypot(s.vx,s.vz)*dt
 s.throttle=lift/ceiling
 s.phase+=dt*145*Math.sqrt(s.throttle)
 const curve=v.bench?.motor?.curve
 const sample=curve&&atThrust(curve,lift/(4*.00980665))
 s.watts=7+(sample?sample.watts*4:280*s.throttle**1.5)
 s.energy=Math.max(0,s.energy-s.watts*dt/3600)
 if(s.energy<batteryWh(v)*.1)s.landing=true
 if(s.landing&&s.alt<.035){s.alt=0;s.vy=0;s.done=true;s.mode='已落地';s.throttle=0}
 if(prev!==s.mode)log(s.mode)
 s.msg='目标高度 '+s.goal.toFixed(2)+' m · 推力占比 '+Math.round(s.throttle*100)+'% · '+Math.round(s.mass)+' g'+(curve?' · '+(sample?'台架插值 ':'区间外估算 ')+s.watts.toFixed(1)+' W':'')
}
export function makeBench(){
 const group=new T.Group()
 const grid=new T.GridHelper(8,160,0x83a1b2,0x9cb5c0)
 grid.material.transparent=true;grid.material.opacity=.55;group.add(grid)
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=256
 const ctx=canvas.getContext('2d'),falloff=ctx.createRadialGradient(128,128,0,128,128,128)
 falloff.addColorStop(0,'#13253980');falloff.addColorStop(.63,'#13253930');falloff.addColorStop(1,'#13253900')
 ctx.fillStyle=falloff;ctx.fillRect(0,0,256,256)
 const shade=new T.Mesh(new T.PlaneGeometry(.37,.44),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}))
 shade.rotation.x=-Math.PI/2;shade.position.y=.001;group.add(shade);group.visible=false
 return group
}
export function saveGLB(group,save,name){
 const exp=new GLTFExporter()
 exp.parse(group,data=>save(name+'.glb',new Uint8Array(data)),err=>alert(err.message),{binary:true,onlyVisible:true})
}

