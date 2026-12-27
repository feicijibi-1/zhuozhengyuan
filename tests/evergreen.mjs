// CPU only. With an optional sightlines contacts.json argument, also project
// the local envelope through each measured bed and estimate peak draw cost.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Line3,Triangle,Vector3} from 'three'

globalThis.matchMedia=()=>({matches:false})
const {evergreenShoots}=await import('../src/groundcover.js')
const {shrub,tips}=evergreenShoots()
const vertex=(attr,i)=>new Vector3().fromBufferAttribute(attr,i)
const at=i=>vertex(tips.attributes.position,i)
const stem=i=>vertex(shrub.attributes.position,i)
const joint=i=>vertex(tips.attributes.shootJoint,i)
const distance=(p,a,b)=>p.distanceTo(new Line3(a,b).closestPointToPoint(p,true,new Vector3()))
const both=[shrub,tips]
for(const g of both){
  g.computeBoundingBox()
  for(const a of Object.values(g.attributes))assert(a.array.every(Number.isFinite))
}
const stats={triangles:tips.index.count/3,tipBytes:tips.index.array.byteLength+
  Object.values(tips.attributes).reduce((total,a)=>total+a.array.byteLength,0),
  crownHeight:shrub.boundingBox.max.y,shootHeight:tips.boundingBox.max.y}
assert.equal(shrub.index.count/3,384)
assert(shrub.boundingBox.containsBox(tips.boundingBox))
assert(stats.triangles<=4700)
const core=i=>vertex(shrub.attributes.shootJoint,i)
for(let i=0;i<shrub.attributes.position.count;i++){
  if(i>=16*12||i%3===1){
    assert(core(i).equals(stem(i)),'Moved stem or terminal bud')
  }else{
    const centre=stem(i-i%3+1)
    assert(distance(core(i),centre,stem(i))<1e-6,'Spray left its original envelope')
    if(i%12>=9)assert(core(i).distanceTo(centre)<.1*stem(i).distanceTo(centre))
  }
}
let minArea=Infinity
for(let i=0;i<tips.index.count;i+=3){
  const [a,b,c]=[0,1,2].map(k=>at(tips.index.getX(i+k)))
  minArea=Math.min(minArea,new Triangle(a,b,c).getArea())
}
assert(minArea>1e-8,'Degenerate face')

const verts=12+5*8
const count=tips.attributes.position.count/verts
assert(Number.isInteger(count)&&count%16===0)
let twigError=0,leafError=0,minFold=Infinity
for(let k=0;k<count;k++){
  const first=k*verts
  const root=joint(first)
  const i=12*Math.floor(16*k/count)+1
  const branch=Array.from({length:4},(_,j)=>stem(i+j*3))
  const spine=[0,2,4].map(j=>at(first+j).lerp(at(first+j+1),.5))
  twigError=Math.max(twigError,spine[0].distanceTo(root),
    Math.min(...[0,1,2].map(j=>distance(root,branch[j],branch[j+1]))))
  for(let j=0;j<verts;j++)assert(joint(first+j).equals(root),'Unshared LOD anchor')
  for(let j=0;j<5;j++){
    const base=first+12+j*8
    leafError=Math.max(leafError,Math.min(...[0,1].map(m=>distance(at(base),spine[m],spine[m+1]))))
    for(const rib of [base+2,base+5]){
      const edge=at(rib-1).lerp(at(rib+1),.5)
      minFold=Math.min(minFold,edge.distanceTo(at(rib)))
    }
  }
}
assert(twigError<1e-6&&leafError<1e-6,'Detached stem or leaf')
assert(minFold>.0001,'Unfolded leaflet')
Object.assign(stats,{twigs:count,leaves:5*count,twigError,leafError,minFold})

// Distance to the boundary along any projected axis must not increase.
const support=(g,c,s)=>{
  let d=0
  const p=g.attributes.position
  for(let k=0;k<p.count;k++)d=Math.max(d,p.getX(k)*c+p.getZ(k)*s)
  return d
}
let gap=Infinity
for(let n=0;n<1440;n++){
  const a=n*Math.PI/720
  const distances=both.map(g=>support(g,Math.cos(a),Math.sin(a)))
  gap=Math.min(gap,distances[0]-distances[1])
}
assert(gap>0,'Wider planting footprint')
stats.minLateralGap=gap

if(process.argv[2]){
  const {owners}=JSON.parse(readFileSync(process.argv[2],'utf8'))
  const beds=owners.filter(o=>o.kind==='evergreen')
  assert(beds.length)
  const n=(x,z)=>beds.filter(b=>Math.hypot(x-b.root[0],z-b.root[2])<7).length
  let peak=0,total=0,samples=0,top=0
  for(const b of beds)top=Math.max(top,stats.shootHeight*b.scale[1]+b.root[1])
  for(let x=-72;x<=46;x+=.5)for(let z=-42;z<=42;z+=.5){
    const visible=n(x,z)
    peak=Math.max(peak,visible)
    total+=visible
    samples++
  }
  const upper=top+.051*.06*1.33**2*top**2
  assert(upper<1.5)
  stats.census={beds:beds.length,highWindTop:upper,eyeGap:1.65-upper,
    peakBeforeCulling:peak*stats.triangles,meanBeforeCulling:Math.round(total/samples*stats.triangles),
    bridge:n(-24.7,4),northLow:n(3,-38.48),east:n(38,6)}
}
console.log(stats)
