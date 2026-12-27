import assert from 'node:assert/strict'
import {inPond,onDeck} from '../src/plan.js'
import {populate,trace} from '../src/koi.js'
const school=populate()
const motion=school.map(()=>({}))
const seconds=Number(process.argv[2]||7200)
assert(Number.isFinite(seconds)&&seconds>0)
const count=Math.ceil(seconds*10)
let contacts=0,touch=0,above=0,best=10,maxSpeed=0,maxTurn=0,maxError=0
const problems=new Map()
const stations=[[-.252,.035],[-.147,.026],[0,.05],[.101,.051],[.217,.023]]
for(let step=0;step<count;step++){
  const t=step*.10
  for(const [id,fish] of school.entries()){
    const {scale}=fish
    const p=trace(fish,t,motion[id])
    const {dx,dz,x,z,depth,bend,strength,beat}=p
    maxError=Math.max(maxError,Math.abs(dx*dx+dz*dz-1))
    maxSpeed=Math.max(maxSpeed,p.speed)
    maxTurn=Math.max(maxTurn,Math.abs(bend))
    const distance=depth-.081*scale-.007
    if(distance<0)above++
    best=Math.min(best,distance)
    // Include the tail tip when the animal is turning at the end of its swim.
    for(const [along,r] of stations){
      const d=Math.max(0,.133-along)
      const side=d*d*(.38*strength*Math.sin(beat-11.2*d)+.89*bend)
      const cx=x+(dx*along-dz*side)*scale,cz=z+(dz*along+dx*side)*scale
      if(!inPond(cx,cz)||onDeck(cx,cz,r*scale)){
        contacts++
        problems.set(id,[t,cx,cz])
      }
    }
    // The shoulder of each neighbouring fish occupies a rounded horizontal
    // section. This is a sampling check and does not include plant stems.
    for(let j=id-1;j>=0&&school[j].x===fish.x;j--){
      const q=motion[j]
      const separation=(p.x-q.x)**2+(p.z-q.z)**2+(p.depth-q.depth)**2
      if(separation<(.051*(fish.scale+school[j].scale))**2)touch++
    }
  }
}
console.log({samples:school.length*count,stations:school.length*count*stations.length,
  contacts,above,touch,topClearance:best,maxSpeed,maxTurn,maxError,problems:[...problems]})
assert(maxError<1e-10)
assert.equal(contacts,0)
assert.equal(above,0)
assert.equal(touch,0)
