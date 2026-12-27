// node tests/bamboo-blades.mjs
// Inspect the shared instanced mesh and the real blade texture, with no
// canvas, WebGL context, server, model loading or filesystem writes.
import assert from 'node:assert/strict'
import * as T from 'three'
globalThis.matchMedia=()=>({matches:false})
const {bambooSprig,bambooBladeMap,bambooDetail}=await import('../src/landscape.js')
const mesh=bambooSprig(),map=bambooBladeMap()
const {position,normal,uv,uv1}=mesh.attributes
const read=(i,a=position)=>new T.Vector3().fromBufferAttribute(a,i)
const same=(a,b)=>Math.abs(a-b)<1e-6
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length
const degrees=r=>Math.round(r*1800/Math.PI)/10
const twists=[],creases=[],cups=[]
let center,tip,drift=0,roots=0
for(let i=0;i<position.count;i++){
  assert(same(read(i,normal).length(),1))
  assert(uv1.getX(i)>=0&&uv1.getX(i)<=1)
  if(same(uv1.getY(i),.38)){
    // Three vertices round each end of a triangular side branch.
    const centroid=j=>read(j).add(read(j+2)).add(read(j+4)).divideScalar(3)
    center=centroid(i)
    tip=centroid(i+1)
    i+=5
    continue
  }
  if(uv1.getY(i)!==0)continue
  const along=.23+.188*(roots++%5)
  drift=Math.max(drift,center.clone().lerp(tip,along).distanceTo(read(i)))
  for(let j=0;j<6;j++){
    const fraction=[0,.36,.36,.69,.69,1][j]
    assert(same(uv1.getY(i+j),fraction))
    assert(same(uv.getY(i+j),.13+.85*(along*.76+fraction*.23)))
  }
  const axis=read(i+1).sub(read(i+2)).normalize()
  twists.push(degrees(axis.angleTo(read(i+3).sub(read(i+4)))))
  cups.push(degrees(read(i+1,normal).angleTo(read(i+2,normal))))
  if(i+6<position.count&&same(uv1.getY(i+6),.36)){
    const drop=read(i+6).sub(read(i+1))
    creases.push(drop.addScaledVector(axis,-drop.dot(axis)).length()*1000)
    assert.equal(uv.getY(i+6),uv.getY(i+1))
  }
}
assert.equal(roots,15)
assert(drift<1e-6&&creases.length>=4&&Math.min(...creases)>1)
assert(Math.min(...twists)>10&&Math.min(...cups)>10)
assert(mesh.index.count/3<=90)
let minDot=1
for(let k=0;k<mesh.index.count;k+=3){
  const ids=Array.from(mesh.index.array.subarray(k,k+3))
  if(ids.every(i=>same(uv1.getY(i),.38)))continue
  // Both extremes of gustAt, with the maximum instance scales. The reed
  // program converts each gust to instance coordinates before applying it.
  for(const wind of [new T.Vector3(),new T.Vector3(1.33,.106,.31),new T.Vector3(-1.33,.106,-.31)]){
    const offset=wind.multiply(new T.Vector3(2.2,2,.7))
    const tri=new T.Triangle(...ids.map(i=>read(i).addScaledVector(offset,.034*(uv.getY(i)-.13)/.85)))
    assert(tri.getArea()>1e-5)
    const face=tri.getNormal(new T.Vector3())
    for(const i of ids)minDot=Math.min(minDot,face.dot(read(i,normal)))
  }
}
assert(minDot>0)
const {data,width,height}=map.image
const green=x=>mean(Array.from({length:height-64},(_,i)=>data[((i+32)*width+x)*4+1]))
const contrast=green(width/2)/green(width/2+13)
assert(contrast>1.14&&map.generateMipmaps&&map.channel===1)
console.log({leaves:roots,triangles:mesh.index.count/3,offStemMeters:drift,
  twistDegrees:[Math.min(...twists),Math.max(...twists)],folds:creases.length,
  meanFoldMm:mean(creases),minDot,midribContrast:contrast,bytes:data.byteLength})

// Compare actual edge angles and attachments at both detail levels.
function describe(g){
  const {position:p,uv,uv1:t}=g.attributes
  const anchors=[],angles=[],tapers=[]
  let leaf
  for(let i=0;i<p.count;i++){
    const u=t.getX(i),s=t.getY(i),v=read(i,p)
    if(same(s,.38)||s===0||s===1)anchors.push([...v.toArray(),uv.getY(i)])
    if(same(s,.38))continue
    if(s===0)leaf=[[v],[v]]
    else if(s===1){
      const widths=leaf[0].map((x,j)=>x.distanceTo(leaf[1][j]))
      tapers.push(widths.at(-1)/Math.max(...widths))
      for(const edge of leaf){
        edge.push(v)
        for(let j=1;j<edge.length-1;j++){
          const a=edge[j].clone().sub(edge[j-1])
          const b=edge[j+1].clone().sub(edge[j])
          angles.push(degrees(a.angleTo(b)))
        }
      }
    }else if(!same(u,.5))leaf[Number(u>.5)].push(v)
  }
  return {anchors,angles,tapers}
}
const detailed=bambooSprig(true)
const far=describe(mesh),close=describe(detailed)
assert.deepEqual(close.anchors,far.anchors)
assert.equal(close.angles.length,15*2*9)
assert(Math.max(...close.tapers)<.24)
assert(Math.max(...close.angles)<25&&mean(close.angles)<mean(far.angles)*.5)
assert(detailed.index.count/3<=570)
const {position:vertices,normal:normals,uv:wind,uv1:blade}=detailed.attributes
let windDot=1
for(let k=0;k<detailed.index.count;k+=3){
  const ids=Array.from(detailed.index.array.subarray(k,k+3))
  if(ids.every(i=>same(blade.getY(i),.38)))continue
  for(const d of [-1,0,1]){
    const gust=new T.Vector3(1.33*d*2.2,.106*d*d*2,.31*d*.7)
    const tri=new T.Triangle(...ids.map(i=>read(i,vertices)
      .addScaledVector(gust,.034*(wind.getY(i)-.13)/.85)))
    assert(tri.getArea()>1e-6)
    const face=tri.getNormal(new T.Vector3())
    for(const i of ids)windDot=Math.min(windDot,face.dot(read(i,normals)))
  }
}
assert(windDot>.7)
console.log({nearTriangles:detailed.index.count/3,windDot,
  meanEdgeTurnDegrees:[mean(far.angles),mean(close.angles)],
  peakEdgeTurnDegrees:[Math.max(...far.angles),Math.max(...close.angles)],
  tipWidthAt90Percent:Math.max(...close.tapers)})

// Simulate two banks, optical zoom, reflection, hysteresis and a teleport.
// Every coloured instance must occur exactly once throughout the transfer.
const scene=new T.Scene(),camera=new T.PerspectiveCamera(),mat=new T.MeshLambertMaterial()
const banks=[[.6,3.8],[4.8,11]].map(points=>{
  const group=new T.InstancedMesh(mesh,mat,points.length)
  const transforms=points.map(x=>new T.Matrix4().makeTranslation(x,1.65,0))
  const colors=points.map(x=>new T.Color(x/15,1,0))
  transforms.forEach((m,i)=>{group.setMatrixAt(i,m);group.setColorAt(i,colors[i])})
  scene.add(group)
  return {mesh:group,transforms,colors}
})
const signature=()=>scene.children.flatMap(m=>Array.from({length:m.count},(_,i)=>
  [...m.instanceMatrix.array.subarray(i*16,i*16+16),...m.instanceColor.array.subarray(i*3,i*3+3)].join(','))).sort()
const original=signature()
bambooDetail(scene,banks)
assert.equal(scene.children.length,3)
const near=scene.children.at(-1)
for(const [x,zoom,y,count] of [[0,1,1.65,1],[0,2,1.65,3],[0,1,1.65,2],
  [-.51,1,1.65,1],[11,1,1.65,1],[-10,1,-1.65,1],[-10,1,1.65,0]]){
  camera.position.set(x,y,0)
  camera.zoom=zoom
  scene.onBeforeRender({},scene,camera)
  assert.deepEqual(signature(),original)
  assert.equal(near.count,count)
  assert.equal(near.visible,count>0)
}
