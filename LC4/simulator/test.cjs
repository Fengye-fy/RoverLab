const fs=require('fs'), assert=require('node:assert/strict');
const simulate=new Function(['core.js','engine.js'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n')+'\nreturn simulate')();
const base={pro:0,track:1,rad:25,mode:1,kp:.3,ki:0,kd:.01,speed:480,width:18,offset:0,right:100,noise:25};
for(const track of [0,1])for(const speed of [350,480,620]){
 const r=simulate({...base,track,mode:track,speed}),f=r.frame(r.count-1);
 console.log(track?'R250':'Wide',speed,r.reason,...[0,10,11,12].map(i=>f[i].toFixed(2)));
 assert.equal(r.reason,track && speed===620?'TIME':'PASS');assert.equal(f[12],0);
}

