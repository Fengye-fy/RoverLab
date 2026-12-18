import {defaultGates} from './airrace.js'

export const DT=.01
export function rules(data={}){
 const {pilot='auto',collision='fail',limit=180,gated=false,size=1.2,gates=defaultGates}=data
 if(!['auto','manual','external'].includes(pilot)||!['fail','pause','penalty','off'].includes(collision)
    ||!Number.isInteger(limit)||limit<10||limit>1800||typeof gated!=='boolean')throw Error('赛规参数无效')
 if(!Number.isFinite(size)||size<.7||size>2)throw Error('门内宽需为 0.7 至 2 m')
 if(!Array.isArray(gates)||!gates.length||gates.length>32)throw Error('请设置 1 至 32 道门')
 let x=0,z=0
 for(const [i,p] of gates.entries()){
   if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)||Math.abs(p[0])>100||Math.abs(p[1])>100||
      p[2]<size/2+.09||p[2]>5.8)throw Error('第 '+(i+1)+' 门坐标无效，中心高度需为 '+(size/2+.09).toFixed(2)+' 至 5.8 m')
   if(Math.hypot(p[0]-x,p[1]-z)<1.3)throw Error('第 '+(i+1)+' 门与前一门或起点的水平间距应至少 1.3 m')
   ;[x,z]=p
 }
 return {pilot,collision,limit,gated,size,gates:structuredClone(gates)}
}

// One run owns all mutable scoring and recording data. Never use wall time to score.
export class Session{
 constructor(config,track,route){
  this.id=crypto.randomUUID()
  this.tick=0;this.config=config;this.events=[];this.frames=[];this.rows=[]
  this.route=route;this.track=track
  this.checks=Math.min(20,Math.ceil(track.length/.9))
 }
 event(s,message,kind='decision',detail={}){
  this.events.push({time:s.t,kind,message,x:s.x,z:s.z,alt:s.alt??0,...detail})
 }
 advanceClock(s){s.t=++this.tick/100}
 judge(s,hit,log){
  const {config,track,route}=this
  let pause=false
  if(hit&&this.contact!==hit.name){
   s.contacts++
   const action={fail:'判负',pause:'暂停',penalty:'加时 5 s'}[config.collision]
   log('碰撞 · '+hit.name+' · '+action,'collision',{hit})
   if(config.collision==='fail'){s.done=true;s.mode='碰撞判负';s.outcome='DNF';return false}
   if(config.collision==='pause')pause=true
   if(config.collision==='penalty')s.penalty+=5
  }
  this.contact=hit?.name
  if(route){
   const gate=route.step(s)
   if(gate){
    s.passed=route.next
    log('第 '+(gate.index+1)+' 门 · '+(gate.passed?'通过':'漏门，请返回入口重试'),gate.passed?'gate':'miss',{gate:gate.index+1})
    if(s.passed===config.gates.length)log('全部通过，落地完成计时','landing')
   }
   if(s.done&&s.mode==='已落地'&&s.passed===config.gates.length)s.outcome='完赛'
  }else if(s.alt===undefined&&this.checks){
   const ratio=s.i/(track.path.length-1)
   if(s.lineDist<=.24){
    const passed=Math.floor(ratio*this.checks)
    if(passed===s.passed+1&&passed<this.checks){
     s.passed=passed;log('通过检查点 '+passed+' / '+this.checks,'checkpoint')
    }
    if(s.i>=track.path.length-2&&s.lineDist<.05&&s.passed>=this.checks-1){
     s.passed=this.checks;s.done=true;s.mode='已到终点';s.outcome='完赛'
    }
   }
  }
  if(!s.done&&this.tick>=config.limit*100){s.done=true;s.mode='仿真超时'}
  if(s.done){
   s.outcome||=(s.mode==='已落地'?'已结束':'DNF')
   if(route&&s.passed!==config.gates.length)s.outcome='DNF'
   log(s.mode+' · '+s.outcome+(s.outcome==='完赛'?' '+(s.t+s.penalty).toFixed(2)+' s':''),'finish')
  }
  return pause
 }
 record(s,cmd){
  if(this.tick%5!==0&&!s.done&&this.events.at(-1)?.time!==s.t)return
  const arms=this.track.gates.map(g=>g.arm.position.y)
  this.append({...s,bars:s.bars.slice(),arms,cmd})
 }
 append(s){
  this.frames.push(s)
  const values=s.alt!==undefined?[s.alt,s.vx,s.vy,s.vz,s.pitch,s.roll,s.throttle,s.energy,s.mode]:
    [s.vl,s.vr,s.error,s.seen||'',Number.isFinite(s.dist)?s.dist:'',s.mode,...s.bars]
  this.rows.push([s.t.toFixed(3),s.x,s.z,s.a,...values,s.passed,s.contacts,s.penalty,s.outcome])
 }
 report(s,project){
  return {kind:'RoverLabRun',version:2,run:this.id,project,
   result:{status:s.outcome||'未结束',time:s.t,penalty:s.penalty,score:s.outcome==='完赛'?s.t+s.penalty:null,
     passed:s.passed,contacts:s.contacts},events:this.events,frames:this.frames}
 }
}

// Validate recorded frames before replacing the open project. Only view the
// trajectory. Never feed recorded commands to the controller or simulator.
export function validateRecording(file,quad,config){
 const {frames,events,project}=file
 const fields=['x','z','a','l','r','i','t','contacts','passed','penalty','meters',
   ...(quad?['alt','vx','vy','vz','pitch','roll','throttle','energy','phase']:['vl','vr','error'])]
 const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
 const arms=project.track.signs.filter(p=>p[1]==='gate').length
 if(file.version!==2||!Array.isArray(frames)||frames.length<2||frames.length>180002||
    !Array.isArray(events)||events.length>400000||events.some(e=>!Number.isFinite(e?.time)||typeof e.message!=='string'||e.message.length>512))
   throw Error('赛况文件无效')
 let last=-1
 for(const f of frames){
  if(!f||!fields.every(k=>Number.isFinite(f[k])&&Math.abs(f[k])<1e9)||
     !vector(f.arms,arms)||!vector(f.bars,7)||typeof f.mode!=='string'||f.mode.length>80||
     !/^[\p{L} 0-9]+$/u.test(f.mode)||!['','完赛','DNF','已结束'].includes(f.outcome)||
     ![null,'red','yellow','green'].includes(f.seen)||typeof f.done!=='boolean'||
     (!quad&&f.alt!==undefined)||f.t<0||f.t>config.limit||f.t<=last||
     !Number.isInteger(f.passed)||f.passed<0||f.passed>(quad?config.gates.length:20))
    throw Error('赛况时间或轨迹数据无效')
  last=f.t
 }
}
