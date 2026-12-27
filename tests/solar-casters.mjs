// node tests/solar-casters.mjs [--phone] [--json] [--strict]
// CPU only. Execute the installed Three.js shadow walker and real light
// scheduler against an in-memory draw recorder. No canvas, GL context,
// build step, asset modifications or framebuffer performance estimates.
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {WebGLShadowMap} from 'three/src/renderers/webgl/WebGLShadowMap.js'

const args=process.argv.slice(2)
const phone=args.includes('--phone'),json=args.includes('--json')
const strict=args.includes('--strict')
const started=performance.now()
const root=new URL('../',import.meta.url)
let reduced=false
globalThis.window=globalThis.self=globalThis
globalThis.matchMedia=q=>({get matches(){return q.includes('coarse')?phone:q.includes('reduce')&&reduced}})
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.location={search:''}
globalThis.innerWidth=phone?390:1440
globalThis.ProgressEvent=class{constructor(type,opt){Object.assign(this,opt)}}
const hooks=registerHooks({load(url,ctx,next){
  const m=next(url,ctx)
  if(!url.startsWith(new URL('src/',root).href)||!url.endsWith('.js'))return m
  let text=m.source.toString()
  if(url.endsWith('/tree-assets.js')){
    const signature=/export async function plantTrees\(scene,\s*plants,\s*world\)\s*\{/
    assert.match(text,signature)
    text=text.replace(signature,'$&\nscene.userData.solarPlants=plants;\n')
  }
  if(url.endsWith('/atmosphere.js')){
    // Leave time, lighting, wind, shadows and Water intact. Fish, flotsam,
    // contact rings and rain streaks do not cast into the directional map.
    text=text.replace('rainfall(renderer,u,roofMap,small)','Object.assign(new T.Group(),{runoff:{value:0}})')
      .replace('school(renderer,water,pond,small)','(()=>{})')
      .replace('flotsam(skin,clock,pond.field)','void 0')
      .replace('plantContact(scene,skin,wu)','void 0')
      .replace('floatingRafts(skin,pond.field,breezeUniforms)','null')
  }
  return {...m,source:"import.meta.env={BASE_URL:'public/',DEV:false};\n"+text}
}})
const {WalkWorld}=await import('../src/movement.js')
const {lookout}=await import('../src/lookouts.js')
const {floorAt,orientation,bounds,waterY}=await import('../src/plan.js')
const {terrain}=await import('../src/terrain.js')
const {loadArchitecture,architecture}=await import('../src/architecture.js')
const {walls}=await import('../src/walls.js')
const {addAccents}=await import('../src/accents.js')
const {landscape}=await import('../src/landscape.js')
const {lotus}=await import('../src/lotus.js')
const {ambientVisibility,fromSun}=await import('../src/skylight.js')
const {breezeUniforms}=await import('../src/wind.js')
const {atmosphere}=await import('../src/atmosphere.js')
hooks.deregister()
const bytes=readFileSync(new URL('public/models/garden_trees.glb',root))
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const data=url.endsWith('/garden_trees.glb')?bytes:readFileSync(new URL(url,root))
  return this.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
}
T.TextureLoader.prototype.loadAsync=async()=>new T.Texture()

// Use the constructor order up to planting so the same roots are accepted.
const scene=new T.Scene(),world=new WalkWorld()
const camera=new T.PerspectiveCamera(phone?81.52:60,phone?390/844:1.6,.045,240)
await addAccents(scene,world)
terrain(scene,world)
const lights=architecture(scene,world,await loadArchitecture())
walls(scene,world)
await landscape(scene,world)
if(!args.includes('--quick'))lotus(scene)
const plants=scene.userData.solarPlants
assert(plants.length>150)
const noop=()=>{}
let current=null,renderCalls=0
const renderer={
  capabilities:{maxTextureSize:8192},extensions:{has:()=>false},xr:{enabled:false},
  state:{setBlending:noop,setScissorTest:noop,viewport:noop,buffers:{
    color:{setClear:noop},depth:{getReversed:()=>false,setTest:noop,setMask:noop}}},
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget:noop,clear:noop,
  renderBufferDirect(cam,parent,g,depth,object){
    assert(current,'Unexpected shadow call')
    renderCalls++
    current(cam,g,depth,object)
  }
}
const shadow=renderer.shadowMap=new WebGLShadowMap(renderer,{update:o=>o.geometry},renderer.capabilities)
const applied=[]
let fieldsReady=true
const fields={ready:()=>fieldsReady,prepare:async()=>{},apply:name=>applied.push(name)}
const sky=atmosphere(scene,camera,renderer,lights,new T.Texture(),{},new T.Texture(),fields)
const {sun,water,uniforms:u}=sky
await sky.prime()
ambientVisibility(scene,new T.Data3DTexture(),u.rain,null,u.night,null,u.film)
scene.updateMatrixWorld(true)
assert(shadow.enabled&&!shadow.autoUpdate&&shadow.needsUpdate)
assert(sun.castShadow)
const shaderSize=sun.shadow.mapSize.x
const cameraTo=(name,zoom=1)=>{
  const pose=Array.isArray(name)?name:lookout(name)
  const [x,z,yaw,pitch]=orientation(pose)
  assert(world.can(x,z),String(name)+' inaccessible')
  camera.position.set(x,1.65+floorAt(x,z),z)
  camera.rotation.set(pitch,yaw,0,'YXZ')
  camera.zoom=zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
}
const measure=(n,digits=4)=>+n.toFixed(digits)
const signature=(a,off=0)=>[0,2,5,12,14].map(i=>Math.fround(a[off+i])).join('/')
const byMatrix=new Map(plants.map((tree,id)=>[signature(tree.matrix.elements),id]))
assert.equal(plants.length,byMatrix.size)
const parts=new Map(),geometry=new Map(),direct=new Set()
scene.traverse(o=>{
  const match=o.name.match(/^园树 · (.+)_(\d)_(Leaves|Bark)$/)
  if(!o.isInstancedMesh||!match)return
  const [,name,lod,kind]=match
  const record={name,lod:Number(lod),kind}
  direct.add(o)
  parts.set(o.geometry.index.array,record)
  geometry.set(name+':'+lod+':'+kind,o.geometry)
})
function treePart(o,g=o.geometry){
  if(!o.isInstancedMesh||!g?.index||o.count===0)return
  return parts.get(g.index.array)
}
const faces=g=>(g.index??g.attributes.position).count/3
if(!json)console.log({trees:plants.length,parts:geometry.size,shadowSize:shaderSize,phone})

function optical(){
  const levels=new Map()
  let triangles=0,instances=0
  for(const mesh of direct){
    if(!mesh.visible||!mesh.count)continue
    const {lod,kind}=treePart(mesh)
    triangles+=mesh.count*faces(mesh.geometry)
    if(kind!=='Leaves')continue
    const blend=mesh.geometry.getAttribute('tier')
    for(let i=0;i<mesh.count;i++){
      const id=byMatrix.get(signature(mesh.instanceMatrix.array,i*16))
      assert.notEqual(id,undefined)
      const value=blend?.getX(i)??0
      if(!levels.has(id))levels.set(id,[])
      levels.get(id).push(lod+':'+value)
      instances++
    }
  }
  for(const [id,list] of levels)levels.set(id,list.sort().join('/'))
  return {levels,triangles,instances}
}
function compare(a,b){
  let changed=0,extra=0,both=0
  for(const [id,state] of b.levels){
    if(a.levels.get(id)!==state)changed++
    if(state.includes('/'))both++
  }
  for(const id of a.levels.keys())if(!b.levels.has(id))extra++
  return {changed,extra,both,visible:b.levels.size}
}
const depthPrograms=new Map()
function classification(o,part){
  if(part)return part.kind
  if(o.name.startsWith('林木 · bamboo'))return 'bamboo'
  if(o.name.startsWith('林木 · cypress foliage'))return 'cypress'
  if(o.name.startsWith('lotus-'))return o.material.alphaTest?'pad':'flower'
  return 'rest'
}
function describe(depth,o,kind){
  const id=kind+' '+depth.uuid+' '+depth.alphaTest
  if(!depthPrograms.has(id)){
    const shader={...T.ShaderLib.depth,uniforms:{}}
    depth.onBeforeCompile(shader,renderer)
    const tag=shader.fragmentShader.match(/gl_FragColor\.a\s*=\s*([01])\./)?.[1]
    depthPrograms.set(id,{kind,tag:tag===undefined?null:Number(tag),map:!!depth.map,
      masked:!!depth.alphaTest,coverage:o.material.alphaToCoverage,visibleThreshold:o.material.alphaTest,
      depthThreshold:depth.alphaTest,wind:/gustAt\s*\(/.test(shader.vertexShader)})
  }
}
const casterHistory=[]
function recordMap(name,cam){
  const layers=new Map(),other={}
  const snapshot={name,source:sky.source,zoom:cam.zoom,layers,other,triangles:0,draws:0,duplicates:0,badPairs:0}
  const bark=new Map()
  current=(shadowCamera,g,depth,o)=>{
    const part=treePart(o,g)
    const kind=classification(o,part)
    const count=o.isInstancedMesh?o.count:1
    if(!count||!g.drawRange.count)return
    const n=Math.min(faces(g),g.drawRange.count/3)*count
    if(kind!=='rest')describe(depth,o,kind)
    if(!part){other[kind]=(other[kind]??0)+n;return}
    snapshot.triangles+=n
    snapshot.draws++
    const group=part.kind==='Leaves'?layers:bark
    for(let i=0;i<count;i++){
      const id=byMatrix.get(signature(o.instanceMatrix.array,i*16))
      assert.notEqual(id,undefined,o.name+' unrecognised tree caster')
      if(group.has(id))snapshot.duplicates++
      group.set(id,part.lod)
    }
  }
  const dirty=shadow.needsUpdate,old=renderCalls
  shadow.render([sun],scene,cam)
  current=null
  assert.equal(renderCalls>old,dirty,'unexpected solar update in '+name)
  assert(!shadow.needsUpdate)
  if(!dirty)return null
  for(const [id,level] of layers)if(bark.get(id)!==level)snapshot.badPairs++
  const light=sun.position.clone().sub(sun.target.position).normalize()
  assert(fromSun.distanceTo(light)<1e-8,'sun and filter direction disagree')
  casterHistory.push(snapshot)
  return snapshot
}
let pass
renderer.render=(root,mirror)=>{
  assert.equal(root,scene)
  assert(mirror.position.y<0&&mirror.zoom===1)
  scene.onBeforeRender(renderer,scene,mirror)
  assert.equal(recordMap('reflection',mirror),null)
  pass.mirror=optical()
  scene.onAfterRender(renderer,scene,mirror)
}
// contact.draw submits the independent solar camera first. Re-run
// the colour culling pass once the atlas is complete, even on mobiles.
const solar=new T.ArrayCamera([])
solar.userData.solar=true
function render(name){
  scene.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)
  let map=null
  if(shadow.needsUpdate) {
    solar.position.copy(camera.position)
    solar.quaternion.copy(camera.quaternion)
    solar.zoom=camera.zoom
    solar.aspect=camera.aspect
    solar.projectionMatrix.copy(camera.projectionMatrix)
    solar.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
    solar.updateMatrixWorld(true)
    scene.onBeforeRender(renderer,scene,solar)
    map=recordMap(name,solar)
    scene.onAfterRender(renderer,scene,solar)
  }
  scene.onBeforeRender(renderer,scene,camera)
  assert.equal(recordMap('colour',camera),null)
  const main=optical()
  pass={map,main,mirror:null}
  water.onBeforeRender(renderer,scene,camera)
  if(pass.mirror)assert.deepEqual(optical(),main,'mirror overwrote main')
  scene.onAfterRender(renderer,scene,camera)
  return pass
}
function mapDifference(ref,current){
  let changed=0,missing=0
  for(let i=0;i<plants.length;i++){
    if(ref.layers.get(i)!==current.layers.get(i))changed++
    if(!current.layers.has(i))missing++
  }
  return {changed,missing}
}
let now=13
function step(dt,ready=true){
  now+=dt
  sky.update(now,dt,ready)
}
const anchors=['bridge','tower','wuzhu','framed','leaf-near','leaf-willow','leaf-sun','leaf-bamboo','lotus-water']
const eyes=[]
for(const zoom of [1,3,6])for(const id of anchors){
  cameraTo(id,zoom)
  step(.2)
  shadow.needsUpdate=true
  const fresh=render(id)
  step(.2)
  const cached=render(id)
  assert(cached.map===null)
  const delta=mapDifference(casterHistory[0],fresh.map)
  const directDiff=compare(fresh.main,cached.main)
  const waterDiff=fresh.mirror&&cached.mirror?compare(fresh.mirror,cached.mirror):null
  eyes.push({id,zoom,roots:fresh.map.layers.size,...delta,duplicates:fresh.map.duplicates,badPairs:fresh.map.badPairs,
    directDiff,waterDiff,casts:fresh.map.triangles,main:fresh.main.triangles,stable:cached.main.triangles,
    mirror:fresh.mirror?.triangles??0,bamboo:fresh.map.other.bamboo,pads:fresh.map.other.pad})
}
if(!json){
  console.table(eyes.map(({id,zoom,roots,changed,duplicates,badPairs,directDiff,waterDiff,casts,main,stable})=>({
    id,zoom,roots,changed,duplicates,badPairs,direct:directDiff.changed,reflection:waterDiff?.changed,
    extra:directDiff.extra,casts,main,stable})))
  console.table([...new Set([...depthPrograms.values()].map(m=>JSON.stringify(m)))].map(row=>JSON.parse(row)))
}
if(strict){
  for(const row of eyes){
    const label=row.id+' ×'+row.zoom
    assert.equal(row.roots,plants.length,label)
    assert.equal(row.changed+row.missing+row.duplicates+row.badPairs,0,label+' caster set')
    assert.equal(row.directDiff.changed+row.directDiff.extra,0,label+' view')
    if(row.waterDiff)assert.equal(row.waterDiff.changed+row.waterDiff.extra,0,label+' reflection')
    assert.equal(row.main,row.stable,label+' visible mesh')
  }
}
const report={phone,trees:plants.length,parts:geometry.size,size:shaderSize,eyes,depth:[...depthPrograms.values()]}
if(json)console.log(JSON.stringify(report))
if(args.includes('--save')){
  mkdirSync('screens',{recursive:true})
  writeFileSync('screens/solar-trees-'+(phone?'mobile':'desktop')+'.json',JSON.stringify(report,null,2))
}
