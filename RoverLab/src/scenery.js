import * as T from 'three'
// Display palette for the 3D world, read from the CSS tokens in style.css.
// The simulated camera keeps the calibrated daylight look (sensor(true)), so the
// image used by recognition and sent to external controllers is unchanged.
export const tone=name=>getComputedStyle(document.documentElement).getPropertyValue('--'+name).trim()
const color=name=>new T.Color(tone(name))
// Daylight colours used in course.js / assembly.js → display token.
const SOLID=new Map([[0xb8c8cb,'scene-ground'],[0xfaffff,'scene-paint'],[0x354959,'scene-paint-dark'],
 [0x446678,'scene-box'],[0x628699,'scene-box-rib'],[0x80a3ac,'scene-box-top'],
 [0x344d64,'scene-curb'],[0x35465a,'scene-curb'],[0xe3eeef,'scene-curb-lite'],[0x374c5e,'scene-pole'],[0xdde8ed,'scene-lamp'],
 [0x38495b,'scene-pole'],[0xe4e7ec,'scene-arm'],[0x344c64,'scene-arm-stripe'],[0x263744,'scene-pole'],[0x192936,'scene-board']])
const VERTEX=new Map([[0xeaf1f0,'scene-road'],[0x138986,'scene-edge'],[0xfaffff,'scene-edge-alt'],[0x81999d,'scene-lane'],[0x202e39,'scene-center'],
 [0x99aeb6,'scene-grid'],[0xa9bcc0,'scene-grid'],[0x83a1b2,'scene-grid'],[0x9cb5c0,'scene-grid']])
const DAY={background:new T.Color(0xc4d4de),sun:[0xfff3df,2.1],sky:[0xffffff,0xc1d2dc,1.9]}

export function scenery(scene){
 const sun=new T.DirectionalLight(DAY.sun[0],DAY.sun[1]),sky=new T.HemisphereLight(...DAY.sky)
 sun.position.set(-3,6,2);scene.add(sun,sky)
 const canvas=document.createElement('canvas');canvas.width=2;canvas.height=256
 const c=canvas.getContext('2d'),g=c.createLinearGradient(0,0,0,256)
 g.addColorStop(0,tone('scene-sky-hi'));g.addColorStop(.58,tone('scene-sky-lo'));g.addColorStop(1,tone('scene-sky-lo'))
 c.fillStyle=g;c.fillRect(0,0,2,256)
 const backdrop=new T.CanvasTexture(canvas);backdrop.colorSpace=T.SRGBColorSpace
 const fog=new T.Fog(color('scene-fog'),6,26)
 const night={sun:color('scene-sun'),sky:color('scene-sky-light'),ground:color('scene-ground-light')}
 const halo=haloMesh();scene.add(halo)
 const layers=new Map(),cache=new Map(),c3=new T.Color()
 let mode='night'
 function adopt(key,root,edges=false){
  const list=[],extras=[]
  root.traverse(m=>{
   const mat=m.material
   if(!mat||Array.isArray(mat))return
   const attr=m.geometry?.attributes.color
   if(mat.vertexColors&&attr){
    const alt=attr.clone();let hit=false
    for(let i=0;i<alt.count;i++){
     const k=alt.getX(i)+','+alt.getY(i)+','+alt.getZ(i)
     let n=cache.get(k)
     if(n===undefined){const role=VERTEX.get(c3.setRGB(alt.getX(i),alt.getY(i),alt.getZ(i)).getHex());n=role?color(role):null;cache.set(k,n)}
     if(n){alt.setXYZ(i,n.r,n.g,n.b);hit=true}
    }
    if(hit)list.push({geo:m.geometry,day:attr,night:alt})
   }else if(mat.color&&SOLID.has(mat.color.getHex())){
    list.push({mat,day:mat.color.clone(),night:color(SOLID.get(mat.color.getHex()))})
    if(edges&&m.name==='集装箱')extras.push(m)
   }
  })
  // Night-only rim lines that outline the containers.
  const rims=extras.map(m=>{
   const line=new T.LineSegments(new T.EdgesGeometry(m.geometry),new T.LineBasicMaterial({color:color('scene-box-edge'),transparent:true,opacity:.55}))
   line.position.copy(m.position);line.rotation.copy(m.rotation);m.parent.add(line);return line
  })
  layers.set(key,{list,rims});paint(list,rims,mode)
 }
 function paint(list,rims,m){
  for(const e of list){
   if(e.mat)e.mat.color.copy(m==='day'?e.day:e.night)
   else e.geo.setAttribute('color',m==='day'?e.day:e.night)
  }
  for(const r of rims)r.visible=m==='night'
 }
 function set(m){
  mode=m
  for(const {list,rims} of layers.values())paint(list,rims,m)
  const day=m==='day'
  scene.background=day?DAY.background:backdrop;scene.fog=day?null:fog;halo.visible=!day
  sun.color.set(day?DAY.sun[0]:night.sun);sun.intensity=day?DAY.sun[1]:1.35
  sky.color.set(day?DAY.sky[0]:night.sky);sky.groundColor.set(day?DAY.sky[1]:night.ground);sky.intensity=day?DAY.sky[2]:1.05
 }
 set('night')
 return {
  track:group=>adopt('track',group,true),
  bench:group=>adopt('bench',group),
  sensor:on=>set(on?'day':'night'),
  frame(view,car,base){
   scene.fog=view==='top'?null:fog
   halo.visible=view!=='eye'
   halo.position.set(car.position.x,base+.006,car.position.z)
  }
 }
}
function haloMesh(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128
 const c=canvas.getContext('2d'),g=c.createRadialGradient(64,64,0,64,64,64)
 g.addColorStop(0,'rgba(255,255,255,.5)');g.addColorStop(.55,'rgba(255,255,255,.18)');g.addColorStop(1,'rgba(255,255,255,0)')
 c.fillStyle=g;c.fillRect(0,0,128,128)
 const m=new T.Mesh(new T.PlaneGeometry(.5,.5),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),color:color('scene-halo'),transparent:true,depthWrite:false,fog:false}))
 m.rotation.x=-Math.PI/2;m.renderOrder=2
 return m
}
