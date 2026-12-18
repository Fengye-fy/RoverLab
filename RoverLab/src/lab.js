import {compile,sample} from './controller.js'
import {pack} from './exchange.js'
import {fill} from './chrome.js'
const $=id=>document.getElementById(id)
const db=new Promise((resolve,reject)=>{
 const r=indexedDB.open('rover-workspace',1)
 r.onupgradeneeded=()=>r.result.createObjectStore('projects')
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
})
const clone=structuredClone
export function lab({project,load,save,checkpoint,history,sync,rerun,pause,toast}){
 let batch=null,script=null,program=null,runs=[],scan=[],timer,stars=[],blocked=false
 const store=()=>({project:project(),runs,script,stars,history:history()})
 function persist(){
  clearTimeout(timer)
  timer=setTimeout(async()=>{
   try{const req=(await db).transaction('projects','readwrite').objectStore('projects').put(store(),'current')
    req.onerror=()=>toast('自动保存失败，请导出工程')
   }catch{toast('自动保存失败，请导出工程')}
  },180)
 }
 function bind(){
  program=null;blocked=false
  if(script?.native){
   const available=Object.values(project().vehicle.bindings)
   const missing=script.roles.filter(k=>!available.includes(k))
   blocked=!!missing.length
   $('diagnostic').textContent=script.name+(blocked?' 缺少接口 '+missing.join(', ')+'，可用 '+available.join(', '):' · 本机控制器')
   return
  }
  if(!script){$('diagnostic').textContent='内置控制器';return}
  try{
   program=compile(script,project().vehicle)
   $('diagnostic').textContent=script.name+' · 已编译并绑定'
  }catch(e){blocked=true;$('diagnostic').textContent=e.message}
 }
 function setCode(code){
  script=code;bind();$('source').value=script?.source??sample
  $('filename').textContent=script?.native?'main.rover':script?.name||'main.rover';tune()
 }
 function build(){
  pause();setCode({source:$('source').value,name:$('filename').textContent,values:{}})
  checkpoint()
 }
 $('compile').onclick=build
 $('builtin').onclick=()=>{pause();setCode(null);if($('pilot').value==='external'){$('pilot').value=$('pilot').options[0].disabled?'manual':'auto';$('pilot').onchange({target:$('pilot')})}checkpoint()}
 $('source').value=sample
 for(const id of ['folder','scriptFile'])$(id).onchange=async e=>{
  const files=[...e.target.files],f=files.find(f=>f.name==='main.rover')||(files.length===1&&files[0].name.endsWith('.rover')?files[0]:null)
  if(!f||f.size>32768)return $('diagnostic').textContent='请选择 32 KB 内的 main.rover。C/C++、Python、ROS 2 请用本机桥接。'
  $('filename').textContent=f.webkitRelativePath||f.name;$('source').value=await f.text();build()
 }
 const entries=()=>[
  {k:'speed',label:'巡航速度',min:.1,max:.75,step:.01,unit:'m/s'},
  {k:'stop',label:'停车距离',min:.12,max:.65,step:.01,unit:'m'},
  ...(program?.params||[]).map(p=>({...p,code:true}))
 ]
 function set(p,value){
  if(!Number.isFinite(value)||value<p.min||value>p.max)throw Error(p.k+' 需要 '+p.min+'–'+p.max)
  if(p.code)script.values[p.k]=value
  else {project().settings[p.k]=value;sync()}
 }
 function tune(){
  const host=$('tune'),sel=$('sweepKey'),key=sel.value
  host.replaceChildren();sel.replaceChildren()
  for(const p of entries().sort((a,b)=>+stars.includes(b.k)-+stars.includes(a.k))){
   const {k,label=k,unit,min,max,step,code}=p
   sel.add(new Option(label,k))
   if(!(k+label+unit).toLowerCase().includes($('query').value.toLowerCase()))continue
   const row=document.createElement('div')
   row.innerHTML='<div class="row"><span></span><button></button></div><div class="row"><input type="range"><input type="number"></div>'
   const [r,n]=row.querySelectorAll('input'),b=row.querySelector('button')
   row.querySelector('span').textContent=(code?'代码':'仿真')+' · '+label+' / '+unit+' · 实时'
   b.textContent=stars.includes(k)?'取消置顶':'置顶'
   b.onclick=()=>{stars=stars.includes(k)?stars.filter(x=>x!==k):[k,...stars];persist();tune()}
   for(const el of [r,n]){
    Object.assign(el,{min,max,step,value:(code?script.values:project().settings)[k]})
    el.oninput=()=>{try{set(p,el.valueAsNumber);n.value=r.value=el.value;fill(r)}catch{}}
    el.onchange=()=>{n.value=r.value=(code?script.values:project().settings)[k];checkpoint()}
   }
   fill(r);host.append(row)
  }
  if(entries().some(p=>p.k===key))sel.value=key
 }
 $('query').oninput=tune
 $('paramFile').onchange=async e=>{
  try{
   const f=e.target.files[0],text=await f.text()
   const input=f.name.endsWith('.json')?JSON.parse(text):Object.fromEntries(text.trim().split(/\r?\n/).filter(l=>l!=='key,value').map(l=>l.split(',')))
   const updates=Object.entries(input).map(([k,val])=>{
    const p=entries().find(p=>p.k===k)
    if(!p||!Number.isFinite(+val)||+val<p.min||+val>p.max)throw Error('请检查参数名和范围 '+k)
    return [p,+val]
   })
   for(const [p,x] of updates)set(p,x)
   checkpoint();tune();toast('已应用 '+updates.length+' 项')
  }catch(e){toast(e.message)}
 }
 function chart(){
  const [a,b]=runs.slice(-2),c=$('plot').getContext('2d')
  $('ab').replaceChildren();c.clearRect(0,0,560,250)
  $('testReport').disabled=!a
  $('plot').hidden=!a
  if(!a){$('scanResults').hidden=true;$('ab').textContent='暂无完成的测试';return}
  const lines=[a,b].filter(Boolean),pts=lines.flatMap(x=>x.path)
  const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]),x=Math.min(...xs),z=Math.min(...zs),scale=Math.min(520/(Math.max(...xs)-x||1),210/(Math.max(...zs)-z||1))
  const cx=(x+Math.max(...xs))/2,cz=(z+Math.max(...zs))/2
  lines.forEach((r,i)=>{
   const row=document.createElement('p')
   row.style.color=c.strokeStyle=i?'#64d2b4':'#e7b167'
   row.textContent=(i?'B':'A')+' · '+r.scene+' · '+r.verdict+' '+r.reason+' · '+r.time+' s · 峰值 '+r.peak+' mm · 碰撞 '+r.contacts+' · '+JSON.stringify({...r.settings,...r.values})
   $('ab').append(row)
   c.lineWidth=i?3:7;c.beginPath()
   for(const [u,v] of r.path)c.lineTo(280+(u-cx)*scale,125+(v-cz)*scale)
   c.stroke()
  })
  const series=runs.filter(r=>r.batch&&r.batch===runs.at(-1).batch)
  $('scanResults').hidden=series.length<2
  if(series.length>=2){
   const ctx=$('scanPlot').getContext('2d'),max=Math.max(...series.map(r=>r.time),.01)
   ctx.clearRect(0,0,560,200);ctx.strokeStyle='#66cfb4';ctx.lineWidth=3;ctx.beginPath()
   for(const [i,r] of series.entries()){
    const x=15+530*i/(series.length-1),y=180-160*r.time/max
    ctx.lineTo(x,y);ctx.fillStyle=r.verdict==='通过'?'#66cfb4':'#d96553';ctx.fillRect(x-4,y-4,8,8)
   }
   ctx.stroke()
   const best=series.filter(r=>r.verdict==='通过').sort((a,b)=>a.time-b.time)[0]
   $('best').textContent=best?'最快 '+best.variable+' = '+best.input+' · '+best.time+' s':'全部未通过'
  }
  if(b)$('ab').append('B − A　'+(b.time-a.time).toFixed(2)+' s')
 }
 function finish(s,session,model){
  const p=project(),r={...batch,scene:p.track.name,verdict:s.outcome==='完赛'?'通过':'未通过',reason:s.mode,passed:s.passed,total:session.route?p.race.gates.length:session.checks,
   time:+(s.t+s.penalty).toFixed(2),penalty:s.penalty,peak:Math.round(s.peak*1000),contacts:s.contacts,settings:clone(p.settings),values:clone(script?.values||{}),
   events:session.events,path:session.frames.filter((_,i)=>i%Math.ceil(session.frames.length/1500)===0).map(f=>[f.x,f.z]),configuration:clone({...p,script})}
  r.simulation={...model,captures:s.captures??0,remainingWh:s.energy,watts:s.watts}
  r.hardware=[{name:p.vehicle.name,stock:p.vehicle.stock,quantity:1},
   ...Object.entries(p.vehicle.hardware||{}).filter(([k])=>!p.vehicle.instanceRoles?.includes(k)).map(([role,item])=>({role,name:item.name,quantity:item.kind==='drive'&&p.vehicle.stock===3?2:1,parameters:item.params})),
   ...(p.vehicle.instances||[]).map(i=>({id:i.id,name:i.name,quantity:1,parameters:i.params}))]
  r.bindings=clone(p.vehicle.bindings);r.rules=clone(p.race)
  runs.push(r);chart();persist()
  if(scan.length)setTimeout(next,100);else batch=null
 }
 function next(){
  if(!scan.length)return
  const [p,val]=scan.shift();batch.variable=p.k;batch.input=val;set(p,val);checkpoint();tune();rerun()
 }
 $('scan').onclick=()=>{
  const p=entries().find(p=>p.k===$('sweepKey').value),[a,b,d]=['lo','hi','inc'].map(k=>$(k).valueAsNumber)
  if(!(a>=p.min&&b<=p.max&&a<=b&&d>0&&(b-a)/d<30))return toast('请检查参数范围和正步长，最多 30 组')
  batch={batch:crypto.randomUUID()};scan=Array.from({length:1+Math.floor((b-a)/d+1e-8)},(_,i)=>[p,+(a+i*d).toFixed(9)]);next()
 }
 $('stopScan').onclick=()=>{scan=[];batch=null;pause()}
 $('testReport').onclick=()=>save('test-report.json',runs.at(-1))
 $('rerun').onclick=rerun
 $('save').onclick=()=>save('RoverLab.rlproj',pack('project',{},{
  'project.json':project(),'code.json':script,'runs.json':runs,'history.json':history(),'stars.json':stars}))
 async function open(data){
  if(!Array.isArray(data.runs)||data.runs.some(r=>!Array.isArray(r?.path)||r.path.length>2000||r.path.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))||!Array.isArray(data.stars)||!Array.isArray(data.history))throw Error('工程记录格式不正确')
  await load(data.project)
  runs=data.runs;stars=data.stars;history(data.history);setCode(data.script);chart();checkpoint();persist()
 }
 $('recover').onclick=async()=>{
  try{const r=(await db).transaction('projects').objectStore('projects').get('current')
   r.onsuccess=()=>r.result?open(r.result).catch(e=>toast(e.message)):toast('无自动保存')}
  catch(e){toast(e.message)}
 }
 $('versions').onfocus=()=>{
  const h=history();$('versions').replaceChildren(new Option('选择配置',''))
  h.forEach((_,i)=>$('versions').add(new Option('调整 '+(i+1),i)))
  runs.forEach((r,i)=>$('versions').add(new Option('测试 '+(i+1)+' · '+r.verdict+' '+r.time+' s','r'+i)))
 }
 $('rollback').onclick=async()=>{
  const k=$('versions').value
  if(!k)return
  try{const p=k.startsWith('r')?clone(runs[+k.slice(1)].configuration):JSON.parse(history()[+k])
   await load(p);setCode(p.script??null);checkpoint()}catch(e){toast(e.message)}
 }
 chart();tune()
 return {bind,tune,persist,finish,setCode,open,script:()=>script,ready:()=>!blocked,command:(s,settings)=>program?.run(s,settings)}
}
