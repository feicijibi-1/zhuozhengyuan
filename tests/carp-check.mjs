// node tests/carp-check.mjs [work] [--reference=base]
// For an A/B run keep the unmodified GLB under screens/carp15base/.
// The ordinary check has no dependency on screenshots or staged files.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {populate,trace} from '../src/koi.js'

const args=process.argv.slice(2)
const stage=args.find(a=>!a.startsWith('--'))
const reference=args.find(a=>a.startsWith('--reference='))?.slice(12)
async function shape(name){
  assert(/^[A-Za-z0-9_-]+$/.test(name??'src'))
  const path=name&&name!=='src'?'screens/carp15'+name:'public/models'
  const data=readFileSync(path+'/carp.glb')
  const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
  const g=gltf.scene.getObjectByName('Koi').geometry
  g.computeBoundingBox()
  return g
}

const g=await shape(stage)
const {position:p,uv,normal,color}=g.attributes
for(const attribute of [p,uv,normal,color]){
  assert.equal(attribute.count,p.count)
  assert(attribute.array.every(Number.isFinite))
}
const {min,max}=g.boundingBox
const bounds=[...min.toArray(),...max.toArray()]
const fixture=[-.272,-.053,-.08011479,.231,.083,.08011479]
assert(bounds.every((v,i)=>Math.abs(v-fixture[i])<1e-6),'Carp bounds changed')
const key=(v,i)=>[v.getX(i),v.getY(i),v.getZ(i)].map(q=>Math.round(q*1e7)).join(',')
let baseline
if(reference){
  const v=(await shape(reference)).attributes.position
  baseline=new Set(Array.from({length:v.count},(_,i)=>key(v,i)))
}
const counts={body:0,eyes:0,barbels:0,membrane:0,anchors:0,tips:0}
for(let i=0;i<p.count;i++){
  const u=uv.getX(i),v=uv.getY(i)
  if(u===0)counts.body++
  else if(u>=2&&u<=3)counts.eyes++
  else if(u===3.25)counts.barbels++
  else if(u>=8){
    counts.membrane++
    if(Number.isInteger(u)&&v===0)counts.anchors++
    if(Number.isInteger(u)&&v===1)counts.tips++
  }else assert.fail('Invalid tissue at vertex '+i)
  if(baseline&&(u===0||(u>=8&&Number.isInteger(u)&&(v===0||v===1)))){
    assert(baseline.has(key(p,i)),'Station or fin control moved at vertex '+i)
  }
}
assert.equal(counts.body,23*32)
assert.equal(counts.anchors,80)
assert.equal(counts.tips,80)
assert(counts.eyes&&counts.barbels&&counts.membrane)
let films=0
for(let i=0;i<g.index.count;i+=3){
  const type=j=>uv.getX(g.index.getX(i+j))>=8
  assert(type(0)===type(1)&&type(1)===type(2),'Face straddles the opacity boundary')
  if(type(0))films++
}

// Sample the actual animated mesh, including the tips of the raised dorsal
// fin. For the YXZ Euler in pond.js, yaw has no effect on the water depth.
function smooth(a,b,v){
  const t=Math.max(0,Math.min(1,(v-a)/(b-a)))
  return t*t*(3-2*t)
}
const reach=Array.from({length:p.count},(_,i)=>{
  const x=p.getX(i),z=p.getZ(i)
  return {x,z,y:p.getY(i),d:Math.max(0,.133-x),jaw:.0028*smooth(.193,.226,x),
    stroke:.015*smooth(.012,.105,x),gills:.0021*Math.sign(z)*smooth(.06,.132,x)*(1-smooth(.132,.159,x))}
})
let minimum=Infinity,samples=0
const motion={}
for(const f of populate()){
  for(let tick=0;tick<600;tick++){
    const t=tick*.2
    const {tilt,bend,depth,strength,beat}=trace(f,t,motion)
    const u=Math.cos(.14*bend),v=Math.sin(.14*bend)
    const c=Math.cos(tilt),s=Math.sin(tilt)
    const breath=Math.sin(4.7*t+f.seed),open=.5+.5*Math.cos(3.5*t+f.seed)
    for(const a of reach){
      const phase=beat-11.2*a.d
      const z=a.z+a.d*a.d*(.38*strength*Math.sin(phase)+.89*bend)+a.gills*breath
      const y=a.y-a.jaw*open+a.stroke*Math.cos(phase+1.17)*smooth(.046,.08,Math.abs(z))
      minimum=Math.min(minimum,depth-f.scale*(u*(s*a.x+c*y)-v*z))
      samples++
    }
  }
}
assert(minimum>0,'Carp breaches the water surface')
console.log({bounds,counts,triangles:g.index.count/3,films,samples,minimum,reference})
