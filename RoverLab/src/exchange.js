import {zipSync,unzipSync,strToU8,strFromU8} from 'three/examples/jsm/libs/fflate.module.js'
import {encode} from './assets.js'
import {rules} from './session.js'
export function pack(kind,meta,files={}){
 const data={'manifest.json':{kind,version:1,...meta},...files}
 return zipSync(Object.fromEntries(Object.entries(data).map(([k,x])=>[k,x instanceof Uint8Array?x:strToU8(JSON.stringify(x,null,2))])))
}
export async function unpack(f){
 if(f.size>128*1024**2)throw Error('文件超过 128 MB')
 if(/\.json$/i.test(f.name))return {meta:JSON.parse(await f.text())}
 let size=0
 const files=unzipSync(new Uint8Array(await f.arrayBuffer()),{filter:e=>{
  if((size+=e.originalSize)>192*1024**2)throw Error('解压后超过 192 MB')
  return true
 }})
 const read=k=>JSON.parse(strFromU8(files[k]||new Uint8Array()))
 const meta=read('manifest.json')
 return {meta,read,model:files['model.glb']}
}
const mm=a=>a.map(n=>n/1000)
export function inspect(m,model){
 const errors=[],air=m?.finish==='gates'
 function test(path,ok,expected,actual=m?.[path]){
  if(!ok)errors.push({field:path.split('/').pop(),location:'/'+path,expected,actual:actual??null})
 }
 const id=x=>typeof x==='string'&&/^[a-zA-Z][\w-]{0,63}$/.test(x)
 const vec=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(Number.isFinite)
 for(const [k,x] of Object.entries({kind:'scene',manual:'1.0',version:1,unit:'mm',lineWidth:26,surface:'rigid'}))test(k,m?.[k]===x,x)
 if(!m)return {errors}
 test('id',id(m.id),'英文字母开头的 ID')
 test('name',typeof m.name==='string'&&m.name.trim()&&m.name.length<=120,'1–120 字符')
 const extent=vec(m.extent,2)&&m.extent.every(n=>n>0&&n<=250000)
 test('extent',extent,'[宽,深] 1–250000 mm')
 const list=(k,min,max,fn)=>{
  const a=m[k],ok=Array.isArray(a)&&a.length>=min&&a.length<=max
  test(k,ok,min+'–'+max+' 项数组')
  if(ok)a.forEach((x,i)=>fn(x,k+'/'+i,i))
 }
 list('points',air?0:2,air?0:800,(p,k,i)=>test(k,vec(p,2)&&extent&&p.every((n,j)=>Math.abs(n)<=m.extent[j]/2)&&(!i||String(p)!==String(m.points[i-1])),'场内非重复 [x,z]',p))
 test('start',vec(m.start,3)&&Math.abs(m.start[2])<=360&&m.start.slice(0,2).every((n,i)=>n===(air?0:m.points?.[0]?.[i]))&&(!air||!m.start[2]),'首点 [x,z,航向°] 或飞行 [0,0,0]')
 list('signs',0,air?0:120,(p,k)=>test(k,Array.isArray(p)&&p.length===2&&Number.isInteger(p[0])&&m.points?.[p[0]]&&['red','yellow','green','gate'].includes(p[1]),'[点号,标志类型]',p))
 const ids=new Set()
 list('obstacles',0,500,(p,k)=>{
  test(k+'/id',id(p?.id)&&!ids.has(p.id),'唯一 ID',p?.id);ids.add(p?.id)
  for(const key of ['size','center'])test(k+'/'+key,vec(p?.[key],3)&&p[key].every(n=>Math.abs(n)<=250000&&(key==='center'||n>0)),'XYZ 三元组，尺寸为正',p?.[key])
 })
 test('checks',Number.isInteger(m.checks)&&m.checks>=1&&(air?m.checks===m.gates?.length:m.checks<=20),'1–20 或门数')
 test('finish',air||m.finish==='ordered','ordered | gates')
 test('limit',Number.isInteger(m.limit)&&m.limit>=10&&m.limit<=1800,'10–1800 整秒')
 test('collision',['fail','pause','off','penalty'].includes(m.collision),'fail | pause | penalty | off')
 if(air){
  test('gateSize',Number.isFinite(m.gateSize)&&m.gateSize>=700&&m.gateSize<=2000,'700–2000 mm')
  list('gates',1,32,(p,k)=>test(k,vec(p,3),'[x,z,高]',p))
 }
 if(errors.length)return {errors}
 let config
 try{config=rules({limit:m.limit,collision:m.collision,gated:air,...air&&{size:m.gateSize/1000,gates:m.gates.map(mm)}})}
 catch(e){test('gates',false,e.message);return {errors}}
 const track={kind:'track',name:m.name,points:m.points.map(mm),extent:mm(m.extent),signs:m.signs,scene:m}
 if(model)track.asset={ext:'glb',axis:'Y',unit:1,yaw:0,data:encode(model)}
 return {errors,track,config}
}
