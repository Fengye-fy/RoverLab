import {Vector3} from 'three'
import {encode} from './assets.js'

function rgb(data){
 const pixels=new Uint8Array(data.length/4*3)
 for(let i=0,j=0;i<data.length;i+=4){
   pixels[j++]=data[i];pixels[j++]=data[i+1];pixels[j++]=data[i+2]
 }
 return encode(pixels)
}
const flu=v=>[-v.z,-v.x,v.y]
export function stateFrame(s,v,mounts,car,target,image,previous){
 const quad=s.alt!==undefined,q=car.quaternion
 const velocity=quad?new Vector3(s.vx,s.vy,s.vz).applyQuaternion(q.clone().invert()):null
 const angular=new Vector3()
 if(previous&&s.t>previous.time){
   const d=previous.q.clone().invert().multiply(q).normalize()
   angular.set(d.x,d.y,d.z)
   const length=angular.length()
   if(length>1e-9)angular.multiplyScalar(2*Math.atan2(length,Math.abs(d.w))*(d.w<0?-1:1)/length/(s.t-previous.time))
 }
 const range=v.hardware?.range?.params
 return {type:'state',version:1,time:s.t,platform:quad?'quad':'car',done:s.done,
   position:[-s.z,-s.x,s.alt||0],orientation:[...flu(q),q.w],
   linear:quad?flu(velocity):[(s.vl+s.vr)/2,0,0],angular:flu(angular),
   line:mounts.line&&!quad?s.bars:null,wheels:quad?null:[s.vl,s.vr],
   range:Number.isFinite(s.dist)?s.dist:null,rangeMax:mounts.range?(range?.maxM??3):null,
   rangeFov:mounts.range?(range?range.cone*Math.PI/180:.28):null,
   cameraPosition:mounts.camera?flu(mounts.camera):null,rangePosition:mounts.range?flu(mounts.range):null,
   cameraTilt:mounts.camera?v.tilt*Math.PI/180:null,
   cameraFov:mounts.camera?v.fov*Math.PI/180:null,vision:s.seen,
   image:image&&mounts.camera?rgb(image):null,energyWh:s.energy??null,
   target:target?[-target[1],-target[0],target[2]]:null}
}
function bound(value,limit){
 if(!Number.isFinite(value))throw Error('控制量无效')
 return Math.max(-limit,Math.min(limit,value))
}
function parseCommand(msg){
 const cmd={land:msg.land===true}
 for(const k of ['forward','left','up','yaw'])cmd[k]=bound(msg[k]??0,k==='yaw'?8:6)
 if(msg.pwm!==undefined){
  if(!Array.isArray(msg.pwm)||msg.pwm.length!==2)throw Error('双路 PWM 格式错误')
  cmd.pwm=msg.pwm.map(n=>bound(n,1))
 }
 return cmd
}

// One outstanding request. The simulation clock is frozen while the controller works.
export class LocalController{
 constructor(update,fault){this.update=update;this.fault=fault}
 get ready(){return this.ws?.readyState===WebSocket.OPEN}
 connect(){
  if(this.ws){this.close('已断开本机算法');return}
  try{
   const ws=this.ws=new WebSocket('ws://127.0.0.1:8766/')
   this.update('连接中…')
   ws.onopen=()=>{if(this.ws===ws)this.update('已连接 · 20 Hz')}
   ws.onclose=()=>{if(this.ws===ws)this.close('服务未连接，请先启动 bridge')}
   ws.onmessage=e=>{
    if(this.ws!==ws)return
    try{
     if(typeof e.data!=='string'||e.data.length>4096)throw Error('无效控制帧')
     const msg=JSON.parse(e.data)
     if(msg.type==='error')throw Error(String(msg.message||'算法异常').slice(0,180))
     if(msg.type!=='command'||msg.run!==this.run||msg.seq!==this.pending)return
     this.cmd=parseCommand(msg);clearTimeout(this.timer)
    }catch(err){this.close(err.message)}
   }
  }catch(err){this.close(err.message)}
 }
 close(reason){
  const ws=this.ws;this.ws=null;this.cancel();ws?.close()
  this.update('未连接');this.fault(reason)
 }
 cancel(){clearTimeout(this.timer);this.pending=null;this.cmd=null}
 reset(run){
  this.cancel();this.run=run;this.seq=0;this.last=null
 }
 send(state,car){
  if(!this.ready){this.close('请连接本机算法');return}
  state.seq=this.seq++;state.run=this.run
  this.last={q:car.quaternion.clone(),time:state.time}
  this.ws.send(JSON.stringify(state))
  if(!state.done){
   this.pending=state.seq
   this.timer=setTimeout(()=>this.close('算法响应超过 2 秒，仿真已暂停'),2000)
  }
 }
 take(){
  const cmd=this.cmd
  if(cmd)this.cancel()
  return cmd
 }
}
