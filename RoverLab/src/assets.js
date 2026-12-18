import {slots,frameMeshes} from './assembly.js'
import {checkVehicle} from './profiles.js'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {OBJLoader} from 'three/examples/jsm/loaders/OBJLoader.js'
import {STLLoader} from 'three/examples/jsm/loaders/STLLoader.js'
export const roles={body:'车身 / 未绑定',left:'左驱动轮',right:'右驱动轮',camera:'RGB 摄像头',range:'ToF 测距',line:'七路循迹阵列',...slots}
export const params={span:['轮距 mm',40,2500],radius:['轮半径 mm',5,500],slip:['转向效率',.2,1],gainL:['左驱动增益',0,2],gainR:['右驱动增益',0,2],ahead:['循迹前移 mm',-500,2000],pitch:['探头间隔 mm',3,100],tilt:['相机下俯 °',-60,85],height:['相机上移 mm',-500,2000],fov:['相机垂直视场 °',20,135],rangeY:['测距上移 mm',-500,2000]}
export const carNames=['LC4 Vision','LC4 四驱','LineCar V1','组装 · 四驱底盘','组装 · X4 四旋翼']
export function vehicle(k=0){
 const bindings={}
 if(k===2)Object.assign(bindings,{6:'left',7:'right',line:'line'})
 else if(k<3)stock[k].forEach((row,i)=>{if(row[3])bindings[i]=row[3]<0?'left':'right'})
 if(k===0)Object.assign(bindings,{94:'camera',96:'range'})
 if(k<3)bindings.line='line'
 return {kind:'vehicle',name:carNames[k],stock:k,bindings,hardware:{},install:{},span:k===2?121:170,radius:32.5,slip:k===2?1:.8,gainL:1,gainR:1,ahead:k===2?125:145,pitch:12.7,tilt:6,height:0,fov:60,rangeY:0}
}
const park=[[-3,2],[-1.9,2],[-.8,2],[.45,2],[1.7,2],[2.55,1.88],[3,1.3],[2.9,.7],[2.3,.35],[1.5,.32],[.9,.05],[.75,-.6],[1.25,-1.05],[2.42,-1.06],[2.92,-1.5],[2.65,-2.13],[1.45,-2.22],[.22,-2.22],[-1.05,-2.2],[-1.6,-1.76],[-1.62,-1.1],[-1.06,-.63],[-.52,-.22],[-.56,.47],[-1.14,.86],[-1.85,.64],[-2.35,.04],[-2.98,-.39],[-3.15,-1.23],[-3.13,-2.25]]
const loop=[[-2,1],[-1,1],[0,1],[1,1],[1.85,.7],[2,0],[1.7,-.8],[1,-1],[0,-.65],[-1,-1],[-1.75,-.7],[-2,0]]
export const courses=['港区综合试验场','连续 S 弯','空白场地']
export function course(k=0){
 return {kind:'track',name:courses[k],points:structuredClone([park,loop,[]][k]),signs:k?[]:[[1,'yellow'],[3,'green'],[5,'red'],[9,'gate'],[16,'yellow'],[18,'green'],[28,'red']],extent:[8.6,6.3],decor:k===0}
}
export const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
export const encode=bytes=>{let a='';for(let i=0;i<bytes.length;i+=32768)a+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(a)}
let kernel
const center=new T.Vector3()
export async function meshes(obj){
 const output=[]
 function add(geo,color,name){
  if(!geo.attributes.position?.count)return
  geo.computeBoundingBox()
  if(!Number.isFinite(geo.boundingBox.min.lengthSq()+geo.boundingBox.max.lengthSq()))throw Error('网格含非有限坐标')
  if(!geo.attributes.normal)geo.computeVertexNormals()
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.67}))
  m.name=String(name||'零件').slice(0,64)+' #'+output.length
  output.push(m)
 }
 function indexed(p,idx,color,name){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(idx);add(g,color,name)
 }
 if(!obj.asset){
  if(obj.kind==='track')return []
  if(obj.stock>=3)frameMeshes(obj.stock===4,add)
  else stock[obj.stock].forEach(([p,idx,col,side],i)=>{
   const name=side?'驱动轮':obj.stock===0&&i===94?'前视镜头':obj.stock===0&&i===96?'测距探头':'部件'
   indexed(p,idx,col??(i===6||i===7?0x202d38:i<6?0xf9b23d:0x11695e),name)
  })
  output.forEach(m=>m.geometry.scale(.001,.001,.001))
 }else{
  const {ext,data,axis,unit,yaw}=obj.asset
  const buf=decode(data)
  if(['step','stp'].includes(ext)){
    kernel??=occtimportjs({wasmBinary:decode(wasm)})
    const file=(await kernel).ReadStepFile(buf,null)
    if(!file.success)throw Error('STEP 解码失败，请导出实体')
    for(const m of file.meshes)indexed(m.attributes.position.array,m.index.array,m.color?new T.Color(...m.color):0x809ba8,m.name)
  }else if(ext==='stl')add(new STLLoader().parse(buf.buffer),0x629eb1,'STL')
  else{
    let root
    if(ext==='obj')root=new OBJLoader().parse(new TextDecoder().decode(buf))
    else if(ext==='glb'||ext==='gltf'){
     const dv=new DataView(buf.buffer)
     const meta=JSON.parse(new TextDecoder().decode(ext==='gltf'?buf:buf.subarray(20,20+dv.getUint32(12,true))))
     if([...meta.images||[],...meta.buffers||[]].some(i=>i.uri&&!i.uri.startsWith('data:')))throw Error('请使用内嵌资源的 GLB')
     const manager=new T.LoadingManager()
     manager.setURLModifier(url=>{if(!/^(blob:|data:)/.test(url))throw Error('不加载外部资源');return url})
     root=(await new GLTFLoader(manager).parseAsync(buf.buffer,'')).scene
    }else throw Error('不支持的网格格式')
    root.updateMatrixWorld(true)
    root.traverse(m=>{if(m.isMesh)add(m.geometry.clone().applyMatrix4(m.matrixWorld),m.material?.color||0x89a9bb,m.name)})
  }
  if(!output.length||output.length>2500)throw Error('缺少网格或零件超过 2500 个')
  const box=new T.Box3()
  output.forEach(m=>{
    const g=m.geometry
    if(axis==='Z')g.rotateX(-Math.PI/2)
    g.rotateY(yaw*Math.PI/180);g.scale(unit,unit,unit);g.computeBoundingBox();box.union(g.boundingBox)
  })
  const size=box.getSize(new T.Vector3())
  if(Math.max(...size.toArray())>200||Math.max(...size.toArray())<.01)throw Error('尺寸不在 0.01–200 m，请检查导入单位')
  box.getCenter(center)
  for(const m of output)m.geometry.translate(-center.x,-box.min.y,-center.z)
  if(obj.kind==='track'&&!obj.extent)obj.extent=[size.x+.6,size.z+.6]
 }
 for(const m of output){
  m.geometry.computeBoundingBox()
  m.geometry.boundingBox.getCenter(m.position)
  m.geometry.translate(-m.position.x,-m.position.y,-m.position.z)
 }
 return output
}
export function validate(o,type){
 if(o?.kind!==type||typeof o.name!=='string'||o.name.length>120)throw Error('文件类型或名称无效')
 if(o.asset&&(!['gltf','glb','step','stp','obj','stl'].includes(o.asset.ext)||!['Y','Z'].includes(o.asset.axis)||![.001,.01,1].includes(o.asset.unit)||!Number.isFinite(o.asset.yaw)))throw Error('模型参数无效')
 if(type==='vehicle'){
  if(o.platform!==undefined&&(o.platform!=='x4'||!o.asset||o.stock!==undefined))throw Error('机架平台参数错误')
  if(!o.asset&&![0,1,2,3,4].includes(o.stock))throw Error('缺少车辆模型')
  for(const [k,[name,min,max]] of Object.entries(params))if(!Number.isFinite(o[k])||o[k]<min||o[k]>max)throw Error(name+' 超出范围')
  for(const [id,r] of Object.entries(o.bindings))if(!Object.hasOwn(roles,r)||!/^([0-9]+|left|right|line|camera|range|m[1-4]|fc|power)$/.test(id))throw Error('无效硬件绑定')
  checkVehicle(o)
 }else{
  if(o.surfaces&&Object.entries(o.surfaces).some(([i,t])=>!/^\d+$/.test(i)||!['floor','wall','visual'].includes(t)))throw Error('赛道零件用途无效')
  if(o.extent&&(!Array.isArray(o.extent)||o.extent.length!==2||!o.extent.every(n=>Number.isFinite(n)&&n>0&&n<=250)))throw Error('场地尺寸错误')
  if(!Array.isArray(o.points)||o.points.length>800||!o.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<150)))throw Error('路线数据无效')
  if(!Array.isArray(o.signs)||o.signs.length>120||!o.signs.every(([i,t])=>Number.isInteger(i)&&o.points[i]&&['gate','red','yellow','green'].includes(t)))throw Error('设施配置无效')
 }
 return o
}

