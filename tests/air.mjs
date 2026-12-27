import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import assert from 'node:assert/strict'

const tests=[
  ['start','bridge',0],['gate','passage',0],['inside','hall',0],
  ['tower','tower',0],['beams',[-34,7,-34,-23,.012],0],
  ['lit',[-34,-5,-28,-3,.07],1],['evening','bridge',1],
  ['rain','bridge',2],['storm','hall',3],['woods','framed',0],
  ['glare',[-17,4,-31,14,.52],0]
]
const label=process.argv[2]||'scattering'
await session(label,async(page,files)=>{
  const report=[]
  for(const [name,key,type] of tests){
    const view=typeof key==='string'?views.find(v=>v[0]===key)[1]:key
    const placed=await page.evaluate(({view,type})=>{
      const {walker,sky,orientation}=garden
      sky.mode.night=!!(type&1)
      sky.mode.rain=!!(type&2)
      return walker.place(...orientation(view))
    },{view,type})
    assert(placed,name)
    await page.waitForFunction(()=>{
      const {mode,water}=garden.sky
      const u=water.material.uniforms
      return u.night.value===Number(mode.night)&&u.rain.value===Number(mode.rain)
    })
    await page.waitForTimeout(630)
    const levels=[]
    for(const level of [0,1,1.8]){
      const metrics=await page.evaluate(async level=>{
        garden.air.value=level
        const frames=[]
        for(let i=0;i<10;i++)frames.push(await new Promise(r=>requestAnimationFrame(r)))
        return {...inspectGarden.sample(),fps:9000/(frames[9]-frames[0])}
      },level)
      levels.push({level,...metrics})
      await page.screenshot({path:files+'/'+name+'-'+level+'.jpg',quality:93})
    }
    report.push({name,levels})
    console.log(name,levels.map(m=>[+m.mean.toFixed(1),+m.sigma.toFixed(1)]))
  }
  return {report}
},{width:1280,height:800})
