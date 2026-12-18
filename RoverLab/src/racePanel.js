import {air,populate} from './assembly.js'
import {vehicle,course} from './assets.js'
import {rules} from './session.js'

const $=id=>document.getElementById(id)
const presetButtons=()=>document.querySelectorAll('[data-preset]')
export function preset(index){
 const v=vehicle(index),quad=air(v)
 if(quad)populate(v)
 const o=course(quad?2:index)
 if(quad)o.name='云环 · X4 穿门场'
 return [v,o,rules({gated:quad}),{policy:index===1?'line':'fusion',speed:.46,stop:.31}]
}
export function setupRacePanel({choose,config,change,toast}){
 for(const b of presetButtons())b.onclick=()=>choose(+b.dataset.preset)
 function apply(values){
  try{change(rules({...config(),...values}))}
  catch(e){toast(e.message);$('limit').value=config().limit}
 }
 $('limit').onchange=e=>apply({limit:e.target.valueAsNumber})
 $('pilot').onchange=e=>apply({pilot:e.target.value})
 $('collision').onchange=e=>apply({collision:e.target.value})
 $('gated').onchange=e=>{
  const gated=e.target.value==='yes'
  apply({gated,pilot:config().pilot==='external'?'external':gated?'auto':'manual'})
 }
}
export function showRules(v,o,config,settings){
 const quad=air(v),external=config.pilot==='external'
 const gated=quad&&config.gated
 for(const b of presetButtons()){
  const match=+b.dataset.preset===v.stock&&(quad?gated:o.name===(v.stock===1?'连续 S 弯':'港区综合试验场'))
  b.classList.toggle('active',match)
 }
 $('aerial').hidden=!quad

 $('pilot').options[0].disabled=quad&&!gated
 $('pilot').options[0].textContent=quad?'内置穿门':settings.policy==='line'?'内置循迹':'内置融合感知'
 $('pilot').value=config.pilot
 $('limit').value=config.limit;$('collision').value=config.collision
 $('local').hidden=!external
 $('policy').disabled=external
 $('gated').value=gated?'yes':'no'
 $('eventName').textContent=quad?(gated?'穿门计时赛':'自由试飞'):o.points.length>=2?'地面计时赛':'自由驾驶'
}
export function scores(s,session,playing,review,replaying){
 const quad=s.alt!==undefined,total=quad?(session.route?session.config.gates.length:0):session.checks
 $('outcome').textContent=review?'回放':s.outcome|| (playing?'进行中':s.t?'已暂停':'就绪')
 $('outcome').classList.toggle('failed',s.outcome==='DNF')
 $('score').textContent=(s.t+s.penalty).toFixed(2)
 $('extra').textContent=s.penalty?'罚时 +'+s.penalty+' s':'限时 '+session.config.limit+' s'
 $('extra').classList.toggle('penalty',!!s.penalty)
 $('contacts').textContent=session.config.collision==='off'?'碰撞关闭':'碰撞 '+s.contacts+' 次'
 $('contacts').classList.toggle('hit',session.config.collision!=='off'&&s.contacts>0)
 $('completion').style.width=(total?s.passed/total:s.t/session.config.limit)*100+'%'
 $('checks').textContent=total?(quad?'已穿门 ':'检查点 ')+s.passed+' / '+total:'自由练习'
 const count=session.frames.length
 $('scrub').max=Math.max(count-1,0)
 if(!review)$('scrub').value=count-1
 $('scrub').disabled=$('replay').disabled=count<2
 $('cursor').textContent=review?s.t.toFixed(2)+' / '+session.frames.at(-1).t.toFixed(2)+' s':s.t.toFixed(2)+' s'
 $('report').disabled=!s.t&&count<2
 $('live').hidden=!review
 $('replay').textContent=replaying?'Ⅱ 暂停':'▶ 回放'
 $('step').disabled=!!review||s.done
 $('play').disabled=!!review
}
