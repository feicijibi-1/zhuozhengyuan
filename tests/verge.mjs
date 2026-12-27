import * as T from 'three'
import {groundcover,vergeHeights} from '../src/groundcover.js'
import {bounds,onDeck,inPond,onTerrace,pathDistance} from '../src/plan.js'
import {onFrontStone} from '../src/estate-forecourt.js'
import {bankHeight} from '../src/relief.js'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'

// Called after constructing the real tree census, walks and lawns.
export function auditVerge(scene){
  const drawing=new Proxy({getImageData:()=>({data:new Uint8ClampedArray()}),
    createRadialGradient:()=>({addColorStop(){}}),
    createLinearGradient:()=>({addColorStop(){}})}, {get:(o,key)=>o[key]??(()=>{})})
  globalThis.Path2D=class {constructor(){return drawing}}
  globalThis.document={createElement:()=>({getContext:()=>drawing})}
  const {tex,base}=vergeHeights()
  const {width:w,height:h,data}=tex.image
  function sample(x,z){
    const u=(x-base.x)*base.z,v=(z-base.y)*base.z
    const i=Math.floor(u),j=Math.floor(v)
    if(i<0||j<0||i>=w-1||j>=h-1)return 0
    const sx=u-i,sz=v-j,k=i+w*j,t=1-sx-sz
    return Math.abs(t)*data[t<0?k+w+1:k]+data[k+1]*(t<0?1-sz:sx)+data[k+w]*(t<0?1-sx:sz)
  }
  let items
  groundcover(scene,p=>items=p)
  delete globalThis.document
  delete globalThis.Path2D
  const groups=[0,1,2].map(v=>scene.getObjectByName('林下 · herb'+v))
  const roots=groups.map(({geometry})=>{
    const p=geometry.getAttribute('position'),rows=[]
    for(let i=0;i<p.count;i++)if(p.getY(i)<0)rows.push(new T.Vector3().fromBufferAttribute(p,i))
    return rows
  })
  const shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader}
  groups[0].material.onBeforeCompile(shader)
  assert(shader.vertexShader.includes('vec3 plant =')&&shader.vertexShader.includes('texelFetch(vergeHeight'))
  assert.deepEqual(data,shader.uniforms.vergeHeight.value.image.data)
  let pixels=0,bad=0,outside=0,slope=0,mismatch=0,maxHover=0,minDistance=100,floating=0,correctedHover=0,correctedFloating=0,interior=0
  const [l,t,r,b]=bounds,examples=[],p=new T.Vector3()
  for(const herb of items){
    const {x,z,variant,matrix}=herb
    if(x<l||x>r||z<t||z>b)outside++
    else interior++
    const baseHeight=bankHeight(x,z)
    if(baseHeight>0)slope++
    const centre=pathDistance(x,z)
    for(const v of roots[variant]){
      p.copy(v).applyMatrix4(matrix)
      const terrain=bankHeight(p.x,p.z)
      const corrected=p.y-baseHeight+sample(p.x,p.z)
      maxHover=Math.max(maxHover,p.y-terrain)
      if(p.y-terrain>.0001)floating++
      correctedHover=Math.max(correctedHover,corrected-terrain)
      if(corrected-terrain>.0001)correctedFloating++
      mismatch=Math.max(mismatch,Math.abs(corrected-terrain-v.y*matrix.elements[5]))
      pixels++
      if(centre>1.95)continue
      const d=pathDistance(p.x,p.z)
      if(d<minDistance)minDistance=d
      if(d<1.5||onFrontStone(p.x,p.z)||onDeck(p.x,p.z)||inPond(p.x,p.z)||onTerrace(p.x,p.z)){
        if(examples.length<4)examples.push([x,z,p.x,p.z,d])
        bad++
      }
    }
    assert(!inPond(x,z)&&!onFrontStone(x,z)&&!onDeck(x,z)&&!onTerrace(x,z))
  }
  const results={patches:items.length,interior,outside,slope,pixels,uncorrected:{maxHover,floating},maxHover:correctedHover,floating:correctedFloating,mismatch,minDistance,bad,examples}
  console.log('Ground cover',results)
  writeFileSync('screens/verge.json',JSON.stringify(results,null,2))
  assert(outside>1000&&slope>400&&interior>1000)
  assert(mismatch<1e-6)
  assert.equal(correctedFloating,0)
  assert.equal(bad,0)
}
