import {strict as assert} from 'node:assert'
import * as T from 'three'
import {estateGates} from '../src/estate-gates.js'
import {onFrontStone} from '../src/estate-forecourt.js'
import {WalkWorld} from '../src/movement.js'
import {pathDistance} from '../src/plan.js'
import {bankHeight} from '../src/relief.js'

const scene=new T.Scene(),world=new WalkWorld()
const lamps=[0xff4b18,0xff8e35,0xff8e35].map(emissive=>new T.MeshStandardMaterial({emissive}))
estateGates(scene,world,lamps)
scene.updateMatrixWorld(true)
const paving=scene.children.filter(o=>o.geometry?.hasAttribute('streetBlock'))
const ray=new T.Raycaster()
let walks=0,rays=0,treads=0,contacts=0,triangles=0

// Check the 1.65 m eye and the hardware below it at several offsets. A
// successful vertical sample alone would miss a blocked return journey.
function walk(x,z,endX,endZ,dx,dz,heights){
  const length=Math.hypot(endX-x,endZ-z)
  for(const back of [false,true]){
    const k=back?-1:1,at={x:back?endX:x,z:back?endZ:z}
    for(const y of heights){
      ray.ray.origin.set(at.x,y,at.z)
      ray.ray.direction.set(k*dx,0,k*dz)
      ray.far=length
      const [hit]=ray.intersectObjects(scene.children,true)
      assert(!hit,'通道受阻 '+hit?.object.name+' '+hit?.point.toArray())
      rays++
    }
    world.move(at,k*dx*length,k*dz*length)
    assert(Math.hypot(at.x-(back?x:endX),at.z-(back?z:endZ))<.001,'折返受阻 '+[at.x,at.z])
    walks++
  }
}
for(let j=-8;j<=8;j++){
  const d=j*.208,heights=[.08,.644,1.32,1.65,1.86,2.24]
  walk(86+d,118.8,86+d,78.91,0,-1,heights)
  walk(20+d,87,20+d,117.02,0,1,heights)
  walk(171,43+d,190.1,43+d,1,0,heights)
}
function tread(x,z){
  ray.ray.origin.set(x,1.65,z)
  ray.ray.direction.set(0,-1,0)
  ray.far=2
  const [hit]=ray.intersectObjects(paving,false)
  assert(hit&&hit.point.y>bankHeight(x,z)+.003,'铺地与草坡相交 '+[x,z])
  treads++
}
for(const [x0,z0] of [[79.682,89.91],[92.318,88.33]]){
  for(const dx of [-.46,-.22,0,.22,.46])
    walk(x0+dx,97,x0+dx,z0,0,-1,[.15,1.65,1.9,2.12])
  for(let dx=-1.099;dx<1.1;dx+=.026)for(let z=z0;z<95;z+=.021){
    const x=x0+dx
    if(pathDistance(x,z)<=1.494)continue
    assert(onFrontStone(x,z),'月门至横路缺少铺地 '+[x,z])
    tread(x,z)
  }
}
let crest=0
for(let i=0;i<=437;i++)for(let j=0;j<838;j++){
  const x=179.627+i*.01,z=38.825+j*.01
  if(!onFrontStone(x,z))continue
  crest=Math.max(crest,bankHeight(x,z))
  if(i%8===0&&j%4===0)tread(x,z)
}
assert(crest<.018,'东出口石坪须高于草坡最高点')

// Check the actual low solids in world coordinates. Soft blade tips over
// the soil and the street boundary itself do not need additional volumes.
const examined=new Set(),matrix=new T.Matrix4(),v=new T.Vector3()
const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
scene.traverse(o=>{
  if(!o.isMesh)return
  const g=o.geometry,p=g.attributes.position,qty=o.isInstancedMesh?o.count:1
  const size=g.index?.count??p.count
  triangles+=qty*size/3
  const index=i=>g.index?g.index.array[i]:i
  for(let i=0;i<size;i+=3){
    a.fromBufferAttribute(p,index(i))
    b.fromBufferAttribute(p,index(i+1))
    c.fromBufferAttribute(p,index(i+2))
    assert(b.sub(a).cross(c.sub(a)).lengthSq()>1e-20,'退化三角面 '+o.name)
  }
  if(o.material.name==='门庭草木'||paving.includes(o))return
  for(let j=0;j<qty;j++){
    if(o.isInstancedMesh){
      o.getMatrixAt(j,matrix)
      matrix.premultiply(o.matrixWorld)
    }else matrix.copy(o.matrixWorld)
    for(let i=0;i<p.count;i++){
      const {x,y,z}=v.fromBufferAttribute(p,i).applyMatrix4(matrix)
      if(y<.056||y>1.87||z>122.05||x>194.05||z< -60||x< -126)continue
      const key=x.toFixed(3)+','+z.toFixed(3)
      if(examined.has(key))continue
      examined.add(key)
      for(const r of [0,.13,.203,.235])for(let k=0;k<(r===0?1:12);k++){
        const u=x+r*Math.cos(k*Math.PI/6),w=z+r*Math.sin(k*Math.PI/6)
        if(u>=193.74||w>=121.74||u<= -125.74||w<= -59.74)continue
        if(!world.contact(u,w))assert.fail('硬质构件缺少碰撞 '+o.name+' '+[x,y,z,u,w])
        contacts++
      }
    }
  }
})
console.log({triangles,walks,rays,treads,crest,solids:examined.size,contacts})
