import * as T from 'three'
import {box} from './course.js'

// [world X, world Z, height above the course], in metres.
export const defaultGates=[
 [0,-1.55,1.1],[1.95,-2.02,1.45],[2.8,-.1,1.15],[1.65,1.82,1.6],
 [-.65,2,1.2],[-2.58,.9,1.5],[-2.75,-1.35,1.1]
]

const ink=0x172b40,waiting=0x4295f7,active=0xff9719,passed=0x13c7a5,missed=0xff435e
const clip=(v,limit)=>Math.max(-limit,Math.min(limit,v))
const along=(p,g)=>(p.x-g.x)*g.nx+(p.z-g.z)*g.nz
const across=(p,g)=>-(p.x-g.x)*g.nz+(p.z-g.z)*g.nx

// Paint each sign once. Tinting its material also updates replay frames.
function panel(parent,w,h,y,z,rotation,draw){
 if(typeof document==='undefined')return null
 const canvas=document.createElement('canvas')
 canvas.width=512;canvas.height=Math.round(512*h/w)
 const c=canvas.getContext('2d')
 c.scale(512/w,canvas.height/h)
 c.translate(w/2,h/2);c.textAlign='center';c.textBaseline='middle'
 draw(c)
 const map=new T.CanvasTexture(canvas)
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,alphaTest:.45}))
 mesh.position.set(0,y,z);mesh.rotation.copy(rotation)
 parent.add(mesh)
 return mesh
}

// Artwork coordinates are in metres. Use integer CSS pixels for font metrics.
function label(c,text,mm,y){
 c.save();c.scale(.001,.001)
 c.font='900 '+mm+'px Arial'
 c.fillText(text,0,y*1000);c.restore()
}

function launchPad(group){
 panel(group,1,1,.001,0,new T.Euler(-Math.PI/2,0,0),c=>{
  c.fillStyle='#192e43';c.beginPath();c.arc(0,0,.45,0,Math.PI*2);c.fill()
  c.lineWidth=.016;c.strokeStyle='#5fe9d7'
  c.beginPath();c.arc(0,0,.403,0,Math.PI*2);c.stroke()
  c.fillStyle='#effaff';label(c,'H',420,.018)
  c.beginPath();c.moveTo(0,-.37);c.lineTo(-.084,-.27);c.lineTo(.084,-.27);c.fill()
 })
}

function gateModel(group,obstacles,g,index,size){
 const node=new T.Group(),half=size/2,lights=[]
 const id=String(index+1).padStart(2,'0')
 node.name='飞行门 '+id
 node.position.set(g.x,g.h,g.z);node.rotation.y=-g.heading
 group.add(node)
 function beam(label,...args){
  const m=box(node,...args,ink)
  m.name=node.name+' · '+label
  obstacles.push(m)
 }
 for(const side of [-1,1]){
  const x=side*(half+.045)
  beam(side<0?'左支脚':'右支脚',x,-(g.h+half)/2,0,.043,g.h-half,.054)
  beam(side<0?'左柱':'右柱',x,0,0,.09,size,.1)
  box(node,x,-g.h+.015,0,.145,.03,.34,ink)
  lights.push(box(node,x,0,0,.049,size-.074,.104,waiting,false))
  for(const y of [-half+.08,half-.08])box(node,x,y,0,.094,.034,.107,0xf4fcff,false)
 }
 beam('底梁',0,-half-.045,0,size+.18,.09,.1)
 beam('顶梁',0,half+.075,0,size+.18,.15,.1)
 lights.push(box(node,0,-half-.045,0,size+.11,.04,.104,waiting,false))
 for(const side of [-1,1]){
  lights.push(panel(node,size+.14,.12,half+.075,side*.051,new T.Euler(0,side<0?Math.PI:0,0),c=>{
   c.fillStyle='white';c.fillRect(-half-.07,-.06,size+.14,.12)
   c.fillStyle='#102237';label(c,id,124,.006)
   for(const d of [-1,1]){
    c.save();c.scale(d,1)
    for(let i=0;i<3;i++){
     const x=half-.07*i
     c.beginPath();c.moveTo(x,-.042);c.lineTo(x-.045,0);c.lineTo(x,.042)
     c.lineWidth=.023;c.strokeStyle='#102237';c.stroke()
    }
    c.restore()
   }
  }))
 }
 lights.push(panel(node,.52,.7,.002-g.h,.42,new T.Euler(-Math.PI/2,0,0),c=>{
  c.fillStyle='#162d42';c.beginPath();c.moveTo(0,-.32);c.lineTo(.215,-.13)
  c.lineTo(.215,.236);c.lineTo(-.215,.236);c.lineTo(-.215,-.13);c.fill()
  c.fillStyle='white';label(c,id,240,.066)
  c.beginPath();c.moveTo(-.154,-.10);c.lineTo(0,-.24);c.lineTo(.154,-.10)
  c.lineWidth=.046;c.strokeStyle='white';c.stroke()
 }))
 return color=>{for(const m of lights)m?.material.color.setHex(color)}
}

// Hold the incoming line until the entire aircraft has cleared the frame.
function guidance(s,g,exiting,final,previous){
 const d=along(s,g),cross=across(s,g)
 if(final&&d>.46&&Math.hypot(s.vx,s.vz)<.25)return {forward:0,left:0,up:0,yaw:0,land:true}
 const aligned=Math.abs(cross)<.1&&Math.abs(g.h-s.alt)<.13
 const target=final ? .56 : exiting ? .82 : aligned ? .46 : -.57
 const speed=clip((target-d)*1.45,1.1),side=clip(-2*cross,1)
 let vx=g.nx*speed-g.nz*side,vz=g.nz*speed+g.nx*side
 // During a tight turn do not drift back into the post just crossed.
 if(previous&&Math.abs(across(s,previous))<previous.clearance&&along(s,previous)<.75){
  const correction=Math.max(0,2*(.47-along(s,previous))-(vx*previous.nx+vz*previous.nz))
  vx+=correction*previous.nx;vz+=correction*previous.nz
 }
 const scale=1/Math.max(1,Math.hypot(vx,vz)/1.1)
 const sa=Math.sin(s.a),ca=Math.cos(s.a),turn=g.heading-s.a
 return {
  forward:(sa*vx-ca*vz)*scale,left:-(ca*vx+sa*vz)*scale,
  yaw:-clip(2.6*Math.atan2(Math.sin(turn),Math.cos(turn)),1.6),
  up:clip((g.h-s.goal)*3,1)
 }
}

export function makeAirRace(track,gates=defaultGates,size=1.2){
 const group=new T.Group(),obstacles=[]
 group.name='X4 穿门赛';group.position.y=track.base
 launchPad(group)
 const course=gates.map(([x,z,h],i)=>{
  const [px,pz]=gates[i-1]??[0,0],dx=x-px,dz=z-pz
  const len=Math.hypot(dx,dz)
  if(!len)throw new Error('飞行门不能与前一门或起飞点水平重合')
  const g={x,z,h,clearance:size/2+.42,nx:dx/len,nz:dz/len,heading:Math.atan2(dx,-dz)}
  g.tint=gateModel(group,obstacles,g,i,size)
  return g
 })
 group.updateMatrixWorld(true)
 let next=0,exit=null
 const prev={x:0,z:0,alt:0}
 function setProgress(index){
  next=index
  course.forEach((g,i)=>g.tint(i<next?passed:i===next?active:waiting))
 }
 setProgress(0)
 function step(s){
  const g=course[next]
  if(!g)return null
  const d0=along(prev,g),d1=along(s,g)
  let event=null
  if(d0<0&&d1>=0){
   const f=-d0/(d1-d0)
   const cross=across(prev,g)*(1-f)+across(s,g)*f
   const height=prev.alt+(s.alt-prev.alt)*f
   const ok=Math.abs(cross)<size/2&&Math.abs(height-g.h)<size/2
   event={index:next,passed:ok}
   if(ok){exit=g;setProgress(next+1)}
   else g.tint(missed)
  }else if(d0>=0&&d1<0)g.tint(active)
  prev.x=s.x;prev.z=s.z;prev.alt=s.alt
  return event
 }
 function command(s){
  if(!course.length)return {forward:0,left:0,up:0,yaw:0}
  if(next>=course.length)return guidance(s,course.at(-1),true,true)
  if(exit&&along(s,exit)>=.4)exit=null
  return guidance(s,exit??course[next],!!exit,false,exit?null:course[next-1])
 }
 return {group,obstacles,get next(){return next},step,command,setProgress}
}
