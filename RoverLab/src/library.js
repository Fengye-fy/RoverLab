import {categories,performancePanel} from './performance.js'
import {firstKits,air} from './assembly.js'
import {kitInfo} from './workshop.js'
import defaults from '../catalog/parts.json'
import {check,describe,endpoint,fetchPart,indexAt,kinds,kindFor,specs} from './profiles.js'
import {roles} from './assets.js'
const $=id=>document.getElementById(id)
const key='roverlab.hw.cache.1:',urlKey='roverlab.hw.url.1'
const baked=[...firstKits,...defaults.slice(0,8)].map(p=>check(p))
const icons={
 performance:'M3 3v18h18 M5 16l5-7 4 3 6-8',
 rotor:'M12 12Q2 17 2 12T12 12Q22 7 22 12T12 12 M12 12Q7 2 12 2T12 12Q17 22 12 22T12 12',
 fc:'M5 5h14v14H5z M9 9h6v6H9z M2 8h3m-3 4h3m-3 4h3M19 8h3m-3 4h3m-3 4h3',
 power:'M2 6h17v12H2z M21 10v4 M6 12h5m-2.5-2.5v5 M14 12h2',
 camera:'M3 6h13v12H3z M16 10l5-3v10l-5-3 M7 10h4',
 line:'M2 8h20v8H2z M5 11v2m3-2v2m4-2v2m4-2v2m3-2v2',
 drive:'M4 6h12v12H4z M8 6v12 M16 10h5v4h-5 M2 10h2m-2 4h2',
 range:'M4 9v6 M8 8q4 4 0 8 M12 5q7 7 0 14 M16 2q10 10 0 20'
}
function el(tag,text,cls){
 const n=document.createElement(tag)
 if(text!==undefined)n.textContent=text
 if(cls)n.className=cls
 return n
}
function icon(kind){
 const wrap=el('div')
 wrap.innerHTML='<svg viewBox="0 0 24 24" class="deviceIcon" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[kind]+'"/></svg>'
 return wrap.firstChild
}
const cached=new Map()
try{
 $('catalogURL').value=localStorage.getItem(urlKey)||'https://fengyefy.cn/roverlab/hardware/v1/'
 for(const k of Object.keys(localStorage)){
  if(!k.startsWith(key))continue
  try{
   const entry=JSON.parse(localStorage.getItem(k))
   check(entry.data)
   if(entry.digest===k.slice(key.length)&&/^[0-9a-f]{64}$/.test(entry.digest))cached.set(entry.digest,entry)
  }catch{}
 }
}catch{}
function notify(text,warn=false){
 $('libNotice').textContent=text;$('libNotice').classList.toggle('warn',warn)
}
export function initLibrary(current,assign,save,applyBench){
 let assembly=false,performanceMode=false,limit=60
 let useSelected=false,cloud=false,base='',remote=[],filter='',active=null,busy=false
 const dlg=$('partsDialog')
 const keyOf=p=>p.sha256||p.id+'@'+p.version
 const local=()=>{
   const saved=Array.from(cached.values(),e=>({...e.data,sha256:e.digest}))
   return [...baked.filter(p=>!saved.some(d=>d.id===p.id&&d.version===p.version)),...saved]
 }
 const dataOf=p=>p.sha256?cached.get(p.sha256)?.data:p
 function display(){
  const q=$('libSearch').value.trim().toLowerCase()
  const compatible=p=>air(current())?!['drive','line'].includes(p.kind):!['rotor','fc','power'].includes(p.kind)
  const pool=cloud?remote:local()
  const rows=performanceMode?remote.filter(p=>p.kind==='performance'&&(!$('benchCategory').value||p.category===$('benchCategory').value)&&(!$('onlySeries').checked||p.series)&&[p.name,p.id,categories[p.category]].join(' ').toLowerCase().includes(q)):pool.filter(p=>(!cloud||p.kind!=='performance')&&(!assembly||compatible(p)&&(dataOf(p)?.kit||p.version.startsWith('2.')))&&(!filter||p.kind===filter)&&[p.name,p.id,p.version,kinds[p.kind],dataOf(p)?.bus].join(' ').toLowerCase().includes(q))
  $('savedTab').classList.toggle('active',!cloud)
  $('cloudTab').classList.toggle('active',cloud&&!performanceMode)
  $('benchTab').classList.toggle('active',performanceMode)
  $('benchFilters').hidden=!performanceMode
  $('filters').hidden=performanceMode
  $('benchCount').textContent=rows.length+' 项'
  $('libSearch').placeholder=performanceMode?'搜索品牌、型号或类别…':'搜索型号或接口…'
  $('connect').hidden=!cloud
  for(const b of $('filters').children)b.classList.toggle('active',b.dataset.kind===filter)
  $('results').replaceChildren()
  if(!rows.length)$('results').append(el('p',cloud&&!base?'输入目录地址后点击「同步目录」。':'没有符合条件的型号。'))
  if(!rows.some(p=>keyOf(p)===active))active=rows.length?keyOf(rows[0]):null
  for(const p of rows.slice(0,limit)){
    const chosen=keyOf(p)===active
    const b=el('button',undefined,'libentry'+(chosen?' chosen':''))
    const info=el('span',p.name)
    const count=p.series??p.curves?.length
    info.append(el('small',p.kind==='performance'?categories[p.category]+(count?' · '+count+' 组测试':' · 规格'):kinds[p.kind]+(p.version.startsWith('2.')?' · 3D':'')+' · v'+p.version))
    b.append(icon(p.kind),info,el('small',!p.sha256?'内置':dataOf(p)?'已下载':'云端'))
    b.onclick=()=>{if(!busy){active=keyOf(p);display()}}
    $('results').append(b)
  }
  if(rows.length>limit){
    const more=el('button','再显示 60 项 · 共 '+rows.length+' 项','wide')
    more.onclick=()=>{limit+=60;display()};$('results').append(more)
  }
  detail(rows.find(p=>keyOf(p)===active))
 }
 function detail(p){
  const area=$('detail')
  area.parentElement.scrollTop=0
  area.replaceChildren();$('targetConfig').hidden=true
  if(!p){area.append(el('p','选择左侧型号，查看参数和绑定范围。'));return}
  const d=dataOf(p)
  area.append(icon(p.kind),el('h2',p.name),el('small',p.id+' · v'+p.version))
  if(!d){
   const b=el('button',busy?'正在下载…':p.kind==='performance'?'↓　下载性能数据':p.version.startsWith('2.')?'↓　下载组件包':'↓　下载参数包','wide primary')
   b.disabled=busy
   area.append(b,el('small','SHA-256　'+p.sha256,'digest'))
   b.onclick=async()=>{
    if(busy)return
    busy=true;b.disabled=true;b.textContent='正在下载…'
    try{
      const data=await fetchPart(base,p)
      const entry={data,digest:p.sha256,source:base}
      cached.set(p.sha256,entry)
      try{localStorage.setItem(key+p.sha256,JSON.stringify(entry));notify('校验通过，已存入本地库。')}
      catch{notify('校验通过。浏览器无法持久缓存，请绑定后保存工程。',true)}
    }catch(e){notify(e.message,true)}
    finally{busy=false;display()}
   }
   return
  }
  if(d.kind==='performance'){
    performancePanel(area,d,current(),save,(kind,config)=>{applyBench(kind,config);dlg.close()})
    const del=el('button','移除本地缓存','wide')
    del.onclick=()=>{try{localStorage.removeItem(key+p.sha256)}catch{};cached.delete(p.sha256);display()}
    area.append(del);return
  }
  area.append(el('p',d.bus+'　·　'+d.note))
  for(const [k,[title,unit]] of Object.entries(specs[d.kind])){
    const line=el('div',undefined,'pairline');line.append(el('span',title),el('b',d.params[k]+unit));area.append(line)
  }
  if(p.sha256){
   const rm=el('button','移除本地缓存')
   area.append(el('small','来源 '+cached.get(p.sha256).source+' '),rm)
   rm.onclick=()=>{
    if(busy)return
    try{localStorage.removeItem(key+p.sha256)}catch{}
    cached.delete(p.sha256);notify('已移除缓存。已绑定工程保留参数。');display()
   }
  }
  const v=current()
  if(d.kit)area.append(kitInfo(d,save))
  const aircraft=['rotor','fc','power'].includes(d.kind)
  if((aircraft&&!air(v))||(air(v)&&['drive','line'].includes(d.kind))){
    area.append(el('p','当前平台不兼容。请在「组装」中新建'+(aircraft?'四旋翼机架':'四驱小车')+'。'));return
  }
  const role=$('libRole'),target=$('libPart'),mode=$('installMode')
  const allowed=d.kind==='drive'?['left','right']:d.kind==='rotor'?(d.params.spin>0?['m1','m3']:['m2','m4']):[d.kind]
  const preferred=(useSelected&&allowed.includes($('role').value)?$('role').value:null)||allowed.find(r=>!v.hardware?.[r])||allowed[0]
  $('modeLabel').hidden=!d.kit
  mode.disabled=aircraft||v.stock===3&&['drive','line'].includes(d.kind)
  mode.value=d.kit&&(mode.disabled||assembly||(!useSelected&&!Object.values(v.bindings).includes(preferred))||v.install?.[preferred])?'add':'bind'
  role.replaceChildren()
  for(const r of allowed)role.add(new Option(roles[r],r))
  role.value=preferred
  function diff(){
    const r=role.value,id=target.value,old=v.hardware?.[r]
    const adding=mode.value==='add'
    $('useProfile').textContent=adding?'安装到'+(air(v)?'无人机':'小车')+'并复位':'绑定并复位'
    const msg=adding?[id===r?'按标准挂点安装，可在组装面板微调。':'以零件上表面中心为原点。']:[describe(d)]
    if(old)msg.push('替换 '+old.name+' v'+old.version)
    if(!adding&&v.bindings[id]&&v.bindings[id]!==r)msg.push('将替换该零件的'+roles[v.bindings[id]])
    if(adding&&d.kind==='drive'&&v.stock===3)msg.push('同侧前后轮一起安装。')
    else if(!adding&&d.kind==='drive')msg.push(id===r?'虚拟挂点将替换同侧所有实体轮。':'该侧所有驱动轮共用此参数。')
    if(d.kind==='camera')msg.push('当前视场 '+v.fov+'° → '+d.params.fov+'°')
    if(d.kind==='line')msg.push('当前间距 '+v.pitch+' → '+d.params.pitch+' mm')
    if(d.kind==='range')msg.push('将调整测距射线的长度和角度。')
    if(d.kind!=='drive'&&Object.entries(v.bindings).some(([k,val])=>k!==id&&val===r))msg.push('将移动已有挂点。')
    $('diff').textContent=msg.join('　')
  }
  function targets(){
    const r=role.value
    const id=$('part').value
    const currentRole=v.bindings[id]
    const same=Object.keys(v.bindings).find(k=>v.bindings[k]===r)
    const adding=mode.value==='add'
    $('partLabel').hidden=aircraft&&v.platform!=='x4'
    const pick=adding?(useSelected&&/^\d+$/.test(id)?id:r):currentRole===r||(useSelected&&!currentRole&&/^\d+$/.test(id))?id:same||r
    target.replaceChildren()
    for(const opt of $('part').options)if(/^\d+$/.test(opt.value)||opt.value===r)target.add(new Option(adding&&opt.value===r?'标准挂点 · '+roles[r]:opt.text,opt.value))
    target.value=pick;diff()
  }
  targets();mode.onchange=targets;role.onchange=targets;target.onchange=diff
  $('targetConfig').hidden=false
  $('useProfile').onclick=()=>{
   if(current()!==v||busy)return
   assign(target.value,role.value,structuredClone(d),mode.value==='add');dlg.close()
  }
 }
 function mode(online,bench=false){
  if(busy)return
  performanceMode=bench;limit=60;cloud=online;active=null;filter='';$('libSearch').value=''
  notify(cloud?(base?'目录来源 '+base:'先取目录，按需下载。'):'内置 '+baked.length+' 项 · 已下载 '+cached.size+' 项')
  display()
 }
 for(const [k,label] of Object.entries({'':'全部',...kinds})){
   const b=el('button',label)
   b.dataset.kind=k;b.onclick=()=>{if(!busy){filter=k;display()}}
   $('filters').append(b)
 }
 for(const [k,v] of Object.entries({'':'全部性能数据',...categories}))$('benchCategory').add(new Option(v,k))
 const refine=()=>{if(!busy){limit=60;active=null;$('results').scrollTop=0;display()}}
 $('libSearch').oninput=refine
 $('benchCategory').onchange=$('onlySeries').onchange=refine
 $('benchTab').onclick=()=>{if(!busy){mode(true,true);if(!base)$('refresh').click()}}
 $('savedTab').onclick=()=>mode(false)
 $('cloudTab').onclick=()=>mode(true)
 $('catalogURL').oninput=()=>{base='';remote=[];notify('请同步新地址的目录。');display()}
 $('refresh').onclick=async()=>{
   if(busy)return
   busy=true;$('refresh').disabled=$('catalogURL').disabled=true
   notify('同步目录中…')
   try{
     const next=endpoint($('catalogURL').value)
     remote=await indexAt(next);base=next
     try{localStorage.setItem(urlKey,base)}catch{}
     const n=remote.filter(p=>p.kind==='performance').length
     notify('发现 '+(remote.length-n)+' 个组件及参数包 · 性能与曲线 '+n+' 项')
     active=null
   }catch(e){notify(e.message,true)}
   finally{busy=false;$('catalogURL').disabled=$('refresh').disabled=false;display()}
 }
 $('libClose').onclick=()=>dlg.close()
 return function open(hint){
   if(!current()||busy)return
   assembly=hint==='kits'
   useSelected=hint!==undefined&&!assembly
   mode(false)
   const kind=kindFor(hint)
   if(Object.hasOwn(kinds,kind)){filter=kind;active=null}
   display()
   dlg.showModal()
 }
}

