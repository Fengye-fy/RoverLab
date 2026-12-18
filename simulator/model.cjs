const fs=require('fs');
require('occt-import-js')().then(o=>{
 const a=o.ReadStepFile(fs.readFileSync(__dirname+'/../cad/STEP/循迹小车_整车装配.STEP'),null);
 if(a.meshes.length!==73)throw Error('Check assembly layout');
 const data=a.meshes.map(m=>[m.attributes.position.array.map(v=>Math.round(v*1000)/1000),m.index.array]);
 fs.writeFileSync(__dirname+'/model.js','const parts='+JSON.stringify(data));
});
