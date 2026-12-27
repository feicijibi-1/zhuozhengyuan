// CPU-only. Run node tests/cypress-depth.mjs. To measure an older nursery
// with the same fixtures, append --reference=screens/loops/baseline20.
import * as T from 'three'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'

globalThis.matchMedia=()=>({matches:false})
const reference=process.argv.find(s=>s.startsWith('--reference='))?.slice(12)
const source=reference?pathToFileURL(reference+'/src/cypress.js'):new URL('../src/cypress.js',import.meta.url)
const {cypressNursery}=await import(source)
const vec=(...p)=>new T.Vector3(...p)
const point=(a,i)=>vec().fromBufferAttribute(a,i)
const round=v=>Math.round(v*1e5)/1e5

// The 19 accepted placements from landscape(). The first height records
// the generator state after placing the preceding broadleaf trees. Feeding
// its output back to the nursery also checks each subsequent random draw.
const beds=[[-36.9,-29],[-37.1,-17],[-37.3,10],[-11,-39],[20,-27],[32,-20],
  [41,6],[25,27],[12,30],[-3,32],[-9,35],[-26,32],[-37,18],[-54,-29],
  [-46,-25],[-44,-18],[-64,19],[-66,-31],[-60,25]]
let seed=1895058770
const random=(lo=0,hi=1)=>{
  seed=(Math.imul(1664525,seed)+1013904223)>>>0
  return lo+(hi-lo)*seed/4294967296
}
const scene=new T.Scene(),nursery=cypressNursery(scene)
for(const [i,[x,z]] of beds.entries()){
  if(i)random()
  if(i===12)assert.equal(seed,3018338130,'Changed planting sequence at the west gallery')
  if(i===18)assert.equal(seed,2015371346,'Changed planting sequence at the mandarin duck hall')
  nursery.plant(x,z,8+5*seed/4294967296,random)
}
nursery.finish()
const meshes=scene.children.filter(o=>o.name.startsWith('林木 · cypress foliage '))
const wood=scene.children.filter(o=>o.name.startsWith('林木 · cypress bark '))
const instances=meshes.reduce((s,g)=>s+g.count,0)
// A smaller upper shoot must be attached to an established node.
let laterals=0
{
  const m=new T.Matrix4(),p=new T.Vector3()
  for(const mesh of meshes){
    const anchors=new Map()
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,m)
      const key=p.setFromMatrixPosition(m).toArray().join(',')
      if(anchors.has(key)){
        const ratio=m.determinant()/anchors.get(key)
        assert(p.y>6.6&&ratio>.04&&ratio<.08,'Large or low infill branch')
        laterals++
      }else anchors.set(key,m.determinant())
    }
  }
  if(!reference)assert(laterals>0&&laterals<instances*.067)
}
assert.equal(instances-laterals,beds.length*108)
assert.equal(meshes.length,wood.length)
assert.equal(new Set(meshes.map(o=>o.material)).size,1)
assert.equal(new Set(meshes.map(o=>o.geometry)).size,1)
const g=meshes[0].geometry,{position,uv}=g.attributes
assert(g.index.count>0&&g.index.count%3===0)
for(const a of Object.values(g.attributes))assert(a.array.every(Number.isFinite))
assert(meshes.every(o=>o.castShadow&&o.receiveShadow&&o.material.side===T.DoubleSide))
const stats={beds:beds.length,batches:meshes.length,instances,laterals,trianglesPerSpray:g.index.count/3,
  triangles:instances*g.index.count/3}

// Separate indexed sheets and shafts. Folded area is the integral of the
// absolute projected triangle normals. Measure each spray and the aggregate
// in 1024 uniformly distributed directions, including steep upward views.
// This is a geometry metric. Occlusion and the texture are checked separately.
function volume(){
  const owner=Array.from({length:position.count},(_,i)=>i)
  const find=i=>i===owner[i]?i:owner[i]=find(owner[i])
  const faces=[]
  for(let i=0;i<g.index.count;i+=3){
    const ids=[0,1,2].map(j=>g.index.getX(i+j))
    const [a,b,c]=ids.map(id=>point(position,id))
    const normal=b.sub(a).cross(c.sub(a)).multiplyScalar(.5)
    assert(normal.length()>1e-8,'Degenerate face')
    for(const id of ids)owner[find(id)]=find(ids[0])
    faces.push({normal,index:ids[0]})
  }
  const groups=new Map()
  for(const face of faces){
    const id=find(face.index)
    if(!groups.has(id))groups.set(id,[])
    groups.get(id).push(face.normal)
  }
  const area=normals=>normals.reduce((s,n)=>s+n.length(),0)
  const sheets=[...groups.values()].filter(v=>area(v)>.013)
  const dirs=Array.from({length:1024},(_,j)=>{
    const y=(j+.5)/1024,r=Math.sqrt(1-y*y)
    return vec(r*Math.cos(j*2.399963),y,r*Math.sin(j*2.399963))
  })
  function ratio(list){
    let lo=Infinity,hi=0
    for(const d of dirs){
      const projected=list.reduce((s,n)=>s+Math.abs(n.dot(d)),0)
      lo=Math.min(lo,projected)
      hi=Math.max(hi,projected)
    }
    return lo/hi
  }
  const side=sheets.map(ratio).sort((a,b)=>a-b)
  const areas=sheets.map(area)
  return {sheets:sheets.length,largestSheet:round(Math.max(...areas)),area:round(area(sheets.flat())),
    medianSide:round(side[Math.floor(side.length/2)]),clusterSide:round(ratio(sheets.flat()))}
}
stats.volume=volume()

// A frond starts on the centreline of one of the three wooden tips.
// Its wind weight must start at exactly the same phase as the supporting
// ring. Otherwise even a small gust opens a visible gap.
function junctions(){
  const rings=[]
  for(let i=0;i<18;i+=6){
    const p=vec()
    for(let j=1;j<6;j+=2)p.add(point(position,i+j))
    rings.push({p:p.multiplyScalar(1/3),weight:uv.getY(i+1)})
  }
  let error=0,roots=0
  const mapUV=g.attributes.uv1
  for(let i=0;i<position.count;i++){
    if(mapUV.getY(i)>.005||Math.abs((mapUV.getX(i) % .5)-.25)>.001)continue
    const gap=rings.map(({p,weight})=>point(position,i).distanceTo(p)+Math.abs(weight-uv.getY(i)))
    error=Math.max(error,Math.min(...gap))
    roots++
  }
  assert(roots===stats.volume.sheets&&error<1e-6,'Disconnected branchlet')
  return {roots,error}
}
if(!reference)stats.junctions=junctions()

// A numerically attached centreline can still look detached if its actual
// texels are transparent. Flood from the UV at the base of each painted
// axis, excluding the separate solid wood swatch in the top left corner.
function connectivity({map,alphaTest}){
  const {data,width:w,height:h}=map.image
  assert.equal(map.channel,1)
  return [0,1].map(tile=>{
    const side=w/2,mark=new Uint8Array(side*h)
    let ink=0
    for(let y=0;y<h;y++)for(let x=0;x<side;x++){
      if(!tile&&x<64&&y>=h-64)continue
      if(data[(y*w+side*tile+x)*4+3]>=255*alphaTest){mark[y*side+x]=1;ink++}
    }
    const queue=[Math.floor(.004*h)*side+side/2]
    assert(mark[queue[0]],'Invisible woody joint')
    mark[queue[0]]=0
    for(let j=0;j<queue.length;j++){
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const x=queue[j]%side+dx
        if(x<0||x>=side)continue
        const q=queue[j]+dy*side+dx
        if(mark[q]){queue.push(q);mark[q]=0}
      }
    }
    const joined=queue.length/ink
    assert(joined>.995,'Detached painted branch')
    return round(joined)
  })
}
if(!reference)stats.connectedAlpha=connectivity(meshes[0].material)

// Count covered pixels, not summed triangles. Orthographic views of a
// single branchlet are swept in azimuth and elevation. The two alpha mip
// levels model mid-distance and distant sprays, keeping the receiver grid
// fine enough that counting pixels does not dominate the comparison.
function projectedInk(mesh){
  const {map,alphaTest}=mesh.material
  if(!map)return null
  const size=88
  const tex=g.attributes[map.channel?'uv'+map.channel:'uv']
  const {data,width,height}=map.image
  const levels=[{width,height,a:Float32Array.from({length:width*height},(_,k)=>data[k*4+3]/255)}]
  for(let i=1;i<=5;i++){
    const {width:w,height:h,a}=levels[i-1]
    levels.push({width:w/2,height:h/2,a:Float32Array.from({length:w*h/4},(_,p)=>{
      const k=2*(p%(w/2))+2*w*Math.floor(p/(w/2))
      return (a[k]+a[k+1]+a[k+w]+a[k+w+1])*.25
    })})
  }
  const eye=vec(),axis=vec(),offset=vec(),up=vec()
  const grid=new Uint8Array(size*size)
  const vertices=Array.from({length:position.count},(_,i)=>({
    p:point(position,i),u:tex.getX(i),v:tex.getY(i)
  }))
  const faces=[]
  for(let k=0;k<g.index.count;k+=3)faces.push([0,1,2].map(j=>vertices[g.index.getX(k+j)]))
  function count(yaw,pitch,lod){
    grid.fill(0)
    let ink=0
    axis.set(Math.cos(yaw),0,-Math.sin(yaw))
    eye.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    up.crossVectors(eye,axis)
    for(const v of vertices){
      offset.copy(v.p)
      offset.y-=.467
      v.x=size*(.5+axis.dot(offset)*.728)
      v.y=size*(.5+up.dot(offset)*.728)
    }
    const {width:w,height:h,a:mask}=levels[lod]
    for(const [a,b,c] of faces){
      const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y
      const det=bx*cy-by*cx
      if(Math.abs(det)<1e-7)continue
      const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)))
      const x1=Math.min(size-1,Math.max(a.x,b.x,c.x))
      const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)))
      const y1=Math.min(size-1,Math.max(a.y,b.y,c.y))
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const pixel=y*size+x
        if(grid[pixel])continue
        const t=((x-a.x)*cy-(y-a.y)*cx)/det
        const r=(bx*(y-a.y)-by*(x-a.x))/det
        if(t<0||r<0||t+r>1)continue
        const u=Math.floor(w*(a.u+t*(b.u-a.u)+r*(c.u-a.u)))
        const v=Math.floor(h*(a.v+t*(b.v-a.v)+r*(c.v-a.v)))
        if(mask[v*w+u]>=alphaTest){grid[pixel]=1;ink++}
      }
    }
    return ink
  }
  return [2,5].map(lod=>{
    const pixels=[]
    for(const pitch of [-.88,-.51,-.23,.03,.36,.71,1.12]){
      for(let j=0;j<48;j++)pixels.push(count(j*Math.PI/24,pitch,lod))
    }
    pixels.sort((a,b)=>a-b)
    return {lod,views:pixels.length,low:pixels[0],median:pixels[pixels.length/2],
      peak:pixels.at(-1),ratio:round(pixels[0]/pixels.at(-1))}
  })
}
stats.masked=projectedInk(meshes[0])


// The wall and facade exclusion volumes include eaves, door and window
// openings. Test the triangle interiors, including a conservative bound on
// every wind phase. In windMaterial the world displacement is A A^T * wind
// times the leaf response, with A the possibly nonuniform instance basis.
const obstacles=[
  ['西廊',-34,-5,2.14,19.31,4.07],['园墙',-39,0,.28,42,3.42],
  ['鸳鸯馆',-54,17,8.16,6.04,6.49],['见山楼',-21,-25,7.02,5.09,8.95],
  ['远香堂',5,22,8.42,5.61,6.61],['梧竹幽居',39.55,11.6,3.12,3.12,4.25],
].map(([name,x,z,w,d,h])=>({name,box:new T.Box3(vec(x-w,0,z-d),vec(x+w,h,z+d))}))
function clearance(){
  const M=new T.Matrix4(),A=new T.Matrix3(),world=new T.Triangle()
  const wind=vec(1.33,.06*1.33**2,.31)
  const moved=new T.Box3(),swept=new T.Box3(),padding=vec()
  const vertices=Array.from({length:position.count},()=>vec())
  const arm=Array.from(vertices,(_,i)=>.038*T.MathUtils.clamp((uv.getY(i)-.13)*1.15,0,1)**2)
  const hits={}
  let low=Infinity
  for(const mesh of meshes)for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,M)
    A.setFromMatrix4(M)
    A.multiply(A.clone().transpose())
    A.elements=A.elements.map(Math.abs)
    const bound=wind.clone().applyMatrix3(A)
    swept.makeEmpty()
    for(const [j,q] of vertices.entries()){
      q.fromBufferAttribute(position,j).applyMatrix4(M)
      low=Math.min(low,q.y-arm[j]*bound.y)
      swept.expandByPoint(q)
    }
    swept.expandByVector(padding.copy(bound).multiplyScalar(.038))
    for(const {name,box} of obstacles){
      if(!swept.intersectsBox(box))continue
      for(let k=0;k<g.index.count;k+=3){
        const a=g.index.getX(k),b=g.index.getX(k+1),c=g.index.getX(k+2)
        world.set(vertices[a],vertices[b],vertices[c])
        moved.copy(box).expandByVector(padding.copy(bound).multiplyScalar(Math.max(arm[a],arm[b],arm[c])))
        if(moved.intersectsTriangle(world))hits[name]=(hits[name]||0)+1
      }
    }
  }
  return {low:round(low),eyeMargin:round(low-1.65-.12),hits}
}
stats.clearance=clearance()
console.log(JSON.stringify(stats,null,2))
if(!reference){
  assert.deepEqual(stats.clearance.hits,{})
  assert(stats.clearance.low>2.12)
  assert(stats.trianglesPerSpray<=54)
  assert(stats.volume.sheets>=8)
  assert(stats.volume.largestSheet<.36)
  assert(stats.volume.medianSide>.32)
  assert(stats.volume.clusterSide>.66)
  assert(stats.volume.area>1.15&&stats.volume.area<1.55)
  for(const {low,ratio} of stats.masked){
    assert(low>660&&ratio>.6,'Branch disappeared edge-on or when minified')
  }
}
