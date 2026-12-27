// Inspect the paving coverage written by the real material, ahead of the
// reflective film pass. A sunny sky should not instantly dry the bridge.
import assert from 'node:assert/strict'
import {session} from './stability.mjs'
const label=process.argv[2]||'drying'
const night=process.argv.includes('--night')
const compact=process.argv.includes('--touch')
const plugins=[{
  name:'observe-rain-film',
  transform(code,id){
    if(!id.endsWith('/src/contact.js'))return
    const instrument=`
    window.wetArea=()=>{
      const w=Math.floor(target.width*.24),h=Math.floor(target.height*.255)
      const x=Math.floor(target.width*.5-w/2),y=Math.floor(target.height*.093)
      const data=hdr?new Uint16Array(w*h*4):new Uint8Array(w*h*4)
      renderer.readRenderTargetPixels(target,x,y,w,h,data)
      let covered=0,dark=0,peak=0,volume=0
      for(let i=3;i<data.length;i+=4){
        const film=1-(hdr?T.DataUtils.fromHalfFloat(data[i]):data[i]/255)
        volume+=film
        covered+=film>.025
        dark+=film>.57
        peak=Math.max(peak,film)
      }
      return {area:covered/(w*h),pool:dark/(w*h),peak,mean:volume/(w*h)}
    }
    draw.air=airStrength`
    return code.replace('draw.air=airStrength',instrument)
  }
}]
await session(label,async(page,files)=>{
  const report=[]
  const show=()=>page.keyboard.press('v')
  const select=async n=>{
    await show()
    await page.click('#weather')
    await page.locator('#modes button').nth(n).click()
    await show()
  }
  const bridge=[-23.4,4,-17,4,-.714],sheltered=[-11.68,-2,-11.02,-1.37,-1.21]
  const place=async view=>assert(await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),view))
  async function snapshot(name){
    const point=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const {scene,sky}=garden
      const cloud=scene.getObjectByName('烟雨 · 檐滴')
      const rain=sky.uniforms.rain.value,wet=sky.mode.groundWet,drip=sky.mode.eaveDrip
      const mode=cloud.material.uniforms
      if(mode.shower.value!==rain||mode.runoffLevel.value!==drip)throw Error('Unsynchronised eaves')
      resolve({time:performance.now(),rain,wet,drip,draining:cloud.visible,...wetArea(),stats:inspectGarden.sample()})
    })))
    await page.screenshot({path:files+'/'+name+'.jpg',quality:95})
    console.log(name,point.rain.toFixed(2),point.wet.toFixed(3),point.drip.toFixed(3),point.area.toFixed(3),point.mean.toFixed(3))
    report.push({name,...point})
    return point
  }
  await place(bridge)
  await page.waitForTimeout(700)
  const dry=await snapshot('dry')
  assert.equal(dry.wet,0)
  await select(night?3:2)
  await page.waitForFunction(()=>garden.sky.uniforms.rain.value===1)
  const soaked=await snapshot('soaked')
  assert.equal(soaked.drip,1)
  assert(soaked.mean>dry.mean+.12)
  await place(sheltered)
  await page.waitForTimeout(490)
  const porch=await snapshot('sheltered')
  assert(porch.mean<soaked.mean*.21)
  await place(bridge)
  await select(night?1:0)
  await page.waitForFunction(()=>garden.sky.uniforms.rain.value===0)
  const after=await snapshot('clearing')
  assert(after.wet>.88&&after.mean>dry.mean+.1)
  assert(after.draining&&after.drip>0)
  await page.waitForFunction(()=>!garden.scene.getObjectByName('烟雨 · 檐滴').visible)
  const runoff=await snapshot('after-eaves')
  assert(runoff.wet>.5&&runoff.drip===0)
  await page.waitForFunction(()=>garden.sky.mode.groundWet<.51,null,{timeout:60000})
  const partial=await snapshot('damp-joints')
  assert(partial.mean<runoff.mean&&partial.mean>=dry.mean)
  await page.waitForFunction(()=>garden.sky.mode.groundWet===0,null,{timeout:80000})
  const dust=await snapshot('dried')
  assert(Math.abs(dry.mean-dust.mean)<.012)
  assert(!dust.draining)
  const delay=(dust.time-after.time)/1000
  assert(delay>(night?77:38)&&delay<(night?125:70))
  console.log('Ground dried after',delay.toFixed(2),'sec')
  return {night,delay,report}
},{width:compact?844:1376,height:compact?390:774,touch:compact,plugins,params:{light:night?'night':'day'}})
