// CPU-only audit of actual wall, window, gate and gallery triangles.
// Run with node tests/walls.mjs. No browser, textures or baked data required.
import assert from 'node:assert/strict'
import * as T from 'three'
import {walls} from '../src/walls.js'

const scene=new T.Scene(),posts=[],wallsXZ=[]
walls(scene,{circle:(x,z,r)=>posts.push({x,z,r}),box:(...args)=>wallsXZ.push(args)})
scene.updateMatrixWorld(true)
const stations=[-23,-19,-15,-11,-8,-4,-2,2,5.5,8.5,11.65]
const expected=stations.flatMap(z=>[-32.62,-35.38].map(x=>({x,z,r:.198})))
assert.deepEqual(posts,expected,'Column collision centres or radii changed')
assert.deepEqual(wallsXZ,[
  [-72,0,.46,84],[46,0,.46,84],[-39,-24.555,.46,34.89],[-39,18.555,.46,46.89],
  [-13,-42,118,.46],[-13,42,118,.46]
],'Enclosure or moon gate collision bounds changed')

// A small grid of projected triangles lets all probes use a barycentric
// depth query. Different axis orders inspect the gate, ceiling and verges.
function grid(){
  const step=.25,id=(u,v)=>Math.floor(u/step)*4096+Math.floor(v/step)
  const bins=new Map()
  return {
    add(a,b,c){
      const u=b.x-a.x,v=b.y-a.y,w=c.x-a.x,h=c.y-a.y
      const det=u*h-w*v
      if(Math.abs(det)<1e-9)return
      const t={x:a.x,y:a.y,u,v,w,h,det,z:a.z,e:b.z-a.z,f:c.z-a.z}
      const l=Math.floor(Math.min(a.x,b.x,c.x)/step),r=Math.floor(Math.max(a.x,b.x,c.x)/step)
      const top=Math.floor(Math.min(a.y,b.y,c.y)/step),bottom=Math.floor(Math.max(a.y,b.y,c.y)/step)
      for(let i=l;i<=r;i++)for(let j=top;j<=bottom;j++){
        const key=i*4096+j
        if(!bins.has(key))bins.set(key,[])
        bins.get(key).push(t)
      }
    },
    hit(x,y,min=-5,max=5){
      let nearest=Infinity
      for(const s of bins.get(id(x,y))||[]){
        const dx=x-s.x,dy=y-s.y
        const t=(dx*s.h-dy*s.w)/s.det
        if(t< -1e-6||t>1+1e-6)continue
        const u=(dy*s.u-dx*s.v)/s.det
        if(u< -1e-6||u+t>1+1e-6)continue
        const z=s.z+t*s.e+u*s.f
        if(z>=min&&z<=max&&z<nearest)nearest=z
      }
      return Number.isFinite(nearest)?nearest:null
    }
  }
}

const gate=grid(),ceiling=grid(),feet=grid(),verge=grid()
const xyz=(p,i)=>new T.Vector3().fromBufferAttribute(p,i)
const signature=p=>[p.x,p.y,p.z].map(x=>Math.round(x*1e5)).join(',')
const plan=p=>({x:p.z,y:-34-p.x,z:p.y})
const elevation=p=>({x:p.z,y:p.y,z:p.x+39})
const end=p=>({x:-34-p.x,y:p.y,z:p.z})
const insidePost=posts.map(p=>({...p,y:Infinity,reach:0,shaft:Infinity}))
let meshes=0,triangles=0
scene.traverse(mesh=>{
  if(!mesh.isMesh)return
  meshes++
  const {geometry:g,material,parent}=mesh
  for(const a of Object.values(g.attributes)){
    assert(a.array.every(Number.isFinite),'Invalid attribute in '+material.name)
  }
  const p=g.attributes.position
  const uv=g.attributes.uv,norm=g.attributes.normal
  const point=i=>xyz(p,i).applyMatrix4(mesh.matrixWorld)
  const vi=i=>g.index?g.index.getX(i):i
  const visited=new Uint8Array(p.count)
  function vertex(i){
    if(!visited[i]){
      const len=norm.getX(i)**2+norm.getY(i)**2+norm.getZ(i)**2
      assert(Math.abs(len-1)<.002,'Invalid unit normal in '+material.name)
      visited[i]=1
    }
    return point(i)
  }
  const isWalk=parent.userData.rainShelter
  const faces=new Set()
  const count=g.index?.count??p.count
  for(let i=0;i<count;i+=3){
    const u=vi(i),v=vi(i+1),w=vi(i+2)
    const a=vertex(u),b=vertex(v),c=vertex(w)
    const uvArea=(uv.getX(v)-uv.getX(u))*(uv.getY(w)-uv.getY(u))-
      (uv.getX(w)-uv.getX(u))*(uv.getY(v)-uv.getY(u))
    assert(Math.abs(uvArea)>1e-15,'Collapsed texture coordinates in '+material.name)
    const hash=[signature(a),signature(b),signature(c)].sort().join(':')
    if(faces.has(hash))assert.fail('Coincident face '+hash)
    faces.add(hash)
    if(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq()<4e-22)assert.fail('Degenerate face '+hash)
    triangles++
    if(parent.position.x===-39)gate.add(elevation(a),elevation(b),elevation(c))
    if(!isWalk)continue
    if(Math.max(a.y,b.y,c.y)>2){
      ceiling.add(plan(a),plan(b),plan(c))
      if(Math.min(a.z,b.z,c.z)<-23.95||Math.max(a.z,b.z,c.z)>13.95){
        verge.add(end(a),end(b),end(c))
      }
    }else feet.add(plan(a),plan(b),plan(c))
  }
  if(!isWalk)return
  for(let i=0;i<p.count;i++){
    const v=point(i)
    if(v.y>2)continue
    const foot=insidePost.find(q=>Math.abs(q.x-v.x)<.25&&Math.abs(q.z-v.z)<.25)
    assert(foot,'Unregistered solid below 2 m in the covered walk')
    foot.reach=Math.max(foot.reach,Math.hypot(foot.x-v.x,foot.z-v.z))
    foot.y=Math.min(foot.y,v.y)
    if(material.name==='chestnut')foot.shaft=Math.min(foot.shaft,v.y)
  }
})

for(const p of insidePost){
  const cap=feet.hit(p.z,-34-p.x,0,.36)
  assert(p.y<=0&&p.y>-.025,'Raised or buried stone plinth at '+p.z)
  assert(p.reach>p.r-.018&&p.reach<=p.r+.005,'Stone plinth outside collision tolerance')
  assert(cap!==null&&cap>=.27&&cap<=.31,'Missing support under the column')
  assert(p.shaft<=cap&&cap-p.shaft<.014,'Shaft does not sit on its stone plinth')
}

// Check the full 38 m ceiling and the central 2.16 m lane. Search the
// rest of the aisle too, to catch a stray rail blocking a side entrance.
let probes=0,minHeight=Infinity
for(let x=-23.94;x<13.96;x+=.044)for(let z=-1.88;z<1.9;z+=.061){
  const y=ceiling.hit(x,z,2,5)
  assert(y!==null,'Opening in roof at '+[x,z])
  probes++
  if(Math.abs(z)<1.08)minHeight=Math.min(minHeight,y)
  if(Math.abs(Math.abs(z)-1.38)>.221)assert.equal(feet.hit(x,z,-.08,1.95),null)
}
assert(minHeight>=2.54,'Insufficient beam clearance')

// Inspect both ends from outside. A vertical section must run continuously
// across the ridge and both upturned corners, including changes of pitch.
let edges=0
for(const front of [-24,14])for(let n=-195;n<=195;n++){
  const d=n*.01,t=Math.abs(d)/1.95
  const y=2.99+.76*(1-t)**1.8+.13+.32*t**3
  for(const dy of [-.096,-.048,0,.048,.096]){
    const e=front+.05*Math.sign(front)
    assert(verge.hit(d,y+dy,e-.049,e+.049)!==null,'Open verge at '+[front,d,y+dy])
    edges++
  }
}

// Compare against the designed clear radius, allowing 15 mm for the
// polygonal arc, brick bevels and 2.5 mm lateral sampling interval.
const width={}
for(const y of [.012,.14,.47,.84,1,1.65,1.94,2.22,2.36,2.42]){
  let w=0
  const radius=1.455
  const half=Math.sqrt(radius*radius-(1-y)**2)
  for(let k=-640;k<=640;k++){
    const d=k*.0025,open=gate.hit(-6+d,y)===null
    if(open)w+=.0025
    if(Math.abs(Math.abs(d)-half)>.015)assert.equal(open,Math.abs(d)<half)
  }
  assert(Math.abs(w-half*2)<.015,'Unexpected gate width at '+y)
  width[y]=Number(w.toFixed(4))
}

const openings=[]
for(const u of [-32,-24,-18,-12,0,6,12,18,25,32]){
  let pass=0,count=0
  for(let y=-.5983;y<=.6;y+=.02)for(let x=-.5992;x<=.6;x+=.02){
    if(x*x+y*y>.36)continue
    count++
    if(gate.hit(u+x,1.56+y)===null)pass++
  }
  const ratio=pass/count
  assert(ratio>.56&&ratio<.85,'Blocked or missing lattice at '+u)
  openings.push(Number(ratio.toFixed(3)))
}
console.log({meshes,triangles,columns:posts.length,walls:wallsXZ.length,probes,
  minHeight:Number(minHeight.toFixed(4)),edges,width,openings})
