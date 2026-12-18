const fs=require('fs'), assert=require('node:assert/strict');
const simulate=new Function(['core.js','engine.js'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n')+'\nreturn simulate')();
const base={pro:0,track:1,rad:25,mode:1,kp:.3,ki:0,kd:.01,speed:480,width:18,offset:0,right:100,noise:25};
for(const pro of [0,1]) for(const rad of [0,18,20,25,30,35,40]) for(const speed of [350,480,620]){
 const r=simulate({...base,pro,track:+!!rad,rad,speed}), f=r.frame(r.count-1);
 console.log(pro,rad,speed,r.reason,...[0,10,11,12].map(i=>f[i].toFixed(2)));
 assert.equal(r.reason,'PASS');assert.equal(f[12],0);
 if(!rad&&!pro&&speed===480)assert.ok(Math.abs(f[0]-19.58)<.03);
}
assert.notEqual(simulate({...base,mode:0}).reason,'PASS');
const recovery=simulate({...base,offset:65});
assert.equal(recovery.reason,'PASS');
assert.equal(recovery.frame(recovery.count-1)[12],1);
assert.notEqual(simulate({...base,kp:0,kd:0,offset:65}).reason,'PASS');
console.log("42 baseline cases and 3 stress cases passed");
