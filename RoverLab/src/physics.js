import {solids} from './fit.js'
import R from '@dimforge/rapier3d-compat'
import * as T from 'three'
import {vec} from './course.js'

// The compat build embeds its WASM bytes in the offline bundle.
let ready
export async function initPhysics(){
 await (ready??=R.init())
}

function bounds(m){
 const g=m.geometry
 if(!g.boundingBox)g.computeBoundingBox()
 return g.boundingBox
}

// Enclose the rotating subassembly over a full revolution. Measure the actual
// vertices so blade tilt, wheel scaling and mirrored installations all count.
function sweep(node,matrix,rotor){
 const pos=vec().setFromMatrixPosition(matrix),rot=new T.Quaternion()
 const p=vec(),axis=rotor?'y':'x'
 let r=0,lo=Infinity,hi=-Infinity
 for(const m of node.children){
   if(!m.isMesh)continue
   m.updateMatrix()
   const transform=matrix.clone().multiply(m.matrix),points=m.geometry.attributes.position
   for(let i=0;i<points.count;i++){
     p.fromBufferAttribute(points,i).applyMatrix4(transform).sub(pos)
     lo=Math.min(lo,p[axis]);hi=Math.max(hi,p[axis])
     r=Math.max(r,Math.hypot(rotor?p.x:p.y,p.z))
   }
 }
 if(!(hi>lo&&r>0))return null
 pos[axis]+=(lo+hi)/2
 if(!rotor)rot.setFromAxisAngle(vec(0,0,1),Math.PI/2)
 const h=(hi-lo)/2
 return {pos,rot,shape:new R.Cylinder(h,r),radius:Math.hypot(h,r)}
}

function vehicleParts(v,car){
 const parts=[]
 function visit(m,parent){
   if(m.userData.overlay)return
   if(m.userData.block){
    parts.push(...solids(v.instances.find(a=>a.id===m.userData.block)))
    return
   }
   m.updateMatrix()
   const matrix=parent.clone().multiply(m.matrix)
   const slot=m.parent?.userData.slot
   if(slot&&m===m.parent.children[0]&&m.isGroup){
     const part=sweep(m,matrix,/^m[1-4]$/.test(slot))
     if(part)parts.push(part)
     return
   }
   if(m.isMesh){
     const b=bounds(m),pos=b.getCenter(vec()).applyMatrix4(matrix),rot=new T.Quaternion(),scale=vec()
     matrix.decompose(vec(),rot,scale)
     const h=b.getSize(vec()).multiply(scale).multiplyScalar(.5)
     // The stock X4 arm angles are baked into the vertices. Their axis-aligned
     // boxes would fill the gaps between arms.
     const shape=v.stock===4&&m.name.startsWith('碳纤维臂')
       ?new R.ConvexPolyhedron(m.geometry.attributes.position.array)
       :new R.Cuboid(Math.max(.0001,Math.abs(h.x)),Math.max(.0001,Math.abs(h.y)),Math.max(.0001,Math.abs(h.z)))
     parts.push({pos,rot,shape,radius:h.length()+.0002})
   }
   for(const child of m.children)visit(child,matrix)
 }
 const identity=new T.Matrix4()
 for(const child of car.children)visit(child,identity)
 return parts
}

// Imported wall meshes can have openings or enclose a whole track. Keep their
// triangles, including GLB interleaved and non-indexed STL position data.
function wallMesh(m){
 const g=m.geometry,points=g.attributes.position,n=g.index?.count??points.count
 if(n<3||n%3)throw Error('障碍物缺少完整三角面：'+m.name)
 const xyz=new Float32Array(points.count*3),indices=new Uint32Array(n),p=vec()
 for(let i=0;i<points.count;i++)p.fromBufferAttribute(points,i).applyMatrix4(m.matrixWorld).toArray(xyz,3*i)
 for(let i=0;i<n;i++){
   const k=g.index?g.index.getX(i):i
   if(!Number.isInteger(k)||k<0||k>=points.count)throw Error('障碍物三角面索引无效：'+m.name)
   indices[i]=k
 }
 return R.ColliderDesc.trimesh(xyz,indices)
}

// L1 contact queries only. The controller owns motion, so there is no Rapier
// integration step, collision response or dependence on the last rendered pose.
export function collisionWorld(v,car,track,extra=[]){
 const parts=vehicleParts(v,car)
 const radius=parts.reduce((r,p)=>Math.max(r,p.pos.length()+p.radius),0)
 const world=new R.World(vec()),targets=[],arms=[]
 const gates=new Set(track.gates.map(g=>g.arm))
 const imported=new Set(track.obstacles.filter(m=>!gates.has(m)))
 let disposed=false
 try{
   for(const m of [...track.solids,...extra]){
     m.updateWorldMatrix(true,false)
     const box=bounds(m).clone().applyMatrix4(m.matrixWorld)
     const pos=box.getCenter(vec()),q=new T.Quaternion(),scale=vec()
     m.matrixWorld.decompose(vec(),q,scale)
     const h=bounds(m).getSize(vec()).multiply(scale).multiplyScalar(.5)
     const desc=imported.has(m)?wallMesh(m):R.ColliderDesc.cuboid(Math.abs(h.x),Math.abs(h.y),Math.abs(h.z))
       .setTranslation(pos.x,pos.y,pos.z).setRotation(q)
     const collider=world.createCollider(desc)
     targets.push({box,collider,name:m.name||'障碍物'})
     if(gates.has(m))arms.push({m,box,collider,pos,y:m.position.y})
   }
 }catch(e){world.free();throw e}
 const origin=vec(),pos=vec(),rot=new T.Quaternion(),q=new T.Quaternion(),euler=new T.Euler()
 function detect(s){
   if(disposed||!targets.length)return null
   for(const g of arms){
     if(g.y===g.m.position.y)continue
     g.y=g.m.position.y
     g.m.updateWorldMatrix(true,false)
     g.box.copy(bounds(g.m)).applyMatrix4(g.m.matrixWorld)
     g.collider.setTranslation(g.box.getCenter(g.pos))
   }
   origin.set(s.x,track.base+.005+(s.alt||0),s.z)
   rot.setFromEuler(euler.set(s.pitch||0,-s.a,s.roll||0,'YXZ'))
   for(const target of targets){
     if(target.box.distanceToPoint(origin)>radius)continue
     for(const p of parts){
       pos.copy(p.pos).applyQuaternion(rot).add(origin)
       if(target.box.distanceToPoint(pos)>p.radius)continue
       const hit=target.collider.contactShape(p.shape,pos,q.multiplyQuaternions(rot,p.rot),0)
       if(hit){
         const {x,y,z}=hit.point1
         return {name:target.name,x,y,z}
       }
     }
   }
   return null
 }
 function dispose(){
   if(!disposed)world.free()
   disposed=true
 }
 return {detect,dispose}
}
