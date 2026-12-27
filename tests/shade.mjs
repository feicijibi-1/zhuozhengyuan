import assert from 'node:assert/strict'
import {session} from './stability.mjs'
import {studyInputs,option} from './pinned.mjs'

// Freeze the actual branches, koi and ripples, then vary just the gust
// that reaches the shadow receivers. Compare with a zero-strength sweep.
const label=process.argv[2]||'sun-patches'
const study=option('light')||'day'
const {versions,field,plugins,configure}=studyInputs(study,true)
plugins.push({
  name:'isolate-branch-shadows',
  transform(code,id){
    if(!id.endsWith('/src/penumbra.js'))return
    assert(code.includes('Object.assign(shader.uniforms,breezeUniforms)'))
    const binding=`
    window.shadowWind??={gardenTime:{value:0},windStrength:{value:0}}
    Object.assign(shader.uniforms,window.shadowWind)`
    return code.replace('Object.assign(shader.uniforms,breezeUniforms)',binding)
  }
})
const shots=[
  ['trees',[-34,7,-34,14,-.61],[295,105,136,126]],
  ['posts',[-34,7,-34,14,-.61],[25,56,44,80]],
  ['stone',[-11.68,-2,-13.1,-.69,-.68],[350,230,110,110]],
  ['inside',[5,22,8,23,-.52],[106,138,190,138]],
  ['window',[5,19,0,18.16,-.47],[112,173,165,164]],
  ['leaves',[-34,11,-37.5,13,-.53],[224,106,185,172]]
]
await session(label,async(page,files)=>{
  const report=[]
  for(const [name,view,rect] of shots){
    const result=await page.evaluate(async({view,rect})=>{
      const {walker,orientation,renderer,sky}=garden
      if(!walker.place(...orientation(view)))throw Error('Invalid shadow site '+view)
      if(!window.shadowWind)throw Error('Wind control missing')
      const [x,y,w,h]=rect
      const sheet=document.createElement('canvas')
      sheet.width=640;sheet.height=360
      const ctx=sheet.getContext('2d',{willReadFrequently:true})
      const clock=window.shadowWind
      const shot=async()=>{
        await new Promise(requestAnimationFrame)
        ctx.drawImage(renderer.domElement,0,0,sheet.width,sheet.height)
        const data=ctx.getImageData(x,y,w,h).data
        const luma=new Uint8Array(w*h)
        for(let i=0;i<w*h;i++)luma[i]=Math.round(.2126*data[i*4]+.7152*data[i*4+1]+.0722*data[i*4+2])
        return luma
      }
      const sweep=async(gain,steps)=>{
        clock.windStrength.value=gain
        clock.gardenTime.value=0
        const first=await shot(),max=first.slice(),min=first.slice()
        let prev=first,jump=0,drift=0
        for(let i=1;i<=steps;i++){
          clock.gardenTime.value=i*.182
          const current=await shot()
          for(let j=0;j<first.length;j++){
            jump=Math.max(jump,Math.abs(prev[j]-current[j]))
            drift+=Math.abs(prev[j]-current[j])
            max[j]=Math.max(max[j],current[j])
            min[j]=Math.min(min[j],current[j])
          }
          prev=current
        }
        const range=max.map((hi,i)=>hi-min[i]).sort()
        const pct=q=>range[Math.floor(q*range.length)]
        return {jump,mean:drift/(steps*first.length),changed:range.filter(v=>v>3).length/range.length,
          peak:range.at(-1),p50:pct(.5),p95:pct(.95),p99:pct(.99)}
      }
      for(let i=0;i<40;i++)await new Promise(requestAnimationFrame)
      const still=await sweep(0,8)
      const moving=await sweep(.85,32)
      return {still,moving,phase:sky.uniforms.time.value,stats:inspectGarden.sample()}
    },{view,rect})
    await page.screenshot({path:files+'/'+name+'.jpg',quality:96})
    report.push({name,...result})
    console.log(name,JSON.stringify({still:result.still,moving:result.moving}))
    assert.equal(result.phase,12.468)
  }
  if(study==='day'){
    assert(report[0].moving.changed>.07)
    assert(report[1].moving.changed<.02)
    assert(report[3].moving.changed<.03)
    assert(report[0].still.changed<.01)
  }
  return {report,versions,field}
},{width:1408,height:792,plugins,configure,params:{light:study}})
