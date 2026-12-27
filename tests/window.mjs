import assert from 'node:assert/strict'
import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'

await session(process.argv[2]||'glazing',async(page,files)=>{
  assert(await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),views.find(v=>v[0]==='hall')[1]))
  const change=mode=>page.evaluate(mode=>Object.assign(garden.sky.mode,{sun:'day',rain:false,night:false},mode),mode)
  const state=()=>page.evaluate(()=>{
    const {sky,glass}=garden
    return {study:sky.source,window:glass.current,mix:glass.blend.value,atlases:glass.resident,
      morning:sky.uniforms.morning.value,evening:sky.uniforms.evening.value,night:sky.uniforms.night.value,
      textures:garden.renderer.info.memory.textures}
  })
  const wait=id=>page.waitForFunction(id=>{
    const {sky,glass}=garden
    return sky.source===(id==='night'?'moon':id)&&glass.current===id&&glass.resident===1&&
      sky.uniforms.clearSun.value===1&&sky.uniforms.night.value===Number(id==='night')
  },id,{timeout:10000})
  const records=[]
  for(const [id,path] of [['dawn','**/light/first-light.volume'],['dusk','**/light/garden-dusk.webp']]){
    let finish,arrived
    const gate=new Promise(resolve=>{finish=resolve})
    const queued=new Promise(resolve=>{arrived=resolve})
    await page.route(path,async route=>{arrived();await gate;await route.continue()},{times:1})
    const before=await state()
    await change({sun:id})
    await queued
    await page.waitForTimeout(1380)
    const during=await state()
    assert.equal(during.window,before.window)
    assert.equal(during.study,before.study)
    assert.equal(during.mix,0)
    assert.equal(during.morning,before.morning)
    assert.equal(during.evening,before.evening)
    finish()
    await wait(id)
    const after=await state()
    assert.equal(after.window,id)
    await page.screenshot({path:files+'/'+id+'.jpg',quality:94})
    records.push({id,before,during,after})
  }
  await change({night:true})
  await wait('night')
  await page.waitForTimeout(850)
  await page.screenshot({path:files+'/night.jpg',quality:95})
  const receivers=await page.evaluate(()=>{
    const {renderer,scene}=garden
    const entries=[]
    scene.traverse(o=>{
      if(!o.userData.furnishing)return
      const shader=renderer.properties.get(o.material).uniforms
      entries.push([o.material.name,!!shader?.uLampField,!!shader?.furnishFinish,o.count])
    })
    return entries
  })
  assert.deepEqual(new Set(receivers.map(p=>p[0])),new Set(['荷叶与花瓣','髹蜡红木','粉青釉']))
  assert(receivers.every(p=>p[1]&&p[2]&&p[3]===4))
  for(let i=0;i<2;i++)for(const id of ['dawn','dusk','day','night']){
    await change(id==='night'?{night:true}:{sun:id})
    await wait(id)
    records.push({id,after:await state()})
  }
  const tail=records.slice(-8).map(r=>r.after.textures)
  assert(Math.max(...tail)-Math.min(...tail)<3)
  console.log('Delayed responses, furniture and texture reuse OK',receivers,tail)
  return {records,receivers}
},{width:1440,height:900})
