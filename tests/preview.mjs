import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const url=process.env.PREVIEW_URL||'http://127.0.0.1:4173'
const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const browser=await chromium.launch({headless:true,executablePath,args:['--enable-unsafe-swiftshader']})
const faults=[]
mkdirSync('screens',{recursive:true})
async function open(width,height,hasTouch,query=''){
  const page=await browser.newPage({viewport:{width,height},hasTouch})
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')faults.push(m.text())})
  page.on('pageerror',e=>faults.push(e.message))
  const assets=[],volumes=[]
  page.on('response',r=>{
    if(r.status()>=400)faults.push(r.status()+' '+r.url())
    if(r.url().endsWith('.glb'))assets.push(r.url())
    if(r.url().endsWith('.volume'))volumes.push(r.url().split('/').pop())
  })
  await page.goto(url+query)
  await page.waitForSelector('body.ready',{timeout:75000})
  await page.waitForSelector('#load',{state:'hidden'})
  await page.evaluate(()=>document.fonts.ready)
  assert(await page.evaluate(()=>!!document.querySelector('#garden').getContext('webgl2')))
  assert.equal(volumes.includes('first-light.volume'),query.includes('light=dawn'))
  assert.equal(volumes.includes('last-light.volume'),query.includes('light=dusk'))
  assert.deepEqual(assets.map(url=>url.split('/').at(-1)).sort(),readdirSync('public/models').filter(file=>file.endsWith('.glb')).sort())
  return page
}
try{
  const page=await open(1440,900,false)
  await page.screenshot({path:'screens/garden.jpg',quality:95})
  const needle=()=>page.evaluate(()=>document.querySelector('#mini').toDataURL())
  const original=await needle()
  await page.keyboard.down('w')
  await page.waitForTimeout(420)
  await page.keyboard.up('w')
  assert(await needle()!==original)
  await page.dblclick('#garden')
  await page.waitForFunction(()=>document.pointerLockElement!==null)
  await page.evaluate(()=>document.exitPointerLock())
  await page.waitForFunction(()=>document.pointerLockElement===null)
  await page.keyboard.press('m')
  await page.locator('.map-site').nth(0).click()
  await page.waitForSelector('#story:visible')
  assert.equal(await page.locator('#story h2').textContent(),'远香堂')
  await page.click('#weather')
  await page.locator('#modes button').nth(3).click()
  await page.click('#sound')
  await page.waitForSelector('#sound[aria-pressed=true]')
  await page.waitForTimeout(950)
  await page.screenshot({path:'screens/hall-night.jpg',quality:91})
  await page.click('#sound')
  await page.close()
  const phone=await open(390,844,true)
  const arrow=()=>phone.evaluate(()=>document.querySelector('#mini').toDataURL())
  const before=await arrow()
  const cdp=await phone.context().newCDPSession(phone)
  const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:[{x,y}]})
  await touch('touchStart',63,782)
  await touch('touchMove',63,751)
  await phone.waitForTimeout(410)
  await touch('touchEnd')
  const moved=await arrow()
  assert(moved!==before)
  await touch('touchStart',170,420)
  await touch('touchMove',240,400)
  await touch('touchEnd')
  await phone.waitForTimeout(120)
  assert(await arrow()!==moved)
  await phone.tap('#map')
  phone.setDefaultTimeout(5000)
  await phone.waitForSelector('#atlas[open]')
  await phone.locator('.map-site').nth(5).tap()
  await phone.waitForSelector('#story:visible')
  assert.equal(await phone.locator('#story h2').textContent(),'卅六鸳鸯馆')
  await phone.tap('#weather')
  await phone.locator('#modes button').nth(2).tap()
  assert.equal(await phone.locator('#weather').textContent(),'烟雨')
  await phone.close()
  for(const view of ['lotus','roof','koi','passage','hall','tea','wuzhu','east-bank']){
    const closeup=await open(1024,640,false,'/?view='+view)
    await closeup.keyboard.press('v')
    assert(await closeup.isHidden('#hud'))
    await closeup.waitForTimeout(320)
    await closeup.screenshot({path:'screens/open-'+view+'.jpg',quality:92})
    await closeup.keyboard.press('Escape')
    assert(await closeup.isVisible('#hud'))
    await closeup.close()
  }
  for(const [light,label,view] of [['dawn','晨光','bridge'],['dusk','薄暮','hall']]){
    const saved=await open(1536,864,false,'/?view='+view+'&light='+light)
    assert.equal(await saved.locator('#weather').textContent(),label)
    assert.equal(await saved.locator('#modes button[aria-pressed=true]').textContent(),label)
    await saved.waitForTimeout(450)
    await saved.screenshot({path:'screens/open-'+light+'.jpg',quality:95})
    await saved.close()
  }
  assert.deepEqual(faults,[])
  console.log('Production preview verified',url,'WebGL2, all GLBs, live map, walking, pointer lock, weather, sound and touch. No console errors or warnings.')
}finally{await browser.close()}
