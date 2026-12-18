import assert from 'node:assert/strict'
import {hardware,driveStep,captureDue} from './src/hardware.js'
const part=(family,params)=>({family,params})
const v={radius:32.5,instances:[
 {...part('motor',{torqueNm:.01}),position:[-50,32,0]},
 {...part('motor',{torqueNm:.01}),position:[50,32,0]},
 part('battery',{volts:12,mAh:1000}),part('wheel',{friction:.8}),
 part('camera',{pixelsX:320,pixelsY:200,fps:30}),
 part('board',{MHz:15,cyclesPerFrame:1e6})
]}
function step(grams=500){
 const model=hardware(v,grams),s={energy:model.wh,vl:0,vr:0}
 driveStep(s,v,model,.01,1,1)
 assert.ok(s.energy<12&&s.energy>11.99)
 return s.vl
}
const a=step()
assert.equal(step(1000),a/2)
v.instances[0].params.torqueNm=.02
assert.equal(step(),2*a)
v.instances[3].params.friction=.1
assert.ok(step()<a)
for(const [cpu,expected] of [[15,15],[100,30]]){
 v.instances[5].params.MHz=cpu
 const hw=hardware(v,500)
 assert.equal(Array.from({length:100},(_,i)=>captureDue(i,hw.fps)).filter(Boolean).length,expected)
}
const s={vl:0,vr:0,energy:1e-9}
driveStep(s,v,hardware(v,500),.01,1,1)
assert.equal(s.done,true)
console.log('mass, torque, traction, energy exhaustion and sensor timing passed')
