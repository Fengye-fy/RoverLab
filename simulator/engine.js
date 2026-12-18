const cores = bundles.map(b => {
  const mod = new WebAssembly.Module(Uint8Array.from(atob(b),c=>c.charCodeAt(0)));
  const core = new WebAssembly.Instance(mod,{wasi_snapshot_preview1:{
    random_get(p,n){crypto.getRandomValues(new Uint8Array(core.memory.buffer,p,n));return 0}
  }}).exports;
  core._initialize();
  return core;
});
function simulate({pro,track,rad,mode,kp,ki,kd,speed,width,offset,right,noise}){
  const core=cores[pro];
  const ptr=core.run(track,rad/100,mode,kp,ki,kd,speed,width,offset,right,noise);
  const mem=core.memory.buffer;
  const [n,x,y,count,data,msg]=new Int32Array(mem,ptr,6);
  const chars=new Uint8Array(mem,msg,32);
  const reason=new TextDecoder().decode(chars.slice(0,chars.indexOf(0)));
  const frames=new Float32Array(mem,data,count*21);
  return {x:new Float64Array(mem,x,n),y:new Float64Array(mem,y,n),count,reason,
          frame:i=>frames.subarray(i*21,i*21+21)};
}
