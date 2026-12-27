// node tests/standalone.mjs [report-folder] [--file=relative/path.html] [--touch] [--quick]
// The expected places come from the test runner. Chrome sees only the shipped HTML.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {sites,start} from '../src/plan.js'

const args=process.argv.slice(2)
const option=name=>args.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)
const quick=args.includes('--quick'),touch=args.includes('--touch')
const file=resolve(option('file')||'拙政园漫游-荷风写实版.html')
const url=pathToFileURL(file).href
const folder=(option('out')||option('folder')||args.find(a=>!a.startsWith('--'))||
  (touch?'standalone16-touch':'standalone16')).replace(/^screens[\\/]/,'')
assert(/^[\w-]+$/.test(folder),'Use a subdirectory name under screens/')
const out=join('screens',folder)
mkdirSync(out,{recursive:true})
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p))
const viewport=touch?{width:390,height:844}:{width:1280,height:800}
const weather=['晴昼','夜色','烟雨','夜雨','晨光','薄暮']
const startTime=Date.now()
const report={file,touch,quick,viewport,ok:false,requests:{},external:[],faults:[],warnings:[],frames:[],
  sound:{states:[],nodes:0},places:[],modes:[]}
const short=s=>String(s).slice(0,500)
const fault=s=>{if(report.faults.length<30)report.faults.push(short(s))}
function save(){
  report.elapsedMs=Date.now()-startTime
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
}
function inspect(resource,source){
  if(resource===url||resource.startsWith('blob:')||resource.startsWith('data:'))return
  const detail=source+' '+short(resource)
  if(report.external.length<30)report.external.push(detail)
  fault(detail)
}
function clean(){
  assert.deepEqual(report.faults,[],report.phase)
}
let page,browser
const hit=selector=>touch?page.tap(selector):page.click(selector)
const visible=selector=>page.locator(selector).waitFor({state:'visible'})
const hidden=selector=>page.locator(selector).waitFor({state:'hidden'})
const photo=name=>page.screenshot({path:join(out,name+'.jpg'),quality:90,timeout:15000})

// Read the live drawing buffer during the game's next frame, before compositing
// clears it. Keep a small luminance sample to distinguish actual zoom from a HUD update.
async function capture(label,store=true){
  const frame=await page.evaluate(async()=>{
    await new Promise(requestAnimationFrame)
    const canvas=document.querySelector('#garden')
    const gl=canvas.getContext('webgl2')
    if(!gl||gl.isContextLost())throw new Error('WebGL 2 unavailable')
    const mini=document.createElement('canvas')
    mini.width=64
    mini.height=40
    const c=mini.getContext('2d',{willReadFrequently:true})
    c.drawImage(canvas,0,0,mini.width,mini.height)
    const p=c.getImageData(0,0,mini.width,mini.height).data
    const luma=[]
    let sum=0,squares=0
    for(let i=0;i<p.length;i+=4){
      const y=(p[i]+2*p[i+1]+p[i+2])*.25
      sum+=y
      squares+=y*y
      luma.push(y)
    }
    const mean=sum/luma.length
    return {luma,mean,dev:Math.sqrt(squares/luma.length-mean*mean),error:gl.getError(),
      width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,version:gl.getParameter(gl.VERSION)}
  })
  const {luma,...stats}=frame
  report.frames.push({label,...stats})
  assert.equal(stats.error,0,label+' WebGL error')
  assert(stats.width>160&&stats.height>160&&stats.mean>5&&stats.mean<250&&stats.dev>3,label+' blank frame')
  if(store)await photo(label)
  clean()
  return frame
}

// On the full map the visitor's vermilion pointer follows the same 10 px/m
// drawing scale on desktop and mobile. Read it only when the route line is off.
async function position(expected){
  const point=await page.locator('#large').evaluate(canvas=>{
    const {width,height}=canvas
    const copy=document.createElement('canvas')
    copy.width=width
    copy.height=height
    const context=copy.getContext('2d',{willReadFrequently:true})
    context.drawImage(canvas,0,0)
    const data=context.getImageData(0,0,width,height).data
    let count=0,x=0,y=0
    for(let i=0;i<data.length;i+=4){
      if(data[i]!==189||data[i+1]!==51||data[i+2]!==34)continue
      count++
      x+=(i/4)%width+.5
      y+=Math.floor(i/4/width)+.5
    }
    if(count<30)throw new Error('Missing player marker')
    return [x/count*136/width-81,y/count*96/height-48]
  })
  if(expected)assert(Math.hypot(point[0]-expected[0],point[1]-expected[1])<.65,
    'Wrong map position '+point+' for '+expected.slice(0,2))
  return point
}
async function map(){
  await hit('#map')
  await visible('#atlas[open]')
}
async function change(id){
  const mode=weather[id]
  report.phase='weather '+mode
  await hit('#weather')
  await visible('#modes')
  assert.deepEqual(await page.locator('#modes button').allTextContents(),weather)
  await hit('#modes button:nth-child('+(id+1)+')')
  await hidden('#modes')
  assert.equal(await page.textContent('#weather'),mode)
  assert.equal(await page.textContent('#modes [aria-pressed=true]'),mode)
  report.modes.push(mode)
}

try{
  report.phase='file'
  report.bytes=statSync(file).size
  assert(executablePath,'Chrome not found. Set CHROME_PATH.')
  browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
  report.chrome=browser.version()
  const context=await browser.newContext({offline:true,viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1})
  context.on('request',r=>{
    const proto=r.url().split(':',1)[0]
    report.requests[proto]=(report.requests[proto]||0)+1
    inspect(r.url(),'request')
  })
  context.on('requestfailed',r=>fault('Failed '+r.failure()?.errorText+' '+short(r.url())))
  context.on('response',r=>{if(r.status()>=400)fault(r.status()+' '+short(r.url()))})
  page=await context.newPage()
  context.on('page',p=>fault('Unexpected popup '+short(p.url())))
  page.setDefaultTimeout(15000)
  page.on('crash',()=>fault('Chrome renderer crashed'))
  page.on('pageerror',e=>fault(e.stack||e.message))
  page.on('worker',w=>inspect(w.url(),'worker'))
  page.on('websocket',w=>inspect(w.url(),'socket'))
  page.on('console',m=>{
    if(m.type()==='error')fault(m.text())
    if(m.type()==='warning'&&report.warnings.length<20)report.warnings.push(short(m.text()))
  })
  await page.addInitScript(()=>document.addEventListener('webglcontextlost',()=>console.error('WebGL context lost'),true))
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:180000})
  await page.waitForSelector('body.ready,#load.failed',{state:'attached',timeout:180000})
  report.readyMs=Date.now()-startTime
  report.offline=await page.evaluate(()=>!navigator.onLine)
  assert(report.offline)
  assert.equal(page.url(),url)
  clean()
  assert(await page.locator('body.ready').count(),await page.textContent('#load .loading-step span'))
  await hidden('#load')
  await visible('#map')
  const entry=await capture('entry')
  save()

  report.phase='sound'
  const cdp=await context.newCDPSession(page)
  const audio=({context:c})=>{
    report.sound.states.push(c.contextState)
    report.sound.hz=c.sampleRate
  }
  cdp.on('WebAudio.contextCreated',audio)
  cdp.on('WebAudio.contextChanged',audio)
  cdp.on('WebAudio.audioNodeCreated',()=>report.sound.nodes++)
  await cdp.send('WebAudio.enable')
  await visible('#sound[aria-pressed=false]')
  await hit('#sound')
  await visible('#sound[aria-pressed=true]')
  const gesture=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,
    touchPoints:points.map(([id,x,y])=>({id,x,y,radiusX:2,radiusY:2,force:.7}))})
  report.phase='zoom'
  if(touch){
    await gesture('touchStart',[[1,160,410]])
    await gesture('touchStart',[[1,160,410],[2,230,410]])
    for(let i=1;i<=7;i++)await gesture('touchMove',[[1,160-10*i,410],[2,230+10*i,410]])
    await gesture('touchEnd',[])
  }else await page.keyboard.down('z')
  await visible('#magnification')
  await page.waitForFunction(zoom=>parseFloat(document.querySelector('#magnification span').textContent)>=zoom,touch?2.8:4)
  report.zoom=await page.textContent('#magnification span')
  const closeup=await capture('zoom')
  report.zoomDifference=entry.luma.reduce((sum,y,i)=>sum+Math.abs(y-closeup.luma[i]),0)/entry.luma.length
  assert(report.zoomDifference>5,'Zoom did not change the rendered view')
  if(touch)await hit('#magnification')
  else await page.keyboard.up('z')
  await hidden('#magnification')
  assert(report.sound.states.includes('running')&&report.sound.nodes>0,'Web Audio graph did not start')
  await hit('#sound')
  await visible('#sound[aria-pressed=false]')

  report.phase='map'
  await map()
  assert.equal(sites.length,9)
  assert.deepEqual(await page.locator('#atlas .map-site').allTextContents(),sites.map(s=>s.name))
  const before=await position(start)
  await photo('map')
  await hit('#atlas .close')
  await hidden('#atlas')

  report.phase='slow walk'
  async function togglePace(on){
    await hit('#help')
    await visible('#instructions[open]')
    await visible('#pace[role=switch][aria-checked='+!on+']')
    await hit('#pace')
    await visible('#pace[aria-checked='+on+']')
    if(on)await photo('slow')
    await hit('#instructions .close')
    await hidden('#instructions')
  }
  await togglePace(true)
  if(touch){
    const joy=await page.locator('#joystick').boundingBox()
    const x=joy.x+.5*joy.width,y=joy.y+.5*joy.height
    await gesture('touchStart',[[3,x,y]])
    await gesture('touchMove',[[3,x,y-.38*joy.height]])
  }else await page.keyboard.down('w')
  await page.waitForTimeout(750)
  if(touch)await gesture('touchEnd',[])
  else await page.keyboard.up('w')
  await map()
  const after=await position()
  report.walk={before,after,meters:Math.hypot(after[0]-before[0],after[1]-before[1])}
  assert(report.walk.meters>.2&&after[0]>before[0],'Walking did not advance on the map')
  await hit('#home')
  await hidden('#atlas')
  await togglePace(false)

  report.phase='directions'
  await map()
  await position(start)
  await hit('#walkWay')
  await hit('#atlas .map-site:text-is("荷风四面亭")')
  await visible('#route')
  report.route=await page.textContent('#route span')
  assert.match(report.route,/荷风四面亭.*\d+ 米/)
  await map()
  await hit('#routeOnly')
  await visible('#atlas.route-only #routeOnly[aria-pressed=true]')
  if(!quick)await photo('route')
  await hit('#atlas .close')
  await hit('#endWalk')
  await hidden('#route')
  save()

  // The full run keeps the viewpoint fixed during weather comparisons.
  // Smoke mode covers the same six controls during the nine direct visits.
  if(!quick){
    for(const id of [1,2,3,4,5,0]){
      await change(id)
      await page.waitForTimeout(1800)
      const frame=await capture('mode-'+id)
      if(id===1)assert(frame.mean<entry.mean-4,'Daylight did not darken at night')
    }
  }
  await map()
  await hit('#directWay')
  for(const [i,site] of sites.entries()){
    report.phase=site.name
    await hit('#atlas .map-site:text-is("'+site.name+'")')
    await visible('#story')
    assert.equal(await page.textContent('#story h2'),site.name)
    assert((await page.textContent('#story p')).trim().length>=15,'Empty guide '+site.name)
    await hit('#story .close')
    if(quick&&i<weather.length)await change((i+1)%weather.length)
    await page.waitForTimeout(quick?375:850)
    await capture('site-'+i,!quick||i===sites.length-1)
    await map()
    report.places.push({name:site.name,position:await position(site.view),weather:await page.textContent('#weather')})
    save()
  }
  await hit('#home')
  await hidden('#atlas')
  assert.equal(report.places.length,9)
  assert.equal(new Set(report.modes).size,weather.length)
  report.phase='return'
  await capture('return',false)
  const resources=await page.evaluate(()=>performance.getEntriesByType('resource')
    .filter(r=>!r.name.startsWith('blob:')&&!r.name.startsWith('data:')).map(r=>r.name.slice(0,500)))
  for(const resource of resources)inspect(resource,'resource timing')
  assert.equal(page.url(),url)
  assert(await page.evaluate(()=>!navigator.onLine))
  clean()
  report.ok=true
  report.phase='complete'
  console.log(out,'offline OK',report.places.length,'places',report.modes.length,'modes',report.zoom,
    report.walk.meters.toFixed(2)+'m',report.requests)
}catch(error){
  report.failure=String(error.stack||error).slice(0,4000)
  if(page&&!page.isClosed())await photo('failure').catch(()=>{})
  throw error
}finally{
  save()
  await browser?.close()
}
