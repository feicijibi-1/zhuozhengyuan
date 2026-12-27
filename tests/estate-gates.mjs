import { strict as assert } from 'node:assert'
import * as T from 'three'
import { WalkWorld } from '../src/movement.js'
import { extraPaths } from '../src/estate.js'
import { estateGates } from '../src/estate-gates.js'
import { lanterns } from '../src/lanterns.js'
import { ageBuildings } from '../src/patina.js'
import { timberAge } from '../src/timber-age.js'

const scene=new T.Scene(), world=new WalkWorld()
const lamps=[0xff4b18,0xff8e35,0xff8e35].map(emissive=>new T.MeshStandardMaterial({emissive}))
const trees=estateGates(scene,world,lamps)
scene.updateMatrixWorld(true)
let models=0,triangles=0,pendants=0
const materials=new Set()
scene.traverse(o=>{
  if(!o.isMesh)return
  const g=o.geometry,n=g.getAttribute('normal'),p=g.getAttribute('position')
  models++
  materials.add(o.material)
  if(lamps.includes(o.material))pendants+=o.count
  triangles+=(g.index?.count??p.count)*(o.isInstancedMesh?o.count:1)/3
  for(const a of [p,n,g.getAttribute('uv')])assert(a.array.every(Number.isFinite),o.name)
  for(let i=0;i<n.count;i++)assert(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))>.98,o.name)
  if(o.isInstancedMesh)assert(o.instanceMatrix.array.every(Number.isFinite),o.name)
})
assert(pendants>10)
for(const t of trees){
  assert(['Pine','Grove'].includes(t.kind))
  assert(world.contact(t.x,t.z))
}
const routes=[
  [86,118.8,86,79],
  [20,84,20,117],
  [171,43,190,43],
  [-125.7,117,193.7,117],
  [190,-59.7,190,121.7],
  [76,91,86,88],
  [79.682,97,79.682,92],
  [92.318,97,92.318,92]
]
let rays=0,samples=0
for(const [x,z,X,Z] of routes){
  const length=Math.hypot(X-x,Z-z)
  const dx=(X-x)/length,dz=(Z-z)/length
  for(const offset of [-.45,0,.45]){
    for(const h of [.15,1.65,1.86,2.02]){
      const ray=new T.Raycaster(new T.Vector3(x+offset*dz,h,z-offset*dx),new T.Vector3(dx,0,dz),0,length)
      const hits=ray.intersectObjects(scene.children,true)
      assert(!hits.length,'几何遮挡 '+hits[0]?.object.name+' '+hits[0]?.point.toArray())
      rays++
    }
  }
  for(const reverse of [false,true]){
    const at={x:reverse?X:x,z:reverse?Z:z}
    const dest=reverse?[x,z]:[X,Z]
    assert(world.can(at.x,at.z))
    world.move(at,dest[0]-at.x,dest[1]-at.z)
    assert(Math.hypot(dest[0]-at.x,dest[1]-at.z)<.001,'路线中断 '+[x,z,X,Z])
  }
}
for(const path of extraPaths)for(let j=1;j<path.length;j++){
  const [x,z]=path[j-1],[u,v]=path[j],steps=Math.ceil(Math.hypot(u-x,v-z)/.1)
  for(let i=0;i<=steps;i++){
    const x1=x+(u-x)*i/steps,z1=z+(v-z)*i/steps
    assert(!world.contact(x1,z1),'既有步道与门楼或街具冲突 '+[x1,z1])
    samples++
  }
}
// Direct checks on the shutter leaf, desk, courtyard wall, shopfront and
// inner round-door jambs guard against a pass obtained by missing colliders.
for(const [x,z] of [[83.09,106.4],[88.98,99.1],[73.96,96],[27,122],[194,84],[80.77,94.65]]){
  assert(world.contact(x,z),'缺少碰撞 '+[x,z])
}
lanterns(scene,lamps)
ageBuildings(scene,[new T.Texture(),new T.Texture(),new T.Texture()])
timberAge(scene)
const checked=new Set()
scene.traverse(o=>{
  if(!o.material?.isMeshStandardMaterial||checked.has(o.material))return
  checked.add(o.material)
  const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}}
  o.material.onBeforeCompile(shader,{})
  if(shader.fragmentShader.includes('vLampWorld')){
    assert.equal(shader.fragmentShader.match(/varying vec3 vLampWorld;/g)?.length,1)
    assert.equal(shader.vertexShader.match(/varying vec3 vLampWorld;/g)?.length,1)
  }
})
console.log({trees:trees.length,models,materials:materials.size,triangles,pendants,samples,rays,walks:routes.length*2})
