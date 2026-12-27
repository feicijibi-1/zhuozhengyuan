// node tests/crown-budget.mjs [--json] [--brief] [--sweep] [--water]
// Node 24, CPU only. Count the actual indices and instance matrices submitted
// by garden_trees.glb. No browser, shader emulation, raster timing or GPU.
// Compare safe per-camera frustum tests with the submitted work. Occluders,
// alpha cutouts and opaque depth rejection cannot reduce vertex submissions.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Water} from 'three/addons/objects/Water.js'

const json=process.argv.includes('--json')
const sweep=process.argv.includes('--sweep')
const waterStudy=process.argv.includes('--water')
const started=performance.now()
const root=new URL('../',import.meta.url)
let mobile=false
globalThis.window=globalThis.self=globalThis
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.ProgressEvent=class{constructor(t,opt){Object.assign(this,opt)}}
globalThis.location={search:''}
globalThis.innerWidth=1536
globalThis.matchMedia=query=>({get matches(){return query.includes('coarse')&&mobile}})
const hooks=registerHooks({
  load(url,ctx,next){
    const module=next(url,ctx)
    if(!url.startsWith(new URL('src/',root).href)||!url.endsWith('.js'))return module
    let body=module.source.toString()
    if(url.endsWith('/atmosphere.js')){
      // Exercise the real reflection scheduler with a bare Three.js Water.
      // No sky textures, controls, lights or render targets are used by it.
      const start=body.indexOf('const seesPond=makeWaterGate()')
      const end=body.indexOf('scene.add(hemi',start)
      assert(start>0&&end>start,'Review the water test fixture')
      body="import * as T from 'three'\nimport {makeWaterGate} from './water-gate.js'\n"+
        "export function install(water,u,wu,waterY){\nlet camera\n"+body.slice(start,end)+
        "\nreturn main=>{camera=main}\n}"
    }
    if(url.endsWith('/tree-assets.js')){
      const signature=/export async function plantTrees\(scene,\s*plants,\s*world\)\s*\{/
      assert.match(body,signature)
      body=body.replace(signature,'$&\nscene.userData.testCrownList=plants;\n')
    }
    return {...module,source:"import.meta.env={BASE_URL:'public/',DEV:false};\n"+body}
  }
})
const {addAccents}=await import('../src/accents.js')
const {loadArchitecture,architecture,inscription}=await import('../src/architecture.js')
const {loadEstateKit,buildEstate}=await import('../src/estate-buildings.js')
const {estateGates}=await import('../src/estate-gates.js')
const {penjing}=await import('../src/penjing.js')
const {loquat}=await import('../src/loquat.js')
const {loadHillTops,raiseHills}=await import('../src/hills.js')
const {rocks,loadLimestone}=await import('../src/rocks.js')
const {wuzhu}=await import('../src/wuzhu.js')
const {lawns,bankHeight}=await import('../src/relief.js')
const {terrain}=await import('../src/terrain.js')
const {walls}=await import('../src/walls.js')
const {landscape}=await import('../src/landscape.js')
const {crownLevel}=await import('../src/tree-assets.js')
const {WalkWorld}=await import('../src/movement.js')
const {floorAt,orientation,waterY,ponds,islets,gardenBounds,worldBounds,inside,sites,estateBuildings,eastCourt}=await import('../src/plan.js')
const {views,foliageViews,lookout}=await import('../src/lookouts.js')
const {pavementMirror}=await import('../src/pavement-mirror.js')
const {makeWaterGate}=await import('../src/water-gate.js')
const {waterPlane,waterRectangle:rectangle,waterWitness,proveWaterGeometry}=await import('./water-geometry.mjs')
const {install}=await import('../src/atmosphere.js')
hooks.deregister()
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const data=readFileSync(new URL(url,root))
  return this.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
}

// Build the world up to the exact planting step. Architecture, paths and
// galleries affect open ground and all later calls to the planting RNG.
const scene=new T.Scene(),world=new WalkWorld()
await addAccents(scene,world)
const terrainStart=scene.children.length
terrain(scene,world)
const terrainMeshes=scene.children.slice(terrainStart)
const lamps=architecture(scene,world,await loadArchitecture())
buildEstate(scene,world,await loadEstateKit(),estateBuildings,lamps)
const streetTrees=estateGates(scene,world,lamps)
const wallStart=scene.children.length
walls(scene,world)
const wallGroups=scene.children.slice(wallStart)
penjing(scene,world)
loquat(scene,world)
const outcrops=await loadLimestone()
const queued=landscape(scene,world,streetTrees)
const mount=raiseHills(scene,world,outcrops)
rocks(scene,world,new T.Texture(),outcrops)
await wuzhu(scene,world,eastCourt.x,eastCourt.z)
await queued
mount(await loadHillTops(),inscription)
scene.updateMatrixWorld(true)
const geometryProof=waterStudy?proveWaterGeometry(terrainMeshes,wallGroups):null
const crests=lawns.map(({left,top,grid,cols,y})=>{
  let highest=0,point
  for(let i=0;i<y.length;i++){
    if(y[i]<=highest)continue
    const x=left+i%cols/grid,z=top+Math.floor(i/cols)/grid
    if(!world.can(x,z)||bankHeight(x,z)!==floorAt(x,z))continue
    highest=y[i]
    point=[x,z,86,3,-.08]
  }
  assert(highest>.3&&floorAt(...point)===highest,'No walkable lawn crest')
  return point
})
const trees=scene.userData.testCrownList
const meshes=scene.children.filter(o=>o.name.startsWith('园树 · '))
assert(trees.length>170&&meshes.length>20)
const shape=new Map()
for(const mesh of meshes){
  const [,name,lod,part]=mesh.name.match(/^园树 · (.+)_(\d)_(Bark|Leaves)$/)??[]
  assert(name&&part&&mesh.isInstancedMesh,mesh.name)
  const key=name+lod
  if(!shape.has(key))shape.set(key,[])
  const count=(mesh.geometry.index??mesh.geometry.attributes.position).count/3
  assert(Number.isInteger(count)&&count>0)
  shape.get(key).push({mesh,count,leaf:part==='Leaves'})
}
for(const parts of shape.values())assert.equal(parts.length,2)
if(!json)console.log({trees:trees.length,batches:meshes.length,reachable:views.filter(([,v])=>world.can(...v)).length})

function opticalRig(compact,viewer=true){
  const water=new Water(new T.PlaneGeometry(waterPlane.width,waterPlane.depth),{
    textureWidth:compact?640:1536,textureHeight:compact?576:1024
  })
  water.rotation.x=-Math.PI/2
  water.position.set(waterPlane.x,waterY,waterPlane.z)
  water.updateMatrixWorld()
  const u={time:{value:0},rain:{value:0},night:{value:0}}
  const setMain=install(water,u,{depthScale:{value:1}},waterY)
  const ground=pavementMirror(water,compact)
  let view
  const renderer={shadowMap:{autoUpdate:false,needsUpdate:false},xr:{enabled:false},
    getRenderTarget(){return null},setRenderTarget(){},
    state:{buffers:{depth:{setMask(){}}}},render(scene,camera){view=camera}}
  function reflect(camera,now,rain,wet){
    u.time.value=now
    u.rain.value=rain
    setMain(viewer?camera:null)
    const frustum=space(camera)
    view=null
    const count=water.userData.reflections
    if(frustum.intersectsObject(water))water.onBeforeRender(renderer,scene,camera)
    const pond=view
    assert.equal(water.userData.reflections,count+Number(Boolean(pond)))
    assert(water.visible)
    view=null
    ground.update(renderer,scene,camera,u.time,wet)
    return [pond,view]
  }
  return {water,renderer,reflect}
}
function space(camera){
  const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  return new T.Frustum().setFromProjectionMatrix(vp)
}
function cameraAt(orientationView,zoom,aspect){
  const fov=aspect<1?Math.min(82,60+(1-aspect)*40):60
  const cam=new T.PerspectiveCamera(fov,aspect,.045,240)
  const [x,z,yaw,pitch]=orientation(orientationView)
  assert.notEqual(floorAt(x,z),null)
  cam.position.set(x,floorAt(x,z)+1.65,z)
  cam.rotation.set(pitch,yaw,0,'YXZ')
  cam.zoom=zoom
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  return cam
}

// Mirror or direct cameras. Camera.zoom on Three's mirror camera stays 1,
// even when the original projection is at 6x. LOD and blend factors must
// always be computed with the real camera, never by this clipping test.
function hits(planes,b,pad=.28){
  for(const plane of planes){
    const {x,y,z}=plane.normal
    if(plane.distanceToPoint(b.center)+pad+Math.abs(y)*b.ry+
      Math.abs(x*b.ux+z*b.uz)+Math.abs(x*b.vx+z*b.vz)<0)return false
  }
  return true
}
function transform(aabb,matrix){
  const center=aabb.getCenter(new T.Vector3()).applyMatrix4(matrix)
  const h=aabb.getSize(new T.Vector3()).multiplyScalar(.5),e=matrix.elements
  return {center,ux:e[0]*h.x,uz:e[2]*h.x,vx:e[8]*h.z,vz:e[10]*h.z,ry:e[5]*h.y}
}

// Split by centroid but bound all three vertices, so a triangle straddling
// an octant boundary can never be clipped away. This is an offline estimate.
// The unsplit candidate keeps the entire draw if even one octant can appear.
function cluster(geometry){
  const {position}=geometry.attributes
  const n=geometry.index?.count??position.count
  const center=geometry.boundingBox.getCenter(new T.Vector3()).multiplyScalar(3)
  const bins=Array.from({length:8},()=>({box:new T.Box3(),count:0}))
  const point=(v,i)=>v.fromBufferAttribute(position,geometry.index?geometry.index.getX(i):i)
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  for(let i=0;i<n;i+=3){
    point(a,i)
    point(b,i+1)
    point(c,i+2)
    const bin=bins[Number(a.x+b.x+c.x>center.x)+2*(a.y+b.y+c.y>center.y)+4*(a.z+b.z+c.z>center.z)]
    bin.count++
    bin.box.expandByPoint(a).expandByPoint(b).expandByPoint(c)
  }
  return bins.filter(b=>b.count)
}
// Bound gustAt() using |front|<=1.33, |pulse|<=1 and windStrength<=1.
// The instance transform contains yaw and positive scales only, therefore
// the shader's inverse scale takes those displacements back to world metres.
const motion={reach:0,t:0}
for(const parts of shape.values())for(const part of parts){
  part.bins=cluster(part.mesh.geometry)
  assert.equal(part.bins.reduce((s,b)=>s+b.count,0),part.count)
  const {geometry}=part.mesh
  for(const {box} of part.bins)for(const axis of ['x','y','z']){
    assert(box.min[axis]>=geometry.boundingBox.min[axis]-1e-4)
    assert(box.max[axis]<=geometry.boundingBox.max[axis]+1e-4)
  }
  if(!part.leaf)continue
  const {uv1}=geometry.attributes
  for(let i=0;i<uv1.count;i++){
    motion.reach=Math.max(motion.reach,Math.abs(uv1.getX(i)))
    motion.t=Math.max(motion.t,Math.abs(uv1.getY(i)))
  }
}
const gust=.158*motion.reach,blade=motion.t**2
motion.x=1.33*gust+(.009+.0018)*blade
motion.z=.31*gust+(.015+.0024)*blade
motion.y=.06*1.33**2*gust+(.011+.0031)*blade+.131*(motion.x**2+motion.z**2)
motion.norm=Math.hypot(motion.x,motion.y,motion.z)
assert(motion.norm+.003<.28,'Review gust margin '+JSON.stringify(motion))
if(!json)console.log({motion})
const transformed=new Map(trees.map(tree=>[tree,[0,1,2].map(level=>{
  const parts=shape.get(tree.key+level)
  return parts?.map(({mesh,leaf,count,bins})=>{
    const children=bins.map(({box,count},i)=>({obb:transform(box,tree.matrix),count,id:mesh.id*8+i}))
    return {mesh,count,leaf,pad:leaf?.28:.003,obb:transform(mesh.geometry.boundingBox,tree.matrix),children}
  })
})]))

function frequency(phone,fps,walking,wet,zoom=1){
  const {reflect}=opticalRig(phone)
  const camera=cameraAt(views[0][1],zoom,phone?390/844:1.6)
  const counts=[0,0]
  const n=12*fps
  for(let i=0;i<n;i++){
    const sec=i/fps
    if(walking){
      // A clear 6 m portion of the zigzag bridge. Reverse at each end.
      camera.position.x=-24+Math.abs(((sec*2.55/zoom+6)%12)-6)
      camera.updateMatrixWorld()
    }
    const pair=reflect(camera,sec,+wet,+wet)
    pair.forEach((view,j)=>{if(view)counts[j]++})
  }
  return counts.map(c=>+(c/n*fps).toFixed(2))
}
const cadence=[]
for(const phone of [false,true])for(const fps of [25,30,60]){
  const read=(walk,wet,z)=>frequency(phone,fps,walk,wet,z)
  cadence.push({phone,fps,still:read(false,false)[0],rainStill:read(false,true),rainWalk:read(true,true),rain6x:read(true,true,6)})
}
if(!json)console.table(cadence)

// Test the actual Water rectangle. The infinite background and all of its
// ripples still use this same flat surface. Clip the polygon in world space,
// keeping a 2 cm guard. No screen mask or unpadded water footprint test.
function clipped(planes,poly,y,tol=.02){
  let points=poly.map(([x,z])=>new T.Vector3(x,y,z))
  for(const plane of planes){
    const keep=[]
    let point=points.at(-1),d=plane.distanceToPoint(point)+tol
    for(const next of points){
      const e=plane.distanceToPoint(next)+tol
      if((d<0)!==(e<0))keep.push(point.clone().lerp(next,d/(d-e)))
      if(e>=0)keep.push(next)
      point=next
      d=e
    }
    if(!keep.length)return []
    points=keep
  }
  return points
}
const planeVisible=(planes,poly,y)=>clipped(planes,poly,y).length>0

const gate=makeWaterGate()
// Match the terrain's actual XY Shape -> XZ transform, using ShapeGeometry
// rather than reading the gate's own triangulation or rejection decisions.
const areas=ponds.map((poly,i)=>{
  const outline=p=>p.map(([x,z])=>new T.Vector2(x,-z))
  const shape=new T.Shape(outline(poly))
  if(i===0)shape.holes=islets.map(loop=>new T.Path(outline(loop)))
  const geo=new T.ShapeGeometry(shape)
  const triangles=[]
  const {position}=geo.attributes
  for(let j=0;j<geo.index.count;j+=3){
    triangles.push([0,1,2].map(k=>{
      const p=geo.index.getX(j+k)
      return new T.Vector2(position.getX(p),-position.getY(p))
    }))
  }
  return {triangles}
})

// Independent and costlier reference. Clip actual water triangles, then
// project each surviving polygon to y=0 and intersect it with the triangulated
// basin using all separating axes. P and Q must lie on the SAME camera ray.
// No reliance on coarse screenspace sampling. This still intentionally ignores
// occluders like deck planks, leaves, halls and intervening island shores.
function overlaps(a,b){
  for(const poly of [a,b]){
    let prev=poly.at(-1)
    for(const v of poly){
      const x=prev.y-v.y,y=v.x-prev.x
      let l=Infinity,r=-Infinity,u=Infinity,w=-Infinity
      for(const p of a){
        const d=x*p.x+y*p.y
        l=Math.min(l,d)
        r=Math.max(r,d)
      }
      for(const p of b){
        const d=x*p.x+y*p.y
        u=Math.min(u,d)
        w=Math.max(w,d)
      }
      if(r<u-1e-8||w<l-1e-8)return false
      prev=v
    }
  }
  return true
}
function waterReference(camera,planes){
  const eye=camera.position
  const t=eye.y/(eye.y-waterY)
  let surface=false
  for(const {triangles} of areas){
    for(const tri of triangles){
      const p=clipped(planes,tri.map(v=>[v.x,v.y]),waterY,1e-8)
      if(!p.length)continue
      surface=true
      const q=p.map(v=>new T.Vector2(eye.x+t*(v.x-eye.x),eye.z+t*(v.z-eye.z)))
      if(triangles.some(other=>overlaps(q,other)))return {surface,aligned:true}
    }
  }
  return {surface,aligned:false}
}

// Preserve the older, independent separating-axis test. An aligned ray may
// be discarded only if the separately clipped 3D wall cones cover the entire
// common area. Before this check, every occluder was proved to lie in the
// installed opaque geometry, clear of all the apertures and seams.
function checkWater(camera,frustum,label){
  const footprint=waterReference(camera,frustum.planes)
  const proof=waterWitness(camera,frustum)
  const keep=gate(camera)
  assert(!proof.required||footprint.aligned,'Mouth SAT missed an overlap '+label)
  if(footprint.aligned&&!keep){
    assert(proof.required,'Missing wall certificate '+label)
    assert(!proof.point,'Lost water at Q='+proof.point+' from '+label)
  }
  return {gate:keep,...footprint,visible:!!proof.point,behindWall:proof.required&&!proof.point}
}

// Accelerate exact Three.Raycaster hits without dropping any triangles.
// Each cell bounds all three vertices, including those over a cell border.
// Keep walls out of these rays so they cannot obscure a missing lawn face.
function terrainCells(mesh){
  const {geometry:g}=mesh,position=g.attributes.position
  assert(mesh.matrixWorld.equals(new T.Matrix4()))
  const cells=new Map()
  for(let i=0;i<(g.index?.count??position.count);i+=3){
    const ids=[0,1,2].map(k=>g.index?g.index.getX(i+k):i+k)
    const points=ids.map(j=>new T.Vector3().fromBufferAttribute(position,j))
    const x=points.reduce((s,p)=>s+p.x,0),z=points.reduce((s,p)=>s+p.z,0)
    const key=Math.floor(x/24)*1024+Math.floor(z/24)
    if(!cells.has(key))cells.set(key,{bounds:new T.Box3(),indices:[]})
    const {bounds,indices}=cells.get(key)
    indices.push(...ids)
    for(const p of points)bounds.expandByPoint(p)
  }
  return [...cells.values()].map(({bounds,indices})=>{
    const chunk=new T.BufferGeometry()
    chunk.setAttribute('position',position)
    chunk.setIndex(indices)
    chunk.boundingBox=bounds.expandByScalar(.00001)
    chunk.boundingSphere=bounds.getBoundingSphere(new T.Sphere())
    return new T.Mesh(chunk,mesh.material)
  })
}
function verifyBanks(){
  const barriers=terrainMeshes.filter(o=>['meadow','ashlar'].includes(o.material?.name))
  assert.equal(barriers.length,2,'Actual grass and bank meshes are required')
  const chunks=barriers.flatMap(terrainCells)
  const [west,north,east,south]=gardenBounds
  const [left,top]=rectangle[0],[right,bottom]=rectangle[2]
  const ray=new T.Raycaster()
  const eye=new T.Vector3(),end=new T.Vector3(),down=new T.Vector3()
  const hits=[]
  let bankRays=0,exteriorRays=0
  function basin(x,z){
    const n=ponds.findIndex(p=>inside(p,x,z))
    return n===0&&islets.some(p=>inside(p,x,z))?-1:n
  }
  function hidden(x,z,outer){
    end.set(x,waterY,z)
    down.lerpVectors(eye,end,eye.y/(eye.y-waterY))
    const id=basin(x,z)
    if(id>=0&&basin(down.x,down.z)===id)return
    ray.far=eye.distanceTo(end)-.0001
    ray.near=.045
    ray.set(eye,end.sub(eye).normalize())
    hits.length=0
    for(const chunk of chunks){
      if(!ray.ray.intersectsBox(chunk.geometry.boundingBox))continue
      ray.intersectObject(chunk,false,hits)
      if(hits.length)break
    }
    assert(hits.length,'No terrain before water at '+[x,z]+' from '+eye.toArray())
    if(outer)exteriorRays++
    else bankRays++
  }
  // The larger plane is wholly inside the garden. Probe its real rim from
  // both streets, all three new bridges, all five crests and the old suite.
  const eyes=[[-24.7,4],[9,-9.4],[13.85,-9.4],[2.32,-9.4],[-45.95,14.13],
    [west+.51,1],[east-.51,27],[12,north+.51],[6,south-.51],
    [-69,-16],[73,1],[128,61],[36.6,47.3],[-14,39],
    [86,118.8],[190,43],[20,117],[193.5,121.5],...crests]
  for(const a of [west+.51,east-.51])for(const b of [north+.51,south-.51])eyes.push([a,b])
  for(const [x,z] of eyes){
    assert.notEqual(floorAt(x,z),null)
    eye.set(x,1.65+floorAt(x,z),z)
    for(const a of [left,right])for(const b of [top,bottom])hidden(a,b,true)
    for(let i=0;i<48;i++){
      const u=(i+.37)/48
      for(const margin of [.001,.99]){
        for(const a of [left+margin,right-margin])hidden(a,top+u*(bottom-top),true)
        for(const b of [top+margin,bottom-margin])hidden(left+u*(right-left),b,true)
      }
    }
    for(const ring of [...ponds,...islets]){
      for(const [i,[x0,z0]] of ring.entries()){
        const [x1,z1]=ring[(i+1)%ring.length]
        const dx=x1-x0,dz=z1-z0,length=Math.hypot(dx,dz)
        for(const offset of [-.17,.17])hidden(x0+dx*.53+offset*dz/length,z0+dz*.53-offset*dx/length,false)
      }
    }
  }
  return {bankRays,exteriorRays,meshes:barriers.length,cells:chunks.length}
}

function edgeStudy(){
  let seed=85342
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const samples=[...views.map(([,pose])=>pose),lookout('wuzhu'),lookout('east-bank')]
  // Both flights of steps, including the low point of the creek bridge.
  for(let i=0;i<=40;i++){
    const x=2.32+i*(13.85-2.32)/40
    samples.push([x,-9.4,x,-8,0])
  }
  for(let i=0;i<512;i++){
    const x=-71.4+116.8*rand(),z=-41.4+82.8*rand()
    if(world.can(x,z))samples.push([x,z,x,z-1,0])
  }
  // Include the original wall-shrub optical sample even though its
  // historical standing point now touches the roots of a new tree.
  const shrub=[3.01,-36.16,3.8,-38.9,-.29]
  samples.push(shrub,...sites.map(s=>s.view),...crests)
  const [left,top,right,bottom]=worldBounds
  for(let j=0;j<768;j++){
    const x=left+(right-left)*rand(),z=top+(bottom-top)*rand()
    if(world.can(x,z))samples.push([x,z,x,z-1,0])
  }
  const points=[...ponds,...islets].flat()
  const poses=[]
  let potential=0,visible=0,behindWall=0,skipped=0,down=0,up=0
  for(const pose of samples)for(const aspect of [1.6,390/844,844/390])for(const zoom of [1,3,6]){
    const [x,z]=pose
    const c=cameraAt(pose,zoom,aspect)
    if(pose===shrub)checkWater(c,space(c),['original shrub',aspect,zoom])
    const [u,v]=points[Math.floor(points.length*rand())]
    const half=c.getEffectiveFOV()*Math.PI/360
    const azimuth=Math.atan2(x-u,z-v)
    const elevation=Math.atan2(waterY-c.position.y,Math.hypot(x-u,z-v))
    const jitter=rand()*.001-.0005
    const delta=(rand()>.5?1:-1)*half+jitter
    const extreme=rand()
    const pitch=extreme<.1?-1.48:extreme<.2?1.48:extreme<.55?elevation+delta:elevation
    const yaw=extreme<.55?azimuth:azimuth+Math.atan(Math.tan(delta)*aspect)
    c.rotation.set(T.MathUtils.clamp(pitch,-1.48,1.48),yaw,0,'YXZ')
    c.updateMatrixWorld()
    poses.push(c)
    const pool=checkWater(c,space(c),[x,z,pitch,yaw,aspect,zoom])
    if(pool.aligned)potential++
    if(pool.visible)visible++
    if(pool.behindWall&&!pool.gate)behindWall++
    if(!pool.gate)skipped++
    if(pitch===-1.48)down++
    if(pitch===1.48)up++
  }
  assert(visible>0&&behindWall>0&&potential>=visible+behindWall)
  const cube=new T.CubeCamera(.045,240,null)
  cube.position.set(5,1.77,22)
  cube.updateMatrixWorld(true)
  for(const face of cube.children)assert(gate(face))
  assert(gate(new T.OrthographicCamera()))
  assert(gate(new T.ArrayCamera()))
  const rig=opticalRig(false)
  const cam=cameraAt(views[0][1],1,1.6)
  const turn=cam.rotation.clone()
  assert(rig.reflect(cam,0,0,0)[0])
  assert(!rig.reflect(cam,.01,0,0)[0])
  cam.rotation.x=1.48
  cam.updateMatrixWorld()
  assert(!rig.reflect(cam,.41,0,0)[0])
  cam.rotation.copy(turn)
  cam.updateMatrixWorld()
  assert(rig.reflect(cam,.42,0,0)[0])
  assert.equal(rig.water.userData.reflections,2)
  const durations=[]
  for(let run=0;run<6;run++){
    let hits=0
    const begin=performance.now()
    for(const c of poses)if(gate(c))hits++
    const elapsed=performance.now()-begin
    assert.equal(hits,poses.length-skipped)
    if(run>0)durations.push(elapsed*1000/poses.length)
  }
  const us=+durations.sort((a,b)=>a-b)[2].toFixed(2)
  return {extraCases:poses.length,potential,visible,behindWall,skipped,down,up,cube:cube.children.length,
    crests:crests.length,geometryProof,
    gateMicroseconds:us,...verifyBanks()}
}
const triCount=mesh=>(mesh.geometry.index??mesh.geometry.attributes.position).count/3
const rootId=(x,z)=>Math.fround(x)+':'+Math.fround(z)
const lookup=new Map(trees.map(tree=>[tree.key+':'+rootId(tree.x,tree.z),tree]))
assert.equal(lookup.size,trees.length)

// Counterfactual for the former common list. Keep today's model and optical
// levels fixed and change only what the two cameras submit. Reflection used
// a vertical flip in the primary frustum, with all instances drawn twice.
function commonList(camera,planes,hadMirror){
  let sum=0
  for(const tree of trees){
    const b=tree.box
    if(!hits(planes,b)){
      const c=b.center
      if(!hits(planes,{...b,center:new T.Vector3(c.x,2*waterY-c.y,c.z)}))continue
    }
    const d=camera.position.distanceTo(tree.focus)
    const level=crownLevel(tree,d,camera.zoom,mobile)
    for(let lod=Math.floor(level);lod<=Math.ceil(level);lod++){
      for(const part of transformed.get(tree)[lod])sum+=part.count
    }
  }
  return sum*(1+Number(hadMirror))
}

// WebGLRenderer prepares the main render list before entering Water. Check
// both reference identity and complete instance data, including hidden slots.
const saved=meshes.map(mesh=>({
  mesh,geometry:mesh.geometry,matrix:mesh.instanceMatrix,color:mesh.instanceColor,
  tier:mesh.geometry.attributes.tier,attributes:[mesh.instanceMatrix,mesh.instanceColor,mesh.geometry.attributes.tier]
    .map(attr=>({attr,copy:attr.array.slice()}))
}))
let restores=0
function remember(){
  for(const state of saved){
    state.count=state.mesh.count
    state.visible=state.mesh.visible
    for(const a of state.attributes){
      a.copy.set(a.attr.array)
      a.version=a.attr.version
    }
  }
}
function checkRestored(){
  for(const {mesh,geometry,matrix,color,tier,count,visible,attributes} of saved){
    assert(mesh.geometry===geometry&&mesh.instanceMatrix===matrix&&mesh.instanceColor===color&&
      mesh.geometry.attributes.tier===tier&&mesh.count===count&&mesh.visible===visible,mesh.name+' binding')
    for(const {attr,copy,version} of attributes){
      assert.equal(attr.version,version)
      for(let i=0;i<copy.length;i++)if(copy[i]!==attr.array[i])assert.fail(mesh.name+' main buffer changed')
    }
  }
  restores++
}

function submitted(rig,camera){
  scene.onBeforeRender(rig.renderer,scene,camera)
  if(camera.position.y<0){
    for(const {mesh,geometry,matrix,color,tier} of saved){
      assert(mesh.geometry!==geometry&&mesh.instanceMatrix!==matrix&&mesh.instanceColor!==color&&
        mesh.geometry.attributes.tier!==tier,mesh.name+' mirror aliases main')
      assert(mesh.geometry.attributes.position===geometry.attributes.position&&mesh.geometry.index===geometry.index)
    }
  }
  const current=new Map()
  let actual=0,calls=0
  for(const mesh of meshes){
    if(!mesh.visible||!mesh.count)continue
    const [,key,lod,part]=mesh.name.match(/^园树 · (.+)_(\d)_(Bark|Leaves)$/)
    const array=mesh.instanceMatrix.array
    for(let i=0;i<mesh.count;i++){
      const tree=lookup.get(key+':'+rootId(array[16*i+12],array[16*i+14]))
      assert(tree,'Unknown plant '+mesh.name)
      const blend=Math.fround((tree.level>Number(lod)?-1:1)*(tree.level%1))
      assert.equal(mesh.geometry.attributes.tier.getX(i),blend,mesh.name+' blend')
      for(let j=0;j<16;j++)if(array[i*16+j]!==Math.fround(tree.matrix.elements[j]))assert.fail(mesh.name+' matrix')
      for(const [j,channel] of ['r','g','b'].entries()){
        if(mesh.instanceColor.array[3*i+j]!==Math.fround(tree.tint[channel]))assert.fail(mesh.name+' pigment')
      }
      if(!current.has(tree))current.set(tree,new Set())
      current.get(tree).add(lod+part)
    }
    actual+=mesh.count*triCount(mesh)
    calls++
  }
  if(camera.position.y>0)remember()
  return {actual,calls,current}
}
function budget(rig,camera,view,pass,waterInFrame,mainPlanes){
  if(!view)return null
  const {actual,calls,current}=submitted(rig,view)
  const {planes}=space(view)
  const count={actual,calls,box:0,paired:0,part:0,oct:0,split:0,splitDraws:0,mirrorOnly:0,
    leaf:0,distant:0,fade:0,willow:0,willowOct:0,retained:0,miss:0,
    wrongLevel:0,wrongZoom:0,l0:0,l1:0,l2:0}
  if(pass==='water'&&!waterInFrame)return count
  const splitDraws=new Set()
  for(const tree of trees){
    if(!hits(planes,tree.box))continue
    const d=camera.position.distanceTo(tree.focus)
    const level=crownLevel(tree,d,camera.zoom,mobile)
    assert(Math.abs(tree.level-level)<1e-6,'Wrong optical level at '+tree.key+' in '+pass)
    const altZoom=crownLevel(tree,d,view.zoom,mobile)
    const altLevel=crownLevel(tree,view.position.distanceTo(tree.focus),view.zoom,mobile)
    const willow=tree.kind==='Shore'||tree.kind==='Willow'
    const mirrorOnly=pass!=='main'&&!hits(mainPlanes,tree.box)
    for(let lod=Math.floor(level);lod<=Math.ceil(level);lod++){
      const parts=transformed.get(tree)[lod]
      if(parts.some(p=>hits(planes,p.obb,p.pad)))count.paired+=parts[0].count+parts[1].count
      for(const {count:n,leaf,obb,children,pad,mesh} of parts){
        count.box+=n
        if(!hits(planes,obb,pad))continue
        count.part+=n
        let visible=0
        const separate=willow&&leaf&&n>50000
        for(const child of children){
          if(!hits(planes,child.obb,pad))continue
          visible+=child.count
          if(separate)splitDraws.add(child.id)
        }
        if(!visible)continue
        const has=current.get(tree)?.has(lod+(leaf?'Leaves':'Bark'))
        if(!has)count.miss+=n
        else count.retained+=n
        count.oct+=n
        if(mirrorOnly)count.mirrorOnly+=n
        count.split+=separate?visible:n
        if(!separate)splitDraws.add(-mesh.id)
        if(leaf)count.leaf+=n
        if(tree.distant)count.distant+=n
        if(tree.kind==='Willow'||tree.kind==='Shore')count.willowOct+=n
        if(lod!==Math.round(level))count.fade+=n
        if(Math.abs(level-altZoom)>.001)count.wrongZoom+=n
        if(Math.abs(level-altLevel)>.001)count.wrongLevel+=n
        count['l'+lod]+=n
      }
    }
  }
  for(const [tree,set] of current){
    if(tree.kind!=='Willow'&&tree.kind!=='Shore')continue
    for(const tag of set)count.willow+=transformed.get(tree)[Number(tag[0])].find(item=>item.leaf===tag.endsWith('Leaves')).count
  }
  count.splitDraws=splitDraws.size
  return count
}

function summarize(records){
  const data=records.filter(Boolean)
  if(!data.length)return null
  const result={n:data.length}
  for(const key of Object.keys(data[0]))result[key]=Math.round(data.reduce((s,a)=>s+a[key],0)/data.length)
  return result
}
function combine(...passes){
  const all=passes.filter(Boolean)
  const merged={}
  for(const key of Object.keys(all[0]))merged[key]=all.reduce((s,p)=>s+p[key],0)
  return merged
}
const ratio=(n,d)=>d?+(n/d*100).toFixed(1):null
const thousands=n=>Math.round(n/1000)
const milli=n=>+(n/1e6).toFixed(3)
const records=[],shadow=[]
function sweepCases(){
  const samples=[]
  const anchors=[['bridge',-24.7,4],['stairs',9.03,-9.4],['east',40.55,11.6]]
  if(waterStudy)anchors.push(['west-span',-69,-16],['east-span',73,1],
    ['canal',128,61],['east-gate',190,43],['crest',...crests[1]])
  for(const [id,x,z] of anchors){
    for(let i=0;i<24;i++)for(const pitch of [-.67,-.21,.055,.441]){
      const angle=i*Math.PI/12
      samples.push([id+'-'+i+'-'+pitch,[x,z,x+Math.sin(angle),z-Math.cos(angle),pitch]])
    }
  }
  return samples
}
for(const [device,aspect,phone] of [['desktop',1.6,false],['portrait',390/844,true],['landscape',844/390,true]]){
  mobile=phone
  innerWidth=mobile?(aspect<1?390:844):1536
  const rig=opticalRig(phone)
  const ungated=opticalRig(phone,false)
  let time=0
  const cards=views.concat(['wuzhu','east-bank'].map(id=>[id,lookout(id)]))
  if(waterStudy)cards.push(...sites.map((s,i)=>['site-'+(s.id??i),s.view]),
    ...crests.map((v,i)=>['slope-'+i,v]),['east-street',[190,43,184,43,-.08]],
    ['south-street',[20,117,20,108,-.08]])
  const close=foliageViews.map(([id,,v])=>['leaf-'+id,v])
  const cases=sweep?sweepCases():[...cards,...close]
  // Shadow invalidation is an exceptional frame. Never include its all-tree
  // upload in the mean budget of ordinary walks.
  for(const zoom of [1,3,6]){
    const cam=cameraAt(views[0][1],zoom,aspect)
    rig.renderer.shadowMap.needsUpdate=true
    const primary=submitted(rig,cam)
    rig.renderer.shadowMap.needsUpdate=false
    const [mirror]=rig.reflect(cam,++time,0,0)
    const second=submitted(rig,mirror)
    scene.onAfterRender(rig.renderer,scene,mirror)
    checkRestored()
    scene.onAfterRender(rig.renderer,scene,cam)
    shadow.push({device,zoom,main:primary.actual,water:second.actual})
  }
  for(const zoom of [1,3,6])for(const [name,pose] of cases){
    assert(world.can(...pose),name+' is not reachable')
    const camera=cameraAt(pose,zoom,aspect)
    const frustum=space(camera),{planes}=frustum
    const waterInFrame=planeVisible(planes,rectangle,waterY)
    const pondInFrame=ponds.some(p=>planeVisible(planes,p,waterY))
    assert(!pondInFrame||waterInFrame)
    const pool=waterStudy?checkWater(camera,frustum,[name,device,zoom]):undefined
    const direct=budget(rig,camera,camera,'main',true)
    const [reflected,wet]=rig.reflect(camera,++time,1,1)
    const [full]=ungated.reflect(camera,time,1,0)
    assert.equal(Boolean(reflected),Boolean(full)&&gate(camera),'Unexpected water schedule '+name)
    assert(!pool?.visible||reflected,'Missing visible-water render '+[name,device,zoom])
    const mirror=reflected||full
    const potential=budget(rig,camera,mirror,'water',waterInFrame,planes)
    const water=reflected?potential:null
    if(mirror){
      scene.onAfterRender(rig.renderer,scene,mirror)
      checkRestored()
    }
    scene.onAfterRender(rig.renderer,scene,camera)
    const pavement=budget(rig,camera,wet,'pavement',true,planes)
    if(wet){
      scene.onAfterRender(rig.renderer,scene,wet)
      checkRestored()
    }
    const dry=combine(direct,water)
    dry.common=commonList(camera,planes,Boolean(full))
    const rain=combine(direct,water,pavement)
    const avoided=water?null:potential
    records.push({device,zoom,name,waterInFrame,pondInFrame,pool,direct,water,avoided,pavement,dry,rain})
  }
}
const rows=[]
for(const device of new Set(records.map(r=>r.device)))for(const zoom of [1,3,6]){
  const cases=records.filter(r=>r.device===device&&r.zoom===zoom)
  const dry=summarize(cases.map(r=>r.dry))
  const water=summarize(cases.map(r=>r.water))
  const main=summarize(cases.map(r=>r.direct))
  const rain=summarize(cases.map(r=>r.rain))
  const pavement=summarize(cases.map(r=>r.pavement))
  const peak=cases.toSorted((a,b)=>b.dry.actual-a.dry.actual)[0]
  const p95=cases.map(r=>r.dry.actual).sort((a,b)=>a-b)[Math.floor(cases.length*.95)]
  const hidden=cases.filter(r=>!r.waterInFrame).length
  let pool
  if(waterStudy){
    const all=cases.filter(r=>r.water||r.avoided)
    const skipped=all.filter(r=>r.avoided)
    const drySave=skipped.reduce((s,r)=>s+r.avoided.actual,0)/cases.length
    const octSave=skipped.reduce((s,r)=>s+r.avoided.oct,0)/cases.length
    pool={attempts:all.length,plane:all.filter(r=>!r.waterInFrame).length,
      footprint:all.filter(r=>!r.pool.surface).length,skip:skipped.length,exact:all.filter(r=>!r.pool.aligned).length,
      wallSkipped:skipped.filter(r=>r.pool.behindWall).length,visible:all.filter(r=>r.pool.visible).length,
      drySave:Math.round(drySave),octSave:Math.round(octSave),remaining:dry.actual}
  }
  rows.push({device,zoom,cases:cases.length,dry,water,main,rain,pavement,hidden,pool,peak:peak.name,peakBudget:peak.dry.actual,p95})
}
const edge=waterStudy?edgeStudy():null
const elapsed=+(performance.now()-started).toFixed(1)
const warnings=records.filter(r=>r.rain.miss>0)
const details={sweep,trees:trees.length,motion,cadence,rows,shadow,warnings:warnings.length,restores,edge,elapsed}
if(json)console.log(JSON.stringify(process.argv.includes('--brief')?{...details,examples:warnings.slice(0,4)}:{...details,records}))
else{
  console.log('Moving, dry. Mean thousands of triangles. Common = same models with former shared submission.')
  console.table(rows.map(({device,zoom,dry:d,peak,peakBudget,p95,hidden})=>({
    device,zoom,common:thousands(d.common),now:thousands(d.actual),savedPct:ratio(d.common-d.actual,d.common),
    paired:thousands(d.paired),part:thousands(d.part),oct:thousands(d.oct),split:thousands(d.split),
    calls:d.calls,splitCalls:d.splitDraws,hidden,peak,peakK:thousands(peakBudget),p95K:thousands(p95)
  })))
  console.log('Millions of triangles per issued pass, rain totals per frame. Last three columns are percentages.')
  console.table(rows.map(({device,zoom,dry:d,water:w,main:m,rain:r,pavement:p})=>({
    device,zoom,main:milli(m.actual),mainOct:milli(m.oct),water:milli(w.actual),waterOct:milli(w.oct),rain:milli(r.actual),
    rainOct:milli(r.oct),wetMayMissK:thousands(p.miss),waterMayMissK:thousands(w.miss),
    willow:ratio(d.willowOct,d.oct),blending:ratio(d.fade,d.oct),wrongZoom:ratio(w.wrongZoom,w.oct)
  })))
  if(waterStudy){
    console.log({edge})
    console.log('Pond passes skipped by the running scheduler. Savings in GLB triangles per frame.')
    console.table(rows.map(({device,zoom,pool})=>({device,zoom,...pool})))
  }
  if(warnings.length){
    console.log('Unsubmitted potential intersections. A bounding overlap alone does not establish a visible pixel.')
    console.table(warnings.slice(0,5).map(({name,device,zoom,direct,water,pavement})=>({
      name,device,zoom,main:direct.miss,water:water?.miss,pavement:pavement?.miss})))
  }
  console.log({elapsed,restores,warnings:warnings.length,firstShadow:shadow[0]})
}
