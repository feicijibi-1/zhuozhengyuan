// Node 24, no browser, shadows, image decoding or WebGL required.
// node tests/estate-eye-cpu.mjs
// node tests/estate-eye-cpu.mjs --sweep --pitch=.25 --out=estate-eye
// --parity compares the installed contour collider to all clipped tree faces.
// --json emits the whole report. With --out the same report is also written
// to screens/<name>/report.json. Pitch controls only the extra flood fill.
import {join} from 'node:path'
import {registerHooks} from 'node:module'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
const root=new URL('../',import.meta.url),started=performance.now()
const args=process.argv.slice(2)
const option=name=>args.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)
const out=option('out'),json=args.includes('--json'),pitch=option('pitch')
if(out&&!/^[\w-]+$/.test(out))throw Error('Choose a folder name inside screens/')
const settings={court:!args.includes('--no-court'),sweep:pitch?Number(pitch):args.includes('--sweep')}
if(pitch!==undefined&&(!pitch||!(settings.sweep>=.18&&settings.sweep<=.6)))throw Error('Invalid pitch')
// Only inert texture placeholders replace the material images. Each solid
// keeps its installed mesh, instancing, local transforms and collision code.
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
const {WalkWorld}=await import('../src/movement.js')
const {estateBuildings,start,eastCourt,floorAt}=await import('../src/plan.js')
const {bankHeight}=await import('../src/relief.js')
const {StemClearance}=await import('../src/stem-clearance.js')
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
const {auditEstateEye}=await import('./estate-eye.mjs')
hooks.deregister()
// Follow main.js registration order. Non-solid grass, sky, weather, water
// and animals have no place in the walking surface or head-clearance test.
const scene=new T.Scene(),world=new WalkWorld()
const raw=args.includes('--parity')?captureFaces(world):null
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
raw?.restore()
mount(await loadHillTops(),inscription)
const renderer={shadowMap:{needsUpdate:false}}
scene.updateMatrixWorld(true)
scene.onBeforeRender(renderer,scene,camera)
scene.onAfterRender(renderer,scene,camera)
const garden={scene,world,camera,renderer,three:T}
if(process.argv.includes('--shots')){
  const {pose,shots}=await import('../tools/film-shots.mjs')
  let frames=0,steps=0
  for(const shot of shots){
    const [id,name,,seconds]=shot
    let fail,peak=0
    const [u,v]=pose(shot,0)
    const p={x:u,z:v}
    for(let i=0;i<=30*seconds;i++){
      const [x,z]=pose(shot,i/(seconds*30))
      const y=floorAt(p.x,p.z)
      world.move(p,x-p.x,z-p.z)
      const err=Math.hypot(x-p.x,z-p.z)
      if(!world.can(x,z)||err>1e-6){fail=[i,x,z,err];break}
      const dy=Math.abs(floorAt(x,z)-y)
      if(dy>.025)steps++
      peak=Math.max(peak,dy)
      frames++
    }
    if(fail||peak>.025)console.log(id,name,fail||'step',peak)
    if(fail)process.exitCode=1
  }
  console.log('Camera checks',frames,'steps',steps)
  process.exit(process.exitCode||0)
}
const report=auditEstateEye(garden,settings)
if(raw){
  report.parity=compareContours(world,raw)
  if(!report.parity.ok)report.ok=false
}
report.options=settings
report.totalMs=Math.round(performance.now()-started)
if(!report.counts.samples||!report.counts.rayTests||!report.counts.trunks)throw Error('Empty scene or survey')
if(out){
  const path=join('screens',out)
  mkdirSync(path,{recursive:true})
  writeFileSync(join(path,'report.json'),JSON.stringify(report,null,2))
}
if(json)console.log(JSON.stringify(report))
else{
  const {ok,counts,totals,timing,totalMs,eyeError,walked,openings}=report
  console.log({ok,counts,totals,timing,totalMs,eyeError,walked,openings:openings.length})
  console.table(report.groups)
  if(raw)console.log(report.parity)
  if(!ok)console.log(JSON.stringify(report.failures.slice(0,15),null,2))
  if(out)console.log(join('screens',out,'report.json'))
}
if(!report.ok)process.exitCode=1

// Capture after clipping but before internal edges are cancelled. Keep the
// original vertices in either orientation, including degenerate segments.
function captureFaces(world){
  const raw=new StemClearance(world),covered=StemClearance.prototype.covered
  StemClearance.prototype.covered=function(face,n){
    if(covered.call(this,face,n))return true
    const polygon=new Float32Array(n/3*2)
    for(let i=0,j=0;i<n;i+=3){polygon[j++]=face[i];polygon[j++]=face[i+2]}
    raw.store(polygon)
    return false
  }
  raw.restore=()=>{StemClearance.prototype.covered=covered}
  // Legacy per-face test uses the union of all polygons, independent of
  // winding. Compare the union with the 202 mm shoulder envelope.
  raw.contact=function(x,z){
    const shapes=this.cells.get(Math.floor(x*3)*2048+Math.floor(z*3))
    if(!shapes||floorAt(x,z)!==bankHeight(x,z))return null
    let nx=0,nz=0,best=.202**2
    for(const p of shapes){
      let inside=false
      for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
        const a=x-p[j],b=z-p[j+1],dx=p[i]-p[j],dz=p[i+1]-p[j+1]
        if((p[j+1]>z)!==(p[i+1]>z)&&dx*b/dz>a)inside=!inside
        const t=Math.min(1,Math.max(0,(a*dx+b*dz)/(dx*dx+dz*dz||1)))
        const ux=a-dx*t,uz=b-dz*t,d=ux*ux+uz*uz
        if(d<best){nx=ux;nz=uz;best=d}
      }
      if(inside)return [nx,nz]
    }
    return best<.202**2?[nx,nz]:null
  }
  return raw
}

function compareContours(world,raw){
  const fast=world.stems,base=Object.create(world),legacy=Object.create(world)
  base.stems=null
  legacy.stems=raw
  const stats=collider=>{
    const polygons=new Set()
    let refs=0,bytes=0
    for(const list of collider.cells.values())for(const shape of list){polygons.add(shape);refs++}
    for(const p of polygons)bytes+=p.byteLength
    return {shapes:polygons.size,refs,bytes}
  }
  const xs=[],zs=[],examples=[]
  let seed=547771,missed=0,ghost=0,moves=0,slides=0,maxDrift=0
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(const key of new Set([...raw.cells.keys(),...fast.cells.keys()])){
    const a=Math.round(key/2048),b=key-a*2048
    for(let j=0;j<80;j++){
      const x=(a+rand())/3,z=(b+rand())/3
      if(base.contact(x,z))continue
      const p=raw.contact(x,z),q=fast.contact(x,z)
      xs.push(x)
      zs.push(z)
      if(!!p!==!!q){
        if(p)missed++
        else ghost++
        if(examples.length<5)examples.push({x,z,p,q})
      }
    }
  }
  // Only compare slide normals through actual moves from reachable ground.
  // Interior points have no unique contact normal when polygons overlap.
  for(let i=0;i<xs.length&&moves<34000;i+=7){
    const x=xs[i],z=zs[i]
    if(!legacy.can(x,z))continue
    const angle=rand()*Math.PI*2,length=.12+rand()*.46
    const dx=length*Math.sin(angle),dz=length*Math.cos(angle),p={x,z},q={x,z}
    legacy.move(p,dx,dz)
    world.move(q,dx,dz)
    const drift=Math.hypot(p.x-q.x,p.z-q.z)
    maxDrift=Math.max(maxDrift,drift)
    if(drift>1e-6&&examples.length<5)examples.push({x,z,dx,dz,p,q})
    if(Math.hypot(p.x-x-dx,p.z-z-dz)>1e-5)slides++
    moves++
  }
  const ok=raw.patches===fast.faces&&moves>0&&slides>0&&!missed&&!ghost&&maxDrift<=1e-6
  return {ok,raw:stats(raw),packed:stats(fast),checks:xs.length,missed,ghost,moves,slides,maxDrift,examples}
}
