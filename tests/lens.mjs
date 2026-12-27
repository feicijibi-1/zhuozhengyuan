import {session} from './stability.mjs'
import {studyInputs} from './pinned.mjs'
import assert from 'node:assert/strict'
const label=process.argv[2]||'inspect-detail'
const {versions,plugins,configure}=studyInputs('day')
const touch=process.argv.includes('--touch')
const width=touch?390:1440,height=touch?844:860
const quiet=process.argv.includes('--quiet')
await session(label,async(page,files)=>{
  await page.keyboard.press('v')
  await page.emulateMedia({reducedMotion:quiet?'reduce':'no-preference'})
  await page.evaluate(()=>{
    const {three:T,camera,walker}=garden
    function sight(x,y){
      const p=new T.Vector3(x/innerWidth*2-1,1-y/innerHeight*2,.6)
      p.unproject(camera).sub(camera.position).normalize()
      return p.toArray()
    }
    window.magnifySample=(x,y)=>({
      zoom:camera.zoom,base:camera.fov,fov:camera.getEffectiveFOV(),
      orientation:[walker.yaw,walker.pitch],pos:[...camera.position.toArray()],
      fixed:sight(x,y),core:sight(innerWidth*.5,innerHeight*.5),
      sample:inspectGarden.sample()
    })
  })
  const next=n=>page.evaluate(async n=>{
    for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)
  },n)
  const doc=[]
  const spot=async(name,x=width*.5,y=height*.5)=>{
    const result=await page.evaluate(async ([x,y])=>{
      await new Promise(requestAnimationFrame)
      return magnifySample(x,y)
    },[x,y])
    doc.push({name,...result})
    if(name)await page.screenshot({path:files+'/'+name+'.jpg',quality:95})
    return result
  }
  const until=z=>page.waitForFunction(z=>Math.abs(garden.camera.zoom-z)<1e-7,z,{timeout:5000})
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
  const verify=(a,b,what='fixed',eps=1e-6)=>{
    const d=distance(a[what],b[what])
    console.log(what,a.zoom.toFixed(3),'→',b.zoom.toFixed(3),d.toFixed(9))
    assert(d<eps,what+' displaced '+d)
  }
  await next(5)
  if(!touch){
    const x=877,y=292
    const base=await spot('view',x,y)
    await page.keyboard.down('z')
    await until(4)
    const held=await spot('held')
    verify(base,held,'core');verify(base,held,'pos')
    assert.equal(await page.locator('#magnification').innerText(),'4.0×')
    await page.keyboard.up('z')
    await until(1)
    await page.mouse.move(x,y)
    for(let j=0;j<4;j++)await page.mouse.wheel(0,-310)
    await until(6)
    const detail=await spot('wheel',x,y)
    verify(base,detail);verify(base,detail,'pos')
    for(let j=0;j<4;j++)await page.mouse.wheel(0,310)
    await until(1)
    const reset=await spot('restored',x,y)
    verify(base,reset);verify(base,reset,'orientation')
    await page.keyboard.down('z')
    await until(4)
    await page.mouse.down()
    await page.mouse.move(x+100,y+20,{steps:8})
    await page.mouse.up()
    const turned=await spot('fine')
    const turn=base.orientation[0]-turned.orientation[0]
    assert(Math.abs(turn-.0925)<.001)
    await page.keyboard.press('Escape')
    await page.keyboard.up('z')
    await until(1)
    assert(await page.locator('#magnification').isHidden())
    await page.mouse.wheel(0,-180)
    await page.waitForSelector('#magnification')
    await page.keyboard.press('m')
    await page.waitForSelector('#atlas[open]')
    await until(1)
    await page.locator('.map-site').nth(3).click()
    await next(7)
    assert(await page.locator('#magnification').isHidden())
    await page.keyboard.press('h')
    await page.waitForSelector('#instructions[open]')
    await spot('help')
    await page.keyboard.press('Escape')
    await next(6)
    await page.keyboard.press('v')
    const subjects=[
      ['plaque',[-17,-2,-10,-2,.245]],
      ['pillar',[-11.68,-2,-10,-2,.758]],
      ['lotus',[-22.4,3.67,-22,1,-.29]],
      ['tea',[1.55,20.88,1.55,19.16,-.306]],
      ['boat',[-29,22,-25,13,.28]],
      ['frame',[-43.84,-6,-34,-6,.035]]
    ]
    for(const [name,v] of subjects){
      await page.evaluate(v=>{
        const {walker,orientation}=garden
        if(!walker.place(...orientation(v)))throw Error('view not clear '+v)
      },v)
      await page.keyboard.down('z')
      await until(4)
      await next(6)
      await spot(name)
      await page.keyboard.up('z')
      await until(1)
    }
  }else{
    const cdp=await page.context().newCDPSession(page)
    const event=(type,pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([id,x,y])=>({id,x,y,radiusX:2,radiusY:2,force:.7}))})
    const a=await spot('mobile',172,375)
    await event('touchStart',[[1,125,375]])
    await event('touchStart',[[1,125,375],[2,219,375]])
    for(let j=1;j<=9;j++)await event('touchMove',[[1,125-7*j,375],[2,219+13*j,375]])
    const b=await spot('pinch',199,375)
    verify(a,b,'fixed',.002)
    verify(a,b,'pos')
    assert(Math.abs(b.zoom-274/94)<.025)
    await event('touchEnd',[[2,336,375]])
    const left=await spot(null)
    await event('touchMove',[[1,62,342]])
    await event('touchEnd',[])
    const shifted=await spot('one-finger')
    assert(shifted.orientation[1]-left.orientation[1]>.04)
    await page.tap('#magnification')
    await until(1)
    const joy=await page.locator('#joystick').boundingBox()
    const x=joy.x+joy.width*.5,y=joy.y+joy.height*.5
    await event('touchStart',[[3,x,y-27]])
    await event('touchStart',[[3,x,y-27],[4,194,413]])
    await event('touchMove',[[3,x,y-27],[4,248,417]])
    await next(8)
    await event('touchEnd',[])
    const dual=await spot('joystick')
    assert(distance(dual.pos,b.pos)>.04)
    assert.equal(dual.zoom,1)
    await page.tap('#help')
    await page.waitForSelector('#instructions[open]')
    await spot('help')
    const box=await page.locator('#instructions').evaluate(el=>[el.scrollWidth,el.clientWidth])
    assert(box[0]<=box[1]+1)
  }
  return {versions,quiet,doc}
},{width,height,touch,plugins,configure,params:{view:'bridge'}})
