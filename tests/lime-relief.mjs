// Physical and mask bounds for the lime and brick relief, in linear bytes.
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeLimeField} from '../src/lime-field.js'
import {mineralFinish,prepareLime} from '../src/lime.js'

const marble=new T.MeshStandardMaterial({map:new T.Texture()})
const brick=marble.clone()
const materials=mineralFinish(marble,brick)
const wet={value:.57}
materials.wet=wet
assert.equal(await prepareLime(),false)
function input(m,key){
  const p={...T.ShaderLib.standard,uniforms:{}}
  m.onBeforeCompile(p)
  assert.equal(p.uniforms.masonryWater,wet)
  assert.equal(p.uniforms.masonryAge,materials.amount)
  assert(p.fragmentShader.includes(key))
  assert(!/\b(?:patch|NaN|undefined)\b/.test(p.fragmentShader))
  return p.uniforms.limeField.value
}
const stone=input(brick,'float chalk=')
assert.equal(stone,input(marble,'float crest='))
assert(stone.generateMipmaps&&stone.wrapS===T.RepeatWrapping&&stone.wrapT===T.RepeatWrapping)
const {width:w,height:h,data}=stone.image
assert(w===1024&&h===512&&data.length===4*w*h)
assert.deepEqual(data,makeLimeField())
const dataAt=(x,y,k)=>data[((y&(h-1))*w+(x&(w-1)))*4+k]
const stats={}
for(const [i,key] of ['trowel','fissure','drop','repair'].entries()){
  let n=0,bright=0,power=0,sum=0,head=0,tail=0,dx=0,dy=0,seam=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=dataAt(x,y,i)
    n++;bright+=p>8;power+=p*p;sum+=p
    if(y<64)head+=p
    if(y>=256)tail+=p
    const delta=Math.abs(dataAt(x+1,y,i)-p)
    dx+=delta
    dy+=Math.abs(dataAt(x,y+1,i)-p)
    if(x===w-1)seam+=delta
  }
  const mean=sum/n,sigma=Math.sqrt(power/n-mean*mean)
  stats[key]={mean,sigma,active:bright/n,gradient:dx/n,acrossSeam:seam/h,head:head/sum,tail:tail/sum}
  assert(seam/h<3*dx/n+.09&&sigma>5&&sigma<74)
  if(i===2)assert(head/sum>.57&&tail/sum===0&&dy<dx)
  if(i===1)assert(bright/n<.025)
  if(i===0)assert(mean>120&&mean<146)
}
console.table(stats)
