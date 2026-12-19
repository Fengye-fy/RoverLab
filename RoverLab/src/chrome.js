// View-only behaviour for the workbench chrome: slider fill, minimap folding, narrow-window inspector.
const $=id=>document.getElementById(id)
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}}
const filled=new WeakMap()
export function fill(el){
 const min=el.min===''?0:+el.min,max=el.max===''?100:+el.max,span=max-min
 const p=(span>0?Math.max(0,Math.min(100,(el.valueAsNumber-min)/span*100)):0).toFixed(2)+'%'
 if(filled.get(el)!==p){filled.set(el,p);el.style.setProperty('--p',p)}
}
export function fillRanges(){for(const id of ['scrub','speed','stop'])fill($(id))}
export function setupChrome(){
 document.addEventListener('input',e=>{if(e.target.type==='range')fill(e.target)})
 const mini=$('mini'),fold=$('miniFold')
 const setFold=f=>{mini.classList.toggle('folded',f);fold.setAttribute('aria-expanded',String(!f));fold.title=f?'展开小地图':'收起小地图'}
 setFold(store.get('roverlab.ui.mini')==='folded')
 fold.onclick=e=>{e.stopPropagation();const f=!mini.classList.contains('folded');setFold(f);store.set('roverlab.ui.mini',f?'folded':'open')}
 const toggle=$('inspectorToggle')
 const open=o=>{document.body.classList.toggle('inspector-open',o);toggle.setAttribute('aria-expanded',String(o))}
 $('flow').addEventListener('click',e=>{
  if(e.target.closest('button')&&toggle.offsetWidth)open(true)
 })
 if(toggle.offsetWidth)open(true)
 toggle.onclick=()=>open(!document.body.classList.contains('inspector-open'))
 $('scrim').onclick=$('inspectorClose').onclick=()=>open(false)
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('inspector-open'))open(false)})
 // Scoreboard outcome shares the report gate's state colours (see showVerdict).
 const outcome=$('outcome'),states={完赛:'pass',DNF:'fail',进行中:'run',已暂停:'hold'}
 new MutationObserver(()=>{
  const state=states[outcome.textContent]||'idle'
  if(outcome.dataset.state!==state)outcome.dataset.state=state
 }).observe(outcome,{childList:true,characterData:true,subtree:true})
}

const steps={
 models:['导入场景','models'],
 work:['硬件组装','work','bind'],
 software:['控制代码','software'],
 race:['仿真与调参','race','tuning','watch'],
 results:['测试报告','summaryPanel']
}
export function showStep(name){
 const step=name==='bind'?'work':name
 const [title,...ids]=steps[step]
 $('railTitle').textContent=title
 $('drawer').hidden=step!=='work'
 for(const el of document.querySelectorAll('.panel'))el.hidden=!ids.includes(el.id)
 const order=[...$('flow').children].map(b=>b.dataset.tab),at=order.indexOf(step)
 for(const [i,button] of [...$('flow').children].entries()){
  const current=i===at
  button.classList.toggle('active',current)
  button.classList.toggle('done',i<at)
  if(current)button.setAttribute('aria-current','step')
  else button.removeAttribute('aria-current')
 }
 const panels=document.querySelector('.panels')
 panels.scrollTop=0
 if(name==='bind')panels.scrollTop=$('bind').getBoundingClientRect().top-panels.getBoundingClientRect().top
 return step
}

// Use the session's recorded verdict, including during playback.
export function showVerdict(state,session,playing){
 if(!state)return
 const {t,outcome,mode,passed,contacts,penalty,alt}=state
 const {collision,limit,gates}=session.config
 const total=alt===undefined?session.checks:session.route?gates.length:0
 const failed=!!outcome&&outcome!=='完赛'
 $('decision').textContent=outcome==='完赛'?'通过':failed?'未通过':playing?'测试中':t?'尚未完成':'未测试'
 $('decision').classList.toggle('failed',failed)
 $('decision').closest('.verdict').dataset.state=outcome==='完赛'?'pass':failed?'fail':playing?'run':t?'hold':'idle'
 $('basis').textContent=(session.imported?'赛况回放 · ':'')+(outcome?
  (failed&&mode==='已落地'&&passed<total?'落地前未穿完全部门':mode)+' · '+outcome:
  playing?'等待本局结束':t?'本局已暂停':'暂无本局结果')
 $('elapsed').textContent=t.toFixed(2)+' / '+limit+' s'
 $('reached').textContent=total?passed+' / '+total:'自由练习'
 $('hits').textContent=collision==='off'?'检测关闭':contacts+' 次'+(contacts?' · '+({fail:'判负',pause:'暂停',penalty:'加时'})[collision]:'')
 $('totalTime').textContent=(t+penalty).toFixed(2)+' s'+(penalty?'（含罚时 '+penalty+' s）':'')
}
