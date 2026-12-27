import {session} from './stability.mjs'
import assert from 'node:assert/strict'
const touch=process.argv.includes('--touch')
const name=process.argv[2]||'directions'
await session(name,async(page,files)=>{
  await page.keyboard.press('v')
  const hit=async(selector,index=0)=>{
    const el=page.locator(selector).nth(index)
    await (touch?el.tap():el.click())
  }
  const pose=()=>page.evaluate(()=>[garden.walker.pos.x,garden.walker.pos.z,garden.walker.yaw,garden.walker.pitch])
  async function capture(id){
    await page.waitForTimeout(350)
    // The default WebGL frame buffer is cleared after composition.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(inspectGarden.sample()))))
    await page.screenshot({path:files+'/'+id+'.jpg',quality:94})
  }
  const start=await pose()
  await hit('#map')
  assert.equal(await page.getAttribute('#directWay','aria-pressed'),'true')
  await hit('#walkWay')
  await hit('.map-site',5)
  await page.waitForSelector('#route')
  assert.deepEqual(await pose(),start)
  await capture('west')
  await hit('#map')
  await capture('plan')
  assert.equal(await page.locator('.map-site[aria-current]').textContent(),'卅六鸳鸯馆')
  await hit('#routeOnly')
  assert.equal(await page.locator('.map-site:visible').count(),0)
  await capture('route-only')
  await hit('#routeOnly')
  assert.equal(await page.locator('.map-site:visible').count(),9)
  await hit('#atlas .close')
  const previous=await page.evaluate(()=>garden.ui.route.distance)
  await page.keyboard.down('w')
  await page.waitForTimeout(680)
  await page.keyboard.up('w')
  const revised=await page.evaluate(()=>garden.ui.route.distance)
  assert(revised>previous+.25)
  await hit('#endWalk')
  assert.equal(await page.isHidden('#route'),true)
  await hit('#map')
  await hit('#home')
  assert.deepEqual(await pose(),start)
  const sites=await page.evaluate(()=>garden.sites.map(s=>s.name))
  const distances=[]
  for(const i of [0,1,2,4,5,6,7,8,3]){
    await hit('#map')
    await hit('.map-site',i)
    assert.deepEqual(await pose(),start)
    const state=await page.evaluate(()=>garden.ui.route)
    assert.equal(state.site?.name,sites[i])
    assert(state.path.length>1&&state.distance>1.16)
    distances[i]=state.distance
  }
  await capture('curve')
  if(touch){
    await page.setViewportSize({width:320,height:620})
    await capture('small')
    await hit('#map')
    await capture('small-plan')
    await hit('#routeOnly')
    await capture('small-trail')
    await hit('#atlas .close')
    await page.setViewportSize({width:844,height:390})
    await capture('wide')
    await page.setViewportSize({width:390,height:844})
  }
  const walk=await page.evaluate(async()=>{
    const {walker,ui,world,camera}=garden
    const {route}=ui
    const heading=route.angle
    walker.yaw=-heading+Math.PI
    walker.sync()
    const frame=()=>new Promise(requestAnimationFrame)
    await frame()
    await frame()
    const transform=document.querySelector('#route svg').style.transform
    const rotation=Number(transform.match(/rotate\(([0-9.+-]+)rad\)/)?.[1]||0)
    const started=performance.now()
    let deviation=0,steps=0
    walker.keys.add('KeyW')
    while(route.site&&performance.now()-started<14000){
      walker.yaw=-route.angle
      walker.sync()
      await frame()
      const {x,y,z}=walker.pos
      if(!world.can(x,z))throw Error('Unsafe position')
      deviation=Math.max(deviation,Math.abs(camera.position.y-y-1.65))
      steps++
    }
    walker.keys.delete('KeyW')
    return {rotation,steps,deviation,duration:performance.now()-started,position:walker.pos,
      toast:document.querySelector('#toast').textContent,remaining:route.distance}
  })
  await capture('arrival')
  console.log({walk,distances,revised,previous})
  assert(Math.abs(walk.rotation-Math.PI)<.001)
  assert(walk.deviation<1e-6&&walk.steps>20)
  assert.equal(walk.toast,'已到达荷风四面亭')
  assert.equal(walk.remaining,0)
  await hit('#map')
  await hit('.map-site',0)
  await hit('#map')
  await hit('#directWay')
  await hit('.map-site',1)
  assert.equal(await page.isHidden('#route'),true)
  assert.deepEqual(await pose(),await page.evaluate(()=>garden.orientation(garden.sites[1].view)))
  await capture('direct')
  return {sites,distances,walk,previous,revised}
},touch?{width:390,height:844,touch}:{width:1440,height:864})
