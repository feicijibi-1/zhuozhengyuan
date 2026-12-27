// Geometric inspection of the generated bed, independent of camera position.
import * as T from 'three'
import {readFileSync} from 'node:fs'
import {waterY} from '../src/plan.js'
import assert from 'node:assert/strict'

const [stage='src',...flags]=process.argv.slice(2)
if(stage!=='src'){
  assert(/^[a-zA-Z0-9_-]+$/.test(stage))
  const {registerHooks}=await import('node:module')
  registerHooks({load(url,ctx,next){
    const name=url.match(/\/src\/(lotus(?:-spacing)?\.js)$/)?.[1]
    if(!name)return next(url,ctx)
    return {format:'module',shortCircuit:true,source:readFileSync('screens/lotus15'+stage+'/'+name,'utf8')}
  }})
}
globalThis.matchMedia=()=>({matches:true})
const {lotus}=await import('../src/lotus.js')
const scene=new T.Scene()
const start=performance.now()
lotus(scene)
const loadTime=performance.now()-start
const collars=flags.includes('--rings')?(await import('../src/stem-contact.js')).stemSections(scene):null
const focus=flags.find(f=>f.startsWith('--focus='))?.slice(8)
if(flags.includes('--distant')||focus){
  const camera=new T.PerspectiveCamera(60,1,.045,240)
  const [x,z]=(focus??'320,320').split(',').map(Number)
  assert(Number.isFinite(x)&&Number.isFinite(z))
  camera.position.set(x,1.65,z)
  scene.onBeforeRender(null,scene,camera)
}

// Sample the deformation in wind.js. tests/wind.mjs checks the actual
// GPU function and the shared stem positions independently.
function bend(p,t){
  const h=T.MathUtils.clamp(p.y-waterY,0,1.4)
  if(t===null||h<.053)return
  const {sin,cos}=Math
  const phi=.465*p.x+.341*p.z+.17*p.y
  const pulse=.77+.16*sin(p.x*.256+t*.44)+.07*cos(p.z*.31+t*.73)
  const wind=pulse*(sin(phi+1.36*t)+.33*sin(2.15*phi-2.07*t))
  const breeze=.31*cos(phi-.91*t)*pulse
  const breath=sin(p.x*1.73+p.z*1.41+t*2.76)
  const f=T.MathUtils.smoothstep(h,.053,1.42)
  const x=f*(.043*wind+.0058*.94*breath),z=f*(.062*breeze-.0058*.51*breath)
  p.y-=(x*x+z*z)/Math.max(.14,1.6*h)
  p.x+=x
  p.z+=z
}

const ray=new T.Ray(),hit=new T.Vector3()
function crossing(a,b,c,d,e,f){
  function edge(p,q,r,s,t){
    ray.origin.copy(p)
    ray.direction.subVectors(q,p)
    return ray.intersectTriangle(r,s,t,false,hit)&&
      hit.distanceToSquared(p)<ray.direction.lengthSq()-1e-14
  }
  return edge(a,b,d,e,f)||edge(b,c,d,e,f)||edge(c,a,d,e,f)||
    edge(d,e,a,b,c)||edge(e,f,a,b,c)||edge(f,d,a,b,c)
}
const box=()=>new T.Box3()
function build(list){
  const bounds=box()
  for(const t of list)bounds.union(t.box)
  if(list.length<=6)return {list,box:bounds}
  const {x,y,z}=bounds.getSize(new T.Vector3())
  const axis=x>y&&x>z?'x':y>z?'y':'z'
  list.sort((a,b)=>a.box.min[axis]-b.box.min[axis])
  const k=list.length>>1
  return {box:bounds,children:[build(list.slice(0,k)),build(list.slice(k))]}
}
function tree(mesh){
  if(mesh.tree)return mesh.tree
  const triangles=[]
  for(let i=0;i<mesh.index.length;i+=3){
    const p=[0,1,2].map(j=>mesh.points[mesh.index[i+j]])
    triangles.push({p,box:box().setFromPoints(p)})
  }
  return mesh.tree=build(triangles)
}
function intersects(a,b){
  if(!a.box.intersectsBox(b.box))return false
  if(a.children)return a.children.some(c=>intersects(c,b))
  if(b.children)return b.children.some(c=>intersects(a,c))
  for(const t of a.list)for(const u of b.list){
    if(t.box.intersectsBox(u.box)&&crossing(...t.p,...u.p))return true
  }
  return false
}

function inspect(time){
  const instances=[],details={},where=new T.Matrix4()
  const concerns=[],wet=[],loose=[],fixed=[],roots=[]
  let sections=0,narrowest=Infinity,widest=0
  let inner=Infinity,outer=0
  const centers=[]
  let triangles=0,dew=0,near=0
  for(const obj of scene.children){
    if(!obj.visible&&obj.name==='lotus-dew')continue
    const {position}=obj.geometry.attributes
    const index=obj.geometry.index?.array??Uint32Array.from({length:position.count},(_,j)=>j)
    const type=obj.name.slice(6)
    for(const [name,attribute] of Object.entries(obj.geometry.attributes)){
      assert(attribute.array.every(Number.isFinite),'Invalid attribute '+name+' in '+type)
      if(attribute.isInstancedBufferAttribute)
        assert.equal(attribute.count,obj.count,'Mismatched '+name+' in '+type)
    }
    if(!details[type])details[type]={count:0,tris:0}
    triangles+=obj.count*index.length/3
    details[type].count+=obj.count
    details[type].tris+=obj.count*index.length/3
    for(let i=0;i<obj.count;i++){
      obj.getMatrixAt(i,where)
      assert(where.determinant()>0,'Nonpositive instance scale in '+type)
      const role=type==='stem'?'stem':/^(pad|lilyPad|rim|curl)$/.test(type)?'pad':type==='dew'?'dew':'bloom'
      const center=new T.Vector3(0,role==='stem'?.5:0,0).applyMatrix4(where)
      const {x,z}=center
      if(role==='dew'&&flags.includes('--list')&&where.elements[0]**2+where.elements[1]**2+where.elements[2]**2>.000115&&z>.56)
        console.log('bead',center.toArray().map(v=>v.toFixed(3)))
      if(role==='stem')roots.push(center)
      else if(role!=='dew')centers.push([x,z])
      const points=[]
      for(let j=0;j<position.count;j++){
        const v=new T.Vector3().fromBufferAttribute(position,j).applyMatrix4(where)
        bend(v,time)
        points.push(v)
      }
      if(role==='stem'){
        const cut=[]
        for(let k=0;k<index.length;k+=3)for(let n=0;n<3;n++){
          const a=points[index[k+n]],b=points[index[k+(n+1)%3]]
          if((a.y<waterY)===(b.y<waterY))continue
          const p=a.clone().lerp(b,(waterY-a.y)/(b.y-a.y))
          if(cut.every(q=>q.distanceToSquared(p)>1e-14))cut.push(p)
        }
        const diameter=Math.max(...cut.flatMap(p=>cut.map(q=>p.distanceTo(q))))
        if(collars){
          const [cx,cz,r]=collars[roots.length-1]
          for(const p of cut){
            const normalized=Math.hypot(p.x-cx,p.z-cz)/r
            inner=Math.min(inner,normalized)
            outer=Math.max(outer,normalized)
          }
        }
        if(cut.length>=6&&diameter>.006&&diameter<.023)sections++
        narrowest=Math.min(narrowest,diameter)
        widest=Math.max(widest,diameter)
      }
      const stamp=type+'#'+i+'@'+x.toFixed(3)+','+z.toFixed(3)
      const item={points,index,box:box().setFromPoints(points),role,center,stamp}
      if(role==='dew')dew++
      else if(role==='pad'){
        if(item.box.min.y<waterY-.0001)wet.push([stamp,item.box.min.y-waterY])
        if(center.y<waterY+.053)fixed.push(item)
        if(x< -17&&x> -28&&z<4&&z> -5)near++
      }
      instances.push(item)
    }
  }
  let pairs=0
  const linked=new Set()
  let joints=0
  const gaps=[]
  for(const [i,a] of instances.entries())for(let j=0;j<i;j++){
    const b=instances[j]
    if(a.center.distanceToSquared(b.center)<1e-8){
      if(flags.includes('--joints')&&(a.role==='stem'||b.role==='stem')){
        const stalk=a.role==='stem'?a:b
        const other=a.role==='stem'?b:a
        if(intersects(tree(stalk),tree(other)))joints++
        else gaps.push(other.stamp)
      }
      continue
    }
    if(!a.box.intersectsBox(b.box))continue
    pairs++
    if(!intersects(tree(a),tree(b)))continue
    const bead=a.role==='dew'?a:b.role==='dew'?b:null
    if(bead&&(a.role==='pad'||b.role==='pad')){
      linked.add(bead)
      continue
    }
    concerns.push([a.stamp,b.stamp])
  }
  for(const a of instances)if(a.role==='dew'&&!linked.has(a))loose.push(a.stamp)
  const signature=centers.sort(([x,z],[u,v])=>x-u||z-v).reduce((h,p)=>{
    for(const a of new Uint32Array(Float32Array.from(p).buffer))h=Math.imul(h^a,16777619)
    return h
  },2166136261)>>>0
  if(time===null||flags.includes('--details'))
    console.log(JSON.stringify({stage,triangles,loadTime:Math.round(loadTime),near,centers:centers.length,
      signature,dew,roots:roots.length,floating:fixed.length,details,sections,
      diameterMM:[narrowest,widest].map(v=>+(1000*v).toFixed(3))}))
  console.log(JSON.stringify({time,pairs,crossings:concerns.length,underwater:wet.length,
    loose:loose.length,samples:concerns.slice(0,10),dips:wet.slice(0,4),beads:loose.slice(0,4)}))
  if(flags.includes('--joints')){
    const kinds={}
    for(const gap of gaps){
      const kind=gap.split('#')[0]
      kinds[kind]=(kinds[kind]||0)+1
    }
    console.log(JSON.stringify({joints,kinds,first:gaps.slice(0,3)}))
    if(flags.includes('--strict'))assert.equal(joints,roots.length,'Detached stem geometry')
  }
  if(flags.includes('--strict')){
    assert.equal(centers.length,903)
    assert.equal(signature,444537184,'Planting coordinates changed')
    assert.equal(roots.length,477)
    assert.equal(sections,roots.length,'Missing waterline cross-sections')
    assert.equal(fixed.length,406)
    assert.equal(concerns.length,0)
    assert.equal(wet.length,0)
    assert.equal(loose.length,0)
  }
  if(collars){
    console.log(JSON.stringify({waterlines:collars.length,inner,outer}))
    assert.equal(collars.length,sections)
    assert(inner>.57&&outer<1.54)
  }
}
for(const t of flags.includes('--wind')?[null,0,2.4,6.7,15,37]:[null])inspect(t)
