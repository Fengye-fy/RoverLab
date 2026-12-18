const $=id=>document.getElementById(id);
function fit(el){
 const d=Math.min(2,devicePixelRatio),w=el.clientWidth,h=el.clientHeight;
 if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){el.width=w*d;el.height=h*d}
 const c=el.getContext('2d'); c.setTransform(d,0,0,d,0,0);
 return {c,w,h};
}
let cameraMode=false,renderer,scene,camera,car,wheels=[],lights=[],ground,texture;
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
 parts.forEach(([p,idx,color,side,axle],i)=>{
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setIndex(idx);geo.computeVertexNormals();
   const m=mesh(car,geo,color);
   if(side){
     geo.translate(0,-32.5,axle);m.position.set(0,32.5,-axle);
     m.userData.k=side<0?0:1;wheels.push(m);
     if(color===0x212b35){
       for(let j=0;j<24;j++){
         const a=j*Math.PI/12;
         mesh(m,new T.BoxGeometry(24,1,3),0x343e48,side*85,32*Math.cos(a),32*Math.sin(a)).rotation.x=a;
       }
       for(let j=0;j<6;j++){
         const a=j*Math.PI/3;
         mesh(m,new T.CylinderGeometry(4,4,.4,16),0x493c2b,side*96,14*Math.cos(a),14*Math.sin(a)).rotation.z=Math.PI/2;
       }
     }
   }
 });
 for(let i=0;i<7;i++)lights.push(mesh(car,new T.SphereGeometry(3.7,12,8),0x354347,(i-3)*12.7,50,-145));
 car.scale.setScalar(.001);
 const shade=document.createElement('canvas');shade.width=shade.height=128;
 const sc=shade.getContext('2d'),g=sc.createRadialGradient(64,64,10,64,64,64);
 g.addColorStop(0,'#10212c80');g.addColorStop(1,'#10212c00');sc.fillStyle=g;sc.fillRect(0,0,128,128);
 const shadow=new T.Mesh(new T.PlaneGeometry(300,360),new T.MeshBasicMaterial({map:new T.CanvasTexture(shade),transparent:true,depthWrite:false}));
 shadow.rotation.x=-Math.PI/2;shadow.position.set(0,.6,-20);car.add(shadow);
 const tile=document.createElement('canvas');tile.width=tile.height=4096;
 texture=new T.CanvasTexture(tile);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
 ground=new T.Mesh(new T.PlaneGeometry(5,5),new T.MeshBasicMaterial({map:texture}));
 ground.rotation.x=-Math.PI/2;scene.add(ground);
 const grid=new T.GridHelper(160,1600,0xb9ccca,0xd3dfdc);
 grid.position.y=-.001;scene.add(grid);
 scene.fog=new T.FogExp2(0xe7eeed,.04);
}
try{prepare3D()}catch(err){
 console.warn(err);renderer=null;$('three').replaceWith(Object.assign(document.createElement('canvas'),{id:'three'}));
 $('follow').textContent='放大跟车';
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
}
function mapView(el,i,zoom=false){
 const {c,w,h}=fit(el),a=result.frame(i),b=bounds;
 const room=!zoom&&!cameraMode&&!params.track?w*.7:w;
 const s=zoom?Math.min(w,h)/.38:Math.min(room/(b.w+.42),h/(b.h+.32));
 const X=room/2-s*(zoom?a[1]:b.x),Y=h/2-s*(zoom?-a[2]:b.y);
 c.fillStyle='#f5f8f7';c.fillRect(0,0,w,h);c.fillStyle='#ccd8d5';
 const unit=s*(zoom?.025:.1);
 for(let x=X%unit;x<w;x+=unit)for(let y=Y%unit;y<h;y+=unit)c.fillRect(x,y,1.6,1.6);
 c.save();c.translate(X,Y);c.scale(s,s);c.lineJoin=c.lineCap='round';
 c.strokeStyle='#222e32';c.lineWidth=Math.max(2/s,params.width/1000);c.stroke(path);
 c.beginPath();for(let j=0;j<=i;j+=5){const f=result.frame(j);c.lineTo(f[1],-f[2])}
 c.strokeStyle='#00b48a';c.lineWidth=Math.max(.006,2/s);c.stroke();c.restore();
 if(!zoom&&!cameraMode){
   c.textAlign='center';c.font='bold 11px Segoe UI';c.fillStyle='#58706a';
   c.fillText('START',X,Y+Math.max(40,s*.13));
   const ex=X+s*result.x.at(-1),ey=Y-s*result.y.at(-1);
   c.fillText('FINISH',ex,ey+33);
   for(let m=0;m<3;m++)for(let n=0;n<4;n++){
     c.fillStyle=(m+n)%2?'#fff':'#273d3b';c.fillRect(ex+m*6-9,ey+n*6-12,6,6);
   }
   if(params.track){
     for(const sign of [1,-1]){
       const x=X+s*(1.2-sign*.5),y=Y-sign*s*params.rad/100;
       c.fillStyle='#819591';c.font='600 12px Segoe UI';c.fillText(sign===1?'↺  L':'R  ↻',x,y+4);
     }
   }
   $('scale').style.width=s*.2+'px';$('scale').textContent='20 cm';
 }
 c.translate(X+a[1]*s,Y-a[2]*s);c.rotate(Math.PI/2-a[3]);c.scale(s/1000,s/1000);
 c.fillStyle='#d99b55';c.fillRect(-70,-156,140,260);
 c.fillStyle='#222c31';
 for(let x of [-98,72])for(let y of [-68,68])c.fillRect(x,y-32,26,64);
 c.fillStyle='#175c52';c.fillRect(-35,-80,70,90);
 c.fillStyle='#1976ad';c.fillRect(-30,-56,23,54);
 c.fillStyle='#c34736';for(const y of [-51,-24])c.fillRect(4,y,24,21);
 c.fillStyle='#13887b';for(let k=0;k<4;k++)c.fillRect(-30+15*k,35,13,50);
 for(let j=0;j<7;j++){c.fillStyle=a[14+j]>350?'#00ffab':'#a8c5bb';c.beginPath();c.arc((j-3)*12.7,-145,5,0,7);c.fill()}
}
function render(i){
 mapView($('flat'),i);
 if(!renderer)return mapView($('three'),i,true);
 const el=$('three'),w=el.clientWidth,h=el.clientHeight,a=result.frame(i);
 if(w!==el.lastW||h!==el.lastH){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();el.lastW=w;el.lastH=h}
 car.position.set(a[1],0,-a[2]);car.rotation.y=a[3]-Math.PI/2;
 wheels.forEach((m,k)=>m.rotation.x=spin[i*2+m.userData.k]);
 lights.forEach((m,k)=>m.material.emissive.setHex(a[14+k]>350?0x00ff94:0x263e39));
 positionCamera();renderer.render(scene,camera);
}
