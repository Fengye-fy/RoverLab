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
 toggle.onclick=()=>open(!document.body.classList.contains('inspector-open'))
 $('scrim').onclick=$('inspectorClose').onclick=()=>open(false)
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('inspector-open'))open(false)})
}
