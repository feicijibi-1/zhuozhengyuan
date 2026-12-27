// CPU-only, actual compressed meshes and the production placement schedule.
// From the project root: node tools/estate-sections.mjs [--study C]
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const args=process.argv.slice(2)
if(args.length)assert(args.length===2&&args[0]==='--study'&&/^[a-z0-9]+$/i.test(args[1]))
globalThis.self=globalThis
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.ProgressEvent=class {constructor(_,options){Object.assign(this,options)}}
globalThis.matchMedia=()=>({matches:false})
globalThis.location={search:''}
const root=new URL('../src/',import.meta.url).href
const hooks=registerHooks({
  load(url,ctx,next){
    const mod=next(url,ctx)
    return url.startsWith(root)&&url.endsWith('.js')?
      {...mod,source:"import.meta.env={BASE_URL:'public/',DEV:false};\n"+mod.source.toString()}:mod
  }
})
const {loadEstateKit,buildEstate}=await import('../src/estate-buildings.js')
const {estateBuildings}=await import('../src/estate.js')
const {WalkWorld}=await import('../src/movement.js')
const {floorAt}=await import('../src/plan.js')
hooks.deregister()
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const input=args.length&&url==='public/models/estate.glb'?
    'screens/estateCraft'+args[1]+'/estate.glb':url
  const bytes=readFileSync(input)
  return this.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
}
const scene=new T.Scene(),world=new WalkWorld(),kit=await loadEstateKit()
buildEstate(scene,world,kit,estateBuildings,
  Array.from({length:3},()=>new T.MeshStandardMaterial({emissive:0xff8e35})))
scene.updateMatrixWorld(true)
const groups=new Map(scene.children.map(g=>[g.userData.estateId,g]))
const point=(g,x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(g.matrixWorld)
const distance=(a,b,g)=>new T.Raycaster(a,b.clone().sub(a).normalize(),0,a.distanceTo(b))
  .intersectObject(g,true)[0]?.distance

// Scan the clear middle of the round light from nine positions inside
// the gallery. A clear walking centreline alone misses posts in the vista.
const room=groups.get('furong')
let traces=0,blocked=0
for(const eye of [1.52,1.65,1.77])for(const dz of [-.334,0,.334]){
  const start=point(room,-1.14,eye,dz)
  for(let i=-45;i<=45;i++){
    const window=point(room,1.973,1.65,1.31*i/45)
    const end=start.clone().lerp(window,1.74)
    if(distance(start,end,room)!==undefined)blocked++
    traces++
  }
}

// Measure separation in the local plane of the inscription, not a world
// bounding box, since both the sign and the whole pavilion may be rotated.
const gaps={}
for(const [id,group] of groups){
  const sign=group.children.find(m=>m.name.startsWith('题额 · '))
  const frame=new T.Matrix4().copy(sign.matrix).invert()
  const edge=new T.Box3().setFromBufferAttribute(sign.geometry.attributes.position)
  const pendants=group.children.find(m=>m.name==='Pendant')
  const at=new T.Matrix4(),p=new T.Vector3()
  for(let i=0;i<pendants.count;i++){
    pendants.getMatrixAt(i,at)
    // The front of a folding fan is curved. Its two lamps sit behind
    // the centre tablet in depth, but still belong to the front bays.
    if(at.elements[14]<=0)continue
    at.premultiply(frame)
    const bound=new T.Box3(),v=pendants.geometry.attributes.position
    for(let k=0;k<v.count;k++)bound.expandByPoint(p.fromBufferAttribute(v,k).applyMatrix4(at))
    if(bound.min.y>edge.max.y||bound.max.y<edge.min.y)continue
    const gap=Math.max(bound.min.x-edge.max.x,edge.min.x-bound.max.x)
    gaps[id]=Math.min(gaps[id]??Infinity,Math.round(gap*1000))
  }
  assert(Number.isFinite(gaps[id]),id+' missing lamp')
}

// Verify the real stone bases with five rays per foot. A contact rectangle
// does not by itself establish that the rendered foot touches the paving.
let feet=0,treads=0,worstBaseError=0
function support(id,x,z,h,r=.04){
  const group=groups.get(id)
  const wood=group.children[0]
  const centre=point(group,x,0,z)
  assert(world.contact(centre.x,centre.z),id+' unguarded foot')
  for(const [dx,dz] of [[0,0],[-r,0],[r,0],[0,-r],[0,r]]){
    const a=point(group,x+dx,-.05,z+dz)
    const base=distance(a,point(group,x+dx,.05,z+dz),wood)
    const error=Math.abs(a.y+base-floorAt(a.x,a.z))
    assert(error<.0002,id+' base detached at '+a.toArray()+' error '+error)
    worstBaseError=Math.max(worstBaseError,error)
    treads++
  }
  if(h!==undefined){
    const surface=distance(point(group,x,h+.03,z),point(group,x,h-.03,z),wood)
    assert(Math.abs(surface-.03)<.0002,id+' seat or table top missing')
  }
  feet++
}
for(const id of ['lanxue','daoying']){
  const bases=kit.parts.get(id).schedule.stops.filter(([,,w,d])=>w===.189&&d===.37)
  assert.equal(bases.length,4)
  for(const [x,z] of bases)support(id,x,z)
}
for(const s of [-1,1]){
  const angle=.431*.551,mid=(1.128+1.524)/2
  support('fan',s*mid*Math.sin(angle),-2.203+mid*Math.cos(angle),.778)
  support('fan',s*.963,-1.057+(.282+.579)/2,.421)
  for(const end of [-1,1]){
    const stand=end<0
    const z=end*2.267
    const half=stand?.479/2-.063:1.492/2-.143
    const depth=(stand?.449:.485)/2-.073
    for(const side of [-1,1]){
      support('lanxue',s*5.678,z+side*.367)
      for(const leg of [-1,1]){
        support('lanxue',s*(5.678-.566)+leg*depth,z+side*half,stand?.93:.791,.018)
      }
    }
  }
}

// Relief cards must stay just in front of opaque timber. An isolated
// texture, a sunk field or a plane coinciding with its support all fail.
let reliefs=0,minDepth=Infinity,maxDepth=0
const leaves=new Set()
for(const [id,g] of groups){
  const mesh=g.children[0]
  for(const [x,y,z,w,dy,d,h,name,a] of kit.parts.get(id).schedule.reliefs){
    const span=Math.hypot(w,d)
    if(y<.4)assert(span/h>.49&&span/h<1.1,id+' distorted lower field')
    if(name==='theatre'){
      assert(span/h>.81&&span/h<1.01,'distorted figures')
      leaves.add(Math.round(a*48))
    }
    const centre=point(g,x+w*.5,y+(h+dy)*.5,z+d*.5)
    const behind=point(g,x+w*.5+.005*d/span,y+(h+dy)*.5,z+d*.5-.005*w/span)
    const depth=distance(centre,behind,mesh)
    assert(depth>.001&&depth<.0022,id+' rebate depth '+depth)
    minDepth=Math.min(minDepth,depth)
    maxDepth=Math.max(maxDepth,depth)
    reliefs++
  }
}
console.log({traces,blocked,signGapsMm:gaps,feet,treads,worstBaseError,reliefs,
  uniqueMiniatures:leaves.size,rebateMm:[minDepth,maxDepth].map(n=>+(n*1000).toFixed(3))})
assert.equal(leaves.size,48)
assert.equal(blocked,0,'芙蓉榭圆光罩')
assert(Math.min(...Object.values(gaps))>30,'宫灯侵入题额正投影')
