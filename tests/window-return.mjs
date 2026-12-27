// Exercise the six sources in walking order at the north bridge. Read pixels
// outside the timed interval, so Canvas readback cannot inflate the frame data.
import {session} from './stability.mjs'
import {studyInputs} from './pinned.mjs'
import assert from 'node:assert/strict'

const {versions,plugins,configure}=studyInputs('day')
const touch=process.argv.includes('--touch')
await session(process.argv[2]||'window-return',async(page,files)=>{
  const report=await page.evaluate(async()=>{
    const {glass,renderer,sky,walker}=garden
    const next=()=>new Promise(ok=>requestAnimationFrame(()=>ok(performance.now())))
    if(!walker.place(10,-23.18,Math.PI,-.08))throw Error('Standing point lost')
    const records=[]
    const images=new Map()
    const warm=await next()
    while((await next())-warm<950){}
    for(let cycle=0;cycle<3;cycle++)for(const id of ['rain','storm','night','dawn','dusk','day']){
      let prev=await next()
      const start=prev
      const frames=[]
      let count=0,newPixelsAt=null,peakResident=0
      Object.assign(sky.mode,{sun:['dusk','dawn'].includes(id)?id:'day',
        night:['night','storm'].includes(id),rain:['storm','rain'].includes(id)})
      while(prev-start<1300||glass.current!==id||glass.resident>1||sky.uniforms.clearSun.value<1){
        const now=await next()
        if(now-start>10000)throw Error('Stalled switching to '+id)
        frames.push(+(now-prev).toFixed(3))
        prev=now
        if(newPixelsAt===null&&glass.resident===2)newPixelsAt=Math.round(now-start)
        peakResident=Math.max(peakResident,glass.resident)
        if(peakResident>2)throw Error('Too many active probes')
        count++
      }
      const image=glass.source.value.image
      images.set(id,image)
      const ms=Math.max(...frames)
      records.push({cycle,id,count,ms,peakResident,newPixelsAt,samples:frames.slice(0,12),
        textures:renderer.info.memory.textures,eye:garden.camera.position.y-walker.pos.y})
    }
    const stats=await new Promise(resolve=>requestAnimationFrame(()=>resolve(inspectGarden.sample())))
    const comparisons=[]
    for(const [id,image] of images){
      const reference=new Image()
      reference.src='/light/garden'+(id==='day'?'':'-'+id)+'.webp'
      await reference.decode()
      const canvas=document.createElement('canvas')
      const width=canvas.width=image.width,height=canvas.height=image.height
      const c=canvas.getContext('2d',{willReadFrequently:true})
      const pixels=source=>{
        c.drawImage(source,0,0)
        return c.getImageData(0,0,width,height).data
      }
      const a=pixels(image),b=pixels(reference)
      let peak=0,mismatch=0
      for(let i=0;i<a.length;i++){
        const e=Math.abs(a[i]-b[i])
        mismatch+=Number(e>0)
        peak=Math.max(peak,e)
      }
      comparisons.push({id,width,height,bytes:a.length,mismatch,peak,type:image.constructor.name})
    }
    return {records,comparisons,stats}
  })
  const returns=report.records.filter(r=>r.id==='day').map(r=>r.ms)
  console.log('Daytime peak frames (ms)',returns,'All peak',Math.max(...report.records.map(r=>r.ms)))
  console.log('Images',report.comparisons.map(({id,type,mismatch})=>[id,type,mismatch]))
  assert.equal(report.comparisons.length,6)
  assert(report.comparisons.every(c=>c.mismatch===0))
  assert(report.records.every(r=>Math.abs(r.eye-1.65)<1e-6&&r.peakResident===2))
  assert.equal(new Set(report.records.slice(-6).map(r=>r.textures)).size,1)
  await page.screenshot({path:files+'/return.jpg',quality:94})
  return {versions,returns,...report}
},{plugins,configure,touch,...(touch?{width:390,height:844}:{})})
