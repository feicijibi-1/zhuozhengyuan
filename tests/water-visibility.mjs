// Pure CPU. node tests/water-visibility.mjs [--stress] [--json]
// The reference checks entire clipped areas, including subpixel slivers.
// First verify the geometric assumptions against meshes built by the game.
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeWaterGate,waterScreens} from '../src/water-gate.js'
import {waterY,ponds,islets,worldBounds,floorAt,sites,start,
  orientation,extraPaths,paths,bridges,extraBridges} from '../src/plan.js'
import {WalkWorld} from '../src/movement.js'
import {terrain} from '../src/terrain.js'
import {walls} from '../src/walls.js'
import {waterWitness,previousWaterGate,proveWaterGeometry,waterSphere} from './water-geometry.mjs'

const started=performance.now(),stress=process.argv.includes('--stress')
const scene=new T.Scene(),world=new WalkWorld(),panels=waterScreens()
terrain(scene,world)
const split=scene.children.length
walls(scene,world)
scene.updateMatrixWorld(true)
const rings=[...ponds,...islets]
const [x0,z0,x1,z1]=worldBounds
const geometry=proveWaterGeometry(scene.children.slice(0,split),scene.children.slice(split))
const camera=new T.PerspectiveCamera(60,1.6,.045,240)
const matrix=new T.Matrix4(),frustum=new T.Frustum(),gate=makeWaterGate()

const rows={},examples=[],bench=[]
function counters(){return {views:0,submitted:0,old:0,next:0,prevented:0,extra:0,wallBlocked:0,oracle:0}}
const totals=counters()
let seed=20261227
function random(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  return seed/4294967296
}
function visit(label,x,z,yaw,pitch,aspect=1.6,zoom=1,h=1.65+floorAt(x,z),roll=0){
  camera.aspect=aspect
  camera.zoom=zoom
  camera.fov=aspect<1?Math.min(82,60+(1-aspect)*40):60
  camera.position.set(x,h,z)
  camera.rotation.set(pitch,yaw,roll,'YXZ')
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  const paid=frustum.intersectsSphere(waterSphere),old=previousWaterGate(camera,frustum),next=gate(camera)
  const row=rows[label]??=counters()
  let blocked=false,check=false
  if(!next){
    check=true
    const r=waterWitness(camera,frustum)
    if(r.point&&examples.length<8)examples.push({label,x,z,h,yaw,pitch,aspect,zoom,roll,Q:r.point})
    blocked=r.required
  }
  for(const out of [row,totals]){
    out.views++
    if(check)out.oracle++
    if(!paid)continue
    out.submitted++
    if(old)out.old++
    if(next)out.next++
    if(old&&!next)out.prevented++
    if(!old&&next)out.extra++
    if(blocked)out.wallBlocked++
  }
  if(paid&&totals.views%5===0&&bench.length<3000)bench.push(camera.clone())
  return next
}

const ratios=[1.6,390/844,844/390]
for(const s of sites)for(const aspect of ratios)for(const zoom of [1,3,6]){
  visit('postcard',...orientation(s.view),aspect,zoom)
}
// Both walking directions on each route, plus oblique portrait looks.
for(const [i,path] of [...extraPaths,...paths,...[...bridges,...extraBridges].map(item=>item[0])].entries()){
  for(let j=1;j<path.length;j++){
    const [a,b]=path[j-1],[u,v]=path[j],count=Math.ceil(Math.hypot(u-a,v-b)/(stress ? .55 : 2))
    for(let k=0;k<count;k++){
      const x=a+(u-a)*k/count,z=b+(v-b)*k/count,yaw=Math.atan2(a-u,b-v)
      const label=i<2?'street':x>46?z>=72?'eastCourt':'east':x< -39?z>45?'westCourt':'west':z>40?'middleCourt':'middle'
      visit(label,x,z,yaw,.08)
      visit(label,x,z,yaw+Math.PI,-.11)
      visit(label,x,z,Math.PI*2*random(),random()-.6,ratios[1],random()>.7?3:1)
    }
  }
}

// Perturb the exact frustum limits at vertices, including the creek.
// Every azimuth and elevation change is tested as a full camera.
const corners=rings.flat()
for(let i=0;i<(stress?600:115);i++){
  const [u,v]=corners[i%corners.length]
  const a=random()*6.28,r=.1+random()*90
  const x=T.MathUtils.clamp(u+r*Math.sin(a),x0,x1),z=T.MathUtils.clamp(v+r*Math.cos(a),z0,z1)
  const h=[1.5,1.65,1.77,3.71,3.8][i%5]
  const angle=Math.atan2(x-u,z-v),pitch=Math.atan2(waterY-h,Math.hypot(x-u,z-v))
  for(const aspect of ratios)for(const zoom of [1,3,6]){
    const fov=aspect<1?Math.min(82,60+(1-aspect)*40):60
    const half=Math.atan(Math.tan(fov*Math.PI/360)/zoom)
    for(const side of [-1,1]){
      visit('grazing',x,z,angle,pitch+side*(half+1e-7),aspect,zoom,h)
      visit('grazing',x,z,angle+side*Math.atan(aspect*Math.tan(half)),pitch,aspect,zoom,h)
    }
  }
}
for(const [x,z] of [[x0,z0],[x1,z0],[x0,z1],[x1,z1],[86,118.8],[190,43],[20,117],[9,-9.4],[13.85,-9.4],[2.32,-9.4]]){
  for(let j=0;j<24;j++)for(const pitch of [-1.48,-.2,.05,1.48]){
    visit('boundary',x,z,j*Math.PI/12,pitch,ratios[j%3],[1,3,6][j%3])
  }
}
for(const p of panels){
  if(p.top<2)continue
  for(const d of [-1,1])for(const r of [.05,.38,3.6]){
    const a=p.at+d*r,b=d>0?p.min:p.max
    const x=p.xWall?a:b,z=p.xWall?b:a
    visit('wall',x,z,Math.atan2(p.xWall?d:.02,p.xWall ? .02 : d),-.115,ratios[1],r>1?6:1)
  }
}
for(let i=0;i<(stress?6000:900);i++){
  const x=x0+random()*(x1-x0),z=z0+random()*(z1-z0)
  if(!world.can(x,z))continue
  const yaw=random()*Math.PI*2
  for(const aspect of ratios)for(const zoom of [1,3,6]){
    visit('random'+zoom,x,z,yaw,random()*.9-.57,aspect,zoom,undefined,(random()-.5)*.15)
  }
}
for(const [x,z] of [[-17,4],[-88,-3],[83,24],[-15,46],[34,57],[109,60]]){
  for(const aspect of ratios)assert(visit('water',x,z,0,-1.48,aspect,6),'Lost water directly under the eye')
}
for(const side of [0,1]){
  camera.setViewOffset(1920,1080,960*side,0,960,1080)
  for(const s of sites)visit('offset',...orientation(s.view),16/9,3)
  camera.clearViewOffset()
}
// Isolate each auxiliary guard from the height / position guards.
assert(!visit('up',start[0],start[1],0,1.48))
const cube=new T.CubeCamera(.045,240,null)
for(const optical of [...cube.children,new T.ArrayCamera(),new T.OrthographicCamera()]){
  optical.position.copy(camera.position)
  optical.rotation.copy(camera.rotation)
  optical.updateMatrixWorld()
  assert(gate(optical))
}
camera.near=1.8
camera.updateProjectionMatrix()
assert(gate(camera))
camera.near=.045
camera.updateProjectionMatrix()
camera.position.set(start[0],9,start[1])
camera.updateMatrixWorld()
assert(gate(camera))
assert.deepEqual(examples,[],'A screen removed a potentially visible ray: '+JSON.stringify(examples))
assert(totals.wallBlocked>10&&totals.prevented>100&&totals.next>100)
const microseconds=[]
for(let i=0;i<5;i++){
  let n=0
  const begin=performance.now()
  for(const c of bench)n+=gate(c)
  assert(n>0&&n<bench.length)
  microseconds.push((performance.now()-begin)*1000/bench.length)
}
const report={ok:true,geometry,totals,rows,errors:examples.length,
  medianUs:microseconds.sort((a,b)=>a-b)[2],elapsedMs:Math.round(performance.now()-started)}
if(process.argv.includes('--json'))console.log(JSON.stringify(report))
else{
  const {rows:table,...summary}=report
  console.table(table)
  console.log(summary)
}
