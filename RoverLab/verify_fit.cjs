const assert=require('node:assert/strict')
async function main(){
 const fit=await import('./src/fit.js')
 const rapier=(await import('@dimforge/rapier3d-compat')).default
 await rapier.init()
 const part=(family,position,w,h,d,rotation=0)=>({family,position,params:{width:w,height:h,depth:d},rotation})
 const a=part('board',[0,0,0],100,8,10,45)
 const b=part('board',[10,0,10],100,8,10,45)
 const errors=(...p)=>fit.inspectFit(p).errors
 assert.deepEqual(errors(a,b),[])
 b.position=[4,0,4];assert.match(errors(a,b).join(),/干涉/)
 b.position=[0,8,0];assert.deepEqual(errors(a,b),[])
 const motor=part('motor',[-52,32.5,-68],32,24,38)
 const wheel=part('wheel',[-85,32.5,-68],22,65,65)
 wheel.params.diameter=65
 assert.deepEqual(errors(motor,wheel),[])
 wheel.params.bore=4;assert.match(errors(motor,wheel).join(),/直径差/)
 wheel.params.bore=5.1;wheel.position[1]++;assert.match(errors(motor,wheel).join(),/偏心/)
 wheel.position=fit.snapPoints(motor,wheel)[0];assert.deepEqual(errors(motor,wheel),[])
 const frame=part('frame',[0,0,0],320,12,16)
 frame.mounts=[[110,12,-110]]
 const prop=part('prop',[110,12,-110],127,6,16)
 prop.params.holePitch=20;assert.match(errors(frame,prop).join(),/孔距差/)
 assert.match(errors(frame,prop,{...prop}).join(),/共用/)
 console.log('rotated geometry, contact, shaft tolerance, snapping, pitch and occupancy passed')
}
main()
