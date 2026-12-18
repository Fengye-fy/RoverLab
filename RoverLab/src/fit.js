import R from '@dimforge/rapier3d-compat'
import {Vector3,Quaternion} from 'three'
const up=new Vector3(0,1,0), axis=new Vector3(1,0,0)
const yaw=a=>new Quaternion().setFromAxisAngle(up,a*Math.PI/180)
const point=p=>new Vector3(...p.position)
const mm=x=>x.toFixed(2)+' mm'
export const dimensions={
 motor:{shaft:5,shaftLength:30,holePitch:20},
 wheel:{bore:5.1},chassis:{holePitch:20},frame:{holePitch:16},prop:{holePitch:16}
}
export function solids(p){
 const {width:w,height:h,depth:d,diameter}=p.params
 const pos=point(p).multiplyScalar(.001)
 const part=(shape,rot,radius)=>({shape,rot,pos,radius:radius*.001})
 const rot=yaw(p.rotation)
 if(p.family==='wheel')return [part(new R.Cylinder(w*.0005,diameter*.0005),
  rot.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),Math.PI/2)),Math.hypot(w,diameter)/2)]
 if(p.family==='prop')return [part(new R.Cylinder(h*.0005,Math.hypot(w,d)*.0005),rot,Math.hypot(w,h,d)/2)]
 return (p.family==='frame'?[-45,45]:[0]).map(a=>part(
  new R.Cuboid(w*.0005,h*.0005,d*.0005),yaw(p.rotation+a),Math.hypot(w,h,d)/2))
}
function penetration(a,b){
 let depth=0
 for(const x of a)for(const y of b){
  if(x.pos.distanceToSquared(y.pos)>(x.radius+y.radius)**2)continue
  const hit=x.shape.contactShape(x.pos,x.rot,y.shape,y.pos,y.rot,0)
  if(hit)depth=Math.max(depth,-1000*hit.distance)
 }
 return depth
}
function sockets(p,family){
 const rot=yaw(p.rotation),base=point(p)
 if(p.family==='motor'&&family==='wheel'){
  const dir=axis.clone().applyQuaternion(rot).multiplyScalar(base.x<0?-1:1)
  return [{dir,center:base.addScaledVector(dir,p.params.width/2)}]
 }
 if(p.family==='frame'&&family==='prop'||p.family==='chassis'&&family==='motor')
  return p.mounts.map(a=>({center:new Vector3(...a).applyQuaternion(rot).add(base)}))
 return []
}
const value=(p,k)=>p.params[k]??dimensions[p.family][k]
export function snapPoints(host,p){
 const exact=sockets(host,p.family)
 if(exact.length)return exact.map(({dir,center})=>{
  if(dir)center.addScaledVector(dir,p.params.width/2+.5)
  return center.toArray()
 })
 if(['chassis','frame','motor'].includes(host.family))return []
 return host.mounts.map(a=>{
  const offset=new Vector3(...a).applyQuaternion(yaw(host.rotation))
  offset.y+=p.params.height/2
  return point(host).add(offset).toArray()
 })
}
function checkSocket(p,host,{dir,center}){
 const delta=point(p).sub(center)
 const angle=Math.acos(Math.min(1,Math.abs(Math.cos((p.rotation-host.rotation)*Math.PI/180))))*180/Math.PI
 const issues=[]
 if(angle>.5)issues.push('轴向偏差 '+angle.toFixed(1)+'°，旋转至与安装座平行')
 if(dir){
  const gap=delta.dot(dir)-p.params.width/2
  const runout=delta.cross(dir).length()
  const clearance=value(p,'bore')-value(host,'shaft')
  if(clearance<0||clearance>.3)issues.push('孔轴直径差 '+mm(clearance)+'，请调至 0–0.30 mm')
  if(runout>Math.max(0,clearance/2)+.001)issues.push('轮轴偏心 '+mm(runout)+'，请对齐轴心')
  if(gap<-.01||gap>value(host,'shaftLength')-Math.min(3,p.params.width))issues.push('轴向间隙 '+mm(gap)+'，请检查轴长与插入深度')
 }else{
  if(delta.length()>.2)issues.push('安装中心偏移 '+mm(delta.length())+'，请对齐挂点')
  const pitch=Math.abs(value(p,'holePitch')-value(host,'holePitch'))
  if(pitch>.2)issues.push('孔距差 '+mm(pitch)+'，请匹配安装孔距')
 }
 return issues
}
export function inspectFit(parts,platform){
 const errors=[],bad=new Set(),geometry=parts.map(solids),occupied=new Map()
 function report(i,j,msg){
  bad.add(i);if(j>=0)bad.add(j)
  errors.push('#'+(i+1)+(j>=0?' ↔ #'+(j+1):' ↔ 平台')+' · '+msg)
 }
 for(const [i,p] of parts.entries()){
  for(let j=0;j<i;j++){
   const depth=penetration(geometry[i],geometry[j])
   if(depth>.05)report(i,j,'干涉 '+mm(depth))
  }
  const hosts=parts.map((h,j)=>({h,j}))
  if(platform&&!parts.some(h=>h.family===platform.family))hosts.push({h:platform,j:-1})
  let nearest
  for(const {h,j} of hosts)for(const [k,socket] of sockets(h,p.family).entries()){
   const d=point(p).distanceTo(socket.center)
   if(!nearest||d<nearest.d)nearest={d,h,j,socket,key:j+'/'+k}
  }
  if(!nearest)continue
  const {h,j,socket,key}=nearest
  if(occupied.has(key))report(i,occupied.get(key),'共用同一安装位，请更换挂点')
  occupied.set(key,i)
  for(const msg of checkSocket(p,h,socket))report(i,j,msg)
 }
 return {errors,bad}
}
