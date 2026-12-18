import * as T from 'three'
export const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export function box(parent,x,y,z,w,h,d,color,lit=true){
 const geo=new T.BoxGeometry(w,h,d)
 const m=new T.Mesh(geo,new (lit?T.MeshStandardMaterial:T.MeshBasicMaterial)({color}))
 m.position.set(x,y,z);parent.add(m);return m
}
export function dispose(g){
 g.traverse(m=>{m.geometry?.dispose();m.material?.map?.dispose();m.material?.dispose()})
 g.removeFromParent();g.clear()
}
export function buildTrack(o,items){
 const group=new T.Group(),road=new T.Group(),gates=[],obstacles=[],solids=[],dots=[]
 // Keep the range sensor targets independent of physical contacts.
 function barrier(name,...args){
   const m=box(...args)
   m.name=name;solids.push(m);return m
 }
 group.add(road,...items)
 let base=0
 const bounds=new T.Box3()
 for(const [i,m] of items.entries()){
   if(o.scene)continue
   bounds.expandByObject(m)
   if((o.surfaces?.[i]??(/obstacle|wall|barrier|障碍/i.test(m.name)?'wall':'visual'))==='wall'){
     obstacles.push(m);solids.push(m)
   }
 }
 if(items.length&&!o.scene){
   const wide=items.filter(m=>!solids.includes(m)&&m.geometry.boundingBox.getSize(vec()).x>o.extent[0]*.5&&m.geometry.boundingBox.getSize(vec()).z>o.extent[1]*.5)
   const floor=items.find((_,i)=>o.surfaces?.[i]==='floor')
   base=floor?floor.position.y+floor.geometry.boundingBox.max.y:wide.length?Math.min(...wide.map(m=>m.position.y+m.geometry.boundingBox.max.y)):0
 }
 const [w,d]=o.extent
 box(group,0,-.04,0,w,.078,d,0xb8c8cb)
 const grid=new T.GridHelper(Math.max(w,d)+10,Math.ceil((Math.max(w,d)+10)*4),0x99aeb6,0xa9bcc0)
 grid.position.y=-.0009;group.add(grid)
 road.position.y=base
 if(o.decor){
  for(let j=0;j<16;j++){
   const x=-3.75+j*.5
   for(const z of [-2.85,2.85])barrier('路缘石',road,x,.042,z,.493,.084,.1,j%2?0x344d64:0xe3eeef)
  }
  for(const x of [-3.85,3.85]){
   barrier('路缘石',road,x,.045,0,.1,.09,5.65,0x35465a)
   for(let j=0;j<5;j++){
    const z=-2+j*.96
    barrier('路灯杆',road,x,.36,z,.042,.7,.042,0x374c5e)
    barrier('路灯',road,x,.72,z,.16,.05,.12,0xdde8ed)
   }
  }
  for(const [x,z] of [[-2.28,1.33],[-1.91,1.33],[1.45,1.15],[1.83,1.15],[-.24,-1.47],[.13,-1.47]]){
    barrier('集装箱',road,x,.15,z,.34,.3,.38,0x446678)
    for(let i=-3;i<=3;i++)box(road,x+i*.045,.152,z,.01,.29,.4,0x628699)
    barrier('集装箱顶',road,x,.31,z,.34,.022,.4,0x80a3ac)
  }
 }
 for(const b of o.scene?.obstacles||[])obstacles.push(barrier(b.id,road,...[...b.center,...b.size].map(n=>n/1000),0x446678))
 const points=o.points.map(([x,z])=>vec(x,0,z))
 if(points.length<2)return {group,base,path:[],gates,obstacles,solids,length:0,dots}
 const curve=new T.CatmullRomCurve3(points,false,'centripetal')
 curve.arcLengthDivisions=Math.max(500,points.length*30)
 const length=curve.getLength()
 if(length<.05||length>400)throw Error('请将路线长度控制在 0.05 至 400 m')
 const path=curve.getSpacedPoints(Math.ceil(length/.009))
 const frames=path.map((p,i)=>{
   const dir=path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(i-1,0)]).normalize()
   return {p,dir,right:vec(-dir.z,0,dir.x),yaw:Math.atan2(dir.x,-dir.z)}
 })
 function ribbon(a,b,height,c1,c2,period=.24){
  const xyz=[],rgb=[]
  const colors=[new T.Color(c1),new T.Color(c2??c1)]
  function at(j,t,color){
    const {p,right}=frames[j]
    xyz.push(p.x+t*right.x,height,p.z+t*right.z);rgb.push(color.r,color.g,color.b)
  }
  for(let i=0;i<path.length-1;i++){
    const k=Math.floor(i*length/(path.length-1)/period)%2
    if(k&&c2===null)continue
    const c=colors[k]
    at(i,a,c);at(i,b,c);at(i+1,b,c);at(i,a,c);at(i+1,b,c);at(i+1,a,c)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  road.add(new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})))
 }
 if(!items.length||o.scene){
  ribbon(-.32,.32,.001,0xeaf1f0)
  for(const s of [-1,1]){
    ribbon(s*.299,s*.32,.002,0x138986,0xfaffff)
    ribbon(s*.236,s*.245,.002,0x81999d,null,.105)
  }
 }
 ribbon(-.013,.013,.003,0x202e39)
 function mount(i){
   const node=new T.Group(),f=frames[i]
   node.position.copy(f.p);node.rotation.y=-f.yaw;road.add(node);return node
 }
 for(const j of [0,path.length-1]){
   const n=mount(j)
   for(let k=-5;k<=5;k++)for(let t=0;t<2;t++)box(n,k*.04,.004,t*.04,.04,.002,.04,(k+t)%2?0x354959:0xfaffff,false)
 }
 for(const [idx,type] of o.signs){
   const i=nearest(path,points[idx].x,points[idx].z).i
   const n=mount(i)
   if(type==='gate'){
     for(const x of [-.265,.265])barrier('道闸立柱',n,x,.13,0,.045,.26,.06,0x38495b)
     const arm=barrier('闸杆',n,0,.086,0,.51,.118,.04,0xe4e7ec)
     for(let k=-2;k<=2;k++)box(arm,k*.1,0,.021,.05,.115,.003,0x344c64)
     obstacles.push(arm);gates.push({arm,at:i,t:0})
   }else{
     const s=new T.Group();s.position.x=.258;n.add(s)
     // Aim the board at a point along the approach, including on tight bends.
     const approach=path[Math.max(0,i-77)].clone().sub(frames[i].p).applyAxisAngle(vec(0,1,0),frames[i].yaw)
     s.rotation.y=Math.atan2(approach.x-s.position.x,approach.z)
     barrier('识别牌支柱',s,0,.108,0,.023,.216,.023,0x263744)
     barrier('识别牌',s,0,.208,0,.164,.164,.025,0x192936)
     const color={red:0xff243c,green:0x13f678,yellow:0xffcb0a}[type]
     box(s,0,.208,.014,.134,.134,.005,color,false)
     if(type==='red')box(s,0,.208,.018,.087,.021,.003,0xffffff,false)
     else if(type==='green')box(s,0,.208,.018,.023,.083,.003,0xffffff,false)
     else for(const h of [-1,1])box(s,h*.023,.208,.018,.012,.077,.003,0x25282c,false)
   }
 }
 return {group,base,path,frames,gates,obstacles,solids,length,dots}
}
export function nearest(path,x,z,lo=0,hi=path.length){
 let d=Infinity,i=0
 for(let j=Math.max(0,lo);j<Math.min(path.length,hi);j++){
   const p=path[j],q=(p.x-x)**2+(p.z-z)**2
   if(q<d){i=j;d=q}
 }
 return {i,d:Math.sqrt(d)}
}
