// Straight-line stack bytecode. No dynamic JS, I/O, imports or loops.
export const sample=`require left right line
param cruise 0.46 0.1 0.75 0.01 m/s
param kp 44 0 100 1 rad/s/m
forward = cruise
yaw = error kp * -1 *`
const ops=new Map([['+',(a,b)=>a+b],['-',(a,b)=>a-b],['*',(a,b)=>a*b],['/',(a,b)=>a/b],['min',Math.min],['max',Math.max],['<',(a,b)=>+(a<b)],['>',(a,b)=>+(a>b)]])
export function compile({name,source,values={}},vehicle){
 if(typeof source!=='string'||source.length>32768)throw Error('请选择 32 KB 内的 .rover 脚本')
 const available=[...new Set(Object.values(vehicle.bindings))],params=[],used=new Set(),code=new Map()
 const signals=new Map([['error','line'],['dist','range'],['vl','left'],['vr','right'],['seen','camera'],['t',null],['speed',null],['stop',null]])
 let line=1
 function fail(msg){throw Error(name+':'+line+' · '+msg)}
 for(const row of source.split(/\r?\n/)){
  const [key,...args]=row.split('#')[0].trim().split(/\s+/)
  if(key==='require'){
   for(const k of args){
    if(!available.includes(k))fail('缺少接口 '+k+'，请在组装或绑定中补齐。可用 '+(available.join(', ')||'无'))
    used.add(k)
   }
  }else if(key==='param'){
   const [k,x,min,max,step,unit]=args
   if(args.length!==6||!/^[a-zA-Z]\w{0,30}$/.test(k)||signals.has(k)||params.some(p=>p.k===k)||![x,min,max,step].every(n=>Number.isFinite(+n))||+min>=+max||+x<+min||+x>+max||+step<=0)fail('需要 param 名称 默认值 下限 上限 正步长 单位，名称不能重复')
   const val=Object.hasOwn(values,k)?values[k]:+x
   if(!Number.isFinite(val)||val<+min||val>+max)fail(k+' 超出范围')
   params.push({k,min:+min,max:+max,step:+step,unit});values[k]=val
  }else if(key){
   if(!['forward','yaw'].includes(key)||args.shift()!=='='||code.has(key))fail('每个输出写一次，例如 forward = speed')
   let depth=0
   const instructions=args.map(t=>{
    if(ops.has(t)){if(--depth<1)fail(t+' 需要两个操作数');return ops.get(t)}
    ++depth
    if(Number.isFinite(+t))return +t
    if(signals.has(t)){const r=signals.get(t);if(r&&!used.has(r))fail('请先 require '+r);return t}
    if(params.some(p=>p.k===t))return t
    fail('未知变量 '+t+'，请先声明 param')
   })
   if(depth!==1||instructions.length>256)fail('表达式需留下一个结果，最多 256 个词')
   code.set(key,{instructions,line})
  }
  line++
 }
 if(!used.has('left')||!used.has('right')||code.size!==2)fail('需 require left right 并输出 forward 和 yaw')
 return {params,values,run(s,settings){
  const env={...values,t:s.t,error:s.error,dist:Number.isFinite(s.dist)?s.dist:999,vl:s.vl,vr:s.vr,seen:({red:1,yellow:2,green:3})[s.seen]||0,speed:settings.speed,stop:settings.stop},cmd={}
  for(const [key,block] of code){
   const stack=[]
   for(const i of block.instructions){
    if(typeof i==='function'){const b=stack.pop();stack.push(i(stack.pop(),b))}
    else stack.push(typeof i==='number'?i:env[i])
   }
   if(!Number.isFinite(stack[0])){line=block.line;fail('输出非有限，请检查除数和传感器')}
   const limit=key==='yaw'?6:2;cmd[key]=Math.max(-limit,Math.min(limit,stack[0]))
  }
  return cmd
 }}
}
