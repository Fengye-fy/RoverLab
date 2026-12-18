// Verify every published performance file with the same schemas as the UI.
const fs=require('fs'),assert=require('node:assert/strict'),es=require('esbuild'),crypto=require('crypto')
function bundle(file){
  const code=es.buildSync({entryPoints:['src/'+file+'.js'],format:'cjs',bundle:true,platform:'node',write:false}).outputFiles[0].text
  const m={}
  new Function('module',code)(m)
  return m.exports
}
const {check}=bundle('profiles'),{atThrust,usable}=bundle('performance')
const idx=require('./catalog/public/index.json'),seen=new Set()
let ready=0,points=0,models=0
for(const p of idx.performance){
  check(p,true)
  const key=p.id+'/'+p.version
  assert(!seen.has(key));seen.add(key)
  const raw=fs.readFileSync('./catalog/public/items/'+key+'.json')
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),p.sha256)
  const d=check(JSON.parse(raw))
  for(const k of ['category','id','kind','name','version'])assert.equal(d[k],p[k])
  assert.equal(p.series,d.curves.length)
  if(d.curves.some(usable))models++
  for(const c of d.curves){
    points+=c.rows.length
    if(!usable(c))continue
    ready++
    const [a,b]=c.rows
    assert.equal(atThrust(c,a[1]-1),null)
    assert.equal(atThrust(c,c.rows.at(-1)[1]+1),null)
    assert.ok(Math.abs(atThrust(c,(a[1]+b[1])/2).watts-(a[2]+b[2])*(a[4]+b[4])/4)<1e-6)
  }
}
console.log({packages:seen.size,points,models,ready})
assert.equal(seen.size,1265);assert.equal(points,413150);assert.equal(ready,605)
