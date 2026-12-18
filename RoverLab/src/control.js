import {driveStep} from './hardware.js'
import {attachment} from './assembly.js'
import * as T from 'three'
import {vec,nearest} from './course.js'
export const W=192,H=112
// Connected saturated regions, using only the forward RGB image.
export function recognize(rgba,W=192,H=112){
 const label=new Uint8Array(W*H),q=new Int32Array(W*H)
 for(let i=0;i<label.length;i++){
   const r=rgba[4*i],g=rgba[4*i+1],b=rgba[4*i+2]
   label[i]=r>218&&g<78&&b<107?1:r>218&&g>163&&g<242&&b<60?2:g>216&&r<65&&b>75&&b<166?3:0
 }
 let best=null
 for(let i=0;i<label.length;i++){
   const type=label[i];if(!type)continue
   let head=0,tail=1,x0=W,x1=0,y0=H,y1=0
   q[0]=i;label[i]=0
   while(head<tail){
     const j=q[head++],x=j%W,y=Math.floor(j/W)
     x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
     for(const k of [j-W,j+W,x?j-1:-1,x<W-1?j+1:-1])if(label[k]===type){label[k]=0;q[tail++]=k}
   }
   const w=x1-x0+1,h=y1-y0+1
   if(tail>=135*W*H/(192*112)&&w/h>.38&&w/h<1.9&&tail>w*h*.42&&tail>(best?.size||0))best={type:['','red','yellow','green'][type],size:tail,x:x0,y:y0,w,h}
 }
 return best
}
export const labels={red:'停车牌',yellow:'限速牌',green:'通行牌'}
export const enabled=(v,r)=>Object.values(v.bindings).includes(r)
export function mount(v,parts,r){
 if(v.install?.[r])return attachment(v,r)
 const id=Object.keys(v.bindings).find(k=>v.bindings[k]===r)
 if(id===undefined)return null
 const p=parts[id]?.position.clone()||({camera:vec(0,.15,-.12),range:vec(0,.06,-.15),line:vec()})[r]
 if(r==='camera')p.y+=v.height/1000
 if(r==='range')p.y+=v.rangeY/1000
 if(r==='line')p.z-=v.ahead/1000
 return p
}
export function initial(track){
 const p=track.path[0]||vec()
 return {x:p.x,z:p.z,a:track.frames?.[0].yaw||0,vl:0,vr:0,l:0,r:0,t:0,i:0,mode:'就绪',msg:'等待运行。',slow:false,until:0,armed:true,empty:0,seen:null,confirm:0,dist:Infinity,loss:0,done:false,bars:Array(7).fill(0),error:0,meters:0,peak:0}
}
const ray=new T.Raycaster()
export function perception(s,frame,log){
 const sign=frame?.type
 if(sign===s.prev)s.confirm++;else s.confirm=1
 s.prev=sign
 if(!sign){s.empty++;if(s.empty>=6)s.armed=true}else s.empty=0
 if(s.confirm===2&&sign&&s.armed){
  s.armed=false
  if(sign==='red'&&s.t>=(s.nextStop??0)){s.nextStop=s.t+5;s.until=s.t+2;log('红牌连续确认，停车 2 秒')}
  if(sign==='yellow'){s.slow=true;log('黄牌连续确认，记住限速区')}
  if(sign==='green'){s.slow=false;log('绿牌连续确认，解除限速')}
 }
}
export function obstacle(s,car,track,range,device){
 s.dist=distance(car,track,range,device)
 if(s.dist<=s.threshold){s.blocked=true;s.clear=0}
 else if(s.dist>s.threshold+.05){s.clear=(s.clear||0)+1;if(s.clear>=3)s.blocked=false}
 else s.clear=0
}
export function distance(car,track,range,device){
 let dist=Infinity
 if(range){
   const p=range.clone().applyMatrix4(car.matrixWorld)
   const half=device?device.cone*Math.PI/360:.14
   for(const da of [-half,0,half]){
     ray.set(p,vec(Math.sin(da+(range.yaw||0)),0,-Math.cos(da+(range.yaw||0))).applyQuaternion(car.quaternion));ray.far=device?.maxM??3
     const hit=ray.intersectObjects(track.obstacles,false)[0]
     if(hit)dist=Math.min(dist,hit.distance)
   }
 }
 return dist
}
const clip=(x,v)=>Math.max(-v,Math.min(v,x))
export function readLine(s,v,track,mounts){
 const {path,frames}=track,ca=Math.cos(s.a),sa=Math.sin(s.a)
 const line=mounts.line
 const x=s.x+(line?.x||0)*ca-(line?.z||0)*sa,z=s.z+(line?.x||0)*sa+(line?.z||0)*ca
 if(path.length){
   const {i,d}=nearest(path,x,z,s.i-35,s.i+85)
   s.i=i
   const f=frames[i],dx=f.p.x-x,dz=f.p.z-z
   const lateral=dx*f.right.x+dz*f.right.z,bearing=s.a+(line?.yaw||0),projection=Math.cos(bearing)*f.right.x+Math.sin(bearing)*f.right.z
   let sum=0,weight=0
   for(let k=0;k<7;k++){
     const off=(k-3)*v.pitch/1000
     const val=line&&d<.12?Math.max(0,Math.min(1,(.019-Math.abs(lateral-off*projection))/.012)):0
     s.bars[k]=val;sum+=val;weight+=val*off
   }
   s.error=sum?weight/sum:0;s.peak=Math.max(s.peak,Math.abs(lateral))
   s.lineSum=sum;s.lineDist=d
 }
}
export function advance(s,v,track,mounts,settings,keys,dt,log,cmd=null,model=null){
 const line=mounts.line
 s.loss=s.lineSum<.2?s.loss+dt:0
 for(const g of track.gates){
  if(g.t||Math.abs(s.i-g.at)*.009<.55)g.t+=dt
  g.arm.position.y=.086+Math.max(0,Math.min(1,(g.t-2.5)*1.5))*.4
 }
 const manual=settings.policy==='manual',fusion=settings.policy==='fusion'
 let speed=settings.speed,omega=0,reason='正常循迹',msg='七路反射强度加权定位，差速修正方向。'
 if(cmd){
   speed=cmd.forward;omega=-cmd.yaw
   reason=cmd.pwm?'外部 PWM':'外部速度'
   msg=cmd.pwm?'占空比　'+cmd.pwm.map(n=>(100*n).toFixed(1)+'%').join(' / '):'前进 '+speed.toFixed(2)+' m/s · 偏航 '+cmd.yaw.toFixed(2)+' rad/s'
 }else if(manual){
   speed*=Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown'))
   omega=2.4*(Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))
   reason='手动驾驶';msg='方向键控制前后与转向，松开后减速。'
 }else if(s.loss>.16){
   s.mode='丢线停车';s.done=true;log('连续 160 ms 未检测到路线');return
 }else{
   if(fusion&&s.slow){speed=Math.min(speed,.19);reason='限速区';msg='已通过黄牌，保持限速直到识别绿牌。'}
   if(fusion&&s.t<s.until){speed=0;reason='红牌停车';msg='计时停车，剩余 '+(s.until-s.t).toFixed(1)+' 秒。'}
   if(fusion&&s.blocked){speed=0;reason='障碍等待';msg='前方障碍优先级最高，等待测距恢复。'}
   const ahead=Math.max(.055,-line.z)
   omega=clip(2.08*speed*s.error/(ahead*ahead),3.8)
   speed/=1+Math.abs(omega)*.08
 }
 if(s.mode!==reason){s.mode=reason;log(reason)}
 s.msg=msg
 const turn=omega*v.span/(2000*v.slip)
 const left=v.hardware?.left?.params,right=v.hardware?.right?.params
 const circumference=2*Math.PI*v.radius/1000
 const targetL=cmd?.pwm?cmd.pwm[0]*circumference*(left?left.rpm/60:3.4)*v.gainL:left?clip((speed+turn)*v.gainL,circumference*left.rpm/60):clip(speed+turn,circumference*3.4)*v.gainL
 const targetR=cmd?.pwm?cmd.pwm[1]*circumference*(right?right.rpm/60:3.4)*v.gainR:right?clip((speed-turn)*v.gainR,circumference*right.rpm/60):clip(speed-turn,circumference*3.4)*v.gainR
 const dl=(targetL-s.vl)*dt/(left?left.tauMs/1000:.055)
 const dr=(targetR-s.vr)*dt/(right?right.tauMs/1000:.055)
 if(model)driveStep(s,v,model,dt,dl,dr)
 else{s.vl+=dl;s.vr+=dr}
 s.l+=s.vl*dt;s.r+=s.vr*dt
 const ds=(s.vl+s.vr)*.5*dt
 s.a+=(s.vl-s.vr)*v.slip*1000/v.span*dt
 s.x+=Math.sin(s.a)*ds;s.z-=Math.cos(s.a)*ds;s.meters+=Math.abs(ds)

}
