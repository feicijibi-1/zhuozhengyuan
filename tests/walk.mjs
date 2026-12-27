import {WalkWorld} from '../src/movement.js'
import {floorAt,bridge,northBridge,rainbow,sites,start,inPond,onDeck} from '../src/plan.js'
import {pools} from '../src/pond.js'
import {surfaceAt} from '../src/footsteps.js'
import assert from 'node:assert/strict'

// The tread extends to z = 12.5 exactly. Subtraction before comparison can
// round the 90 cm half depth up and put an eye 12 cm inside this stone.
for(let x=35.30;x<37.06;x+=.25){
  assert.equal(floorAt(x,12.5),.12)
  assert.equal(floorAt(x,12.501),0)
  assert.equal(surfaceAt(x,11.6),'stone')
}
assert.equal(surfaceAt(39.55,11.6),'stone')
const world=new WalkWorld()
for(const points of [bridge,northBridge,rainbow]){
  const p={x:points[0][0],z:points[0][1]}
  for(const [x,z] of points){
    world.move(p,x-p.x,z-p.z)
    assert(Math.hypot(x-p.x,z-p.z)<.01)
    assert.equal(floorAt(x,z),.12)
  }
}
assert.equal(floorAt(0,9),null)
for(const [x,z] of [start,...sites.map(s=>s.view)])assert(world.can(x,z),[x,z].toString())
world.box(-39,1,.4,9)
const p={x:-41,z:1}
world.move(p,5,2)
assert(p.x < -39.45&&p.z>2.9)
for(const [cx,cz,w,d] of pools){
  for(let j=0;j<360;j++){
    const a=j*Math.PI/180
    for(const r of [.50,.76,1]){
      const x=cx+r*w*Math.cos(a),z=cz+r*d*Math.sin(a)
      assert(inPond(x,z)&&!onDeck(x,z,.36),'Koi clearance at '+x+','+z)
    }
  }
}
console.log('All decks, shores, viewpoints, thin wall, sliding and koi routes OK')
