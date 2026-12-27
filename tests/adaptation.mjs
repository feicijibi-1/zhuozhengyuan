// A measured walk into shade, up to the underside of the roof and out to
// open sky. Only the meter is instrumented. Navigation, render times, the
// actual one-pixel exposure history and the image come from the live scene.
import {session} from './stability.mjs'
import {option,studyInputs} from './pinned.mjs'
import assert from 'node:assert/strict'

const label=process.argv[2]||'eye-response'
const study=option('light')||'day'
const touch=process.argv.includes('--touch')
const repeats=Number(option('repeat')||1)
assert(Number.isInteger(repeats)&&repeats>0&&repeats<=6)
const {versions,field,plugins,configure}=studyInputs(study)
plugins.push({
  name:'read-luminance',
  transform(code,id){
    if(id.endsWith('/src/main.js')){
      assert(code.includes('draw(scene,dt)'))
      // Sample before the browser consumes and clears the drawing buffer.
      return code.replace('draw(scene,dt)','draw(scene,dt)\n  window.afterEyeFrame?.()')
    }
    if(!id.endsWith('/src/contact.js'))return
    const inStops=code.includes('exp2(texture2D(exposure')
    const inserted=`
    window.readExposure=()=>{
      const pixel=hdr?new Uint16Array(4):new Uint8Array(4)
      renderer.readRenderTargetPixels(last,0,0,1,1,pixel)
      const sample=hdr?T.DataUtils.fromHalfFloat(pixel[0]):pixel[0]/255
      return ${inStops?'sample*3':'Math.log2(1+sample*2)'}
    }
    draw.air=airStrength`
    assert(code.includes('draw.air=airStrength'))
    return code.replace('draw.air=airStrength',inserted)
  }
})
await session(label,async(page,files)=>{
  const reports=[]
  for(let lap=0;lap<repeats;lap++){
    await page.evaluate(()=>{
      const {walker,world,camera}=garden
      if(!walker.place(-17,-2,-Math.PI/2,.055))throw Error('No bridge')
      const old=walker.update.bind(walker)
      const readings=[]
      const record=window.responseWalk={readings,complete:false,errors:[],eye:0,frames:0}
      const smooth=(x,a,b)=>{
        const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
        return t*t*(3-2*t)
      }
      let time=0,last=-1
      walker.update=dt=>{
        if(record.complete)return old(dt)
        time+=dt
        const enter=smooth(time,1.5,7.5)
        const tilt=smooth(time,8.5,10.8)
        const turn=smooth(time,14.5,17.65)
        const horizon=smooth(time,18,20.4)
        const leave=smooth(time,21.5,27.5)
        const tiltSky=smooth(time,27.75,29.1)-smooth(time,31.5,33.6)
        const dest=-17+5.32*(enter-leave)
        const delta=dest-walker.pos.x
        walker.yaw=-Math.PI/2+Math.PI*turn
        walker.pitch=.055+1.07*tilt-.72*turn-.53*horizon+.8*tiltSky
        walker.stick.y=Math.abs(delta)<1e-5||dt===0?0:Math.min(1,Math.abs(delta)/(dt*2.55))
        old(dt)
        record.frames++
        const {x,y,z}=walker.pos
        record.eye=Math.max(record.eye,Math.abs(camera.position.y-y-1.65))
        if(!world.can(x,z)||Math.abs(x-dest)>.018||Math.abs(z+2)>.01)record.errors.push([time,x,z,dest])
        if(time-last>.123){
          last=time
          const seconds=time
          window.afterEyeFrame=()=>{
            window.afterEyeFrame=null
            const ev=window.readExposure()
            const {mean,sigma,white,black}=inspectGarden.sample()
            readings.push({seconds,x,ev,mean,sigma,white,black})
          }
        }
        if(time>=35.5){
          record.complete=true
          walker.clear()
          walker.update=old
        }
      }
    })
    for(const [name,seconds] of [['approach',3.8],['under',7.95],['ceiling',13.9],['back',19.8],['out',28],['sky',30.8],['settled',35]]){
      await page.waitForFunction(t=>responseWalk.readings.at(-1)?.seconds>t,seconds)
      if(lap===0)await page.screenshot({path:files+'/'+name+'.jpg',quality:94})
    }
    await page.waitForFunction(()=>responseWalk.complete)
    const record=await page.evaluate(()=>window.responseWalk)
    const {eye,frames,readings,errors}=record
    assert.deepEqual(errors.slice(0,5),[])
    assert(eye<1e-6)
    assert(readings.every(row=>Number.isFinite(row.ev+row.mean+row.sigma)))
    const maxEV=Math.max(...readings.map(r=>r.ev))
    const maxJump=Math.max(...readings.slice(1).map((r,i)=>Math.abs(r.ev-readings[i].ev)))
    const select=(a,b)=>readings.filter(r=>r.seconds>a&&r.seconds<b)
    const ceiling=select(12.5,14.5)
    const stable=Math.max(...ceiling.map(r=>r.ev))-Math.min(...ceiling.map(r=>r.ev))
    const brightest=Math.max(...readings.map(r=>r.white))
    assert(maxEV<4&&maxJump<1.35&&stable<.36)
    reports.push({...record,maxEV,maxJump,brightest,stable})
    console.log(JSON.stringify({lap,eye,frames,maxEV,maxJump,stable,brightest,ceiling:ceiling.at(-1)}))
  }
  return {versions,field,reports}
},{width:touch?844:1336,height:touch?390:752,touch,plugins,configure,params:{light:study}})
