// Check the reconstructed bed under the head, shoulders and bending tail.
// This is a sampling audit. No animation clock or wall time is modified.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {shoreWidth as W,shoreHeight as H,shoreRate,shoreX,shoreZ} from '../src/shore.js'
import {populate,trace} from '../src/koi.js'
import assert from 'node:assert/strict'
const field=gunzipSync(readFileSync(process.argv[2]||'public/light/pond.volume'))
assert.equal(field.length,4*W*H)
const seconds=+(process.argv[3]||7200)
assert(seconds>0&&Number.isFinite(seconds))
const school=populate(),p={}
const value=(i,j)=>field[4*(i+j*W)+1]/255
const at=(x,z)=>{
  x=(x-shoreX)*shoreRate-.5
  z=(z-shoreZ)*shoreRate-.5
  const i=Math.floor(x),j=Math.floor(z),a=x-i,b=z-j
  const m=(1-b)*((1-a)*value(i,j)+a*value(i+1,j))+b*((1-a)*value(i,j+1)+a*value(i+1,j+1))
  return 1.68*(1-m)
}
let min=Infinity,closest,hits=0,probes=0
const stations=[[-.252,.044],[-.147,.062],[0,.098],[.101,.096],[.217,.051]]
for(let step=0;step<seconds*10;step++){
  const t=step*.1
  for(let id=0;id<school.length;id++){
    const f=school[id]
    trace(f,t,p)
    const {dx,dz,x,z,beat,bend,strength}=p
    let k=0
    for(const [along,r] of stations){
      const d=Math.max(0,.133-along)
      const side=d*d*(.38*strength*Math.sin(beat-11.2*d)+.89*bend)
      const cx=x+(dx*along-dz*side)*f.scale,cz=z+(dz*along+dx*side)*f.scale
      const bottom=p.depth+f.scale*(r+Math.abs(along*p.tilt))
      for(const offset of [-r*.62,0,r*.62]){
        const ox=cx-dz*offset*f.scale,oz=cz+dx*offset*f.scale
        const depth=at(ox,oz)
        const gap=depth-bottom
        probes++
        if(gap<min){
          min=gap
          closest={t,id,k,x:ox,z:oz,depth,bottom}
        }
        if(gap<0)hits++
      }
      k++
    }
  }
}
console.log('Koi / bed',JSON.stringify({seconds,probes,hits,min,closest}))
assert.equal(hits,0)
assert(min>.011)
