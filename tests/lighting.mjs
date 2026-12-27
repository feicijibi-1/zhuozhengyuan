// Controlled browser exposures at walking height. Optional candidate volumes
// are served to a single test page, leaving public/light available to walkers.
import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import assert from 'node:assert/strict'
import {option,studyInputs} from './pinned.mjs'
import {suns} from '../src/sun.js'

const label=process.argv[2]||'lighting'
const width=Number(option('width')||1536)
const study=option('light')||'day'
const {versions,field,plugins,configure}=studyInputs(study,true)
const target=option('only')?.split(',')||['bridge','roof','carving','skyline','hall','tea','framed','autumn-window','passage','boat']
const list=[...views,['skyline',[-11.68,-2,-19,1,-.13]],['sluice',[-17,4,-31,14,.52]],
  ['tree-shadow',[-34,7,-34,14,-.61]],['near-eave',[5,19,0,18.16,-.47]],
  ['post-shade',[-11.68,-2,-13.1,-.69,-.68]],['curb',[-22.44,4,-22.17,3,-.76]],
  ['deck-damp',[-23.4,4,-17,4,-.714]],['flagstones',[-17,-2,-10,-2,-.26]],
  ['gate-puddle',[-43.84,-6,-34,-6,-.35]],['gallery-wet',[-34,7,-34,-23,-.254]],
  ['screen-shadow',[5,22,8,23,-.52]],['gallery',[-34,7,-34,-23,.012]]]
const shots=process.argv.includes('--all')?list:list.filter(([name])=>target.includes(name))
assert(shots.length)
assert(Object.keys(suns).includes(study)||['night','rain','storm'].includes(study))
const touch=process.argv.includes('--touch')
await session(label,async(page,files)=>{
  const report=[]
  assert(await page.isHidden('#hud'))
  for(const [name,v] of shots){
    const studyView=await page.evaluate(async v=>{
      const {walker,orientation,sky,renderer}=garden
      if(!walker.place(...orientation(v)))throw Error('Unwalkable viewpoint '+v)
      const canvas=document.createElement('canvas')
      canvas.width=384
      canvas.height=216
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      // Let adaptation settle when two shots are close together.
      for(let i=0;i<12;i++)await new Promise(requestAnimationFrame)
      const sample=inspectGarden.sample()
      ctx.drawImage(renderer.domElement,0,0,canvas.width,canvas.height)
      const p=ctx.getImageData(0,0,canvas.width,canvas.height).data
      function area(x,y,w,h){
        let sum=0,low=0,high=0,contrast=0,n=0
        const hist=new Uint32Array(256),cols=[0,0,0]
        for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
          const o=(i+canvas.width*j)*4
          const l=Math.round(.2126*p[o]+.7152*p[o+1]+.0722*p[o+2])
          hist[l]++
          for(let c=0;c<3;c++)cols[c]+=p[o+c]
          sum+=l
          low+=l<=10
          high+=l>=247
          contrast+=l*l
          n++
        }
        const pct=q=>{
          let accum=0
          for(let j=0;j<256;j++)if((accum+=hist[j])>=q*n)return j
        }
        return {mean:sum/n,std:Math.sqrt(contrast/n-(sum/n)**2),low:low/n,high:high/n,
          rgb:cols.map(c=>+(c/n).toFixed(2)),range:[.05,.25,.5,.75,.95].map(pct)}
      }
      return {sample,phase:sky.uniforms.time.value,light:sky.source,global:area(0,0,384,216),
        centre:area(153,77,78,62),base:area(30,164,324,50),above:area(40,2,304,48)}
    },v)
    assert.equal(studyView.phase,12.468)
    assert.equal(studyView.light,study==='night'||study==='storm'?'moon':study==='rain'?'day':study)
    assert(studyView.global.high<.16&&studyView.global.low<(studyView.light==='moon'?.95:.26))
    report.push({name,...studyView})
    await page.screenshot({path:files+'/'+name+'.jpg',quality:97})
    const {centre,global}=studyView
    console.log(name,global.range.join(','),'centre',centre.range.join(','),centre.rgb.join(','))
  }
  return {study,field,versions,report}
},{width,height:Math.round(width*9/16),touch,configure,params:{light:study},plugins})
