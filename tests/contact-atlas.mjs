// node tests/contact-atlas.mjs --layout    before baking
// node tests/contact-atlas.mjs             after baking
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {contactAtlas} from '../src/contact-atlas.js'
import {gardenBounds as bounds,estateBuildings,bridgeSlabs,eastBase,eastCourt,floorAt,pavilion,surfaces} from '../src/plan.js'

const {width,height,scale,tiles}=contactAtlas
assert([width,height,scale].every(v=>Number.isSafeInteger(v)&&v>0),'Invalid contact atlas dimensions')
assert(Array.isArray(tiles)&&tiles.length>0,'Missing contact tiles')
const cols=width*scale,rows=height*scale
const epsilon=1e-8,border=.5
const world=[],atlas=[]
function rect(x,z,w,d){return [x,z,x+w,z+d]}
function overlaps(a,b){
  return Math.min(a[2],b[2])-Math.max(a[0],b[0])>epsilon&&
    Math.min(a[3],b[3])-Math.max(a[1],b[1])>epsilon
}
for(const [id,tile] of tiles.entries()){
  assert(Array.isArray(tile)&&tile.length===6&&tile.every(Number.isFinite),'Invalid tile '+id)
  const [x,z,w,d,u,v]=tile
  assert(w>0&&d>0&&u>=0&&v>=0&&u+w<=width+epsilon&&v+d<=height+epsilon,
    'Tile '+id+' outside atlas or empty: '+tile)
  for(const value of [u,v,w,d]){
    assert(Math.abs(value*scale-Math.round(value*scale))<epsilon,'Fractional pixel edge on tile '+id)
  }
  world.push(rect(x,z,w,d))
  atlas.push(rect(u,v,w,d))
  for(let other=0;other<id;other++){
    assert(!overlaps(world[id],world[other]),'Overlapping world tiles '+id+' and '+other)
    assert(!overlaps(atlas[id],atlas[other]),'Overlapping atlas tiles '+id+' and '+other)
  }
}

// A connected platform must fit in a single tile. Checking its extrema is
// exact even if the footprint is hexagonal or a narrow crossing over water.
let minMargin=Infinity,closest
function cover(name,x,z,x1=x,z1=z){
  let margin=-Infinity,chosen=-1
  for(let i=0;i<world.length;i++){
    const box=world[i]
    const room=Math.min(x-box[0],z-box[1],box[2]-x1,box[3]-z1)
    if(room>margin){margin=room;chosen=i}
  }
  if(margin+epsilon<border){
    assert.fail(name+' '+JSON.stringify([x,z,x1,z1])+' needs '+border+
      ' m clearance, nearest tile '+chosen+' gives '+margin.toFixed(5)+' m')
  }
  if(margin<minMargin){minMargin=margin;closest=name}
  return tiles[chosen]
}
for(const [i,[x,z,w,d,y]] of [...surfaces,...eastBase].entries()){
  if(y===.12)cover('platform '+i,...rect(x-w/2,z-d/2,w,d))
}
for(const {name,x,z,w,d,yaw} of estateBuildings){
  const [u,v]=Math.abs(Math.sin(yaw))>.5?[d/2,w/2]:[w/2,d/2]
  cover(name,x-u,z-v,x+u,z+v)
}
for(const [x,z,u,v] of bridgeSlabs)cover('water crossing',x-u,z-v,x+u,z+v)
const px=pavilion.map(p=>p[0]),pz=pavilion.map(p=>p[1])
cover('荷风四面亭',Math.min(...px),Math.min(...pz),Math.max(...px),Math.max(...pz))
// The level bridge between the two flights is defined inside hillFloor.
assert.equal(floorAt(9,-9.4),.12,'Missing level island crossing')
cover('山岛溪桥',7.62,-9.4-.84,9.61,-9.4+.84)

// Also find level paving introduced directly by floorAt, outside the
// exported footprints. Integer ticks keep the far edges in the scan.
let levelPoints=0
const [west,north,east,south]=bounds,ticks=20
for(let j=Math.ceil(north*ticks);j<=south*ticks;j++){
  for(let i=Math.ceil(west*ticks);i<=east*ticks;i++){
    const x=i/ticks,z=j/ticks
    if(floorAt(x,z)!==.12)continue
    cover('floorAt',x,z)
    levelPoints++
  }
}
assert(levelPoints>0)
console.log('Floor layout',{tiles:tiles.length,cols,rows,levelPoints,
  minMargin:+minMargin.toFixed(4),closest})

if(!process.argv.includes('--layout')){
  const bytes=gunzipSync(readFileSync(new URL('../public/light/floor.volume',import.meta.url)),
    {maxOutputLength:cols*rows+1})
  assert.equal(bytes.length,cols*rows,'Expected one R8 channel for every atlas pixel')
  // The texture stores occlusion. Larger values mean less light. The first
  // row is the low-z edge, as returned by readRenderTargetPixels. Average
  // a small patch so a single quantised pixel cannot decide the contrast.
  function sample(x,z){
    const [x0,z0,,,u0,v0]=cover('sample',x,z)
    const col=Math.floor((u0+x-x0)*scale),row=Math.floor((v0+z-z0)*scale)
    const r=Math.round(.03*scale)
    let sum=0
    for(let j=row-r;j<=row+r;j++)for(let i=col-r;i<=col+r;i++)sum+=bytes[j*cols+i]
    return sum/(2*r+1)**2
  }
  // Wall and corner column axes follow tools/wuzhu.py. Use all faces and
  // both sides of each portal, so a misplaced strip cannot pass on average.
  const local=(dx,dz)=>sample(eastCourt.x+dx,eastCourt.z+dz)
  const centre=local(0,0),doors=[],posts=[],walls=[]
  for(const a of [-1,1]){
    doors.push(local(a*1.77,0),local(0,a*1.77))
    for(const b of [-1,1]){
      posts.push(local(a*1.93,b*1.93))
      walls.push(local(a*1.77,b*1.34),local(a*1.34,b*1.77))
    }
  }
  for(const {name,x,z,w,d,yaw} of estateBuildings){
    const [u,v]=Math.abs(Math.sin(yaw))>.5?[d/2,w/2]:[w/2,d/2]
    let dark=0,open=0
    for(let a=x-u;a<x+u;a+=.045)for(let b=z-v;b<z+v;b+=.045){
      const light=sample(a,b)
      if(light>50)dark++
      if(light<32)open++
    }
    assert(dark>25&&open>80,name+' lacks contact or open floor')
  }
  const desk=sample(1.55,19.21)
  console.log('Floor occlusion R8',{bytes:bytes.length,centre,doors,posts,walls,desk})
  const open=Math.max(centre,...doors)
  assert(Math.min(...posts)>open,'梧竹幽居柱脚遮蔽应强于亭心和四个门口')
  assert(Math.min(...walls)>open,'梧竹幽居墙脚遮蔽应强于亭心和四个门口')
  assert(desk>0,'远香堂翘头案下缺少接触阴影')
}
