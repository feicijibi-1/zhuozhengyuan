// node tests/estate-offline.mjs 拙政园漫游-三园版.html [--desktop|--touch] [--out=estate-offline]
// Only the test harness imports the plan. Both browser contexts open a file
// URL with networking disabled. No developer hook is used for movement.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {sites,start,bridgeStart,worldBounds} from '../src/plan.js'

const args=process.argv.slice(2)
const file=resolve(args.find(a=>!a.startsWith('--'))||'拙政园漫游-三园版.html')
const url=pathToFileURL(file).href
const folder=args.find(a=>a.startsWith('--out='))?.slice(6)||'estate-offline'
assert(/^[\w-]+$/.test(folder))
const out=join('screens',folder)
mkdirSync(out,{recursive:true})
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p))
assert(executablePath,'Set CHROME_PATH to the installed browser')
assert.equal(sites.length,30)
const weather=['晴昼','夜色','烟雨','夜雨','晨光','薄暮']
const modes=args.includes('--touch')?[true]:args.includes('--desktop')?[false]:[false,true]
const began=Date.now(),report={file,bytes:statSync(file).size,ok:false,runs:[]}
const save=()=>{
  report.elapsedMs=Date.now()-began
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
}
const short=v=>String(v).slice(0,500)
const allowed=u=>u===url||u.startsWith('blob:')||u.startsWith('data:')
const browser=await chromium.launch({headless:true,executablePath,args:['--enable-unsafe-swiftshader']})
report.chrome=browser.version()

async function run(touch){
  const device=touch?'touch':'desktop',viewport=touch?{width:390,height:844}:{width:1280,height:800}
  const dir=join(out,device),t=Date.now()
  mkdirSync(dir,{recursive:true})
  const log={device,viewport,phase:'load',ok:false,requests:{},external:[],faults:[],warnings:[],
    frames:[],places:[],areas:{},weather:[],routes:[]}
  report.runs.push(log)
  const context=await browser.newContext({offline:true,serviceWorkers:'block',viewport,
    isMobile:touch,hasTouch:touch,deviceScaleFactor:1})
  function bad(text){if(log.faults.length<30)log.faults.push(short(text))}
  function inspect(address,kind){
    if(allowed(address))return
    const issue=kind+' '+short(address)
    if(log.external.length<30)log.external.push(issue)
    bad(issue)
  }
  await context.route(/.*/,r=>{
    const u=r.request().url()
    if(allowed(u))return r.continue()
    inspect(u,'blocked')
    return r.abort('blockedbyclient')
  })
  await context.routeWebSocket(/.*/,ws=>{
    inspect(ws.url(),'socket')
    return ws.close()
  })
  context.on('request',r=>{
    const protocol=r.url().split(':',1)[0]
    log.requests[protocol]=(log.requests[protocol]||0)+1
    inspect(r.url(),'request')
  })
  context.on('requestfailed',r=>bad(r.failure()?.errorText+' '+short(r.url())))
  context.on('response',r=>{if(r.status()>=400)bad(r.status()+' '+short(r.url()))})
  const page=await context.newPage()
  context.on('page',p=>bad('Unexpected page '+short(p.url())))
  page.setDefaultTimeout(20000)
  page.on('crash',()=>bad('Renderer crashed'))
  page.on('pageerror',e=>bad(e.stack||e.message))
  page.on('worker',w=>inspect(w.url(),'worker'))
  page.on('console',m=>{
    if(m.type()==='error')bad(m.text())
    if(m.type()==='warning'&&log.warnings.length<20)log.warnings.push(short(m.text()))
  })
  await page.addInitScript(()=>document.addEventListener('webglcontextlost',()=>console.error('Lost WebGL context'),true))
  const cdp=await context.newCDPSession(page)
  const gesture=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,
    touchPoints:points.map(([id,x,y])=>({id,x,y,radiusX:2,radiusY:2,force:.7}))})
  const clean=()=>assert.deepEqual(log.faults,[],device+' '+log.phase)
  const visible=selector=>page.locator(selector).waitFor({state:'visible'})
  const hidden=selector=>page.locator(selector).waitFor({state:'hidden'})
  const hit=selector=>touch?page.tap(selector):page.click(selector)
  const frames=(n=2)=>page.evaluate(async n=>{while(n-->0)await new Promise(requestAnimationFrame)},n)
  const photo=name=>page.screenshot({path:join(dir,name+'.jpg'),quality:89,timeout:20000})
  const map=async()=>{
    await hit('#map')
    await visible('#atlas[open]')
    await frames()
  }
  const button=s=>'#siteList .map-site:text-is("'+s.name+'")'
  const byId=id=>sites.find(s=>s.id===id)
  const choose=async s=>{
    await hit(button(s))
    await hidden('#atlas')
  }

  // Copy before the compositor clears the live GL drawing buffer.
  async function render(label,keep=false){
    const {pixels,...info}=await page.evaluate(async()=>{
      await new Promise(requestAnimationFrame)
      const source=document.querySelector('#garden'),gl=source.getContext('webgl2')
      if(!gl||gl.isContextLost())throw Error('No live WebGL2 context')
      const c=document.createElement('canvas')
      c.width=56
      c.height=40
      const d=c.getContext('2d',{willReadFrequently:true})
      d.drawImage(source,0,0,c.width,c.height)
      const p=d.getImageData(0,0,c.width,c.height).data,pixels=[]
      let sum=0,ss=0
      for(let i=0;i<p.length;i+=4){
        const y=(p[i]+p[i+1]*2+p[i+2])/4
        pixels.push(y)
        sum+=y
        ss+=y*y
      }
      const mean=sum/pixels.length
      return {pixels,mean,dev:Math.sqrt(ss/pixels.length-mean*mean),error:gl.getError(),
        width:gl.drawingBufferWidth,height:gl.drawingBufferHeight}
    })
    log.frames.push({label,...info})
    assert.equal(info.error,0,label+' GL error')
    assert(info.mean>4&&info.mean<251&&info.dev>3&&info.width>160&&info.height>160,label+' blank canvas')
    if(keep)await photo(label)
    clean()
    return {pixels,...info}
  }
  // Read from a 1:1 CPU surface. Repeated getImageData directly on the
  // live maps can force Chrome to change the application's canvas backend.
  await page.addInitScript(()=>{
    window.readMapPixels=c=>{
      const ctx=new OffscreenCanvas(c.width,c.height).getContext('2d',{willReadFrequently:true})
      ctx.drawImage(c,0,0)
      return ctx.getImageData(0,0,c.width,c.height).data
    }
  })
  // Hash only the pigment layer and direction arrow, excluding HTML labels.
  async function ink(which){
    await frames()
    return page.locator(which).evaluate(c=>{
      const data=window.readMapPixels(c)
      let hash=5381,route=0
      for(let i=0;i<data.length;i+=4){
        hash=(Math.imul(33,hash)^data[i])>>>0
        if(data[i]===184&&data[i+1]===54&&data[i+2]===36)route++
      }
      return {hash,route}
    })
  }
  // The all-garden map fits the world with a seven CSS pixel border. Recover
  // the pointer from its fill colour, never from a private camera variable.
  async function position(expected){
    await frames()
    const mark=await page.locator('#large').evaluate((c,[left,top,right,bottom])=>{
      const p=window.readMapPixels(c)
      const w=c.clientWidth,h=c.clientHeight,k=Math.min((w-14)/(right-left),(h-14)/(bottom-top))
      let x=0,y=0,n=0
      const red=new Set()
      for(let i=0;i<p.length;i+=4){
        // The stroke also casts a brown shadow inward, so even the centre
        // of the arrow can be blended. Keep the red route and gate dots out.
        if(p[i]<139||p[i]>189||p[i+1]<45||p[i+1]>51||p[i+2]<29||p[i+2]>34)continue
        red.add(i/4)
      }
      // The white outline separates the pin from the trail tinted by its
      // translucent field of view. Measure only the connected pin interior.
      while(red.size){
        const seed=red.values().next().value,points=[seed]
        red.delete(seed)
        let sx=0,sy=0
        for(const pos of points){
          sx+=pos%c.width+.5
          sy+=Math.floor(pos/c.width)+.5
          for(const j of [pos-1,pos+1,pos-c.width,pos+c.width])
            if(red.delete(j))points.push(j)
        }
        if(points.length>n){n=points.length;x=sx;y=sy}
      }
      if(n<22)throw Error('Missing current-position arrow ('+n+' pixels)')
      return {x:(left+right)/2+(x/n/c.width-.5)*w/k,z:(top+bottom)/2+(y/n/c.height-.5)*h/k,k,n}
    },worldBounds)
    const error=Math.hypot(mark.x-expected[0],mark.z-expected[1])
    assert(error*mark.k<2.5,log.phase+' marker displacement '+error.toFixed(2)+' m '+JSON.stringify(mark))
    return {...mark,error}
  }
  async function zoomPan(){
    const first=await ink('#large')
    const b=await page.locator('.atlas-body').boundingBox()
    const x=b.x+b.width*.5,y=b.y+b.height*.5
    if(touch){
      await gesture('touchStart',[[1,x-20,y]])
      await gesture('touchStart',[[1,x-20,y],[2,x+20,y]])
      for(let i=1;i<=4;i++)await gesture('touchMove',[[1,x-20-i*10,y],[2,x+20+i*10,y]])
      await gesture('touchEnd',[])
    }else{
      await page.mouse.move(x,y)
      await page.mouse.wheel(0,-550)
    }
    await visible('#atlas[open]')
    const second=await ink('#large')
    assert.notEqual(first.hash,second.hash,'Pinch/wheel did not zoom the map')
    assert(await page.isEnabled('#mapOut'))
    if(touch){
      await gesture('touchStart',[[3,x,y]])
      await gesture('touchMove',[[3,x+20,y+8]])
      await gesture('touchMove',[[3,x+51,y+15]])
      await gesture('touchEnd',[])
    }else{
      await page.mouse.down()
      await page.mouse.move(x+51,y+15,{steps:4})
      await page.mouse.up()
    }
    await visible('#atlas[open]')
    assert.notEqual(second.hash,(await ink('#large')).hash,'Drag did not pan the map')
    await hit('#mapAll')
    await frames()
    assert(await page.isDisabled('#mapOut'))
    await position(start)
    await hit('#mapIn')
    await frames()
    assert(await page.isEnabled('#mapOut'))
    await hit('#mapOut')
    await hit('#mapHere')
    assert.notEqual(first.hash,(await ink('#large')).hash,'No location view')
    await hit('#mapAll')
  }
  try{
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:180000})
    await page.waitForSelector('body.ready,#load.failed',{state:'attached',timeout:180000})
    log.readyMs=Date.now()-t
    assert(await page.evaluate(()=>!navigator.onLine))
    assert.equal(page.url(),url)
    clean()
    assert.equal(await page.locator('body.ready').count(),1,await page.textContent('#load .loading-step span'))
    await hidden('#load')
    await visible('#map')
    const day=await render('arrival',true)
    const original=await ink('#mini')
    await hit('#mapScale')
    assert.notEqual((await ink('#mini')).hash,original.hash,'Mini map did not zoom')
    await hit('#mapScale')
    await map()
    log.phase='atlas'
    assert.deepEqual(await page.locator('#siteList .map-site').allTextContents(),sites.map(s=>s.name))
    assert.equal(await page.getAttribute('#directWay','aria-pressed'),'true')
    log.start=await position(start)
    await photo('all-garden')
    await zoomPan()
    for(const name of ['东园','中园','西园','出入','全园']){
      await hit('#areas button:text-is("'+name+'")')
      await frames()
      const names=await page.locator('#siteList .map-site:visible').allTextContents()
      const expected=sites.filter(s=>name==='全园'||(name==='出入'?s.kind==='gate':
        (s.zone||(s.x< -39?'西园':'中园'))===name))
      assert.deepEqual(names,expected.map(s=>s.name),'Directory '+name)
      log.areas[name]=names.length
      if(name==='出入'){
        assert.equal(await page.locator('.map-pin.portal:visible').count(),3)
        await photo('portals')
      }
    }
    if(touch){
      for(const size of [{width:320,height:620},{width:844,height:390},viewport]){
        await page.setViewportSize(size)
        await frames(3)
        const dimensions=await page.locator('#atlas').evaluate(el=>{
          const rect=el.getBoundingClientRect()
          return [rect.left,rect.top,innerWidth-rect.right,innerHeight-rect.bottom,
            el.clientWidth-el.scrollWidth,el.clientHeight-el.scrollHeight]
        })
        assert(dimensions.every(n=>n>=-1),'Clipped dialog '+JSON.stringify({size,dimensions}))
        await position(start)
      }
    }
    await hit('#atlas .close')
    save()

    log.phase='walking'
    await map()
    await hit('#walkWay')
    await choose(byId('lanxue'))
    await visible('#route')
    const distance=async()=>Number((await page.textContent('#route span')).match(/(\d+) 米/)?.[1])
    const before=await distance()
    assert(before>30)
    if(touch){
      const b=await page.locator('#joystick').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2
      await gesture('touchStart',[[4,x,y]])
      await gesture('touchMove',[[4,x,y-b.height*.38]])
    }else await page.keyboard.down('w')
    try{
      await page.waitForFunction(initial=>Number(document.querySelector('#route span').textContent
        .match(/(\d+) 米/)?.[1])<initial-1,before)
    }finally{
      if(touch)await gesture('touchEnd',[])
      else await page.keyboard.up('w')
    }
    log.movement={before,after:await distance()}
    assert(log.movement.after<before)
    await hit('#endWalk')
    await map()
    await hit('#home')
    await hidden('#atlas')
    // Both exits must support walking guidance from the street arrival,
    // independent of the direct-view shortcuts checked below.
    for(const site of [sites[3],byId('exit-east'),byId('exit-south')]){
      log.phase='walk '+site.name
      await map()
      await position(start)
      await hit('#walkWay')
      await choose(site)
      await visible('#route')
      const remaining=await distance()
      assert(remaining>50&&remaining<800)
      assert((await page.textContent('#route span')).includes(site.name))
      const mini=await ink('#mini')
      assert(mini.route>15,'Missing route on mini map')
      await map()
      assert.equal(await page.textContent('.map-site[aria-current=location]'),site.name)
      await hit('#mapAll')
      const mark=await position(start)
      await hit('#mapTrail')
      await hit('#routeOnly')
      await visible('#atlas.route-only #routeOnly[aria-pressed=true]')
      await hidden('#siteList')
      const full=await ink('#large')
      assert(full.route>50,'Missing trail on full map')
      log.routes.push({name:site.name,remaining,mini:mini.route,full:full.route,mark})
      if(site===sites[3])await photo('route')
      await hit('#routeOnly')
      await visible('#siteList')
      await hit('#atlas .close')
      await hit('#endWalk')
      await hidden('#route')
    }
    save()

    // Hold station for each weather transition and read the WebGL canvas
    // itself. A changed weather label alone is insufficient.
    for(const id of [1,2,3,4,5,0]){
      log.phase='weather '+weather[id]
      await hit('#weather')
      await visible('#modes')
      assert.deepEqual(await page.locator('#modes button').allTextContents(),weather)
      await hit('#modes button:nth-child('+(id+1)+')')
      await hidden('#modes')
      assert.equal(await page.textContent('#weather'),weather[id])
      assert.equal(await page.textContent('#modes [aria-pressed=true]'),weather[id])
      await Promise.all([frames(12),page.waitForTimeout(1400)])
      const image=await render('mode-'+id,id===1||id===2)
      const diff=image.pixels.reduce((sum,v,i)=>sum+Math.abs(v-day.pixels[i]),0)/image.pixels.length
      log.weather.push({mode:weather[id],diff,mean:image.mean})
      if(id===1)assert(image.mean<day.mean-4&&diff>7,'Night did not darken the entrance')
      if(id===2)assert(diff>1,'No visible change in rain')
    }
    log.phase='old bridge'
    await map()
    await hit('#bridgeHome')
    await hidden('#atlas')
    await render('bridge',true)
    await map()
    await position(bridgeStart)
    await hit('#directWay')
    for(const [i,s] of sites.entries()){
      log.phase='visit '+s.name
      if(s.kind==='gate'){
        await hit('#areas button:text-is("出入")')
        await frames()
        await hit('.map-pin.portal:text-is("'+s.name+'")')
        await hidden('#atlas')
      }else await choose(s)
      await hidden('#route')
      await visible('#story')
      assert.equal(await page.textContent('#story h2'),s.name)
      const story=(await page.textContent('#story p')).trim()
      assert(story.length>=15,'Missing history for '+s.name)
      if(s.story)assert.equal(story,s.story)
      await render('site-'+(s.id||i),s.id==='exit-east'||s.id==='exit-south')
      await hit('#story .close')
      await hidden('#story')
      await map()
      const mark=await position(s.view)
      log.places.push({name:s.name,mark,characters:story.length})
      clean()
      if(i%5===0)save()
    }
    await hit('#home')
    await hidden('#atlas')
    await map()
    await position(start)
    await hit('#atlas .close')
    await render('return')
    log.phase='offline'
    const external=await page.evaluate(()=>performance.getEntriesByType('resource')
      .filter(r=>!r.name.startsWith('blob:')&&!r.name.startsWith('data:')).map(r=>r.name.slice(0,500)))
    for(const name of external)inspect(name,'resource')
    assert.equal(page.url(),url)
    assert(await page.evaluate(()=>!navigator.onLine))
    assert.equal(log.places.length,30)
    assert.equal(log.weather.length,6)
    assert.equal(log.routes.length,3)
    assert.deepEqual(log.external,[])
    clean()
    log.ok=true
    log.phase='complete'
    console.log(device,'offline OK',log.places.length,'places',log.weather.length,'weather modes',
      log.routes.length,'walks',log.frames.length,'frames',log.requests)
  }catch(error){
    log.failure=String(error.stack||error).slice(0,4000)
    if(!page.isClosed())await photo('failure').catch(()=>{})
    console.error(device,log.phase,log.failure)
  }finally{
    log.elapsedMs=Date.now()-t
    save()
    await context.close()
  }
}
try{
  for(const touch of modes)await run(touch)
  report.ok=report.runs.every(r=>r.ok)
  assert(report.ok,'See '+join(out,'report.json'))
}finally{
  save()
  await browser.close()
}
