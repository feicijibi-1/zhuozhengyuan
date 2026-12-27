import {outerCount,probeCount} from '../src/light-layout.js'
import {panes} from '../src/window-layout.js'
import {contactAtlas} from '../src/contact-atlas.js'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,existsSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {views} from '../src/lookouts.js'

// Verify source/GLB pairings and bytes in the built tree. These checks run
// without a browser or a running server.
const root='dist/'
const report={sources:[],assets:0,bytes:0,studies:{},views:views.length}
function compare(path){
  const source=readFileSync('public/'+path)
  assert(source.equals(readFileSync(root+path)),path+' differs in the production build')
  report.assets++
  report.bytes+=source.length
}
function visit(dir){
  for(const file of readdirSync('public/'+dir,{withFileTypes:true})){
    const entry=dir+file.name
    if(file.isDirectory())visit(entry+'/')
    else compare(entry)
  }
}
visit('')
for(const file of readdirSync('models').filter(v=>v.endsWith('.blend'))){
  const name=file.slice(0,-6)
  assert(existsSync('tools/'+name+'.py'),name)
  const source=readFileSync('models/'+file)
  assert(source.length>10000)
  const glb=readFileSync('public/models/'+name+'.glb')
  assert.equal(glb.toString('ascii',0,4),'glTF',name)
  assert.equal(glb.readUInt32LE(4),2)
  assert.equal(glb.readUInt32LE(8),glb.byteLength)
  const meta=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)))
  assert(meta.scenes[meta.scene||0].nodes.length>0&&meta.meshes.length>0)
  const primitiveCount=meta.meshes.reduce((n,m)=>n+m.primitives.length,0)
  assert(primitiveCount>0)
  for(const resource of [...meta.buffers,...(meta.images||[])])assert(!resource.uri||resource.uri.startsWith('data:'))
  report.sources.push({name,blend:source.length,glb:glb.length,meshes:meta.meshes.length,primitiveCount})
}
const pairs=report.sources.map(s=>s.name).sort()
assert.deepEqual(pairs,readdirSync('public/models').filter(v=>v.endsWith('.glb')).map(v=>v.slice(0,-4)).sort())
for(const original of ['beisi','wuzhu','carp','columns','dragonflies','furnishings','garden_joinery','garden_roofs',
  'garden_trees','hefeng','hill_pavilions','limestone','scholar_rock'])assert(pairs.includes(original),original)
for(const [name,expected] of Object.entries({floor:contactAtlas.width*contactAtlas.height*contactAtlas.scale**2,sky:outerCount+2*probeCount,shelter:324*188*12*12,baffles:324*188*8*8,pond:3960*1740*4,
  bounce:probeCount*6,'first-light':probeCount*6,'last-light':probeCount*6})){
  const baked=gunzipSync(readFileSync(root+'light/'+name+'.volume')).byteLength
  assert.equal(baked,expected,name)
  report.studies[name]=baked
}
const all=JSON.parse(readFileSync('screens/window-probes.json','utf8'))
assert.equal(Object.keys(all).length,6)
for(const [mode,images] of Object.entries(all)){
  assert.equal(images.length,panes.length)
  for(const [name,bands] of images){
    assert.equal(bands.length,6)
    for(const [mean,dev] of bands)assert(Number.isFinite(mean)&&mean>0&&Number.isFinite(dev),name)
  }
  const path=root+'light/garden'+(mode==='day'?'':'-'+mode)+'.webp'
  assert.equal(readFileSync(path).toString('ascii',8,12),'WEBP')
}
for(const page of ['index','seasons','lighting','compare','closeups','realism'])assert(existsSync(root+page+'.html'))
for(const [view] of views){
  for(const folder of ['screens/baseline10/details/','screens/baseline15/details/','screens/details/','screens/sun13/dawn-','screens/sun13/dusk-']){
    const file=folder+view+'.jpg'
    assert(readFileSync(file).equals(readFileSync(root+file)),file)
  }
}
for(const file of ['tools/local-preview.mjs','启动漫游.cmd','预览说明.txt'])assert(existsSync(file))
writeFileSync('screens/distribution.json',JSON.stringify(report,null,2))
console.log('Matched',report.assets,'public assets,',report.bytes,'bytes,',report.sources.length,'Blender/GLB pairs,',Object.keys(report.studies).length,'compressed fields, six window atlases and',report.views,'lookouts.')
