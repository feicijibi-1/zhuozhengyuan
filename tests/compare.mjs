import {chromium} from 'playwright-core'
import {existsSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {views} from '../src/lookouts.js'

const root=process.env.PREVIEW_URL||'http://127.0.0.1:4173'
const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const browser=await chromium.launch({headless:true,executablePath})
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text())})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  await page.goto(root+'/compare.html')
  const load=()=>page.evaluate(async()=>{
    const pair=[document.getElementById('left'),document.getElementById('right')]
    await Promise.all(pair.map(img=>img.decode()))
    return pair.map(img=>[img.getAttribute('src'),img.naturalWidth,img.naturalHeight])
  })
  const list=page.locator('nav button')
  assert.equal(await list.count(),7)
  for(let i=0;i<7;i++){
    await list.nth(i).click()
    const [[left,w,h],[right,u,v]]=await load()
    const file=i?'view'+(i-1)+'.jpg':'garden.jpg'
    assert.equal(left,'screens/before/'+file)
    assert.equal(right,'screens/'+file)
    assert.deepEqual([w,h],[u,v])
    const [a,b]=await Promise.all([left,right].map(async path=>{
      const bytes=await (await page.request.get(root+'/'+path)).body()
      assert(bytes.equals(readFileSync(path)))
      return bytes
    }))
    assert(!a.equals(b))
    if(!i)await page.screenshot({path:'screens/comparison.jpg',quality:94})
  }
  const split=()=>page.locator('#stage').getAttribute('aria-valuenow')
  await page.keyboard.press('ArrowRight')
  assert.equal(await split(),'52')
  const stage=await page.locator('#stage').boundingBox()
  await page.mouse.move(stage.x+stage.width*.5,stage.y+stage.height*.5)
  await page.mouse.down()
  await page.mouse.move(stage.x+stage.width*.24,stage.y+stage.height*.5,{steps:6})
  await page.mouse.up()
  assert(Math.abs(Number(await split())-24)<.3)
  await page.click('#swap')
  assert((await load())[0][0].startsWith('screens/view'))
  await page.setViewportSize({width:390,height:844})
  await page.click('#center')
  assert.equal(await split(),'50')
  await list.nth(0).click()
  await load()
  await page.setViewportSize({width:1440,height:900})
  await page.goto(root+'/closeups.html')
  assert.equal(await list.count(),10)
  for(let i=0;i<10;i++){
    await list.nth(i).click()
    const [[left,w,h],[right,u,v]]=await load()
    assert(left.startsWith('screens/baseline8/details/'))
    assert.equal(left.replace('baseline8/',''),right)
    assert.deepEqual([w,h,u,v],[1536,864,1536,864])
    const [a,b]=await Promise.all([left,right].map(async path=>{
      const bytes=Buffer.from(await (await page.request.get(root+'/'+path)).body())
      assert(bytes.equals(readFileSync(path)))
      return bytes
    }))
    assert(!a.equals(b))
    if(i===0)await page.screenshot({path:'screens/closeups.jpg',quality:94})
  }
  await page.setViewportSize({width:390,height:844})
  await list.nth(0).click()
  await page.keyboard.press('Home')
  assert.equal(await split(),'0')
  await page.click('#center')
  assert.equal(await split(),'50')
  await page.setViewportSize({width:1440,height:900})
  await page.goto(root+'/lighting.html')
  assert.equal(await list.count(),10)
  for(let i=0;i<10;i++){
    await list.nth(i).click()
    const [[left,w,h],[right,u,v]]=await load()
    assert(left.startsWith('screens/baseline9/details/'))
    assert.equal(left.replace('baseline9/',''),right)
    assert.deepEqual([w,h,u,v],[1536,864,1536,864])
    const id=right.split('/').pop().replace('.jpg','')
    assert.equal(await page.locator('#enter').getAttribute('href'),'./?view='+id)
    for(const path of [left,right]){
      const bytes=await (await page.request.get(root+'/'+path)).body()
      assert(bytes.equals(readFileSync(path)))
    }
    assert(!readFileSync(left).equals(readFileSync(right)))
    if(i===0)await page.screenshot({path:'screens/lighting.jpg',quality:94})
  }
  await page.setViewportSize({width:390,height:844})
  await list.nth(1).click()
  await load()
  assert.equal(await page.locator('#enter').getAttribute('href'),'./?view=hall')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
  await page.click('#swap')
  assert.equal((await load())[0][0],'screens/details/hall.jpg')
  await page.click('#enter')
  await page.waitForSelector('body.ready',{timeout:45000})
  assert.equal(page.url(),root+'/?view=hall')
  await page.setViewportSize({width:1440,height:900})
  await page.goto(root+'/seasons.html')
  assert.equal(await list.count(),views.length)
  for(const timing of [true,false]){
    await page.click(timing?'#times':'#versions')
    const examined=new Set()
    for(let i=0;i<views.length;i++){
      await list.nth(i).click()
      const [[left,w,h],[right,u,v]]=await load()
      assert.deepEqual([w,h,u,v],[1536,864,1536,864])
      const name=right.split('/').pop().replace(/^dusk-/,'').replace('.jpg','')
      examined.add(name)
      assert.equal(left,(timing?'screens/sun13/dawn-':'screens/baseline10/details/')+name+'.jpg')
      assert.equal(right,(timing?'screens/sun13/dusk-':'screens/details/')+name+'.jpg')
      assert.equal(await page.locator('#enter').getAttribute('href'),'./?view='+name+'&light='+(timing?'dusk':'day'))
      assert.equal(await page.isVisible('#morning'),timing)
      if(timing)assert.equal(await page.locator('#morning').getAttribute('href'),'./?view='+name+'&light=dawn')
      for(const path of [left,right]){
        const bytes=await (await page.request.get(root+'/'+path)).body()
        assert(bytes.equals(readFileSync(path)))
      }
      assert(!readFileSync(left).equals(readFileSync(right)))
      if(timing&&i===0)await page.screenshot({path:'screens/seasons.jpg',quality:93})
    }
    assert.deepEqual(examined,new Set(views.map(([name])=>name)))
  }
  await page.click('#times')
  for(const [width,height] of [[320,640],[390,844],[740,360],[695,580],[883,604],[1280,720]]){
    await page.setViewportSize({width,height})
    await list.nth(15).click()
    const fit=await page.evaluate(()=>{
      const toolbar=document.querySelector('.toolbar')
      const footer=document.querySelector('footer')
      return document.documentElement.scrollWidth===innerWidth&&toolbar.scrollWidth<=toolbar.clientWidth+1&&
        footer.scrollWidth<=footer.clientWidth+1&&document.querySelector('#viewer').getBoundingClientRect().width>253
    })
    assert(fit,'Gallery fit '+width+'x'+height)
  }
  await list.first().click()
  await page.click('#swap')
  assert.equal((await load())[0][0],'screens/sun13/dusk-bridge.jpg')
  await page.click('#rightLabel')
  assert.equal(await split(),'0')
  await page.click('#morning')
  await page.waitForSelector('body.ready',{timeout:65000})
  assert.equal(page.url(),root+'/?view=bridge&light=dawn')
  assert.equal(await page.locator('#weather').textContent(),'晨光')
  await page.goto(root+'/realism.html')
  assert.equal(await page.locator('#versions').getAttribute('aria-pressed'),'true')
  assert.equal(await list.count(),views.length)
  const verified=new Set()
  for(let i=0;i<views.length;i++){
    await list.nth(i).click()
    const [[left,w,h],[right,u,v]]=await load()
    const name=right.split('/').pop().replace('.jpg','')
    assert.deepEqual([w,h,u,v],[1536,864,1536,864])
    assert.equal(left,'screens/baseline15/details/'+name+'.jpg')
    assert.equal(right,'screens/details/'+name+'.jpg')
    assert.equal(await page.locator('#enter').getAttribute('href'),'./?view='+name+'&light=day')
    for(const path of [left,right]){
      const bytes=await (await page.request.get(root+'/'+path)).body()
      assert(bytes.equals(readFileSync(path)))
    }
    assert(!readFileSync(left).equals(readFileSync(right)))
    verified.add(name)
    if(!i)await page.screenshot({path:'screens/realism.jpg',quality:95})
  }
  assert.deepEqual(verified,new Set(views.map(([name])=>name)))
  await page.setViewportSize({width:390,height:844})
  await list.nth(0).click()
  await page.click('#swap')
  assert.equal((await load())[0][0],'screens/details/bridge.jpg')
  await page.click('#enter')
  await page.waitForSelector('body.ready',{timeout:75000})
  assert.equal(page.url(),root+'/?view=bridge&light=day')
  assert.deepEqual(errors,[])
  console.log('84 image pairs and walking links verified against source files. Drag, swap, keyboard, sunrise and narrow viewport OK.')
}finally{await browser.close()}
