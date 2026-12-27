import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import assert from 'node:assert/strict'

const names=['bridge','passage','hall','tower','boat','flower','pool','ripples','autumn-window','framed']
const shots=names.map(n=>views.find(([id])=>id===n)).concat([
  ['eaves',[-34,-5,-28,-3,.07]],['beam',[-12,-2,-18,-4,.23]],['gallery',[-34,7,-34,-23,0]]])
const mobile=process.argv.includes('--touch')
const label=process.argv[2]||'precipitation'
await session(label,async(page,files)=>{
  const checks=await page.evaluate(async()=>{
    const {scene}=garden
    const {roofAt}=await import('/src/shelter.js')
    const cloud=scene.getObjectByName('烟雨 · 檐滴')
    const stations=[[5,22],[-21,-25],[-16,23],[-10,-2],[-25,13],[-54,17],[2.32,-9.4],[13.85,-9.4],[-34,-5]]
    const heights=stations.map(([x,z])=>roofAt(x,z))
    const gaps=[[5,14],[-20,4],[-43.84,-6],[-17,-2],[9,-9.4]].map(([x,z])=>roofAt(x,z))
    const q=cloud.geometry.attributes.site
    let invalid=0
    for(let i=0;i<q.count;i++)if(q.getY(i)>0&&(q.getY(i)<=q.getW(i)||roofAt(q.getX(i),q.getZ(i))))invalid++
    return {heights,gaps,drips:cloud.userData.drips,invalid}
  })
  console.log('Eaves and test sky points',checks)
  assert(checks.heights.every(y=>y>2.8)&&checks.gaps.every(y=>!y))
  assert(checks.drips>240&&checks.invalid===0)
  for(const night of [false,true]){
    await page.evaluate(night=>Object.assign(garden.sky.mode,{rain:true,night}),night)
    await page.waitForFunction(()=>garden.sky.water.material.uniforms.rain.value>.999&&Math.abs(garden.sky.water.material.uniforms.night.value-Number(garden.sky.mode.night))<.001)
    for(const [name,p] of shots){
      const ok=await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),p)
      assert(ok,'View '+name)
      await page.waitForTimeout(570)
      await page.screenshot({path:files+'/'+(night?'night':'rain')+'-'+name+'.jpg',quality:93})
    }
  }
  await page.evaluate(()=>Object.assign(garden.sky.mode,{rain:false,night:false}))
  await page.waitForFunction(()=>!garden.scene.getObjectByName('烟雨 · 檐滴').visible)
  await page.screenshot({path:files+'/clear.jpg',quality:93})
  console.log('Rain, night rain and clearing verified from',shots.length,'viewpoints')
  return {checks,shots}
},mobile?{width:390,height:844,touch:true}:{width:1360,height:816})
