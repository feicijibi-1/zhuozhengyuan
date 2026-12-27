// Read-only comparison of the two distance states on the same camera.
// node tools/estate-distance.mjs [--posts|--joinery] [site id ...]
// Pixel-centre coverage, no textures, MSAA, shadow filtering or colour.
// This isolates the buildings, so another garden feature can obscure some
// of these pixels in a complete scene. Nothing is rendered on the GPU.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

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
const {estateBuildings,extraPaths,partitions}=await import('../src/estate.js')
const {WalkWorld}=await import('../src/movement.js')
const {direction,suns}=await import('../src/sun.js')
const {firedClay}=await import('../src/fired-clay.js')
hooks.deregister()
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const b=readFileSync(url)
  return this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
}
const scene=new T.Scene(),world=new WalkWorld(),kit=await loadEstateKit()
const source=new Map(estateBuildings.map(({id})=>[id,kit.parts.get(id).geometry.attributes.position.array.slice()]))
buildEstate(scene,world,kit,estateBuildings,
  Array.from({length:3},()=>new T.MeshStandardMaterial({emissive:0xff8e35})))
scene.updateMatrixWorld(true)
const camera=new T.PerspectiveCamera(60,16/9,.045,240)
const sun=new T.OrthographicCamera(-71,71,68,-68,5,190)
const renderer={shadowMap:{autoUpdate:false,needsUpdate:false}}
const N=1024
const empty=500
const args=process.argv.slice(2)
const pass=args.includes('--joinery')?'joinery':args.includes('--posts')?'posts':'roof'
const groupIds=args.filter(k=>!k.startsWith('--'))
const [minRange,maxRange,targetRange]=pass==='joinery'?[48.1,54.9,51]:
  pass==='posts'?[33.1,37.9,35]:[26.05,30.9,28]
const round=n=>Math.round(n*1000)/1000

// World points to a central 1024x1024 crop of a 1920x1080 image or
// 6144x6144 depth map. All members lie strictly between the clip planes.
function coverage(group,view){
  view.updateMatrixWorld()
  const parallel=view.isOrthographicCamera
  const scaleX=parallel?6144/142:540*view.projectionMatrix.elements[5]
  const scaleY=parallel?6144/136:scaleX
  const map=new Float32Array(N*N).fill(empty)
  const inv=view.matrixWorldInverse
  const matrix=new T.Matrix4(),p=new T.Vector3()
  for(const mesh of group.children){
    if(!mesh.isMesh||!mesh.visible||mesh.material.transparent||parallel&&!mesh.castShadow)continue
    const geo=mesh.geometry,index=geo.index?.array,position=geo.attributes.position
    const pos=new Float32Array(3*position.count)
    for(let j=0;j<(mesh.count||1);j++){
      if(mesh.isInstancedMesh){
        mesh.getMatrixAt(j,matrix)
        matrix.premultiply(mesh.matrixWorld)
      }else matrix.copy(mesh.matrixWorld)
      matrix.premultiply(inv)
      for(let i=0,k=0;i<position.count;i++){
        p.fromBufferAttribute(position,i).applyMatrix4(matrix)
        const q=parallel?1:-1/p.z
        pos[k++]=N/2+scaleX*p.x*q-.5
        pos[k++]=N/2+scaleY*p.y*q-.5
        pos[k++]=parallel?-p.z:q
      }
      const limit=index?.length??position.count
      for(let k=0;k<limit;k+=3){
        const a=3*(index?index[k]:k)
        const b=3*(index?index[k+1]:k+1)
        const c=3*(index?index[k+2]:k+2)
        const x=pos[a],y=pos[a+1],z=pos[a+2]
        const x1=pos[b],y1=pos[b+1],x2=pos[c],y2=pos[c+1]
        const dx=x1-x,dy=y1-y,ex=x2-x,ey=y2-y
        const det=dx*ey-dy*ex
        if(Math.abs(det)<1e-7)continue
        const u0=Math.max(0,Math.ceil(Math.min(x,x1,x2)))
        const v0=Math.max(0,Math.ceil(Math.min(y,y1,y2)))
        const u1=Math.min(N-1,Math.floor(Math.max(x,x1,x2)))
        const v1=Math.min(N-1,Math.floor(Math.max(y,y1,y2)))
        const dz=pos[b+2]-z,ez=pos[c+2]-z
        for(let v=v0;v<=v1;v++)for(let u=u0;u<=u1;u++){
          const s=((u-x)*ey-(v-y)*ex)/det
          if(s<0||s>1)continue
          const t=((v-y)*dx-(u-x)*dy)/det
          if(t<0||s+t>1)continue
          const raw=z+s*dz+t*ez,val=parallel?raw:1/raw
          const offset=v*N+u
          if(val<map[offset])map[offset]=val
        }
      }
    }
  }
  return map
}

function delta(before,after){
  let union=0,opens=0,closes=0,depth=0,large=0,highest=0
  const bins=new Uint16Array(N*N/1024)
  for(let i=0;i<before.length;i++){
    const a=before[i],b=after[i]
    if(a===empty&&b===empty)continue
    union++
    if(a===empty)closes++
    else if(b===empty)opens++
    if(Math.abs(b-a)>.05)depth++
    if(Math.abs(b-a)>.5){
      large++
      const region=((i%N)>>5)+((i/N)>>5)*(N/32)
      highest=Math.max(highest,++bins[region])
    }
  }
  return {union,opens,closes,depth,large,pct:round(100*large/union),peak32:highest}
}

// Choose a plausible inspection point on one of the paved paths, inside
// the 26–31 m transition overlap. Exclude lines through the perimeter walls.
function station(site,box){
  const front=new T.Vector3(Math.sin(site.yaw),0,Math.cos(site.yaw))
  const centre=new T.Vector3(site.x,1.65,site.z)
  let best
  for(const path of extraPaths)for(let j=1;j<path.length;j++){
    const [a,b]=path[j-1],[c,d]=path[j]
    const n=Math.ceil(Math.hypot(a-c,b-d)*5)
    for(let k=0;k<=n;k++){
      const x=a+(c-a)*k/n,z=b+(d-b)*k/n
      const p=new T.Vector3(x,1.65,z)
      const range=box.distanceToPoint(p)
      if(range<minRange||range>maxRange)continue
      const e=p.clone().sub(centre)
      const score=Math.abs(e.clone().normalize().dot(front))-.035*Math.abs(range-targetRange)
      if(best&&score<=best.score)continue
      if(partitions.some(([i,j,u,v])=>{
        const t=i===u?(i-site.x)/e.x:(j-site.z)/e.z
        if(!Number.isFinite(t)||t<=0||t>=1)return false
        const q=i===u?site.z+t*e.z:site.x+t*e.x
        return i===u?(j-q)*(v-q)<0:(i-q)*(u-q)<0
      }))continue
      best={p,score,range}
    }
  }
  if(best)return best
  // Isolated coverage only, for corners without a suitable paved station.
  const p=centre.addScaledVector(front,targetRange+(Math.abs(front.x)>.5?
    (box.max.x-box.min.x):(box.max.z-box.min.z))*.5)
  return {p,range:box.distanceToPoint(p),virtual:true}
}

const material=firedClay(scene,new T.Texture(),{value:0})
console.log('Clay specialisation on estate meshes',material.counts)
const table=[]
for(const [i,site] of estateBuildings.entries()){
  if(groupIds.length&&!groupIds.includes(site.id))continue
  const group=scene.children[i]
  const top=group.children[0]
  const id=site.id
  const post=group.children.find(m=>['Chestnut','Rosewood','BridgePost'].includes(m.name))
  const box=kit.parts.get(id).geometry.boundingBox.clone().applyMatrix4(top.matrixWorld)
  const centre=new T.Vector3(site.x,0,site.z)
  const {p,range,virtual}=station(site,box)
  sun.position.copy(centre).addScaledVector(direction(suns.day),99)
  sun.lookAt(centre)
  function state(far){
    camera.position.copy(far?new T.Vector3(0,1.65,350):centre)
    scene.onBeforeRender(renderer,scene,camera)
    camera.position.copy(p)
    camera.lookAt(site.x,3.12,site.z)
    scene.onBeforeRender(renderer,scene,camera)
    if(pass==='roof')assert.equal(top.geometry!==kit.parts.get(id).geometry,far)
    if(pass==='joinery'&&far&&id!=='linglong')assert.equal(top.geometry,kit.parts.get(id+'_far').geometry)
    for(const part of [post,top]){
      const g=part.geometry
      assert(g.index.array.every(k=>k<g.attributes.position.count))
      for(const a of Object.values(g.attributes)){
        assert.equal(a.count,g.attributes.position.count)
        assert(a.array.every(Number.isFinite))
      }
    }
    return {view:coverage(group,camera),shadow:coverage(group,sun),
      colours:post.geometry.attributes.color.itemSize}
  }
  const near=state(false),far=state(true)
  assert.equal(near.colours,4)
  assert.equal(far.colours,4)
  // A water reflection must never select another mesh half way through
  // the main draw. A magnified visitor view must recover the exact source.
  const current=top.geometry
  const mirror=new T.PerspectiveCamera()
  mirror.position.set(site.x,-1.65,site.z)
  scene.onBeforeRender(renderer,scene,mirror)
  assert.equal(top.geometry,current)
  camera.zoom=6
  camera.updateProjectionMatrix()
  scene.onBeforeRender(renderer,scene,camera)
  assert.equal(top.geometry,kit.parts.get(id).geometry)
  assert.deepEqual(top.geometry.attributes.position.array,source.get(id))
  camera.zoom=1
  camera.updateProjectionMatrix()
  const view=delta(near.view,far.view),shadow=delta(near.shadow,far.shadow)
  table.push({id,x:round(p.x),z:round(p.z),range:round(range),virtual:!!virtual,
    post:near.colours+'→'+far.colours,open:view.opens,close:view.closes,
    view50cm:view.large,pct:view.pct,peak32:view.peak32,
    sun5cm:shadow.depth,sun50cm:shadow.large,sunPct:shadow.pct})
}
console.table(table)
console.log('LOD change requested a new static sun map:',renderer.shadowMap.needsUpdate)
