// node tests/slopes.mjs
// Compare every rendered lawn triangle and the real Walker integrator.
// Free paths isolate the surface from planting. tests/estate-eye-cpu.mjs
// repeats downhill runs in the assembled garden with all solid contacts.
import assert from 'node:assert/strict'
import {PerspectiveCamera,Ray,Vector3,Triangle} from 'three'
import {lawns,bankHeight} from '../src/relief.js'
import {rollingLawn} from '../src/paving.js'
import {gardenBounds,floorAt} from '../src/plan.js'
import {Walker,WalkWorld} from '../src/movement.js'

const begun=performance.now()
const world=new WalkWorld(),camera=new PerspectiveCamera(60,1.6,.045,240)
const visitor=Object.assign(Object.create(Walker.prototype),{
  world,camera,_enabled:true,keys:new Set(),stick:{x:0,y:0},pos:{},
  lens:{zoom:1,update(){},reset(){this.zoom=1}}
})
const down=new Ray(new Vector3(),new Vector3(0,-1,0))
const {a,b,c}=new Triangle(),normal=new Vector3(),point=new Vector3()
const epsilon=1e-6
const fps=[8,15,24,30,60,90,120,'variable']
const speeds=[
  {slow:true,speed:1.32},{speed:2.55},{slow:true,fast:true,speed:4.5},
  {zoom:3,speed:.85}
]
const totals={triangles:0,rays:0,runs:0,frames:0,distance:0,up:0,down:0,
  maxMeshError:0,maxFootError:0,maxEyeError:0,maxDrift:0,maxGrade:0}
const beds=[]
function match(mesh,x,z){
  const d=Math.abs(mesh-bankHeight(x,z))
  totals.maxMeshError=Math.max(totals.maxMeshError,d)
  if(d>epsilon)throw Error('Rendered height differs from bankHeight '+JSON.stringify({x,z,mesh,d}))
}
function route([x,z],[u,v],mode,rate){
  const dx=u-x,dz=v-z,distance=Math.hypot(dx,dz)
  assert(visitor.place(x,z,Math.atan2(-dx,-dz)))
  visitor.keys.add('KeyW')
  if(mode.fast)visitor.keys.add('ShiftLeft')
  visitor.strolling=!!mode.slow
  visitor.lens.zoom=mode.zoom||1
  let elapsed=0,frame=0
  const duration=distance/mode.speed
  while(duration-elapsed>1e-10){
    const before=visitor.pos.y
    const next=rate==='variable'?[.016,.106,.018,.037,.008,.054][frame%6]:1/rate
    const dt=Math.min(next,duration-elapsed)
    visitor.update(dt)
    frame++
    elapsed+=dt
    const p=visitor.pos,h=bankHeight(p.x,p.z),ground=floorAt(p.x,p.z)
    const fail=Math.abs(p.y-h)
    const eye=Math.hypot(camera.position.x-p.x,camera.position.z-p.z,camera.position.y-p.y-1.65)
    const drift=Math.hypot(p.x-x-dx*elapsed/duration,p.z-z-dz*elapsed/duration)
    totals.maxDrift=Math.max(totals.maxDrift,drift)
    totals.maxFootError=Math.max(totals.maxFootError,fail)
    totals.maxEyeError=Math.max(totals.maxEyeError,eye)
    if(fail>epsilon||eye>epsilon||visitor.vy!==0||ground!==h||drift>epsilon||!world.can(p.x,p.z)){
      throw Error('Slope contact '+JSON.stringify({from:[x,z],to:[u,v],rate,mode,frame,p,ground,h,
        velocity:visitor.vy,fail,eye,drift}))
    }
    if(p.y>before+1e-7)totals.up++
    if(p.y<before-1e-7)totals.down++
  }
  totals.frames+=frame
  totals.runs++
  totals.distance+=distance
}

for(const bed of lawns){
  const geometry=rollingLawn(bed,gardenBounds)
  const positions=geometry.getAttribute('position'),index=geometry.index
  const read=(p,i)=>p.fromBufferAttribute(positions,index?index.getX(i):i)
  const n=index?.count??positions.count
  assert.equal(n,6*(bed.cols-1)*(bed.rows-1))
  let steepest=0,ramp,peak=[0,0,0],toe
  function open(x,z){return world.can(x,z)&&floorAt(x,z)===bankHeight(x,z)}
  for(let i=0;i<n;i+=3){
    read(a,i)
    read(b,i+1)
    read(c,i+2)
    Triangle.getNormal(a,b,c,normal)
    assert(normal.y>0,'Lawn face wound downwards')
    const grade=Math.hypot(normal.x,normal.z)/normal.y
    totals.maxGrade=Math.max(grade,totals.maxGrade)
    totals.triangles++
    for(const p of [a,b,c]){
      match(p.y,p.x,p.z)
      if(p.y>peak[2])peak=[p.x,p.z,p.y]
    }
    // Asymmetric interior weights exercise both sides of every grid diagonal.
    for(const [s,t] of [[.15,.36],[.76,.09],[.21,.64]]){
      const x=a.x+s*(b.x-a.x)+t*(c.x-a.x),z=a.z+s*(b.z-a.z)+t*(c.z-a.z)
      down.origin.set(x,5,z)
      if(!down.intersectTriangle(a,b,c,true,point))throw Error('Missing face at '+[x,z])
      totals.rays++
      match(point.y,x,z)
    }
    if(grade>steepest){
      const x=(a.x+b.x+c.x)/3,z=(a.z+b.z+c.z)/3
      const r=1.05/Math.hypot(normal.x,normal.z)
      const first=[x-r*normal.x,z-r*normal.z],last=[x+r*normal.x,z+r*normal.z]
      if(open(...first)&&open(...last)){
        ramp=[first,last]
        steepest=grade
      }
    }
    if(!toe&&Math.min(a.y,b.y,c.y)===0&&Math.max(a.y,b.y,c.y)>.001){
      const [low,mid,high]=[a,b,c].sort((p,q)=>p.y-q.y)
      const ends=[[high.x*2-low.x,high.z*2-low.z],[low.x*2-high.x,low.z*2-high.z]]
      if(open(...ends[0])&&open(...ends[1])&&bankHeight(...ends[0])>.001&&bankHeight(...ends[1])===0)toe=ends
    }
  }
  assert(steepest>.1&&peak[2]>.1&&toe,'Expected a non-flat lawn with a level edge')
  const [x,z]=peak
  const crest=[[x-1.7,z-.8],[x+1.7,z+.8]]
  for(const [p,q] of [ramp,crest,toe])for(const mode of speeds)for(const rate of fps){
    route(p,q,mode,rate)
    route(q,p,mode,rate)
  }
  beds.push({left:bed.left,top:bed.top,grade:+steepest.toFixed(5),peak:+peak[2].toFixed(5)})
  geometry.dispose()
}
assert(totals.maxGrade<=.25+epsilon)
assert(totals.up>0&&totals.down>0)

// A real 12 cm drop beyond the eastern terrace must still obey gravity.
assert(visitor.place(35.18,11.6,Math.PI/2))
visitor.strolling=false
visitor.keys.add('KeyW')
visitor.update(1/60)
assert(visitor.pos.y>0&&visitor.pos.y<.12&&visitor.vy<0)
for(let j=0;j<18;j++)visitor.update(1/60)
assert.equal(visitor.pos.y,0)
assert.equal(visitor.vy,0)
totals.distance=+totals.distance.toFixed(2)
console.log(JSON.stringify({ok:true,beds,fps,speeds:speeds.map(m=>m.speed),...totals,
  elapsedMs:Math.round(performance.now()-begun)},null,2))
