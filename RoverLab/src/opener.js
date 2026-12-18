// Open dialog: drop zone, recent files kept in IndexedDB, and a target picker for mesh files.
const $=id=>document.getElementById(id)
export const MESH=['step','stp','stl','obj','glb','gltf']
export const extOf=name=>name.split('.').pop().toLowerCase()
const KEEP=6,MAX_BYTES=120*1024*1024
const kinds={project:'工程',vehicle:'平台',x4:'X4 机架',track:'赛道'}
const glyphs={
 project:'M3 4.5h6l1.5 2H21v13H3z',
 vehicle:'M4 15h16v-4l-3-4H7l-3 4zM7 18.5a1.5 1.5 0 1 0 0-.01M17 18.5a1.5 1.5 0 1 0 0-.01',
 x4:'M6 6a2.5 2.5 0 1 0 0 .01M18 6a2.5 2.5 0 1 0 0 .01M6 18a2.5 2.5 0 1 0 0 .01M18 18a2.5 2.5 0 1 0 0 .01M6 6l12 12M18 6 6 18',
 track:'M4 19c0-6 6-4 8-8s1-7 8-7M4 19h3m10-15h3'
}

let pending
function db(){
 pending??=new Promise((ok,fail)=>{
  const req=indexedDB.open('roverlab',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('recent',{keyPath:'id'})
  req.onsuccess=()=>ok(req.result)
  req.onerror=()=>fail(req.error)
 })
 return pending
}
function run(mode,fn){
 return db().then(d=>new Promise((ok,fail)=>{
  const t=d.transaction('recent',mode),req=fn(t.objectStore('recent'))
  t.oncomplete=()=>ok(req?.result)
  t.onerror=t.onabort=()=>fail(t.error)
 }))
}
async function recent(){
 try{return (await run('readonly',s=>s.getAll())).sort((a,b)=>b.time-a.time)}
 catch{return []}
}
export async function remember(entry){
 if(!entry.blob||entry.blob.size>MAX_BYTES)return
 try{
  await run('readwrite',s=>s.put({...entry,id:entry.type+':'+entry.title,time:Date.now()}))
  const all=await recent()
  if(all.length>KEEP)await run('readwrite',s=>{for(const old of all.slice(KEEP))s.delete(old.id)})
 }catch{}
}

function size(bytes){
 return bytes<1024*1024?Math.max(1,Math.round(bytes/1024))+' KB':(bytes/1024/1024).toFixed(bytes<10*1024*1024?1:0)+' MB'
}
function when(time){
 const min=Math.round((Date.now()-time)/60000)
 if(min<1)return '刚刚'
 if(min<60)return min+' 分钟前'
 if(min<60*24)return Math.round(min/60)+' 小时前'
 const d=new Date(time)
 return (d.getMonth()+1)+' 月 '+d.getDate()+' 日'
}
function icon(type){
 const wrap=document.createElement('span')
 wrap.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[type]+'"/></svg>'
 wrap.className='fileIcon'
 return wrap
}

// open(file,type,opts) imports; pick() shows the system file chooser.
export function setupOpener({open,pick}){
 const dlg=$('openDialog')
 let held=null
 function stage(file){
  held=file
  $('meshPick').hidden=!file;$('dropZone').hidden=!!file
  if(file){$('meshName').textContent=file.name;$('meshSize').textContent=size(file.size)}
 }
 async function render(){
  const list=await recent(),host=$('recentList')
  host.replaceChildren()
  $('recentBlock').hidden=!list.length
  for(const entry of list){
   const row=document.createElement('div'),go=document.createElement('button'),drop=document.createElement('button')
   const text=document.createElement('span'),title=document.createElement('b'),meta=document.createElement('small')
   row.className='recent'
   title.textContent=entry.title
   meta.textContent=kinds[entry.type]+'　'+size(entry.size)+'　'+when(entry.time)
   text.append(title,meta)
   go.className='recentOpen';go.append(icon(entry.type),text)
   go.onclick=()=>{
    dlg.close()
    open(new File([entry.blob],entry.name,{type:entry.blob.type}),entry.type,entry.opts)
   }
   drop.className='recentDrop';drop.textContent='×';drop.title='从列表移除';drop.setAttribute('aria-label','从列表移除 '+entry.title)
   drop.onclick=async()=>{
    row.classList.add('leaving')
    await run('readwrite',s=>s.delete(entry.id)).catch(()=>{})
    setTimeout(render,160)
   }
   row.append(go,drop);host.append(row)
  }
 }
 function show(file){
  stage(file||null);render()
  if(!dlg.open)dlg.showModal()
 }
 function route(file,type){
  if(MESH.includes(extOf(file.name))&&!type)return show(file)
  if(dlg.open)dlg.close()
  open(file,type)
 }
 $('dropZone').onclick=()=>pick()
 $('openClose').onclick=()=>dlg.close()
 $('meshBack').onclick=()=>stage(null)
 for(const b of document.querySelectorAll('[data-target]'))b.onclick=()=>{
  const file=held;dlg.close();open(file,b.dataset.target)
 }
 dlg.addEventListener('close',()=>stage(null))

 let depth=0
 const carries=e=>[...(e.dataTransfer?.types||[])].includes('Files')
 const blocked=()=>$('partsDialog').open
 const settle=()=>{depth=0;document.body.classList.remove('dragging')}
 window.addEventListener('dragenter',e=>{
  if(!carries(e))return
  e.preventDefault()
  if(++depth===1&&!blocked())document.body.classList.add('dragging')
 })
 window.addEventListener('dragover',e=>{
  if(!carries(e))return
  e.preventDefault();e.dataTransfer.dropEffect=blocked()?'none':'copy'
 })
 window.addEventListener('dragleave',e=>{
  if(!carries(e))return
  depth=Math.max(0,depth-1)
  if(!depth)settle()
 })
 window.addEventListener('drop',e=>{
  if(!carries(e))return
  e.preventDefault();settle()
  const file=e.dataTransfer.files[0]
  if(file&&!blocked())route(file)
 })
 return {show,route}
}
