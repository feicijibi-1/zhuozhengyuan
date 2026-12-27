// The offline survey samples everything at 25/50 cm. Retain the denser
// grid around the central water and use conservative box averages elsewhere.
// Projected areas, irradiance with square-root encoding and signed moments
// have distinct zero points, so their rounding is handled independently.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {patches,spans,outerCount,probeCount,axisSamples,toGrid} from '../src/light-layout.js'
import {suns} from '../src/sun.js'
import assert from 'node:assert/strict'
import {option} from '../tests/pinned.mjs'

const label=process.argv[2]
assert(/^[\w-]+$/.test(label))
const dir='screens/'+label+'/'
const quality=Number(option('quality')||1)
assert([0,1,2].includes(quality))
const report={spans,quality,sky:[],fields:{}},start=performance.now()
const input=(name,k)=>readFileSync(dir+name+'-'+k+'.raw')
const smooth=x=>x*x*(3-2*x)
function axis(dim,scale){
  const start=dim===0?[-136,-30,76]:dim===1?[-70,-14,42]:[-.75]
  const lengths=[128,90,12],size=lengths[dim]
  return axisSamples(dim,scale).map(([x,len])=>{
    const valid=[]
    for(const [i,min] of start.entries()){
      const boundary=Math.min(x-min,min+size-x)
      if(boundary<=0)continue
      const step=4/scale,idx=(x-min)*step-len*.5
      assert(Number.isInteger(idx)&&idx>=0&&idx+len<=size*step)
      valid.push({i,idx,len,w:smooth(Math.min(1,Math.max(0,(boundary-4)/15)))})
    }
    const sum=valid.reduce((s,a)=>s+a.w,0)
    assert(valid.length&&valid.length<3)
    for(const r of valid)r.w=sum===0?1:r.w/sum
    return valid
  })
}
function combine(data,blocks,scale,channels,targets){
  const [x,z,y]=[0,1,2].map(d=>axis(d,scale))
  const pitch=512/scale,layer=pitch*360/scale
  const grid=new Array(x.length*z.length)
  let p=0
  for(const row of z)for(const col of x){
    const entries=[]
    for(const a of row)for(const b of col){
      const w=a.w*b.w/(a.len*b.len)
      if(!w)continue
      const source=data[a.i*3+b.i]
      for(let i=0;i<a.len;i++)for(let j=0;j<b.len;j++)
        entries.push({w,source,offset:((a.idx+i)*pitch+b.idx+j)*channels})
    }
    grid[p++]=entries
  }
  const sum=new Float64Array(channels)
  for(let block=0;block<blocks.length;block++){
    let pos=targets[block].offset
    const {dest,quant,zero}=targets[block]
    const base=blocks[block]
    let square=0,peak=0
    for(const [s] of y){
      const src=base+s.idx*layer*channels
      for(const entries of grid){
        sum.fill(0)
        for(let i=0;i<entries.length;i++){
          const {w,source,offset}=entries[i]
          for(let c=0;c<channels;c++){
            const k=src+offset+c
            sum[c]+=w*(s.len===1?source[k]:.5*(source[k]+source[k+layer*channels]))
          }
        }
        for(let c=0;c<channels;c++){
          let v=sum[c]
          const q=!quality?1:(quality===2?quant*2:quant)
          const code=Math.min(255,Math.max(0,zero+q*Math.round((v-zero)/q)))
          const error=Math.abs(v-code)
          square+=error*error
          peak=Math.max(peak,error)
          dest[pos++]=code
        }
      }
    }
    assert.equal(pos-targets[block].offset,x.length*z.length*y.length*channels)
    targets[block].info.push({rmsBytes:+Math.sqrt(square/(pos-targets[block].offset)).toFixed(4),peakBytes:+peak.toFixed(4)})
  }
}
function save(name,data,stats){
  const archive=gzipSync(data,{level:8})
  writeFileSync(dir+name+'.volume',archive)
  stats.push({compressed:archive.length,raw:data.length})
  console.log(name,archive.length,'bytes',Math.round((performance.now()-start)/1000),'s')
}
const hours=Object.keys(suns).filter(id=>patches.every(p=>existsSync(dir+id+'-'+p.id+'.raw')))
assert(hours.length)
{
  const data=patches.map(p=>input('sky',p.id))
  const dest=Buffer.alloc(outerCount+2*probeCount)
  const source=512*360*48,half=source/8
  assert(data.every(bytes=>bytes.length===source+2*half))
  const component=(offset,quant,zero)=>({dest,offset,quant,zero,info:report.sky})
  combine(data,[0],1,1,[component(0,3,0)])
  combine(data,[source,source+half],2,1,[component(outerCount,3,128),component(outerCount+probeCount,3,128)])
  const sample=(x,z,h=1.6)=>dest[Math.floor(toGrid(x,0))+spans[0]*(Math.floor(toGrid(z,1))+spans[1]*Math.floor(toGrid(h,2)))]
  const covered=[[5,22],[-10,-2],[-54,17],[86,79],[86,108],[77,-22],[-77,-32],[34,66],[-99,26],[17,75],[19,56]]
  report.cover=covered.map(p=>[...p,sample(...p)])
  report.open=[[5,9],[136,20],[121,18],[98,-14],[-82,-7]].map(p=>[...p,sample(...p)])
  console.log('Cover/open',report.cover.map(s=>s[2]),report.open.map(s=>s[2]))
  assert(report.cover.every(s=>s[2]<135))
  assert(report.open.filter(s=>s[2]>145).length>=3)
  save('sky',dest,report.sky)
}
for(const id of hours){
  const data=patches.map(p=>input(id,p.id))
  const n=256*180*24*3
  assert(data.every(bytes=>bytes.length===2*n))
  const dest=Buffer.alloc(6*probeCount)
  const info=report.fields[id]=[]
  combine(data,[0,n],2,3,[{dest,offset:0,quant:2,zero:0,info},{dest,offset:3*probeCount,quant:2,zero:128,info}])
  // Group companion channels into luminance and two colour differences.
  // Decoding is lossless with modular byte arithmetic.
  for(let i=0;i<3*probeCount;i+=3){
    dest[i]-=dest[i+1]
    dest[i+2]-=dest[i+1]
  }
  save(suns[id].irradiance,dest,info)
}
writeFileSync(dir+'stitch.json',JSON.stringify(report,null,2))
