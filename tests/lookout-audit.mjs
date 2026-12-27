// node tests/lookout-audit.mjs [--json] [--former]
// Build the real collision world in main.js registration order. No browser,
// renderer, Vite server or live player. An invalid URL cannot fall back to
// the main gate unnoticed. --former also diagnoses the old north-wall shot.
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {readFileSync,readdirSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
const root=new URL('../',import.meta.url),started=performance.now()
globalThis.window=globalThis.self=globalThis
globalThis.matchMedia=()=>({matches:false})
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.location={search:''}
globalThis.innerWidth=1440
globalThis.ProgressEvent=class{constructor(type,opt){Object.assign(this,opt)}}
const hooks=registerHooks({load(url,ctx,next){
  const m=next(url,ctx)
  if(!url.startsWith(new URL('src/',root).href)||!url.endsWith('.js'))return m
  return {...m,source:"import.meta.env={BASE_URL:'public/',DEV:false};\n"+m.source.toString()}
}})
GLTFLoader.prototype.loadAsync=function(url){
  if(!/^public\/models\/[\w-]+\.glb$/.test(url))throw Error('Unexpected model URL '+url)
  const data=readFileSync(new URL(url,root))
  return this.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
}
T.TextureLoader.prototype.loadAsync=async()=>new T.Texture()
const {Walker,WalkWorld}=await import('../src/movement.js')
const {estateBuildings,sites,extraSites,orientation,start,bridgeStart,eastCourt,floorAt}=await import('../src/plan.js')
const {terrain}=await import('../src/terrain.js')
const {loadArchitecture,architecture,inscription}=await import('../src/architecture.js')
const {loadEstateKit,buildEstate}=await import('../src/estate-buildings.js')
const {walls}=await import('../src/walls.js')
const {estateGates}=await import('../src/estate-gates.js')
const {penjing}=await import('../src/penjing.js')
const {loquat}=await import('../src/loquat.js')
const {loadHillTops,raiseHills}=await import('../src/hills.js')
const {rocks,loadLimestone}=await import('../src/rocks.js')
const {wuzhu}=await import('../src/wuzhu.js')
const {addAccents}=await import('../src/accents.js')
const {landscape}=await import('../src/landscape.js')
const {lookout,leafView,views,foliageViews}=await import('../src/lookouts.js')
const {planner}=await import('../src/trails.js')
const {stands}=await import('./stands20.mjs')
const {studies}=await import('./stands22.mjs')
hooks.deregister()
// Follow main.js registration order. Non-solid grass, sky, weather, water
// and animals have no place in the walking surface or head-clearance test.
const scene=new T.Scene(),world=new WalkWorld()
const camera=new T.PerspectiveCamera(60,1.6,.045,240)
camera.position.set(start[0],1.65,start[1])
camera.updateMatrixWorld()
await addAccents(scene,world)
terrain(scene,world)
const lamps=architecture(scene,world,await loadArchitecture())
buildEstate(scene,world,await loadEstateKit(),estateBuildings,lamps)
const trees=estateGates(scene,world,lamps)
walls(scene,world)
penjing(scene,world)
loquat(scene,world)
const outcrops=await loadLimestone()
const queued=landscape(scene,world,trees)
const mount=raiseHills(scene,world,outcrops)
rocks(scene,world,new T.Texture(),outcrops)
await wuzhu(scene,world,eastCourt.x,eastCourt.z)
await queued
mount(await loadHillTops(),inscription)
if(process.argv.includes('--verge'))(await import('./verge.mjs')).auditVerge(scene)

const walker=Object.assign(Object.create(Walker.prototype),{
  world,camera,_enabled:true,keys:new Set(),stick:{x:0,y:0},pos:{},
  lens:{zoom:1,reset(){this.zoom=1},update(){}}
})
const route=planner(world),gate=sites.find(s=>s.id==='gate')
const entry=gate.visit??[gate.x,gate.z]
const records=[],unknown=[],bySource={},anchors=new Map()
const eps=1e-6
const round=n=>+n.toFixed(8)
function register(source,id,view,label='',zoom=1){
  if(!view){unknown.push({source,id});return}
  assert.equal(view.length,5,source+'.'+id)
  assert(view.every(Number.isFinite),source+'.'+id)
  bySource[source]=(bySource[source]||0)+1
  records.push({source,id,label,view,zoom})
}
const urls=new Map()
function url(id,target){
  const pose=lookout(id)
  if(target&&!pose?.every((v,i)=>v===target[i]))unknown.push({id,target,actual:pose})
  if(urls.has(id))return
  urls.set(id,pose)
  register('URL',id,pose,'',leafView(id)?.[3]??1)
}
for(const [id,p] of views)url(id,p)
for(const [id,,p] of foliageViews)url('leaf-'+id,p)
for(const [id,,p,zoom] of studies){
  url('scene-'+id,p)
  assert.equal(leafView('scene-'+id)[3],zoom)
}
for(const {id,view} of extraSites)url(id,view)
// Aliases are literal switch cases in lookouts.js. Include links from
// project documents so renaming or dropping a case cannot hide a bad URL.
for(const [,id] of lookout.toString().matchAll(/name\s*===\s*['"]([^'"]+)['"]/g))url(id)
for(const name of readdirSync(root).filter(s=>s.endsWith('.md'))){
  const doc=readFileSync(new URL(name,root),'utf8')
  for(const [,id] of doc.matchAll(/[?&]view=([a-zA-Z0-9_-]+)/g))url(id)
}
register('entry','default',start)
register('entry','bridgeStart',bridgeStart)
for(const s of sites){
  const id=s.id??s.name
  register('site',id,s.view,s.name)
  const [x,z]=s.visit??[s.x,s.z]
  register('visit',id,[x,z,x,z-1,0])
}
assert.equal(stands.studies,studies,'Check whether stands22 is still re-exported by stands20')
for(const [group,list] of Object.entries(stands)){
  for(const [id,label,pose,zoom] of list)register(group==='studies'?'stands22':'stands20.'+group,id,pose,label,zoom)
}

// The URL, study and map namespaces deliberately overlap. Distinguish
// identical poses from keys whose target or zoom depends on the namespace.
function duplicates(records,key){
  const table=new Map()
  for(const item of records){
    const id=item[key]
    if(!id)continue
    if(!table.has(id))table.set(id,[])
    table.get(id).push(item)
  }
  return [...table].filter(([,items])=>items.length>1).map(([id,items])=>({
    id,uses:items.map(m=>key==='label'?m.source+'.'+m.id:m.source),
    differentPose:new Set(items.map(x=>x.view.join())).size>1,
    differentZoom:new Set(items.map(x=>x.zoom)).size>1
  }))
}
const names=records.filter(r=>r.source!=='visit')
const duplicateIds=duplicates(names,'id'),duplicateLabels=duplicates(names,'label')
const studyIdCollisions=duplicates(records.filter(s=>s.source.startsWith('stands')),'id')
const rawLeafIds=foliageViews.flatMap(([id])=>names.some(m=>m.id===id)?[id]:[])

// An actual W-key-style placement must set a valid floor and 1.65 m eye.
// Verify both directions of a continuous route to the main gate using
// the real substeps. Cache identical crossing points, never camera poses.
function walk(points){
  const [x,z]=points[0],p={x,z}
  for(const [u,v] of points.slice(1)){
    world.move(p,u-p.x,v-p.z)
    if(Math.hypot(u-p.x,v-p.z)>eps)return {expected:[u,v],actual:[p.x,p.z]}
  }
}
function connect(x,z){
  const key=x+','+z
  if(anchors.has(key))return anchors.get(key)
  const path=route(x,z,gate)
  const failure=!path.length?'no route':Math.hypot(path.at(-1)[0]-entry[0],path.at(-1)[1]-entry[1])>eps?
    'wrong destination':walk(path)||walk(path.slice().reverse())
  const info={x,z,steps:path.length,failure}
  anchors.set(key,info)
  return info
}
// A 25 cm grid can mark this verge as isolated. Check the actual off-axis
// exit with the live planner and with the collision solver in both directions.
for(const destination of sites){
  const path=route(179.25,-30.2,destination)
  assert(path.length>=2,destination.name)
  assert.deepEqual(path[0],[179.25,-30.2])
  assert.deepEqual(path.at(-1),destination.visit??[destination.x,destination.z])
  assert.equal(walk(path),undefined)
  assert.equal(walk(path.slice().reverse()),undefined)
}
function nearest(x,z){
  // A single circle gives a rigorous lower bound on horizontal escape
  // distance. Also find the exact closest reachable centimetre offset,
  // checking all lattice points in each successive square annulus.
  let exact
  for(const o of world.obstaclesAt(x,z)??[]){
    if(!o.r2)continue
    const r=Math.hypot(x-o.x,z-o.z),depth=Math.sqrt(o.r2)-r
    if(depth<=0||r===0)continue
    const u=x+(x-o.x)*(depth+1e-7)/r,v=z+(z-o.z)*(depth+1e-7)/r
    if(world.can(u,v)&&!connect(u,v).failure)exact={lowerBound:round(depth),x:round(u),z:round(v)}
  }
  let best=Infinity,point
  function consider(i,j){
    const d=i*i+j*j
    if(d>=best)return
    const u=round(x+i/100),v=round(z+j/100)
    if(!world.can(u,v)||connect(u,v).failure)return
    point=[u,v]
    best=d
  }
  for(let k=1;k*k<best&&k<=500;k++){
    for(let i=-k;i<=k;i++){consider(i,-k);consider(i,k)}
    for(let j=1-k;j<k;j++){consider(-k,j);consider(k,j)}
  }
  return {exact,point,distance:point?round(Math.sqrt(best)/100):null}
}
const blocked=[],disconnected=[],offsets=new Map()
let eyeError=0
for(const record of records){
  const {source,id,view}=record
  const [x,z,u,v,pitch]=view
  const ok=walker.place(...orientation(view))
  assert.equal(ok,world.can(x,z))
  record.ok=ok
  if(ok){
    const foot=record.floor=floorAt(x,z)
    assert(foot!==null&&foot===walker.pos.y)
    const error=Math.hypot(camera.position.x-x,camera.position.z-z,camera.position.y-foot-1.65)
    eyeError=Math.max(eyeError,error)
    assert(error<eps&&Math.abs(walker.pitch-pitch)<eps)
    const {failure}=connect(x,z)
    if(failure)disconnected.push({source,id,x,z,failure})
    continue
  }
  const key=x+','+z
  if(!offsets.has(key))offsets.set(key,nearest(x,z))
  const {exact,point,distance}=offsets.get(key)
  let suggested
  if(point){
    const [a,b]=point
    suggested=[a,b,round(u+a-x),round(v+b-z),pitch]
    assert(walker.place(...orientation(suggested)))
    assert(Math.abs(Math.sin(walker.yaw-orientation(view)[2]))<eps)
  }
  blocked.push({source,id,view,suggested,distance,exact})
}
const occupied=new Set(records.map(({view})=>view.slice(0,2).join(',')))
const former=process.argv.includes('--former')?nearest(3.01,-36.16):undefined
const summary={ok:!unknown.length&&!blocked.length&&!disconnected.length&&!studyIdCollisions.length,
  bySource,entries:records.length,positions:occupied.size,eyeError,unknown,blocked,disconnected,
  duplicateIds,duplicateLabels,studyIdCollisions,rawLeafIds,former,
  siteIdsWithoutURL:sites.filter(s=>s.id&&!urls.has(s.id)).map(s=>s.id),
  ms:Math.round(performance.now()-started)}
if(process.argv.includes('--json'))console.log(JSON.stringify({...summary,records}))
else{
  const {duplicateIds,duplicateLabels,...rest}=summary
  console.log(JSON.stringify(rest,null,2))
  console.table(duplicateIds.map(v=>({...v,uses:v.uses.join(' / ')})))
  console.table(duplicateLabels.map(v=>({...v,uses:v.uses.join(' / ')})))
}
if(!summary.ok)process.exitCode=1
