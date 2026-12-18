const $=id=>document.getElementById(id);
const photo=new Image();photo.src='car.jpg';
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const easeInOut=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const backOut=t=>1+2.7*Math.pow(t-1,3)+1.7*Math.pow(t-1,2);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
// Track reveal: the black line sketches itself, then labels fade in and the car lands.
let reveal={t0:-1e9,dur:1};
function revealTrack(dur){if(!reduceMotion.matches)reveal={t0:performance.now(),dur}}
const revealing=now=>now<reveal.t0+reveal.dur*1.5+80;
function fit(el){
 const d=Math.min(2,devicePixelRatio),w=el.clientWidth,h=el.clientHeight;
 if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){el.width=w*d;el.height=h*d}
 const c=el.getContext('2d'); c.setTransform(d,0,0,d,0,0);
 return {c,w,h};
}
function movePill(group){
 const b=group.querySelector('button.on:not([hidden])'),p=group.querySelector('.pill');
 if(!b||!b.offsetWidth){p.style.opacity=0;return}
 p.style.opacity=1;p.style.width=b.offsetWidth+'px';p.style.transform=`translateX(${b.offsetLeft}px)`;
}
let cameraMode=false,renderer,scene,camera,car,wheels=[],lights=[],ground,texture,trail,trailMat;
function prepare3D(){
 const T=THREE;
 renderer=new T.WebGLRenderer({canvas:$('three'),antialias:true});
 renderer.setPixelRatio(Math.min(2,devicePixelRatio));
 scene=new T.Scene();scene.background=new T.Color(0xe7eeed);
 camera=new T.PerspectiveCamera(43,1,.002,200);
 scene.add(new T.HemisphereLight(0xffffff,0xb4ccd4,2));
 const sun=new T.DirectionalLight(0xfff7e6,2.2);sun.position.set(2,4,1);scene.add(sun);
 car=new T.Group();scene.add(car);
 function mesh(parent,geo,color,x=0,y=0,z=0){
   const m=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.7}));
   m.position.set(x,y,z);parent.add(m);return m;
 }
 // STEP axes in mm: right, up, backward. Wheel pivots sit on the drive axle.
 parts.forEach(([p,idx],i)=>{
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(idx);geo.computeVertexNormals();
   let color=i<4?0xe89732:i<6?0xffc328:i<9?0x22282f:i===9||i===40?0x087453:i>=68?0xffc459:i===10?0x1867a0:0x26313b;
   const m=mesh(car,geo,color);
   if(i===6||i===7){
     geo.translate(0,-32.5,0);m.position.y=32.5;wheels.push(m);
     const side=i===6?-1:1;
     for(let j=0;j<24;j++){
       const a=j*Math.PI/12;
       mesh(m,new T.BoxGeometry(24,1.4,3),0x3a4248,side*61,32*Math.cos(a),32*Math.sin(a)).rotation.x=a;
     }
     mesh(m,new T.CylinderGeometry(16,16,2,32),0xffb62a,side*74,0,0).rotation.z=Math.PI/2;
     mesh(m,new T.CylinderGeometry(4,4,3,16),0x4a5154,side*75,0,0).rotation.z=Math.PI/2;
   }
 });
 for(let i=0;i<7;i++)lights.push(mesh(car,new T.SphereGeometry(3.7,12,8),0x354347,(i-3)*12.7,25,-125));
 car.scale.setScalar(.001);
 const shade=document.createElement('canvas');shade.width=shade.height=128;
 const sc=shade.getContext('2d'),g=sc.createRadialGradient(64,64,10,64,64,64);
 g.addColorStop(0,'#10212c80');g.addColorStop(1,'#10212c00');sc.fillStyle=g;sc.fillRect(0,0,128,128);
 const shadow=new T.Mesh(new T.PlaneGeometry(210,260),new T.MeshBasicMaterial({map:new T.CanvasTexture(shade),transparent:true,depthWrite:false}));
 shadow.rotation.x=-Math.PI/2;shadow.position.set(0,.6,-37);car.add(shadow);
 const tile=document.createElement('canvas');tile.width=tile.height=4096;
 texture=new T.CanvasTexture(tile);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
 ground=new T.Mesh(new T.PlaneGeometry(5,5),new T.MeshBasicMaterial({map:texture}));
 ground.rotation.x=-Math.PI/2;scene.add(ground);
 const grid=new T.GridHelper(160,1600,0xb9ccca,0xd3dfdc);
 grid.position.y=-.001;scene.add(grid);
 scene.fog=new T.FogExp2(0xe7eeed,.04);
 // Wheel-axle trail: a ribbon on the floor whose last second glows and then cools down.
 trailMat=new T.ShaderMaterial({
   transparent:true,depthWrite:false,side:T.DoubleSide,
   uniforms:{uNow:{value:0},uCool:{value:new T.Color(0x00a07a)},uHot:{value:new T.Color(0x2bffc0)}},
   vertexShader:`attribute float aT;attribute float aS;varying float vT;varying float vS;
void main(){vT=aT;vS=aS;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
   fragmentShader:`uniform float uNow;uniform vec3 uCool;uniform vec3 uHot;varying float vT;varying float vS;
void main(){
 if(vT>uNow)discard;
 float hot=1.0-smoothstep(0.0,1.1,uNow-vT);
 float edge=1.0-smoothstep(0.35,1.0,abs(vS));
 gl_FragColor=vec4(mix(uCool,uHot,hot),(0.42+0.53*hot)*edge);
 #include <colorspace_fragment>
}`
 });
}
try{prepare3D()}catch(err){
 console.warn(err);renderer=null;$('three').replaceWith(Object.assign(document.createElement('canvas'),{id:'three'}));
 $('follow').textContent='放大跟车';
}
function buildTrail(r){
 if(!renderer)return;
 const T=THREE;
 if(trail){scene.remove(trail);trail.geometry.dispose()}
 const pts=[];
 for(let i=0;i<r.count;i+=2){const f=r.frame(i);pts.push(f[1],-f[2],f[0])}
 const n=pts.length/3,pos=new Float32Array(n*6),at=new Float32Array(n*2),as=new Float32Array(n*2),idx=[],w=.0045;
 for(let k=0;k<n;k++){
   const k0=Math.max(0,k-2),k1=Math.min(n-1,k+2);
   let dx=pts[3*k1]-pts[3*k0],dz=pts[3*k1+1]-pts[3*k0+1];const L=Math.hypot(dx,dz);
   if(L<1e-7){dx=1;dz=0}else{dx/=L;dz/=L}
   const x=pts[3*k],z=pts[3*k+1];
   pos.set([x-dz*w,.0004,z+dx*w,x+dz*w,.0004,z-dx*w],k*6);
   at[2*k]=at[2*k+1]=pts[3*k+2];as[2*k]=-1;as[2*k+1]=1;
   if(k<n-1){const a=2*k;idx.push(a,a+1,a+2,a+1,a+3,a+2)}
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.BufferAttribute(pos,3));
 geo.setAttribute('aT',new T.BufferAttribute(at,1));
 geo.setAttribute('aS',new T.BufferAttribute(as,1));
 geo.setIndex(idx);
 trail=new T.Mesh(geo,trailMat);trail.frustumCulled=false;trail.renderOrder=1;scene.add(trail);
}
let path,bounds,spin;
function updateTrack(r){
 if(!bounds || bounds.track!==params.track || bounds.rad!==params.rad) flight=null;
 path=new Path2D();r.x.forEach((x,i)=>path.lineTo(x,-r.y[i]));
 const x1=Math.min(...r.x),x2=Math.max(...r.x),y1=-Math.max(...r.y),y2=-Math.min(...r.y);
 bounds={track:params.track,rad:params.rad,x:(x1+x2)/2,y:(y1+y2)/2,w:x2-x1,h:y2-y1};
 spin=[0,0];
 for(let i=1;i<r.count;i++){
   const a=r.frame(i);
   for(let k=0;k<2;k++)spin.push(spin[2*i+k-2]-a[4+k]*.002/.0325);
 }
 if(renderer){
   const c=texture.image.getContext('2d');c.setTransform(819.2,0,0,819.2,2048-819.2*bounds.x,2048-819.2*bounds.y);
   c.fillStyle='#eff3f2';c.fillRect(-5,-5,10,10);c.lineWidth=.001;c.strokeStyle='#d5dfdd';
   c.beginPath();for(let i=-50;i<=50;i++){c.moveTo(i/10,-5);c.lineTo(i/10,5);c.moveTo(-5,i/10);c.lineTo(5,i/10)}c.stroke();
   c.strokeStyle='#202a30';c.lineWidth=params.width/1000;c.lineJoin='round';c.stroke(path);
   ground.position.set(bounds.x,0,bounds.y);texture.needsUpdate=true;
 }
 buildTrail(r);
}
function polyline(c,from,to,step){
 c.beginPath();
 for(let j=from;j<to;j+=step){const f=result.frame(j);c.lineTo(f[1],-f[2])}
 const f=result.frame(to);c.lineTo(f[1],-f[2]);
}
function mapView(el,i,zoom=false){
 const {c,w,h}=fit(el),a=result.frame(i),b=bounds;
 const room=!zoom&&!cameraMode&&!params.track?w*.7:w;
 const s=zoom?Math.min(w,h)/.38:Math.min(room/(b.w+.42),h/(b.h+.32));
 const X=room/2-s*(zoom?a[1]:b.x),Y=h/2-s*(zoom?-a[2]:b.y);
 const rt=zoom?9:(performance.now()-reveal.t0)/reveal.dur;
 const sketch=easeInOut(clamp(rt,0,1)),fade=clamp((rt-.75)/.4,0,1),land=clamp((rt-.95)/.5,0,1);
 c.fillStyle='#f5f8f7';c.fillRect(0,0,w,h);c.fillStyle='#ccd8d5';
 const unit=s*(zoom?.025:.1);
 for(let x=X%unit;x<w;x+=unit)for(let y=Y%unit;y<h;y+=unit)c.fillRect(x,y,1.6,1.6);
 c.save();c.translate(X,Y);c.scale(s,s);c.lineJoin=c.lineCap='round';
 c.strokeStyle='#222e32';c.lineWidth=Math.max(2/s,params.width/1000);
 if(sketch>=1)c.stroke(path);
 else{
   const n=Math.max(2,Math.floor(result.x.length*sketch));
   c.beginPath();for(let j=0;j<n;j++)c.lineTo(result.x[j],-result.y[j]);c.stroke();
   c.save();c.shadowColor='#00e0a6';c.shadowBlur=22;c.fillStyle='#16d3a0';
   c.beginPath();c.arc(result.x[n-1],-result.y[n-1],5.5/s,0,7);c.fill();c.restore();
 }
 if(ghost&&fade>0){
   c.beginPath();for(let j=0;j<ghost.traj.length;j+=2)c.lineTo(ghost.traj[j],ghost.traj[j+1]);
   c.globalAlpha=.8*fade;c.strokeStyle='#8a9c98';c.lineWidth=Math.max(.0025,1.4/s);c.setLineDash([6/s,5/s]);c.stroke();
   c.setLineDash([]);c.globalAlpha=1;
 }
 if(i>0){
   polyline(c,0,i,5);c.strokeStyle='#00a982';c.lineWidth=Math.max(.006,2/s);c.stroke();
   // Comet head: the last second of travel, brighter and wider toward the car.
   const j0=Math.max(0,i-500),parts=5;
   c.save();c.shadowColor='#00f0b0';c.shadowBlur=zoom?6:12;
   for(let m=0;m<parts;m++){
     const from=Math.floor(j0+(i-j0)*m/parts),to=Math.floor(j0+(i-j0)*(m+1)/parts);
     if(to<=from)continue;
     polyline(c,from,to,3);c.globalAlpha=.25+.75*(m+1)/parts;
     c.strokeStyle='#19e0aa';c.lineWidth=Math.max(.006,(1.6+1.6*(m+1)/parts)/s);c.stroke();
   }
   c.restore();
 }
 c.restore();
 if(!zoom&&!cameraMode&&fade>0){
   c.globalAlpha=fade;
   c.textAlign='center';c.font='bold 11px "Segoe UI"';c.fillStyle='#58706a';
   c.fillText('START',X,Y+Math.max(40,s*.13));
   const ex=X+s*result.x.at(-1),ey=Y-s*result.y.at(-1);
   c.fillText('FINISH',ex,ey+33);
   for(let m=0;m<3;m++)for(let n=0;n<4;n++){
     c.fillStyle=(m+n)%2?'#fff':'#273d3b';c.fillRect(ex+m*6-9,ey+n*6-12,6,6);
   }
   if(params.track){
     for(const sign of [1,-1]){
       const x=X+s*(1.2-sign*.5),y=Y-sign*s*params.rad/100;
       c.fillStyle='#819591';c.font='600 12px "Segoe UI"';c.fillText(sign===1?'↺  L':'R  ↻',x,y+4);
     }
   }
   c.globalAlpha=1;
   $('scale').style.width=s*.2+'px';$('scale').textContent='20 cm';
 }
 if(land<=0)return;
 const cx=X+a[1]*s,cy=Y-a[2]*s;
 if(land<1){
   c.save();c.strokeStyle='#00c592';c.lineWidth=2;c.globalAlpha=1-land;
   c.beginPath();c.arc(cx,cy,12+70*easeInOut(land),0,7);c.stroke();c.restore();
 }
 c.translate(cx,cy);c.rotate(Math.PI/2-a[3]);const k=s/1580*backOut(land);c.scale(k,k);
 if(photo.naturalWidth){
   c.save();c.beginPath();const pts=[[-70,-214],[70,-214],[70,-170],[60,-170],[60,-85],[73,-85],[73,-52],[117,-52],[117,52],[75,52],[75,32],[-75,32],[-75,52],[-117,52],[-117,-52],[-73,-52],[-73,-85],[-60,-85],[-60,-170],[-70,-170]];
   pts.forEach(p=>c.lineTo(...p));c.clip();c.filter='brightness(1.55)';c.drawImage(photo,-250,-240,500,317);c.restore();
 }else{c.fillStyle='#087b5c';c.fillRect(-72,-210,144,250)}
 for(let j=0;j<7;j++){
   const on=a[14+j]>350;
   c.save();if(on){c.shadowColor='#00ffab';c.shadowBlur=14}
   c.fillStyle=on?'#00ffab':'#a8c5bb';c.beginPath();c.arc((j-3)*20,-198,6,0,7);c.fill();c.restore();
 }
}
function sizeRenderer(){
 const el=$('three'),w=el.clientWidth,h=el.clientHeight;
 if(w&&h&&(w!==el.lastW||h!==el.lastH)){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();el.lastW=w;el.lastH=h}
}
function render(i){
 mapView($('flat'),i);
 if(!renderer)return mapView($('three'),i,true);
 sizeRenderer();
 const a=result.frame(i);
 car.position.set(a[1],0,-a[2]);car.rotation.y=a[3]-Math.PI/2;
 wheels.forEach((m,k)=>m.rotation.x=spin[i*2+k]);
 lights.forEach((m,k)=>m.material.emissive.setHex(a[14+k]>350?0x00ff94:0x263e39));
 trailMat.uniforms.uNow.value=i?a[0]:-1;
 positionCamera();renderer.render(scene,camera);
}
