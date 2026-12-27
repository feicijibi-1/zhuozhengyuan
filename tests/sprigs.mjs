// Inspect the packed file as the browser receives it. A blade is identified
// by its venation tile. Count geometric components, not draw calls or pixels.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {Vector3 as V} from 'three'

const [file='public/models/garden_trees.glb',out]=process.argv.slice(2)
const bytes=readFileSync(file)
assert.equal(bytes.toString('ascii',0,4),'glTF')
const start=20+bytes.readUInt32LE(12)
const gltf=JSON.parse(bytes.toString('utf8',20,start))
function read(i,size){
  const a=gltf.accessors[i],v=gltf.bufferViews[a.bufferView]
  const C={5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
  const stride=(v.byteStride??size*C.BYTES_PER_ELEMENT)/C.BYTES_PER_ELEMENT
  return {a,stride,array:new C(bytes.buffer,bytes.byteOffset+start+8+(v.byteOffset??0)+(a.byteOffset??0),
    (a.count-1)*stride+size)}
}
const report={}
const heads={}
function quantile(a,p){
  return a.length?Number(a[Math.floor(p*(a.length-1))].toFixed(5)):null
}
for(const [index,m] of gltf.meshes.entries()){
  const match=m.name.match(/^(\w+)_(\d)_Leaves$/)
  if(!match)continue
  const [,type,tier]=match
  const p=m.primitives[0]
  const {a,stride,array:positions}=read(p.attributes.POSITION,3)
  const transform=gltf.nodes.find(n=>n.mesh===index)
  const scale=transform.scale?.[0]??1
  const tex=read(p.attributes.TEXCOORD_0,2).array
  const weights=read(p.attributes.TEXCOORD_1,2).array
  const training=p.attributes.TEXCOORD_2===undefined?null:read(p.attributes.TEXCOORD_2,2).array
  const ix=read(p.indices,1).array
  const n=a.count
  const parent=Int32Array.from({length:n},(_,i)=>i)
  function find(i){
    while(parent[i]!==i){
      parent[i]=parent[parent[i]]
      i=parent[i]
    }
    return i
  }
  const pts=new V(),b=new V(),c=new V(),normal=new V()
  function point(i,v){return v.fromArray(positions,stride*i).multiplyScalar(scale)}
  for(let i=0;i<ix.length;i+=3){
    const id=find(ix[i])
    parent[find(ix[i+1])]=id
    parent[find(ix[i+2])]=id
  }
  const blades=new Set(),tiny=new Set(),shoots=new Map()
  const tips=[],whips=new Set()
  for(let i=0;i<n;i++){
    const j=find(i),u=tex[2*i]/65535,v=tex[2*i+1]/65535
    if(u>.8){
      if((u-.81)**2+(v-.475)**2<.0001){tiny.add(j);continue}
      blades.add(j)
      if(weights[2*i+1]>=65000||(tier==='2'&&weights[2*i+1]>62000)){
        if(!weights[2*i])continue
        const id=training?training[2*i]:0
        const cut=training?training[2*i+1]:0
        tips.push([...point(i,pts).toArray(),weights[2*i],id,cut])
        if(id)whips.add(id)
      }
      continue
    }
    if(!shoots.has(j))shoots.set(j,{area:0,s:new V(),first:new V(),fold:0})
  }
  for(let i=0;i<ix.length;i+=3){
    const id=find(ix[i])
    if(!shoots.has(id))continue
    const item=shoots.get(id)
    point(ix[i],pts)
    point(ix[i+1],b)
    point(ix[i+2],c)
    normal.crossVectors(b.sub(pts),c.sub(pts))
    const area=normal.length()
    if(area<1e-10)continue
    item.area+=area
    item.s.add(normal)
    normal.divideScalar(area)
    if(!item.first.lengthSq())item.first.copy(normal)
    item.fold=Math.max(item.fold,1-Math.abs(normal.dot(item.first)))
  }
  const samples=[...shoots.values()].filter(f=>f.area>1e-7)
  const area=samples.map(f=>f.area*.5).sort((a,b)=>a-b)
  const curvature=samples.map(f=>1-f.s.length()/f.area).sort((a,b)=>a-b)
  const flat=samples.filter(f=>f.fold<.00001).length
  const k=type+tier
  report[k]={vertices:n,triangles:ix.length/3,blades:blades.size,hanging:tips.length,cutGroups:whips.size,
    sprigs:samples.length,flat,p50Area:quantile(area,.5),p95Area:quantile(area,.95),
    p10Fold:quantile(curvature,.1),p50Fold:quantile(curvature,.5)}
  heads[k]=tips
  assert.equal(shoots.size,samples.length)
}
const same={}
for(const kind of ['Willow','Shore']){
  const ref=heads[kind+'0']
  assert(ref.length>10000)
  for(const level of (kind==='Willow'?[1,2]:[1])){
    const key=kind+level
    const tips=heads[key]
    if(!tips.length)continue
    assert.equal(tips.length,ref.length)
    const spatial=new Map()
    for(const [x,y,z,f,id,cut] of ref){
      const k=f+'-'+id+'-'+cut
      if(!spatial.has(k))spatial.set(k,[])
      spatial.get(k).push(new V(x,y,z))
    }
    const distance=[]
    for(const [x,y,z,f,id,cut] of tips){
      const bucket=spatial.get(f+'-'+id+'-'+cut)
      assert(bucket?.length,'Unmatched load or pruning coefficient')
      let near=0,d=Infinity
      const tip=new V(x,y,z)
      for(let i=0;i<bucket.length;i++){
        const r=bucket[i].distanceTo(tip)
        if(r<d){d=r;near=i}
      }
      distance.push(d)
      bucket.splice(near,1)
    }
    distance.sort((a,b)=>a-b)
    same[key]={matched:tips.length,p99:quantile(distance,.99),worst:distance.at(-1)}
    assert(distance.at(-1)<.012,key+' tip mismatch '+distance.at(-1))
  }
}
console.table(report)
console.log(same)
if(out)writeFileSync(out,JSON.stringify({file,bytes:bytes.length,report,same},null,2))
