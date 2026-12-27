// Verify against the actual GLB schedules assembled by estate-check.
import assert from 'node:assert/strict'
import * as T from 'three'
import {windowReflections,ageBuildings} from '../src/patina.js'
import {timberAge} from '../src/timber-age.js'
import {firedClay} from '../src/fired-clay.js'
export function checkWear(scene,kit){
  const wet={value:1},night={value:0},mats=new Set()
  const before=[]
  scene.traverse(o=>{
    if(!o.isMesh)return
    before.push([o,o.geometry,o.count])
    const m=o.material
    if(!mats.has(m)){
      mats.add(m)
      m.onBeforeCompile=shader=>shader.uniforms.testLamp={value:1}
    }
  })
  windowReflections(scene,null,night,wet)
  const textures=[new T.Texture(),new T.Texture(),new T.Texture()]
  ageBuildings(scene,textures)
  const film=timberAge(scene)
  const clay=firedClay(scene,textures[1],wet)
  const groups=scene.children
  assert.equal(clay.counts.detailed,groups.length)
  assert.equal(film.counts.soffit,groups.length)
  const tests=new Map()
  let perimeters=0,bays=0,checks=0,parts=0,largest=0
  for(const house of groups){
    const {eaveGrid,estateId}=house.userData
    const {levels}=kit.parts.get(estateId).schedule
    const {grid,height}=eaveGrid
    assert.equal(grid.length,32)
    assert.equal(height,levels[1]?.base??100)
    for(const {base,points} of levels){
      const distance=(x,z)=>{
        let d=-Infinity
        for(let i=0;i<32;i+=4)d=Math.max(d,grid[i]*x+grid[i+1]*z-grid[i+(base>=height?3:2)])
        return d
      }
      perimeters++
      assert(distance(0,0)<-.8)
      for(let i=0;i<points.length;i++){
        const [x,z]=points[i],[u,v]=points[(i+1)%points.length]
        const width=Math.hypot(u-x,v-z),a=(z-v)/width,b=(u-x)/width
        bays++
        for(let j=0;j<=40;j++){
          const dx=x+(u-x)*j/40,dz=z+(v-z)*j/40
          const error=Math.abs(distance(dx,dz))
          largest=Math.max(largest,error)
          assert(error<2e-6)
          assert(Math.abs(distance(dx+a*.2,dz+b*.2)-.2)<2e-6)
          if(j===20)assert(distance(dx-a*.47,dz-b*.47)<=-.46)
          checks++
        }
      }
    }
    for(const mesh of house.children){
      const mat=mesh.material
      if(!mat.isMeshStandardMaterial||mat.map?.isCanvasTexture||mat.transparent||mat.emissive.getHex())continue
      const {vertexShader,fragmentShader}=T.ShaderLib.standard
      const shader={uniforms:{},vertexShader,fragmentShader}
      mat.onBeforeCompile(shader)
      const {uniforms:u,fragmentShader:fs}=shader
      assert.equal(u.testLamp?.value,1)
      assert.equal(u.archRain,wet)
      assert.equal(u.columnGrid.value,grid)
      assert.equal(u.gridHeight.value,height)
      assert.equal(fs.split('uniform vec4 columnGrid').length,2)
      assert(fs.includes('dot(sidePlane.xy,bay.xz)'))
      if(mesh.userData.detailedRoof){
        assert(fs.includes('vec4 film=textureGrad'))
        assert(fs.includes('float petals=cap*'))
        assert.equal(u.kilnWet,wet)
      }else assert(!u.kilnWet)
      if(tests.has(mat))assert.equal(tests.get(mat),estateId)
      tests.set(mat,estateId)
      parts++
    }
  }
  for(const [mesh,g,count] of before){
    assert.equal(mesh.geometry,g)
    assert.equal(mesh.count,count)
  }
  console.log('Facade coverage',{perimeters,bays,checks,largest,parts,clay:clay.counts,film:film.counts})
}
