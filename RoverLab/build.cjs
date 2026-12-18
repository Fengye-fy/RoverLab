const fs=require('fs'), esbuild=require('esbuild')
const read=f=>fs.readFileSync(f,'utf8')
const dir='node_modules/occt-import-js/dist/'
const wasm=fs.readFileSync(dir+'occt-import-js.wasm').toString('base64')
const assets=['vision','lc4','v1'].map(f=>read('src/'+f+'.js').split('const parts=')[1].trim().replace(/;$/,'')).join(',')
const app=esbuild.buildSync({entryPoints:['src/app.js'],target:'es2021',bundle:true,minify:true,write:false}).outputFiles[0].text
const licenses=[dir+'license.occt-import-js.txt',dir+'license.occt.txt','node_modules/three/LICENSE','node_modules/@dimforge/rapier3d-compat/LICENSE'].map(read).join('\n')
const inline=js=>'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>'
fs.writeFileSync('../RoverLab.html',read('src/index.html').replace('/*CSS*/',()=>read('src/style.css')).replace('<!--APP-->',()=>inline(read(dir+'occt-import-js.js'))+inline('const stock=['+assets+'];const wasm="'+wasm+'";')+inline(app)+'<!--'+licenses.replaceAll('--','—')+'-->'))
