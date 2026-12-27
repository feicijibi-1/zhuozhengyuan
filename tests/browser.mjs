import { chromium } from 'playwright-core'
import { existsSync,mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import {paths, bridges, bridge, bridgeWalk} from '../src/plan.js'
const path=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const browser=await chromium.launch({executablePath:path,headless:true,args:['--enable-unsafe-swiftshader','--no-first-run','--disable-background-timer-throttling']})
const page=await browser.newPage({viewport:{width:1280,height:800}})
const errors=[]
page.on('console',msg=>{
  if(!['warning','error'].includes(msg.type()))return
  errors.push(msg.text())
  console.log(msg.type(),msg.text().slice(0,500))
})
page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
const url=process.env.URL||'http://127.0.0.1:5186'
mkdirSync('screens',{recursive:true})
try{
  await page.goto(url,{waitUntil:'load'})
  await page.waitForSelector('body.ready',{timeout:60000})
  await page.waitForFunction(()=>window.garden?.renderer?.info.render.frame>1,null,{timeout:45000})
  await page.evaluate(()=>document.fonts.ready)
  const tag=process.argv[2]||'preview'
  await page.screenshot({path:'screens/'+tag+'.jpg',quality:91})
  console.log(await page.evaluate(()=>{
    const {walker:w,world,camera,renderer,sites,orientation,floorAt}=window.garden
    const gl=renderer.getContext()
    const gpu=gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    return {gpu,views:sites.map(s=>world.can(s.view[0],s.view[1])),eye:camera.position.y-floorAt(w.pos.x,w.pos.z),render:renderer.info.render}
  }))
  const problems=await page.evaluate(lines=>{
    const {world,walker,camera,sites,orientation}=window.garden
    const faults=[]
    for(const line of lines){
      const p={x:line[0][0],z:line[0][1]}
      for(const [x,z] of line){
        world.move(p,x-p.x,z-p.z)
        if(Math.hypot(x-p.x,z-p.z)>.01 || !world.can(p.x,p.z)){
          faults.push({x,z,stoppedAt:{...p}})
          p.x=x
          p.z=z
        }
      }
    }
    for(const s of sites){
      if(!walker.place(...orientation(s.view)) || Math.abs(camera.position.y-walker.pos.y-1.65)>.001)faults.push(s.name)
    }
    return faults
  },[...paths,...bridges.map(([line])=>line===bridge?bridgeWalk:line)])
  console.log('Routes',problems)
  const audit=await page.evaluate(async()=> (await import('/tests/route.mjs')).auditRoutes(window.garden,await import('/src/plan.js')))
  console.log('Continuous walk',audit)
  assert(audit.ok)
  const detail=await page.evaluate(async()=>{
    const {scene,lamps,world}=garden
    const {Matrix4,Vector3,Raycaster}=garden.math
    let checked=0
    const missing=[],ray=new Raycaster(),m=new Matrix4(),p=new Vector3()
    const up=new Vector3(0,1,0)
    scene.traverse(obj=>{
      if(!obj.isInstancedMesh||!lamps.includes(obj.material))return
      for(let i=0;i<obj.count;i++){
        obj.getMatrixAt(i,m)
        m.premultiply(obj.matrixWorld)
        const size=new Vector3().setFromMatrixScale(m).y/.28
        p.setFromMatrixPosition(m)
        p.y+=.5*size
        ray.set(p,up)
        const hits=ray.intersectObject(obj.parent,true).filter(h=>h.distance>.02)
        const length=.365*size+(obj.parent.name==='见山楼'&&p.y>5?.085:0)
        if(!hits.length||hits[0].distance>length+.006)missing.push([obj.parent.name,i,hits[0]?.distance,length])
        checked++
      }
    })
    return {checked,missing,propsSolid:[[1.55,19.55],[-57.35,19.85],[8.65,30.68],[-44.2,22.25]].every(([x,z])=>!world.can(x,z))}
  })
  console.log('Lamp hangers and Blender footprints',detail)
  assert(detail.checked===23&&!detail.missing.length&&detail.propsSolid)
  if(process.argv.includes('--perf')){
    const metrics=await page.evaluate(async()=>{
      const {walker,renderer,scene,sky}=window.garden
      let instanced=0,instances=0
      scene.traverse(o=>{if(o.isInstancedMesh){instanced++;instances+=o.count}})
      const sample=ms=>new Promise(done=>{
        let start=performance.now(),last=start,frames=[],reflections=sky.water.userData.reflections
        function tick(now){
          if(now>last)frames.push(now-last)
          last=now
          if(now-start<ms)return requestAnimationFrame(tick)
          const ordered=frames.sort((a,b)=>a-b)
          done({fps:+(frames.length*1000/(now-start)).toFixed(1),p95:+ordered[Math.floor(.95*ordered.length)].toFixed(1),
             dpr:renderer.getPixelRatio(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
             frames:frames.length,mirrorPasses:sky.water.userData.reflections-reflections})
        }
        requestAnimationFrame(tick)
      })
      await sample(1300)
      const still=await sample(2500)
      walker.place(-24.7,4,-Math.PI/2)
      walker.keys.add('KeyW')
      const walking=await sample(2500)
      walker.clear()
      sky.mode.rain=true
      await sample(1100)
      const wet=await sample(2000)
      sky.mode.rain=false
      return {instanced,instances,still,walking,wet}
    })
    console.log('1280x800 stats',metrics)
  }
  if(process.argv.includes('--ui')){
    const shot=async name=>{
      await page.waitForTimeout(450)
      await page.screenshot({path:'screens/'+name+'.jpg',quality:92})
    }
    for(const [name,coords] of [['hall',[1.55,22.5,1.55,19.55,-.19]],['rock',[6.2,34,8.65,30.68,-.035]]]){
      assert(await page.evaluate(c=>garden.walker.place(...garden.orientation(c)),coords))
      await shot(name)
    }
    await page.evaluate(()=>garden.walker.place(...garden.orientation(garden.start)))
    const names=await page.evaluate(()=>garden.sites.map(s=>s.name))
    for(let i=0;i<names.length;i++){
      await page.evaluate(i=>{
        const {x,z,visit=[x,z]}=garden.sites[i]
        return garden.walker.place(...visit,0)
      },i)
      await page.waitForFunction(n=>!document.querySelector('#story').hidden&&document.querySelector('#story h2').textContent===n,names[i])
    }
    await page.evaluate(()=>garden.walker.place(...garden.orientation(garden.start)))
    for(let i=0;i<names.length;i++){
      await page.click('#map')
      if(i===0)await shot('atlas')
      await page.locator('.map-site').nth(i).click()
      await page.waitForFunction(n=>!document.querySelector('#story').hidden&&document.querySelector('#story h2').textContent===n,names[i])
      if(i===3)await shot('story')
      await page.click('#story .close')
      assert(await page.isHidden('#story'))
    }
    await page.keyboard.press('m')
    await page.click('#home')
    await page.click('#sound')
    assert(await page.evaluate(()=>garden.ui.sound.enabled))
    for(const i of [1,3,2,4,5,0]){
      await page.click('#weather')
      await page.locator('#modes button').nth(i).click()
      await page.waitForFunction(i=>{
        const u=garden.sky.uniforms
        const field=['day','night','rain','storm','dawn','dusk'][i]
        return u.night.value===Number(i===1||i===3)&&u.rain.value===Number(i===2||i===3)&&
          u.morning.value===Number(i===4)&&u.evening.value===Number(i===5)&&u.clearSun.value===1&&
          garden.glass.current===field&&garden.glass.resident===1
      },i,{timeout:6000}).catch(async err=>{
        console.log('Switch',i,await page.evaluate(()=>{
          const {mode,source,uniforms:u}=garden.sky
          return {mode,source,label:document.querySelector('#weather').textContent,
            glass:garden.glass.current,resident:garden.glass.resident,
            levels:[u.night.value,u.rain.value,u.morning.value,u.evening.value,u.clearSun.value]}
        }))
        throw err
      })
      if(i===1||i===2)await shot(i===1?'night':'rain')
    }
    await page.click('#sound')
    assert(!await page.evaluate(()=>garden.ui.sound.enabled))
    await page.click('#help')
    await page.click('#monitor')
    await page.keyboard.press('Escape')
    assert(await page.isVisible('#fps'))
    await page.keyboard.press('p')
    await page.setViewportSize({width:390,height:844})
    await shot('phone')
    await page.click('#map')
    await shot('phone-map')
    await page.click('#home')
    await page.setViewportSize({width:1280,height:800})
    console.log('UI, sound, weather, early and late sun, window maps, phone size OK')
  }
  if(process.argv.includes('--tour')){
    await page.setViewportSize({width:960,height:600})
    const stops=await page.evaluate(()=>garden.sites.length+2)
    for(let i=0;i<stops;i++){
      await page.evaluate(i=>{
        const {walker:w,sites,orientation}=window.garden
        const extra=[[-43,-6,-34,-6,.035],[-34,7,-34,-23,0]]
        return w.place(...orientation(i===6||i===7?extra[i-6]:sites[i>=8?i-2:i].view))
      },i)
      await page.waitForTimeout(250)
      await page.screenshot({path:'screens/view'+i+'.jpg',quality:88})
    }
  }
  const from=await page.evaluate(()=>{window.garden.walker.place(-22,4,-Math.PI/2);return window.garden.walker.pos.x})
  await page.keyboard.down('w')
  await page.waitForFunction(x=>window.garden.walker.pos.x>x+.2,from,{timeout:8000})
  await page.keyboard.up('w')
  await page.mouse.move(512,410)
  await page.mouse.down()
  await page.mouse.move(575,440)
  await page.mouse.up()
  assert(await page.evaluate(()=>{
    const {walker:w,camera,world}=window.garden
    const p={x:-22,z:4}
    world.move(p,0,12)
    return p.z<5.15 && p.z>4.4 && w.yaw < -1.6 && Math.abs(camera.position.y-w.pos.y-1.65)<.001
  }))
  assert.deepEqual(errors,[])
  assert.deepEqual(problems,[])
  console.log('WASD / drag / shore / eye OK, no console errors')
}finally{await browser.close()}
