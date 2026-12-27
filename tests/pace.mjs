import {session} from './stability.mjs'
import assert from 'node:assert/strict'

const touch=process.argv.includes('--touch')
await session(process.argv[2]||'pace',async(page,files)=>{
  const enabled=async on=>{
    assert.equal(await page.locator('#pace').getAttribute('aria-checked'),String(on))
    assert.equal(await page.evaluate(()=>garden.walker.strolling),on)
  }
  await enabled(false)
  await page.keyboard.press('v')
  const hit=target=>touch?page.tap(target):page.click(target)
  await hit('#help')
  await page.waitForSelector('#instructions[open]')
  await hit('#pace')
  await enabled(true)
  await page.screenshot({path:files+'/help.jpg',quality:95})
  const sizes=[]
  for(const [width,height] of (touch?[[320,568],[844,390],[390,844]]:[[1280,800]])){
    await page.setViewportSize({width,height})
    await page.locator('#pace').scrollIntoViewIfNeeded()
    const size=await page.evaluate(()=>{
      const el=document.querySelector('#instructions')
      const r=document.querySelector('#pace').getBoundingClientRect()
      return {width:el.clientWidth,overflow:el.scrollWidth-el.clientWidth,x:r.left,right:r.right}
    })
    assert(!size.overflow&&size.x>=0&&size.right<=width)
    sizes.push(size)
  }
  await hit('#instructions .close')
  await page.waitForFunction(()=>garden.walker.enabled)
  const samples=[]
  assert(await page.evaluate(()=>garden.walker.place(-24.7,4,-Math.PI/2)))
  async function pace(name,want){
    const p=await page.evaluate(()=>{
      const w=garden.walker
      const samples=[]
      for(const hz of [24,30,60,120]){
        // place() deliberately releases keys and magnification on teleport.
        // Rewind this level bridge segment without changing the input state.
        Object.assign(w.pos,{x:-24.7,y:.12,z:4})
        w.sync()
        w.keys.add('KeyW')
        for(let k=0;k<hz;k++)w.update(1/hz)
        w.keys.delete('KeyW')
        samples.push({hz,travel:w.pos.x+24.7,eye:garden.camera.position.y-w.pos.y,zoom:w.lens.zoom})
      }
      return samples
    })
    samples.push({name,want,p})
    for(const {travel,eye} of p){
      assert(Math.abs(travel-want)<1e-5,name+' '+travel)
      assert(Math.abs(eye-1.65)<1e-6)
    }
  }
  await pace('gentle',1.32)
  await page.keyboard.down('Shift')
  await pace('fast',4.5)
  await page.keyboard.up('Shift')
  await page.keyboard.down('z')
  await page.waitForFunction(()=>garden.camera.zoom===4)
  await pace('fine',.33)
  await page.keyboard.up('z')
  await page.waitForFunction(()=>garden.camera.zoom===1)
  await page.keyboard.press('c')
  await enabled(false)
  await pace('normal',2.55)
  await page.keyboard.press('Control+c')
  await enabled(false)
  await page.keyboard.press('c')
  await enabled(true)
  await page.evaluate(()=>garden.walker.place(-24.7,4,-Math.PI/2))
  let end
  if(touch){
    const cdp=await page.context().newCDPSession(page)
    const box=await page.locator('#joystick').boundingBox()
    const x=box.x+box.width*.5,y=box.y+box.height*.16
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]})
    end=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }else{
    await page.keyboard.down('w')
    end=()=>page.keyboard.up('w')
  }
  await page.waitForTimeout(680)
  await end()
  await page.waitForTimeout(110)
  const travelled=await page.evaluate(()=>garden.walker.pos.x+24.7)
  assert(travelled>.24&&travelled<1.25,'Input distance '+travelled)
  console.log('Walking pace and inspection speed passed',travelled)
  return {samples,travelled,sizes}
},touch?{touch,width:390,height:844}:{})
