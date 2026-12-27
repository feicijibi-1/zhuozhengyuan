// Accumulate centred or balanced tetrahedral studies in energy space.
// Run with an output label followed by the two, four or eight input labels.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {patches} from '../src/light-layout.js'
import {suns} from '../src/sun.js'
const [dest,...names]=process.argv.slice(2)
assert([dest,...names].every(s=>/^[a-zA-Z0-9_-]+$/.test(s)))
assert(new Set([dest,...names]).size===names.length+1)
const folder=label=>'screens/'+label+'/'
const root=folder(dest)
mkdirSync(root,{recursive:true})
const studies=names.map(name=>JSON.parse(readFileSync(folder(name)+'bake.json')))
const count=studies.length
assert([2,4,8].includes(count))
const {versions}=studies[0].params
const phases=studies.map(v=>v.params.phase)
assert.equal(new Set(phases).size,count)
if(count>=4)assert.deepEqual(phases,Array.from({length:count},(_,i)=>i+1))
for(const {params,finished} of studies){
  assert.equal(params.versions,versions)
  assert(finished)
}
const report={names,phases,versions,params:studies.map(s=>s.params),fields:{}}
const hash=b=>createHash('sha256').update(b).digest('hex')
const copy=(file,name)=>{
  const data=readFileSync(file)
  assert.equal(hash(data),name.digest,'Patch checksum mismatch at '+file)
  return data
}
for(const field of ['sky',...Object.keys(suns)]){
  const parts=report.fields[field]=[]
  let gain=0,samples=0
  for(const {id} of patches){
    const file=field+'-'+id+'.raw'
    const chunks=names.map((name,j)=>copy(folder(name)+file,studies[j].tiles[id][field]))
    const sqrtN=field==='sky'?0:256*180*24*3
    const size=chunks[0].length
    assert(chunks.every(a=>a.length===size))
    const data=Buffer.allocUnsafe(size)
    let diff=0,max=0,variance=0,mean=0,previous=0
    // Separate the two estimates to measure their residual before averaging.
    for(let i=0;i<size;i++){
      let a=0,b=0,sumSq=0
      for(let j=0;j<count;j++){
        const code=chunks[j][i]
        const v=i<sqrtN?code*code:code
        if(j<count/2)a+=v
        else b+=v
        sumSq+=v*v
      }
      a*=2/count
      b*=2/count
      const middle=.5*(a+b)
      const code=i<sqrtN?Math.sqrt(middle):middle
      data[i]=Math.round(code)
      if(i<sqrtN||field==='sky'&&i<512*360*48){
        const half=i<sqrtN?Math.sqrt(a):a
        const d=Math.abs(half-code)
        diff+=d*d;max=Math.max(max,d)
        variance+=Math.max(0,sumSq/count-middle*middle)
        mean+=middle;previous+=a
      }
    }
    const n=sqrtN||512*360*48
    const result={id,sourceCount:count,bytes:size,halfToCombinedRms:Math.sqrt(diff/n)/255,maxDelta:max/255,
      mean:mean/n,energyRatio:mean/previous,variance:variance/n,digest:hash(data)}
    parts.push(result)
    assert(Number.isFinite(result.halfToCombinedRms)&&result.energyRatio>.8&&result.energyRatio<1.2)
    writeFileSync(root+file,data)
    gain+=diff;samples+=n
  }
  console.log(field,'half to combined RMS',Math.sqrt(gain/samples)/255)
}
writeFileSync(root+'ensemble.json',JSON.stringify(report,null,2))
