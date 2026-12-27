// CPU-only geometry, placement and camera tests. For a before/after
// comparison, append --reference=screens/loops/baseline20.
import * as T from 'three'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {floorAt,orientation} from '../src/plan.js'

const reference=process.argv.find(s=>s.startsWith('--reference='))?.slice(12)
const moduleURL=reference?pathToFileURL(reference+'/src/groundcover.js'):new URL('../src/groundcover.js',import.meta.url)
globalThis.matchMedia=()=>({matches:false})
const {groundcover,clump,crownPair}=await import(moduleURL)

// No DOM or GPU. Skip the 2D brush operations and texture readback only.
// Both the planting generator and the render hook are the production code.
const drawing=new Proxy({getImageData:()=>({data:new Uint8ClampedArray()}),
  createRadialGradient:()=>({addColorStop(){}}),
  createLinearGradient:()=>({addColorStop(){}})}, {get:(o,key)=>o[key]??(()=>{})})
globalThis.Path2D=class {constructor(){return drawing}}
globalThis.document={createElement:()=>({getContext:()=>drawing})}
const scene=new T.Scene()
// Fixed mixed planting. The base population along the shoreline and walls
// is generated from the real seed, with the same sample trees on both runs.
scene.userData.planting=[[-31.09,-3.55,10.3],[-25,-36.8,14],[-12,-36,11.6],[-31,17.2,8.8],
  [-15,-32,10],[-54,-29,12],[38,2,10],[-54,-34,10],[29,-25.3,10.2],[35,-14,11.5],
  [-61,-30,13.5],[-46,29.8,11.8],[17,30.3,9.9],[10.65,-13.01,9.9],[35,2,10.4]]
const census=process.argv.find(s=>s.startsWith('--census='))?.slice(9)
if(census){
  scene.userData.planting=JSON.parse(readFileSync(census,'utf8')).planting
  assert(scene.userData.planting?.length>0)
}
groundcover(scene)
const groups=scene.children.filter(m=>m.isInstancedMesh&&m.name.startsWith('林下 · '))
const camera=new T.PerspectiveCamera(60,1.6,.04,240)
const renderer={shadowMap:{needsUpdate:false}}
const bridge=[-24.7,4,-10,-3,.055],bed=[3.01,-36.16,3.8,-38.9,-.29]
const views={bridge,bed,west:[-34,7,-34,14,-.26],fern:[-31,-1.86,-31.09,-3.55,-.46],
  angle:[-17,4,-37,18,.03],north:[-15,-31,-12,-36,-.23],east:[38,6,42.1,6.6,-.21],
  across:[5,14.68,5,-6,.065],gallery:[-34,7,-34,-23,-.01],wall:[1,-34,3.6,-38.66,-.08]}
function frame(view,zoom=1,shadow=false){
  const [x,z,yaw,pitch]=orientation(view)
  camera.position.set(x,(floorAt(x,z)??0)+1.65,z)
  camera.rotation.set(pitch,yaw,0,'YXZ')
  camera.zoom=zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  renderer.shadowMap.needsUpdate=shadow
  scene.onBeforeRender(renderer,scene,camera)
  const signature=[],roots=new Set()
  let draws=0,triangles=0,individual=0,total=0,casters=0
  for(const mesh of groups){
    if(!mesh.visible)continue
    assert(mesh.count>=1&&mesh.count<=mesh.instanceMatrix.count)
    const tag=mesh.name.split(' · ')[1]
    const relevant=/^(azalea|fern|far|frond)/.test(tag)
    draws++
    triangles+=mesh.count*(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3
    if(/^(azalea|fern)/.test(tag))individual+=mesh.count
    const data=mesh.instanceMatrix.array
    for(let i=0;i<mesh.count;i++){
      const a=i*16
      const key=data[a+12]+','+data[a+14]
      signature.push(tag+'/'+key)
      if(!relevant)continue
      roots.add(key);total++
      if(mesh.castShadow)casters++
    }
  }
  const censusHash=shadow?createHash('sha256').update([...roots].sort().join(';')).digest('hex'):undefined
  return {draws,triangles,casters,individual,overlap:total-roots.size,roots:roots.size,signature,censusHash}
}
// Integrate triangle area projected along 160 horizontal bearings and four
// elevations. This catches a sheet vanishing edge-on even if the plant's
// axis-aligned bounding box still matches. Atlas alpha is tested separately
// by the browser study.
function sideProjection(g,count){
  const p=g.attributes.position
  const n=g.index.count/3/count
  assert(Number.isInteger(n))
  const branches=Array.from({length:count},(_,j)=>Array.from({length:n},(_,i)=>{
    const tri=new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,g.index.getX(3*(n*j+i)+k))))
    return tri.getNormal(new T.Vector3()).multiplyScalar(tri.getArea())
  }))
  let weakest=1,crown=1
  for(const tilt of [.04,.115,.25,.41]){
    const low=new Float64Array(count+1).fill(Infinity)
    const high=new Float64Array(count+1)
    const sample=(j,f)=>{low[j]=Math.min(low[j],f);high[j]=Math.max(high[j],f)}
    for(let i=0;i<160;i++){
      const angle=i*Math.PI/80
      const axis=new T.Vector3(Math.cos(angle),tilt,Math.sin(angle)).normalize()
      let all=0
      for(let j=0;j<count;j++){
        let projected=0
        for(const v of branches[j])projected+=Math.abs(v.dot(axis))
        all+=projected
        sample(j,projected)
      }
      sample(count,all)
    }
    for(let j=0;j<count;j++)weakest=Math.min(weakest,low[j]/high[j])
    crown=Math.min(crown,low[count]/high[count])
  }
  assert(weakest>.04&&crown>.65,'Crown vanishes from the side')
  return {weakest,crown}
}
function shape(kind,variant){
  const fern=kind==='fern',count=fern?8:10
  const {near,far}=crownPair(kind,variant)
  const raw=clump(kind,variant,true)
  const incident=near.attributes.position.count/count
  assert.equal(incident,fern?192:356)
  for(const [key,a] of Object.entries(raw.attributes)){
    assert(a.array.every((v,i)=>v===near.attributes[key].array[i]),'Close detail changed: '+key)
  }
  for(const g of [near,far]){
    for(const a of Object.values(g.attributes))assert(a.array.every(Number.isFinite))
    assert(g.attributes.uv.array.every(x=>x>=0&&x<=1))
    assert.equal(g.attributes.position.count,g.attributes.shootJoint.count)
    g.computeBoundingBox()
  }
  const at=(g,i,name='position')=>new T.Vector3().fromBufferAttribute(g.attributes[name],i)
  const root=(g,i)=>at(g,i,'shootJoint')
  let narrowest=Infinity
  for(let j=0;j<count;j++){
    const k=j*7
    const base=at(far,k)
    assert(base.y<0&&base.equals(root(near,j*incident)),'Unshared root')
    if(fern){
      // Two ribbons cross at right angles regardless of the arch.
      // In particular neither ribbon lies along the axis near the tip.
      let start=j*incident
      for(let segment=0;segment<10;segment++){
        const axis=root(near,start+2).sub(root(near,start)).normalize()
        const cross=i=>at(near,i+1).sub(at(near,i)).normalize()
        const a=cross(start),b=cross(start+4)
        assert(Math.max(Math.abs(axis.dot(a)),Math.abs(axis.dot(b)),Math.abs(a.dot(b)))<.0001)
        start+=segment<2?8:22
      }
    }
    for(const i of [k,k+4,k+6]){
      assert(at(far,i).equals(root(far,i)),'The supporting axis moved')
    }
    assert(root(far,k+1).equals(root(far,k+2)))
    const i=k+4
    assert(root(far,i-1).equals(root(far,i))&&root(far,i+1).equals(root(far,i)))
    const edge=at(far,i-1).lerp(at(far,i+1),.5)
    narrowest=Math.min(narrowest,edge.distanceTo(at(far,i)))
  }
  assert(narrowest>(fern?.014:.045),'No depth across rib')
  let smallest=Infinity
  for(const g of [near,far]){
    for(let i=0;i<g.index.count;i+=3){
      const ids=[0,1,2].map(k=>g.index.getX(i+k))
      assert.equal(new T.Triangle(...ids.map(i=>root(g,i))).getArea(),0,'Visible at full collapse')
      const area=new T.Triangle(...ids.map(i=>at(g,i))).getArea()
      smallest=Math.min(smallest,area)
    }
  }
  assert(smallest>1e-8,'Zero-area stem or leaf')
  const span=g=>g.boundingBox.getSize(new T.Vector3())
  const ratio=span(far).divide(span(near))
  assert(ratio.toArray().every(r=>r>.81&&r<1.14),'Large change of silhouette')
  const detail=near.index.count/3,remote=far.index.count/3
  assert.equal(detail,fern?960:3700)
  assert(remote<=count*6)
  return {detail,remote,stems:count,leaves:fern?128:280,smallest,narrowest,ratio:ratio.toArray(),
    projection:sideProjection(far,count)}
}
const ordered=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i])
function checkMaterials(){
  const ranges={}
  for(const mesh of groups){
    const tag=mesh.name.split(' · ')[1]
    if(!/^(azalea|fern|far|frond)/.test(tag))continue
    const material=mesh.material
    const template=T.ShaderLib[material.isMeshStandardMaterial?'standard':'lambert']
    const sample={...template,uniforms:{}}
    material.onBeforeCompile(sample)
    const source=sample.vertexShader
    assert.equal(source.split('attribute vec3 shootJoint;').length,2)
    assert(source.includes('smoothstep(bedRange.x,bedRange.y,bedDist)'))
    assert(source.includes('instanceMatrix*vec4(transformed,1.)'))
    assert(source.includes('max(.0,transformed.y)'))
    assert(source.indexOf('mix(shootJoint')<source.indexOf('vec3 plant ='))
    assert(sample.uniforms.windStrength&&sample.uniforms.bedRange)
    const k=/^(azalea|far)/.test(tag)?'azalea':'fern'
    if(ranges[k])assert.equal(sample.uniforms.bedRange,ranges[k])
    ranges[k]=sample.uniforms.bedRange
    assert.equal(mesh.castShadow,/^(far|frond)/.test(tag))
  }
  assert(ranges.azalea&&ranges.fern&&ranges.azalea!==ranges.fern)
  return ranges
}
const summary={reference:reference||null,trees:scene.userData.planting.length}
const full=frame(bridge,1,true)
summary.population=full.roots
summary.censusHash=full.censusHash
summary.views={}
for(const [name,view] of Object.entries(views)){
  const reset=frame(view,1,true)
  const {signature,...stats}=frame(view)
  frame(view,4,true)
  const zoomed=frame(view,4)
  const restored=frame(view)
  const lost=signature.length-restored.signature.length
  if(!reference){
    assert.equal(reset.roots,full.roots)
    assert.equal(reset.censusHash,full.censusHash)
    assert(ordered(restored.signature,signature),'Stale culling on zoom release at '+name)
    assert.equal(reset.casters,reset.roots,'Duplicate or missing shadow at '+name)
  }
  summary.views[name]={...stats,zoomTriangles:zoomed.triangles,zoomIndividual:zoomed.individual,lost}
}
if(!reference){
  summary.geometry={}
  for(const kind of ['azalea','fern'])for(let variant=0;variant<2;variant++){
    summary.geometry[kind+variant]=shape(kind,variant)
  }
  const ranges=checkMaterials()
  const all=frame(bridge,1,true)
  assert.equal(all.casters,all.roots,'Cache must contain one shadow per root')
  assert(Object.values(summary.views).some(v=>v.overlap>0),'No multi-resolution handoff')
  assert(Object.values(summary.views).every(v=>v.triangles<=(census?530000:260000)&&v.zoomTriangles<=(census?530000:260000)))
  // Exercise the camera cache with portrait FOV, a rotated framing during
  // inspection, and the exact same transform on releasing the zoom.
  camera.aspect=390/844
  camera.fov=82
  const closeAzalea=ranges.azalea.value.y,closeFern=ranges.fern.value.y
  const check=frame(bridge)
  frame(bed,2)
  frame(bridge,6)
  assert(ranges.azalea.value.y>closeAzalea&&ranges.fern.value.y>closeFern)
  assert(ordered(check.signature,frame(bridge).signature),'Portrait zoom culling')
  const stamp=groups.map(g=>g.instanceMatrix.version)
  frame(bridge)
  assert(ordered(stamp,groups.map(g=>g.instanceMatrix.version)),'Unchanged view resubmitted')
  summary.portrait=true
}
console.log(JSON.stringify(summary,null,2))
