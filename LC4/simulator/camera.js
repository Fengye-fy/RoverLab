// Orbit angles are relative to the chassis. Flight poses use world coordinates.
const orbitDefault=()=>({yaw:.68,pitch:.57,r:.53});
let orbit=orbitDefault(),flight=null,lastMove=0,drag=null;
const held=new Set(),clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const viewport=$('three');
function overview(){
 const distance=Math.max((bounds.w+.45)/camera.aspect,bounds.h+.55)*1.49;
 return {p:new THREE.Vector3(bounds.x,distance*.78,bounds.y+distance*.626),yaw:0,pitch:-.894};
}
function positionCamera(){
 if(cameraMode==='fly'){
   flight??=overview();
   camera.position.copy(flight.p);
   camera.rotation.set(flight.pitch,flight.yaw,0,'YXZ');
 }else{
   const target=new THREE.Vector3(0,.032,-.024).applyQuaternion(car.quaternion).add(car.position);
   const yaw=orbit.yaw+car.rotation.y, horizontal=orbit.r*Math.cos(orbit.pitch);
   camera.position.set(horizontal*Math.sin(yaw),orbit.r*Math.sin(orbit.pitch),horizontal*Math.cos(yaw)).add(target);
   camera.lookAt(target);
 }
}
function switchView(mode){
 cameraMode=mode;held.clear();drag=null;
 viewport.classList.toggle('mini',!mode);$('flat').classList.toggle('mini',!!mode);
 $('map').classList.toggle('on',!mode);$('follow').classList.toggle('on',mode===true);
 $('fly').classList.toggle('on',mode==='fly');$('fly').hidden=!renderer;
 $('caption').textContent=(mode?'全场俯视':$('follow').textContent)+'　↗';
 $('scale').hidden=$('legend').hidden=!!mode;
 $('camtools').hidden=!mode||!renderer;$('locate').hidden=mode!=='fly';
 $('hint').textContent=mode==='fly'?'拖动转向 · WASD 飞行 · Q 降 E 升 · Shift 加速 · 滚轮前后':'拖动环绕小车 · 滚轮缩放';
 if(result)render(index);
}
$('map').onclick=$('flat').onclick=()=>switchView(false);
$('follow').onclick=()=>switchView(true);
$('fly').onclick=()=>switchView('fly');
viewport.onclick=()=>{if(!cameraMode)switchView(true)};
$('home').onclick=()=>{
 if(cameraMode==='fly')flight=null;else orbit=orbitDefault();
 render(index);
};
$('locate').onclick=()=>{
 const p=car.position.clone().add(new THREE.Vector3(.36,.43,.42));
 camera.position.copy(p);camera.lookAt(car.position);camera.rotation.reorder('YXZ');
 flight={p,yaw:camera.rotation.y,pitch:camera.rotation.x};render(index);
};
function refreshCamera(){if(!playing)render(index)}
function translateFlight(right,up,forward){
 const delta=new THREE.Vector3(right,0,-forward).applyEuler(new THREE.Euler(flight.pitch,flight.yaw,0,'YXZ'));
 delta.y+=up;flight.p.add(delta);flight.p.y=Math.max(.012,flight.p.y);
}
function moveCamera(now){
 const dt=clamp((now-lastMove)/1000,0,.06);lastMove=now;
 if(cameraMode!=='fly'||!held.size)return false;
 const speed=dt*(held.has('ShiftLeft')||held.has('ShiftRight')?3.5:.8);
 const axis=(a,b)=>speed*(Number(held.has('Key'+a))-Number(held.has('Key'+b)));
 translateFlight(axis('D','A'),axis('E','Q'),axis('W','S'));return true;
}
window.addEventListener('keydown',e=>{
 if(cameraMode!=='fly'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||!/^((Key[WASDQE])|Shift(Left|Right))$/.test(e.code))return;
 if(e.target.matches('textarea,input[type=text],[contenteditable=true]'))return;
 if(!e.code.startsWith('Shift'))e.preventDefault();
 held.add(e.code);
});
window.addEventListener('keyup',e=>held.delete(e.code));
window.addEventListener('blur',()=>{held.clear();drag=null});
viewport.onpointerdown=e=>{
 if(!renderer||!cameraMode||e.button!==0||drag)return;
 viewport.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};
};
viewport.onpointermove=e=>{
 if(drag?.id!==e.pointerId)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
 if(cameraMode==='fly'){
   flight.yaw-=dx*.005;flight.pitch=clamp(flight.pitch-dy*.005,-1.569,1.569);
 }else{
   orbit.yaw-=dx*.008;orbit.pitch=clamp(orbit.pitch+dy*.006,.015,1.56);
 }
 refreshCamera();
};
viewport.onlostpointercapture=viewport.onpointercancel=viewport.onpointerup=()=>{drag=null};
document.getElementById('scene').addEventListener('wheel',e=>{
 if(!renderer||!cameraMode||e.ctrlKey)return;
 e.preventDefault();
 const delta=clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?400:1),-240,240);
 if(cameraMode==='fly')translateFlight(0,0,-delta*.0015);
 else orbit.r=clamp(orbit.r*Math.exp(delta*.0015),.23,3.5);
 refreshCamera();
},{passive:false});


