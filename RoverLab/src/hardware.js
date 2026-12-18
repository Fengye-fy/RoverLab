// Model inputs are frozen for a run. Keep the original stock response without free parts.
export function hardware(v,grams){
 const parts=v.instances||[]
 const first=family=>parts.find(p=>p.family===family)
 const lens=first('camera')?.params
 const cpu=first('board')?.params
 const battery=first('battery')?.params
 const yaw=family=>-(first(family)?.rotation||0)*Math.PI/180
 const width=lens?.pixelsX??192,height=lens?.pixelsY??112
 const cycles=cpu?.cyclesPerFrame??0
 const budget=cycles?cpu.MHz*1e6/cycles:100
 const motors=parts.filter(p=>p.family==='motor')
 return {width,height,fps:Math.min(lens?.fps??10,budget),grams,
  cameraYaw:yaw('camera'),rangeYaw:yaw('range'),lineYaw:yaw('line'),
  wh:battery?battery.volts*battery.mAh/1000:null,
  torque:[-1,1].map(sign=>motors.filter(p=>(p.position[0]<0?-1:1)===sign).reduce((total,p)=>total+p.params.torqueNm,0)),
  friction:first('wheel')?.params.friction}
}
export function captureDue(tick,fps){
 return tick===0||Math.floor(tick*fps/100)>Math.floor((tick-1)*fps/100)
}
export function driveStep(s,v,model,dt,deltaL,deltaR){
 const before=[s.vl,s.vr],kg=model.grams/1000
 const delta=[deltaL,deltaR].map((dv,i)=>{
  if(!model.torque[i])return dv
  const acceleration=2*model.torque[i]/(kg*v.radius*.001)
  const limit=dt*Math.min(acceleration,(model.friction??Infinity)*9.81)
  return Math.max(-limit,Math.min(limit,dv))
 })
 s.vl+=delta[0];s.vr+=delta[1]
 if(model.wh){
  // Positive kinetic work plus rolling loss. No regenerative braking.
  const work=delta.reduce((n,dv,i)=>n+Math.max(0,(2*before[i]+dv)*dv)*kg/4,0)
  const rolling=.015*kg*9.81*(Math.abs(s.vl)+Math.abs(s.vr))/2
  s.watts=2+(work/dt+rolling)/.8
  s.energy=Math.max(0,s.energy-s.watts*dt/3600)
  if(!s.energy){s.done=true;s.mode='电量耗尽'}
 }
}
