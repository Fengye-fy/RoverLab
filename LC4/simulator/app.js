let result,params,index=0,playing=false,last=0,elapsed=0;
const controls=[
 ['speed','基础速度',200,850,10,350],['kp','Kp',0,.8,.01,.3],['ki','Ki',0,.5,.01,0],['kd','Kd',0,.04,.001,.01],
 ['rad','半径 cm',18,40,1,25],['width','线宽 mm',8,32,1,18],['offset','偏移 mm',-65,65,1,0],
 ['right','右轮 %',65,135,1,100],['noise','ADC 噪声',0,500,5,25]
];
controls.forEach(([id,label,min,max,step,value],j)=>{
 $(j<4?'pid':'env').insertAdjacentHTML('beforeend',`<label class="slider">${label}<input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><output id="${id}Val"></output></label>`);
});
function sync(){
 const p={track:+$('track').value,pro:+$('pro').value,mode:+$('mode').checked};
 for(const [id] of controls){p[id]=+$(id).value;$(id+'Val').textContent=p[id].toFixed(id==='kd'?3:id.startsWith('k')?2:0)}
 $('rad').parentElement.hidden=!p.track;
 $('note').textContent=JSON.stringify(p)===JSON.stringify(params)?'控制周期 2 ms · 运动步长 0.5 ms':'设置待应用，画面仍为上次仿真';
 return p;
}
$('config').oninput=sync;
$('defaults').onclick=()=>{$('config').reset();sync()};
$('bars').innerHTML=Array.from({length:7},(_,j)=>`<div><span><u id="s${j}"></u></span>S${j+1}</div>`).join('');
$('metrics').innerHTML=['左轮 m/s','右轮 m/s','当前偏差 mm','循迹峰值 mm','丢线搜索 次'].map((t,j)=>`<div>${t}<b id="m${j}"></b></div>`).join('');
function plot(){
 const {c,w,h}=fit($('chart'));c.clearRect(0,0,w,h);
 c.font='11px Consolas';c.fillStyle='#7f938e';c.textBaseline='middle';
 for(let j=0;j<=2;j++){
  const y=h-7-(h-14)*j/2;c.fillText((result.max*j/2).toFixed(0),0,y);
  c.fillStyle='#e7eceb';c.fillRect(29,y,w-29,1);c.fillStyle='#7f938e';
 }
 c.beginPath();const X=j=>29+(w-31)*j/Math.max(1,result.count-1);
 for(let j=0;j<result.count;j+=3)c.lineTo(X(j),h-7-result.frame(j)[9]/result.max*(h-14));
 c.lineWidth=1.5;c.strokeStyle='#159678';c.stroke();c.fillStyle='#ffffff99';c.fillRect(X(index),0,w,h);
 c.fillStyle='#ef8939';c.fillRect(X(index),0,2,h);
}
const reasons={PASS:'通过',MISSED:'未完成双环',TIME:'65 秒超时',STOP:'丢线停车','SEARCH LIMIT':'搜索超限','RING ERROR':'绕环异常','LEFT ENCODER':'左编码器异常','RIGHT ENCODER':'右编码器异常'};
function draw(){
 const f=result.frame(index);
 $('time').value=index;$('clock').textContent=f[0].toFixed(2)+' / '+result.end[0].toFixed(2)+' s';
 $('state').textContent=index===result.count-1?reasons[result.reason]:!playing?(index?'已暂停':'就绪'):f[8]===2?'丢线搜索':f[13]?(f[13]<0?'左环':'右环'):f[8]===1?'过横线':'循迹中';
 $('play').textContent=playing?'Ⅱ　暂停':index===result.count-1?'▶　重播':index?'▶　继续':'▶　开始';
 [4,5,9,10,12].forEach((k,j)=>$('m'+j).textContent=f[k].toFixed([2,2,1,1,0][j]));
 for(let j=0;j<7;j++){
   $('s'+j).style.height=Math.max(2,f[14+j]/10)+'%';$('s'+j).parentNode.title=f[14+j]+' / 1000';
 }
 render(index);plot();
}
function seek(j,run=false){
 playing=run;index=j;elapsed=j*2;last=performance.now();draw();
}
function tick(now){
 const moved=moveCamera(now);
 if(moved&&!playing)render(index);
 if(playing){
   elapsed+=Math.max(0,now-last)*parseFloat($('rate').value);last=now;
   index=Math.min(result.count-1,Math.floor(elapsed/2));
   if(index===result.count-1)playing=false;
   draw();
 }
 requestAnimationFrame(tick);
}
function run(auto){
 const old=result?.end.slice(),same=params?.track===+$('track').value;
 params=sync();sync();result=simulate(params);result.end=result.frame(result.count-1);
 result.max=10;for(let j=0;j<result.count;j++)result.max=Math.max(result.max,Math.ceil(result.frame(j)[9]/10)*10);
 index=0;updateTrack(result);switchView(cameraMode);$('time').max=result.count-1;
 $('title').textContent=params.track?'相切双环':'宽弯赛道';
 const f=result.end;
 $('outcome').innerHTML=`<strong class="${result.reason==='PASS'?'':'bad'}">${reasons[result.reason]}</strong>　${params.pro?'LC4':'LC4'} · ${f[0].toFixed(2)} s<br>均方根偏差 ${f[11].toFixed(2)} mm　搜索 ${f[12]} 次`;
 $('compare').textContent=same?'上次用时 '+old[0].toFixed(2)+' s · 均方根 '+old[11].toFixed(2)+' mm':'仿真已计算完成，可拖动时间轴查看。';
 seek(0,auto);
}
$('config').onsubmit=e=>{e.preventDefault();run(true)};
$('time').oninput=e=>seek(+e.target.value);
$('play').onclick=()=>seek(index===result.count-1?0:index,!playing);
$('reset').onclick=()=>seek(0);
$('csv').onclick=()=>{
 const rows=['t_s,x_m,y_m,heading_rad,left_mps,right_mps,left_cmd,right_cmd,status,error_mm,tracking_peak_mm,rms_mm,search_count,ring_side,S1,S2,S3,S4,S5,S6,S7,'+Object.keys(params)+',result'];
 for(let j=0;j<result.count;j++)rows.push(result.frame(j).join(',')+','+Object.values(params)+','+result.reason);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv'}));a.download='LC4-'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
switchView(!!renderer);run(false);requestAnimationFrame(tick);
window.onresize=()=>draw();


