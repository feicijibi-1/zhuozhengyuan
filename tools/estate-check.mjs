// CPU-only verification, Node 24. Run from the repository root, optionally
// with --paths to report where the centre of a paved path touches a member.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Use exactly the local GLBs and Meshopt decoder from the live loader.
// Pixel decoding and Chinese calligraphy require a browser, so this check
// uses only the geometry and baked attributes and cannot grade the colours.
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
const {estateBuildings,extraPaths}=await import('../src/estate.js')
const {WalkWorld}=await import('../src/movement.js')
const {floorAt}=await import('../src/plan.js')
hooks.deregister()
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const bytes=readFileSync(url)
  return this.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
}
const scene=new T.Scene(),world=new WalkWorld()
const lamps=Array.from({length:3},()=>new T.MeshStandardMaterial({emissive:0xff8e35}))
const kit=await loadEstateKit()
buildEstate(scene,world,kit,estateBuildings,lamps)
scene.updateMatrixWorld(true)
assert.equal(scene.children.length,estateBuildings.length)
for(const {geometry} of kit.parts.values()){
  for(const a of Object.values(geometry.attributes))assert(a.array.every(Number.isFinite))
  assert(geometry.index.array.every(i=>i<geometry.attributes.position.count))
}

function stats(){
  let triangles=0,calls=0
  scene.traverseVisible(m=>{
    if(!m.isMesh)return
    calls++
    triangles+=(m.geometry.index?.count||m.geometry.attributes.position.count)/3*(m.count||1)
  })
  return {triangles,calls}
}

const rows=[]
let samples=0,rays=0,columns=0,pendants=0,vertices=0
const approaches=Array.from({length:8},(_,j)=>
  [.252*Math.sin(j*Math.PI/4),.252*Math.cos(j*Math.PI/4)])
for(const [i,site] of estateBuildings.entries()){
  const g=scene.children[i]
  assert.equal(g.userData.estateId,site.id)
  assert(g.userData.historicBuilding&&g.userData.rainShelter)
  assert(g.children.some(m=>m.name.startsWith('题额 · ')))
  assert.equal(g.children.find(m=>m.material===lamps[2]).count,
    g.children.find(m=>m.name==='Pendant').count)
  pendants+=g.children.find(m=>m.material===lamps[2]).count
  const at=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(g.matrixWorld)
  assert(world.can(site.x,site.z),site.name)
  assert.equal(floorAt(site.x,site.z),.12)
  // Require solid corners between ankle and crown to lie within the
  // 0.26 m walking envelope, allowing 8 mm for discretisation at seams.
  const mx=new T.Matrix4(),p=new T.Vector3()
  for(const mesh of g.children){
    const position=mesh.geometry.attributes.position
    for(let j=0;j<(mesh.count||1);j++){
      if(mesh.isInstancedMesh){
        mesh.getMatrixAt(j,mx)
        mx.premultiply(mesh.matrixWorld)
      }else mx.copy(mesh.matrixWorld)
      for(let k=0;k<position.count;k++){
        p.fromBufferAttribute(position,k).applyMatrix4(mx)
        if(p.y<.19||p.y>1.96)continue
        vertices++
        if(approaches.some(([x,z])=>!world.contact(p.x+x,p.z+z)))
          assert.fail(site.name+' exposed edge '+mesh.name+' '+p.toArray())
      }
    }
  }
  const countBefore=columns
  for(const child of g.children){
    if(!['Chestnut','Rosewood','BridgePost'].includes(child.name))continue
    for(let j=0;j<child.count;j++){
      const transform=new T.Matrix4()
      child.getMatrixAt(j,transform)
      const p=new T.Vector3().setFromMatrixPosition(transform.premultiply(child.matrixWorld))
      assert(Math.abs(p.y-floorAt(p.x,p.z))<1e-5,site.name+' 柱脚')
      assert(world.contact(p.x,p.z),site.name+' 柱身')
      columns++
    }
  }
  if(['taying','tianquan'].includes(site.id))assert.equal(columns-countBefore,8,site.name)
  let narrow=Infinity
  for(const across of [false,true]){
    const length=across?site.w:site.d
    const stop=!across&&site.kind==='fan'?0:-length/2
    const line=(distance,h=0,delta=0)=>across?at(distance,h,delta):at(delta,h,distance)
    for(let j=50;j>=-50&&j*length*.01>=stop;j--){
      const {x,z}=line(j*length*.01)
      assert(!world.contact(x,z),site.id+' axis collision '+x+' '+z)
      assert.equal(floorAt(x,z),.12)
      samples++
    }
    // Cross-check the collision-free centreline against the rendered mesh,
    // from both sides of the player's 52 cm envelope, ankle to eye to crown.
    for(const h of [.15,.4,1.02,1.65,1.81])for(const delta of [-.26,0,.26]){
      const a=line(length/2,h,delta),b=line(stop,h,delta)
      const trace=new T.Raycaster(a,b.clone().sub(a).normalize(),0,a.distanceTo(b))
      const hit=trace.intersectObject(g,true)[0]
      assert(!hit,site.name+' obstacle '+hit?.object.name)
      rays++
    }
    for(let j=0;j<=18;j++){
      const origin=line(stop+(length/2-stop)*j/18)
      const trace=new T.Raycaster(origin,new T.Vector3(0,1,0))
      const hit=trace.intersectObject(g,true)[0]
      if(hit)narrow=Math.min(narrow,hit.distance)
      rays++
    }
  }
  assert(Number.isFinite(narrow)&&narrow>1.81,site.name+' overhead '+narrow)
  if(site.kind==='fan'){
    const rear=h=>{
      const start=at(0,h,0),end=at(0,h,-2.5)
      return new T.Raycaster(start,end.sub(start).normalize(),0,2.5).intersectObject(g,true)[0]
    }
    assert(!rear(1.65)&&rear(.60)&&rear(2.56),'扇窗开洞')
    const room=kit.parts.get('fan').schedule.levels[0]
    const wall=room.bays.indexOf('fanwall')
    assert(wall>=0)
    const rearZ=room.points[wall][1]
    assert(rearZ<0&&Math.abs(room.points[(wall+1)%room.points.length][1]-rearZ)<1e-5)
    const foot=at(0,0,rearZ)
    assert(world.contact(foot.x,foot.z),'扇轩后墙须有实体碰撞')
    rays+=3
  }
  rows.push({id:site.id,clearance:+narrow.toFixed(3)})
}
const near=stats()
const camera=new T.PerspectiveCamera(60,1.6,.03,500)
camera.position.set(0,1.65,-500)
scene.onBeforeRender(null,scene,camera)
const far=stats()
assert(far.triangles<near.triangles*.35)
for(const [i,site] of estateBuildings.entries()){
  const top=scene.children[i].children[0]
  const reduced=top.geometry
  camera.position.set(site.x,1.77,site.z)
  scene.onBeforeRender(null,scene,camera)
  assert.notEqual(top.geometry,reduced)
  camera.position.z-=500
  scene.onBeforeRender(null,scene,camera)
  assert.equal(top.geometry,reduced)
}
console.log({rooms:rows,samples,rays,columns,pendants,vertices,near,far})

if(process.argv.includes('--paths')){
  const touches=[]
  for(const [index,path] of extraPaths.entries())for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],[u,v]=path[i]
    const n=Math.ceil(Math.hypot(u-x,v-z)/.05)
    let blocked=0
    for(let j=0;j<=n;j++)if(world.contact(x+(u-x)*j/n,z+(v-z)*j/n))blocked++
    if(blocked)touches.push({index,from:[x,z],to:[u,v],blocked})
  }
  console.log('Path centres touching architectural geometry',touches)
}

if(process.argv.includes('--wear')){
  const {checkWear}=await import('../tests/estate-wear.mjs')
  checkWear(scene,kit)
}
