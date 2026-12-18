let result,params,index=0,playing=false,last=0,elapsed=0,rate=1,ghost=null,hover=-1,segments=[],chartCache=null,busy=false,introTimer=null;
const controls=[
 ['speed','基础速度',200,850,10,480],['kp','Kp',0,.8,.01,.3],['ki','Ki',0,.5,.01,0],['kd','Kd',0,.04,.001,.01],
 ['rad','半径 cm',18,40,1,25],['width','线宽 mm',8,32,1,18],['offset','偏移 mm',-65,65,1,0],
 ['right','右轮 %',65,135,1,100],['noise','ADC 噪声',0,500,5,25]
];
const fmt=(id,v)=>v.toFixed(id==='kd'?3:id.startsWith('k')?2:0);
controls.forEach(([id,label,min,max,step,value],j)=>{
 $(j<4?'pid':'env').insertAdjacentHTML('beforeend',`<label class="slider"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><input type="number" id="${id}Val" min="${min}" max="${max}" step="${step}" value="${fmt(id,value)}" aria-label="${label}"></label>`);
});
function sync(typing){
 const p={track:+$('track').value,pro:+$('pro').value,mode:+$('mode').checked};
 for(const [id,,min,max] of controls){
   const r=$(id);p[id]=+r.value;
   r.style.setProperty('--p',(p[id]-min)/(max-min)*100+'%');
   if($(id+'Val')!==typing)$(id+'Val').value=fmt(id,p[id]);
 }
 $('rad').parentElement.hidden=!p.track;
 let dirty=0;
 for(const k in p){
   const d=!!params&&p[k]!==params[k]&&!(k==='rad'&&!p.track);
   $(k).closest('label').classList.toggle('dirty',d);dirty+=d;
 }
 $('apply').classList.toggle('pending',dirty>0);
 if(!busy)$('apply').textContent=dirty?`应用 ${dirty} 项改动并运行`:'重新运行';
 $('note').textContent=dirty?'画面仍是上次的仿真结果':'控制周期 2 ms · 运动步长 0.5 ms';
 $('note').classList.toggle('warn',dirty>0);
 return p;
}
$('config').addEventListener('input',e=>{
 const t=e.target;
 if(t.type==='number'&&t.value!=='')$(t.id.slice(0,-3)).value=t.value;
 sync(t.type==='number'?t:null);
});
$('config').addEventListener('change',e=>{if(e.target.type==='number')sync()});
$('defaults').onclick=()=>{$('config').reset();sync()};
$('bars').innerHTML=Array.from({length:7},(_,j)=>`<div><span><u id="s${j}"></u></span>S${j+1}</div>`).join('');
const metricDefs=[['左轮','m/s',4,2],['右轮','m/s',5,2],['当前偏差','mm',9,1],['循迹峰值','mm',10,1],['丢线搜索','次',12,0]];
$('metrics').innerHTML=metricDefs.map(([t,u],j)=>`<div>${t} <small>${u}</small><b id="m${j}"></b></div>`).join('');
const reasons={PASS:'通过',MISSED:'未完成双环',TIME:'40 秒超时',STOP:'丢线停车','SEARCH LIMIT':'搜索超限','RING ERROR':'绕环异常','LEFT ENCODER':'左编码器异常','RIGHT ENCODER':'右编码器异常'};
const bandColor={track:'#7fcfb2',ringL:'#2f7fc8',ringR:'#7c5bd3',cross:'#d99a1e',search:'#c8462b',fail:'#c8462b'};
function stateOf(f){
 if(f[8]===2)return['search','丢线搜索'];
 if(f[13])return f[13]<0?['ringL','左环']:['ringR','右环'];
 if(f[8]===1)return['cross','过横线'];
 if(f[8]===3)return['fail','停车'];
 return['track','循迹中'];
}
function setState(tone,text){
 const el=$('state');
 if(el.textContent===text&&el.dataset.tone===tone)return;
 el.textContent=text;el.dataset.tone=tone;
 el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');
}
// Timeline bands: one colour per controller state, played part solid.
function buildSegments(){
 segments=[];let cur=null;
 for(let j=0;j<result.count;j++){
   const tone=stateOf(result.frame(j))[0];
   if(cur?.tone===tone)cur.b=j;else segments.push(cur={tone,a:j,b:j});
 }
}
function drawBands(){
 const {c,w,h}=fit($('bands')),n=Math.max(1,result.count-1),X=j=>w*j/n,px=X(index);
 c.clearRect(0,0,w,h);
 for(const s of segments){
   const x0=X(s.a),x1=Math.max(X(s.b+1),x0+(s.tone==='track'?0:2.5));
   c.fillStyle=bandColor[s.tone];c.globalAlpha=s.tone==='track'?.28:.4;c.fillRect(x0,0,x1-x0,h);
   if(x0<px){c.globalAlpha=1;c.fillRect(x0,0,Math.min(x1,px)-x0,h)}
 }
 c.globalAlpha=1;
}
// Error chart: static curves are cached; playhead and hover are drawn on top each frame.
const chartL=30;
function chartGeom(w,h){
 const T=result.end[0],top=7,bot=h-7;
 return {X:t=>chartL+(w-chartL-3)*clamp(t/T,0,1),Y:v=>bot-(bot-top)*Math.min(1,v/result.max),bot};
}
function buildChart(w,h){
 const cv=document.createElement('canvas'),d=Math.min(2,devicePixelRatio);
 cv.width=w*d;cv.height=h*d;const c=cv.getContext('2d');c.scale(d,d);
 const {X,Y,bot}=chartGeom(w,h);
 c.font='11px Bahnschrift,Consolas,monospace';c.textBaseline='middle';
 for(let j=0;j<=2;j++){
   const y=Math.round(Y(result.max*j/2))+.5;
   c.fillStyle='#8a9b97';c.fillText((result.max*j/2).toFixed(0),0,y);
   c.fillStyle='#e6ecea';c.fillRect(chartL,y,w-chartL,1);
 }
 if(ghost){
   c.beginPath();for(let k=0;k<ghost.err.length;k+=2)if(ghost.err[k]<=result.end[0])c.lineTo(X(ghost.err[k]),Y(ghost.err[k+1]));
   c.setLineDash([3,3]);c.strokeStyle='#97a7a3';c.lineWidth=1;c.stroke();c.setLineDash([]);
 }
 c.beginPath();c.moveTo(X(0),bot);
 for(let j=0;j<result.count;j+=3){const f=result.frame(j);c.lineTo(X(f[0]),Y(f[9]))}
 c.lineTo(X(result.end[0]),bot);c.closePath();
 const g=c.createLinearGradient(0,0,0,bot);g.addColorStop(0,'#00b48a40');g.addColorStop(1,'#00b48a00');
 c.fillStyle=g;c.fill();
 c.beginPath();for(let j=0;j<result.count;j+=3){const f=result.frame(j);c.lineTo(X(f[0]),Y(f[9]))}
 c.lineWidth=1.5;c.strokeStyle='#139a76';c.lineJoin='round';c.stroke();
 return cv;
}
function plot(){
 const {c,w,h}=fit($('chart'));
 if(chartCache?.w!==w||chartCache.h!==h||chartCache.r!==result)chartCache={w,h,r:result,cv:buildChart(w,h)};
 c.clearRect(0,0,w,h);c.drawImage(chartCache.cv,0,0,w,h);
 const {X,Y}=chartGeom(w,h),f=result.frame(index),x=X(f[0]);
 c.fillStyle='#ffffffa8';c.fillRect(x,0,w-x,h);
 c.fillStyle='#ef8a2b';c.fillRect(x-1,0,2,h);
 c.beginPath();c.arc(x,Y(f[9]),3.5,0,7);c.fill();c.lineWidth=1.5;c.strokeStyle='#fff';c.stroke();
 if(hover<0)return;
 const hf=result.frame(hover),hx=X(hf[0]),label=`${hf[0].toFixed(2)} s · ${hf[9].toFixed(1)} mm`;
 c.fillStyle='#14251f55';c.fillRect(Math.round(hx),0,1,h);
 c.font='12px Bahnschrift,"Segoe UI",sans-serif';const tw=c.measureText(label).width+12;
 const bx=clamp(hx+8,chartL,w-tw);
 c.fillStyle='#14251f';c.beginPath();c.roundRect(bx,2,tw,20,5);c.fill();
 c.fillStyle='#fff';c.textBaseline='middle';c.fillText(label,bx+6,12);
}
function frameAt(t){return clamp(Math.round(t/result.end[0]*(result.count-1)),0,result.count-1)}
function draw(){
 const f=result.frame(index),end=index===result.count-1;
 $('time').value=index;
 $('clock').innerHTML=`<b>${f[0].toFixed(2)}</b> / ${result.end[0].toFixed(2)} s`;
 if(end)setState(result.reason==='PASS'?'pass':'fail',reasons[result.reason]||result.reason);
 else if(!playing)setState('idle',index?'已暂停':'就绪');
 else setState(...stateOf(f));
 $('play').classList.toggle('on',playing);
 $('playText').textContent=playing?'暂停':end?'重播':index?'继续':'开始';
 metricDefs.forEach(([,,k,d],j)=>$('m'+j).textContent=f[k].toFixed(d));
 $('m2').dataset.tone=f[9]<5?'':f[9]<15?'warn':'bad';
 for(let j=0;j<7;j++){
   const u=$('s'+j);u.style.height=Math.max(2,f[14+j]/10)+'%';u.classList.toggle('on',f[14+j]>350);
   u.parentNode.title=f[14+j]+' / 1000';
 }
 render(index);plot();drawBands();
}
function seek(j,run=false){
 playing=run;index=clamp(Math.round(j),0,result.count-1);elapsed=index*2;last=performance.now();draw();
}
function togglePlay(){seek(index===result.count-1?0:index,!playing)}
function tick(now){
 const moved=moveCamera(now);
 if(playing){
   elapsed+=Math.max(0,now-last)*rate;last=now;
   index=Math.min(result.count-1,Math.floor(elapsed/2));
   if(index===result.count-1)playing=false;
   draw();
 }else if(moved||revealing(now))render(index);
 requestAnimationFrame(tick);
}
function snapshot(){
 const traj=[],err=[];
 for(let j=0;j<result.count;j+=5){const f=result.frame(j);traj.push(f[1],-f[2])}
 for(let j=0;j<result.count;j+=3){const f=result.frame(j);err.push(f[0],f[9])}
 return {params,end:result.end,max:result.max,traj:Float32Array.from(traj),err:Float32Array.from(err)};
}
function countUp(el,from,to,d){
 if(reduceMotion.matches||from===to)return el.textContent=to.toFixed(d);
 const t0=performance.now();
 const step=now=>{const t=Math.min(1,(now-t0)/750);el.textContent=(from+(to-from)*(1-Math.pow(1-t,3))).toFixed(d);if(t<1)requestAnimationFrame(step)};
 requestAnimationFrame(step);
}
function showOutcome(prev){
 const f=result.end,ok=result.reason==='PASS',v=$('verdict');
 v.textContent=reasons[result.reason]||result.reason;v.className=ok?'':'bad';void v.offsetWidth;v.classList.add('stamp');
 const rows=[['用时','s',0,2],['均方根偏差','mm',11,2],['循迹峰值','mm',10,1],['丢线搜索','次',12,0]];
 $('outcome').innerHTML=rows.map(([t,u,k,d],j)=>{
   let chip='';
   if(ghost){
     const dv=f[k]-ghost.end[k],tiny=Math.abs(dv)<.5*Math.pow(10,-d);
     chip=`<span class="delta ${tiny?'':dv<0?'better':'worse'}">${tiny?'持平':(dv<0?'↓ ':'↑ ')+Math.abs(dv).toFixed(d)}</span>`;
   }
   return `<div><dt>${t}</dt><dd><span id="o${j}">0</span><small>${u}</small>${chip}</dd></div>`;
 }).join('');
 rows.forEach(([,,k,d],j)=>countUp($('o'+j),prev?prev.end[k]:0,f[k],d));
 const name=$('pro').selectedOptions[0].textContent+' · '+$('track').selectedOptions[0].textContent+(params.track?` R${params.rad} cm`:'');
 $('compare').textContent=ghost?name+'。虚线是上次结果，箭头为相对上次的变化。':prev?name+'。赛道变了，不与上次对比。':name+'。拖动时间轴或点击曲线可跳到任意时刻。';
}
function run(){
 const p=sync(),prev=result?snapshot():null;
 params=p;result=simulate(params);result.end=result.frame(result.count-1).slice();
 const same=prev&&prev.params.track===p.track&&(!p.track||prev.params.rad===p.rad);
 ghost=same?prev:null;
 result.max=10;for(let j=0;j<result.count;j++)result.max=Math.max(result.max,Math.ceil(result.frame(j)[9]/10)*10);
 if(ghost)result.max=Math.max(result.max,ghost.max);
 const newTrack=!bounds||bounds.track!==p.track||bounds.rad!==p.rad;
 index=0;updateTrack(result);buildSegments();chartCache=null;
 if(newTrack&&prev)revealTrack(700);
 $('time').max=result.count-1;
 $('title').textContent=$('track').selectedOptions[0].textContent;
 $('ghostKey').hidden=$('chartKey').hidden=!ghost;
 showOutcome(prev);sync();
 return newTrack&&prev;
}
// Run on demand: show the computing state for at least one sweep, then play from the start.
// A new track is sketched first, so playback waits until the car has landed on it.
let runToken=0;
function apply(){
 if(busy)return;
 busy=true;endIntro(false);
 const btn=$('apply'),t0=performance.now(),token=++runToken;
 btn.disabled=true;btn.classList.add('busy');btn.textContent='计算中…';$('busy').hidden=false;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
   const sketched=run();seek(0);
   const shown=t0+420,start=Math.max(shown,sketched?reveal.t0+reveal.dur*1.35:0);
   setTimeout(()=>{busy=false;btn.disabled=false;btn.classList.remove('busy');$('busy').hidden=true;sync()},Math.max(0,shown-performance.now()));
   setTimeout(()=>{if(token===runToken&&!playing&&index===0)seek(0,true)},Math.max(0,start-performance.now()));
 }));
}
$('config').onsubmit=e=>{e.preventDefault();apply()};
$('time').oninput=e=>seek(+e.target.value,playing);
$('play').onclick=togglePlay;
$('reset').onclick=()=>seek(0);
$('rate').onclick=e=>{const b=e.target.closest('button');if(b)setRate(b)};
function setRate(b){
 rate=+b.dataset.v;
 for(const x of $('rate').querySelectorAll('button'))x.classList.toggle('on',x===b);
 movePill($('rate'));
}
const tl=$('timeline');
tl.onpointermove=e=>{
 const r=tl.getBoundingClientRect(),x=clamp(e.clientX-r.left,8,r.width-8);
 const f=result.frame(Math.round((x-8)/(r.width-16)*(result.count-1)));
 $('tip').textContent=`${f[0].toFixed(2)} s · ${stateOf(f)[1]}`;$('tip').style.left=x+'px';
};
const chart=$('chart');
const chartFrame=e=>{const r=chart.getBoundingClientRect();return frameAt((e.clientX-r.left-chartL)/(r.width-chartL-3)*result.end[0])};
chart.onpointerdown=e=>{chart.setPointerCapture(e.pointerId);seek(chartFrame(e),playing)};
chart.onpointermove=e=>{hover=chartFrame(e);if(chart.hasPointerCapture(e.pointerId))seek(hover,playing);else if(!playing)plot()};
chart.onpointerleave=()=>{hover=-1;if(!playing)plot()};
$('csv').onclick=()=>{
 const rows=['t_s,x_m,y_m,heading_rad,left_mps,right_mps,left_cmd,right_cmd,status,error_mm,tracking_peak_mm,rms_mm,search_count,ring_side,S1,S2,S3,S4,S5,S6,S7,'+Object.keys(params)+',result'];
 for(let j=0;j<result.count;j++)rows.push(result.frame(j).join(',')+','+Object.values(params)+','+result.reason);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv'}));a.download='LineCar-'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
// Keyboard: the page is a player first. A focused field keeps only the keys it actually uses,
// so Space still plays after dragging a parameter slider.
function fieldOwns(e){
 const t=e.target;
 if(t.matches('select,textarea,input[type=number],input[type=text]'))return true;
 if(t.matches('#config input[type=range]'))return /^(Arrow|Home|End|Page)/.test(e.key);
 if(t.matches('input[type=checkbox]'))return e.code==='Space'||e.key==='Enter';
 return false;
}
window.addEventListener('keydown',e=>{
 if(introTimer!==null&&!e.repeat)endIntro(false);
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();$('config').requestSubmit();return}
 if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||fieldOwns(e)||!result)return;
 const sec=e.shiftKey?1:.1,frames=sec/result.end[0]*(result.count-1),rates=[...$('rate').querySelectorAll('button')],r=rates.findIndex(b=>b.classList.contains('on'));
 const act={
   Space:togglePlay,ArrowLeft:()=>seek(index-frames,playing),ArrowRight:()=>seek(index+frames,playing),
   Home:()=>seek(0),End:()=>seek(result.count-1),
   BracketLeft:()=>setRate(rates[Math.max(0,r-1)]),BracketRight:()=>setRate(rates[Math.min(rates.length-1,r+1)]),
   Digit1:()=>switchView(false),Digit2:()=>switchView(true),Digit3:()=>renderer&&switchView('fly')
 }[e.code];
 if(!act)return;
 e.preventDefault();act();
});
window.addEventListener('keyup',e=>{if(e.code==='Space'&&!fieldOwns(e))e.preventDefault()});
// Opening: sketch the track on the map, land the car, then dive the 3D camera down to it.
function startIntro(){
 if(reduceMotion.matches||!renderer){switchView(!!renderer,{animate:false});return}
 switchView(false,{animate:false});
 viewport.classList.add('veiled');$('caption').hidden=true;$('skip').hidden=false;
 revealTrack(1000);
 introTimer=setTimeout(()=>endIntro(true),1700);
}
function endIntro(dive){
 if(introTimer===null)return;
 clearTimeout(introTimer);introTimer=null;
 $('skip').hidden=true;$('caption').hidden=false;
 if(!dive){reveal.t0=-1e9;viewport.classList.remove('veiled');switchView(true,{animate:false});return}
 viewport.classList.remove('veiled');switchView(true,{dive:true});
}
$('skip').onclick=()=>endIntro(false);
document.addEventListener('pointerdown',()=>endIntro(false),true);
$('scene').addEventListener('wheel',()=>endIntro(false),{capture:true,passive:true});
new ResizeObserver(()=>{if(!result)return;chartCache=null;movePill($('tabs'));movePill($('rate'));draw()})
 .observe(document.querySelector('.stage'));
run();seek(0);startIntro();
movePill($('rate'));
requestAnimationFrame(()=>{for(const g of document.querySelectorAll('.seg'))g.classList.add('ready')});
requestAnimationFrame(tick);
photo.onload=()=>draw();
