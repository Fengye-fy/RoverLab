// Orbit angles are relative to the chassis. Flight poses use world coordinates.
const orbitDefault=()=>({yaw:.68,pitch:.57,r:.34});
let orbit=orbitDefault(),zoomTo=orbit.r,spinVel={x:0,y:0},flight=null,lastMove=0,drag=null,camTween=null;
const held=new Set(),flyVel=renderer?new THREE.Vector3():null;
const viewport=$('three');
function overview(){
 const distance=Math.max((bounds.w+.45)/camera.aspect,bounds.h+.55)*1.49;
 return {p:new THREE.Vector3(bounds.x,distance*.78,bounds.y+distance*.626),yaw:0,pitch:-.894};
}
// Straight down over the whole track, framed like the 2D map: the start of the opening dive.
function topDown(){
 const span=Math.max(bounds.h+.32,(bounds.w+.42)/camera.aspect);
 const d=span/2/Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
 return {p:new THREE.Vector3(bounds.x,d,bounds.y),q:new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2+1e-4,0,0,'YXZ'))};
}
// Camera moves ease from the current pose; the destination may keep moving (the car drives on).
function tweenCamera(dur,from){
 if(!renderer||reduceMotion.matches)return;
 camTween={p:(from?from.p:camera.position).clone(),q:(from?from.q:camera.quaternion).clone(),t0:performance.now(),dur};
}
function positionCamera(){
 if(cameraMode==='fly'){
   flight??=overview();
   camera.position.copy(flight.p);
   camera.rotation.set(flight.pitch,flight.yaw,0,'YXZ');
 }else{
   const target=new THREE.Vector3(0,.032,-.052).applyQuaternion(car.quaternion).add(car.position);
   const yaw=orbit.yaw+car.rotation.y, horizontal=orbit.r*Math.cos(orbit.pitch);
   camera.position.set(horizontal*Math.sin(yaw),orbit.r*Math.sin(orbit.pitch),horizontal*Math.cos(yaw)).add(target);
   camera.lookAt(target);
 }
 if(camTween){
   const t=Math.min(1,(performance.now()-camTween.t0)/camTween.dur),e=easeInOut(t);
   camera.position.lerpVectors(camTween.p,camera.position.clone(),e);
   camera.quaternion.slerpQuaternions(camTween.q,camera.quaternion.clone(),e);
   if(t>=1)camTween=null;
 }
}
function flip(el,before,dur=560){
 const after=el.getBoundingClientRect();
 if(!after.width||!after.height||!before.width)return;
 el.animate([{transformOrigin:'0 0',transform:`translate(${before.left-after.left}px,${before.top-after.top}px) scale(${before.width/after.width},${before.height/after.height})`},
   {transformOrigin:'0 0',transform:'none'}],{duration:dur,easing:'cubic-bezier(.2,.8,.2,1)'});
}
function switchView(mode,{animate=true,dive=false}={}){
 const flat=$('flat'),motion=animate&&!reduceMotion.matches&&mode!==cameraMode;
 const before=motion?[viewport,flat].map(el=>el.getBoundingClientRect()):null;
 if(motion&&renderer&&cameraMode&&mode)tweenCamera(900);
 cameraMode=mode;held.clear();drag=null;spinVel={x:0,y:0};
 viewport.classList.toggle('mini',!mode);flat.classList.toggle('mini',!!mode);
 $('map').classList.toggle('on',!mode);$('follow').classList.toggle('on',mode===true);
 $('fly').classList.toggle('on',mode==='fly');$('fly').hidden=!renderer;
 $('caption').textContent=mode?'全场俯视':$('follow').textContent;
 $('scale').hidden=$('legend').hidden=!!mode;
 $('camtools').hidden=!mode||!renderer;$('locate').hidden=mode!=='fly';
 $('hint').textContent=mode==='fly'?'拖动转向 · WASD 飞行 · Q 降 E 升 · Shift 加速 · 滚轮前后':'拖动环绕小车 · 松手后会顺势滑行 · 滚轮缩放';
 movePill($('tabs'));
 if(dive&&renderer&&result){sizeRenderer();tweenCamera(1700,topDown())}
 if(result)render(index);
 if(!before)return;
 if(dive){viewport.animate([{opacity:0},{opacity:1}],{duration:380,easing:'ease-out'})}
 else flip(viewport,before[0]);
 flip(flat,before[1]);
 $('caption').animate([{opacity:0},{opacity:0,offset:.6},{opacity:1}],{duration:700});
}
$('map').onclick=$('flat').onclick=()=>switchView(false);
$('follow').onclick=()=>switchView(true);
$('fly').onclick=()=>switchView('fly');
viewport.onclick=()=>{if(!cameraMode)switchView(true)};
$('home').onclick=()=>{
 tweenCamera(750);
 if(cameraMode==='fly')flight=null;else{orbit=orbitDefault();zoomTo=orbit.r;spinVel={x:0,y:0}}
 render(index);
};
$('locate').onclick=()=>{
 tweenCamera(1000);
 const from={p:camera.position.clone(),q:camera.quaternion.clone()};
 const p=car.position.clone().add(new THREE.Vector3(.36,.43,.42));
 camera.position.copy(p);camera.lookAt(car.position);camera.rotation.reorder('YXZ');
 flight={p,yaw:camera.rotation.y,pitch:camera.rotation.x};
 camera.position.copy(from.p);camera.quaternion.copy(from.q);
 render(index);
};
function refreshCamera(){if(!playing)render(index)}
function translateFlight(right,up,forward){
 if(!flight)return;
 const delta=new THREE.Vector3(right,0,-forward).applyEuler(new THREE.Euler(flight.pitch,flight.yaw,0,'YXZ'));
 delta.y+=up;flight.p.add(delta);flight.p.y=Math.max(.012,flight.p.y);
}
// Called every frame: glide after a flick, ease the zoom, accelerate and brake in flight.
function moveCamera(now){
 const dt=clamp((now-lastMove)/1000,0,.06);lastMove=now;
 if(!renderer)return false;
 let moved=!!camTween;
 if(cameraMode===true){
   if(!drag&&Math.abs(spinVel.x)+Math.abs(spinVel.y)>.004){
     const ms=dt*1000;
     orbit.yaw-=spinVel.x*ms*.008;orbit.pitch=clamp(orbit.pitch+spinVel.y*ms*.006,.015,1.56);
     const k=Math.exp(-dt*6.5);spinVel.x*=k;spinVel.y*=k;moved=true;
   }
   if(Math.abs(zoomTo-orbit.r)>orbit.r*.001){orbit.r+=(zoomTo-orbit.r)*(1-Math.exp(-dt*14));moved=true}
 }
 if(cameraMode==='fly'){
   const speed=held.has('ShiftLeft')||held.has('ShiftRight')?3.5:.8;
   const axis=(a,b)=>speed*(Number(held.has('Key'+a))-Number(held.has('Key'+b)));
   flyVel.lerp(new THREE.Vector3(axis('D','A'),axis('E','Q'),axis('W','S')),1-Math.exp(-dt*9));
   if(flyVel.lengthSq()>1e-6){translateFlight(flyVel.x*dt,flyVel.y*dt,flyVel.z*dt);moved=true}
   else flyVel.set(0,0,0);
 }
 return moved;
}
window.addEventListener('keydown',e=>{
 if(cameraMode!=='fly'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||!/^((Key[WASDQE])|Shift(Left|Right))$/.test(e.code))return;
 if(e.target.matches('textarea,input[type=text],input[type=number],[contenteditable=true]'))return;
 if(!e.code.startsWith('Shift'))e.preventDefault();
 held.add(e.code);
});
window.addEventListener('keyup',e=>held.delete(e.code));
window.addEventListener('blur',()=>{held.clear();drag=null});
viewport.onpointerdown=e=>{
 if(!renderer||!cameraMode||e.button!==0||drag)return;
 viewport.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp};spinVel={x:0,y:0};
};
viewport.onpointermove=e=>{
 if(drag?.id!==e.pointerId)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y,dt=clamp(e.timeStamp-drag.t,8,100);
 drag.x=e.clientX;drag.y=e.clientY;drag.t=e.timeStamp;
 if(cameraMode==='fly'){
   flight.yaw-=dx*.005;flight.pitch=clamp(flight.pitch-dy*.005,-1.569,1.569);
 }else{
   orbit.yaw-=dx*.008;orbit.pitch=clamp(orbit.pitch+dy*.006,.015,1.56);
   spinVel.x=clamp(spinVel.x*.4+dx/dt*.6,-3,3);spinVel.y=clamp(spinVel.y*.4+dy/dt*.6,-3,3);
 }
 refreshCamera();
};
viewport.onlostpointercapture=viewport.onpointercancel=viewport.onpointerup=e=>{
 if(drag&&e.timeStamp-drag.t>120)spinVel={x:0,y:0};
 drag=null;
};
document.getElementById('scene').addEventListener('wheel',e=>{
 if(!renderer||!cameraMode||e.ctrlKey)return;
 e.preventDefault();
 const delta=clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?400:1),-240,240);
 if(cameraMode==='fly')translateFlight(0,0,-delta*.0015);
 else zoomTo=clamp(zoomTo*Math.exp(delta*.0015),.145,3.5);
 refreshCamera();
},{passive:false});
