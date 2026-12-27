import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import assert from 'node:assert/strict'
const touch=process.argv.includes('--touch')
const small=process.argv.includes('--short')
const all=process.argv.includes('--all')
const stops=views.filter(([name])=>all||(
  small?['bridge','hall','boat']:['bridge','hall','boat','framed','tower','passage','flower','pool','borrowed-view','autumn-window']
).includes(name))
if(!small)stops.push(['canal',[-17,4,-31,14,.52]],['porch',[-34,7,-34,-23,.012]])
const sequences=['day','night','rain','storm','dawn','dusk']
await session(process.argv[2]||'sun',async(page,files)=>{
  const report=[],requests=[],studies=[]
  page.on('response',r=>{if(r.url().endsWith('.volume'))requests.push(r.url().split('/').pop())})
  const toggle=()=>page.keyboard.press('v')
  async function select(id){
    await page.click('#weather')
    const button=page.locator('#modes button').nth(sequences.indexOf(id))
    await button.click()
    assert.equal(await button.getAttribute('aria-pressed'),'true')
    assert.equal(await page.locator('#modes button[aria-pressed=true]').count(),1)
  }
  async function wait(id){
    await page.waitForFunction(id=>{
      const {source,uniforms:u}=garden.sky
      return source===id&&garden.glass.current===id&&garden.glass.resident===1&&
        u.clearSun.value===1&&u.morning.value===Number(id==='dawn')&&u.evening.value===Number(id==='dusk')
        &&u.night.value===0&&u.rain.value===0
    },id,{timeout:15000})
  }
  await toggle()
  await page.click('#weather')
  await page.screenshot({path:files+'/menu.jpg',quality:91})
  await page.click('#weather')
  for(const id of ['dawn','dusk','day']){
    await select(id)
    await wait(id)
    await toggle()
    const study=await page.evaluate(()=>{
      const {sky,renderer,three}=garden
      const sun=sky.sun
      const incident=new three.Vector3().subVectors(sun.position,sun.target.position).normalize()
      return {light:incident.toArray(),shader:sky.water.material.uniforms.sunDirection.value.toArray(),
        field:sky.source,programs:renderer.info.programs.length,ready:renderer.shadowMap.needsUpdate===false}
    })
    assert(study.ready)
    assert(study.light.every((c,i)=>Math.abs(c-study.shader[i])<1e-5))
    assert(id==='dawn'?study.light[0]>.85:study.light[0]<-.48)
    studies.push(study)
    for(const [name,v] of stops){
      assert(await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),v),'invalid '+name)
      await page.waitForTimeout(535)
      const stats=await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok(inspectGarden.sample()))))
      report.push({name,id,...stats})
      await page.screenshot({path:files+'/'+id+'-'+name+'.jpg',quality:95})
    }
    console.log(id,report.filter(row=>row.id===id).map(row=>[row.name,Math.round(row.mean)].join('=')).join(' '))
    await toggle()
  }
  for(const id of ['dawn','night','dusk','storm','rain','day','dusk','dawn'])await select(id)
  await wait('dawn')
  assert.deepEqual(requests.sort(),['first-light.volume','last-light.volume'])
  return {studies,requests,report}
},touch?{width:844,height:390,touch:true}:{width:1536,height:864})
