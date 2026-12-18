import {checkData,checkBench} from './performance.js'
export const kinds={camera:'摄像头',range:'测距',drive:'驱动',line:'循迹',rotor:'旋翼',fc:'飞控',power:'电源'}
export const kindFor=role=>/^m[1234]$/.test(role)?'rotor':role==='left'||role==='right'?'drive':role
export const specs={camera:{fov:['垂直视场','°',20,135]},range:{maxM:['量程',' m',.1,50],cone:['视场','°',1,120]},drive:{rpm:['轮端上限',' rpm',1,2000],tauMs:['响应',' ms',10,2000]},line:{pitch:['间距',' mm',3,100]}}
Object.assign(specs,{rotor:{thrust:['最大推力',' N',.1,30],spin:['旋向','',-1,1]},fc:{tilt:['姿态上限','°',5,40],yaw:['偏航上限','°/s',10,200]},power:{wh:['能量',' Wh',1,500]}})
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o)
const str=(x,n)=>typeof x==='string'&&x.trim()&&[...x].length<=n
export function check(p,summary=false){
 if(!plain(p)||!str(p.id,48)||!/^[a-z0-9][a-z0-9-]{0,47}$/.test(p.id)||!str(p.version,14)||!/^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/.test(p.version)||!str(p.name,p.kind==='performance'?140:72)||typeof p.kind!=='string'||(p.kind!=='performance'&&!Object.hasOwn(specs,p.kind)))throw Error('硬件条目格式错误')
 if(p.kind==='performance')return checkData(p,summary)
 if(summary){
  if(!str(p.sha256,64)||!/^[0-9a-f]{64}$/.test(p.sha256)||Object.keys(p).length!==5)throw Error('目录缺少有效的 SHA-256')
 }else{
  const fields=specs[p.kind]
  if(Object.hasOwn(p,'kit')){
    const k=p.kit
    if(!plain(k)||Object.keys(k).length!==6||!str(k.file,40)||!/^[a-z0-9_-]{1,32}\.(py|c)$/.test(k.file)||!str(k.code,24000)||!str(k.platform,160)||!Number.isFinite(k.grams)||k.grams<1||k.grams>2000)throw Error('驱动清单无效')
    if(!Array.isArray(k.shapes)||!k.shapes.length||k.shapes.length>96||!k.shapes.every(a=>Array.isArray(a)&&a.length===8&&['box','x','y','z','wheel','blade'].includes(a[0])&&a.slice(1,7).every(x=>Number.isFinite(x)&&Math.abs(x)<=1000)&&a.slice(4,7).every(n=>n>0)&&Number.isInteger(a[7])&&a[7]>=0&&a[7]<=16777215))throw Error('组件网格参数错误')
    if(!Array.isArray(k.pins)||!k.pins.length||k.pins.length>40||!k.pins.every(a=>Array.isArray(a)&&a.length===2&&a.every(t=>str(t,160))))throw Error('引脚表无效')
   }
   if(p.kind==='rotor'&&![1,-1].includes(p.params?.spin))throw Error('旋向错误')
   if(Object.keys(p).length!==(p.kit?8:7)||!str(p.bus,48)||!str(p.note,240)||!plain(p.params)||Object.keys(p.params).length!==Object.keys(fields).length)throw Error('参数包字段不完整')
  for(const [key,[name,,min,max]] of Object.entries(fields)){
   const val=p.params[key]
   if(!Number.isFinite(val)||val<min||val>max)throw Error(name+' 超出允许范围')
  }
 }
 return p
}
export function checkVehicle(v){
 checkBench(v)
 if(v.install!==undefined){
  if(!plain(v.install))throw Error('安装表错误')
  for(const [r,pos] of Object.entries(v.install))if(!v.hardware?.[r]?.kit||!Array.isArray(pos)||pos.length!==3||!pos.every(n=>Number.isFinite(n)&&Math.abs(n)<=3000))throw Error('挂点无效')
 }
 if(v.hardware===undefined)return
 if(!plain(v.hardware))throw Error('工程硬件数据无效')
 for(const [role,p] of Object.entries(v.hardware)){
  if(!['left','right','camera','range','line','m1','m2','m3','m4','fc','power'].includes(role)||!Object.values(v.bindings).includes(role)||kindFor(role)!==check(p).kind)throw Error('硬件与挂点不匹配')
 }
}
export function prune(v){
 if(v.bench){
   if(!v.hardware?.power||!v.install?.power||!Object.values(v.bindings).includes('power'))delete v.bench.battery
   if(['m1','m2','m3','m4'].some(k=>!v.hardware?.[k]||!v.install?.[k]||!Object.values(v.bindings).includes(k)))delete v.bench.motor
 }
 for(const key of Object.keys(v.hardware||{}))if(!Object.values(v.bindings).includes(key))delete v.hardware[key]
 for(const r of Object.keys(v.install||{}))if(!v.hardware?.[r]?.kit)delete v.install[r]
}
export function describe(p){
 return Object.entries(specs[p.kind]).map(([key,[title,unit]])=>title+' '+p.params[key]+unit).join(' · ')
}
export function endpoint(value){
 let url
 try{url=new URL(value.trim())}catch{throw Error('请填写硬件库的 HTTPS 目录地址')}
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
 if((url.protocol!=='https:'&&!(local&&url.protocol==='http:'))||url.username||url.password||url.search||url.hash)throw Error('仅支持无账号、密钥和查询参数的 HTTPS 地址或本机 HTTP 地址')
 url.pathname=url.pathname.replace(/index\.json$/,'').replace(/\/?$/,'/')
 return url.href
}
async function readJSON(url,limit){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000)
 try{
  const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal,redirect:'error',cache:'no-store'})
  if(!res.ok)throw Error('硬件库返回 HTTP '+res.status)
  const reader=res.body.getReader(),buffer=new Uint8Array(limit)
  let n=0
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   if(value.length+n>limit){await reader.cancel();throw Error('文件过大，已停止下载')}
   buffer.set(value,n);n+=value.length
  }
  const bytes=buffer.subarray(0,n)
  return {bytes,data:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
 }catch(e){
  if(ctl.signal.aborted)throw Error('连接超时，可继续使用本地库')
  if(e instanceof TypeError)throw Error('无法连接，请检查地址、网络和跨域读取权限')
  if(e instanceof SyntaxError)throw Error('响应不是有效的 JSON 数据')
  throw e
 }finally{clearTimeout(timer)}
}
export async function indexAt(base){
 const {data}=await readJSON(base+'index.json',512*1024)
 if(data?.schema!==1||!Array.isArray(data.items)||data.items.length>1000)throw Error('目录格式不兼容')
 if(data.kits!==undefined){
   if(!Array.isArray(data.kits)||data.kits.length+data.items.length>1000)throw Error('组件目录错误')
   data.items=[...data.kits,...data.items]
 }
 if(data.performance!==undefined){
   if(!Array.isArray(data.performance)||data.performance.length+data.items.length>3000||data.performance.some(p=>p?.kind!=='performance'))throw Error('性能目录错误')
   data.items.push(...data.performance)
 }
 const keys=new Set()
 for(const item of data.items){
   check(item,true)
   const key=item.id+'@'+item.version
   if(keys.has(key))throw Error('目录包含重复版本')
   keys.add(key)
 }
 return data.items
}
export async function fetchPart(base,p){
 check(p,true)
 const {data,bytes}=await readJSON(base+'items/'+p.id+'/'+p.version+'.json',p.kind==='performance'?1572864:98304)
 if(!globalThis.crypto?.subtle)throw Error('当前环境不支持校验，请使用本地单文件或 HTTPS')
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 if(digest!==p.sha256)throw Error('SHA-256 不匹配，已拒绝此下载')
 check(data)
 if(p.kind==='performance'&&(data.category!==p.category||data.curves?.length!==p.series))throw Error('性能数据与目录不一致')
 if(['id','version','kind','name'].some(k=>data[k]!==p[k]))throw Error('下载内容与目录不一致')
 return data
}
