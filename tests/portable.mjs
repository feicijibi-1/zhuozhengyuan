// Exercise the production build like a visitor using its visible controls.
// The browser runs without the developer scene hooks, from the same standalone
// file server that is included in the extracted viewing package.
import {chromium} from 'playwright-core'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {sites} from '../src/plan.js'
import assert from 'node:assert/strict'

const touch=process.argv.includes('--touch')
const quick=process.argv.includes('--quick')
const unpacked=process.argv.includes('--unpacked')
const archive=process.argv.find(s=>s.startsWith('--folder='))?.slice(9)||'previewQA15'
assert(/^[a-zA-Z0-9_-]+$/.test(archive))
const {localViewer}=await import(unpacked?'../screens/loops/'+archive+'/tools/local-preview.mjs':'../tools/local-preview.mjs')
const folder='screens/'+(process.argv[2]||'portable')
mkdirSync(folder,{recursive:true})
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const {server,url,routes}=await localViewer()
const checks=[],faults=[],requests=new Set()
const started=Date.now()
let browser
try{
  for(const [key,path] of routes){
    const response=await fetch(url+key)
    assert.equal(response.status,200,key)
    assert(Buffer.from(await response.arrayBuffer()).equals(readFileSync(path)),key)
  }
  console.log('Local files verified',routes.size)
  browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
  const viewport=touch?{width:390,height:844}:{width:1280,height:800}
  const page=await browser.newPage({viewport,hasTouch:touch})
  page.on('console',msg=>{if(['error','warning'].includes(msg.type()))faults.push(msg.text().slice(0,350))})
  page.on('pageerror',msg=>faults.push(msg.message))
  page.on('crash',()=>faults.push('Crash'))
  page.on('requestfailed',r=>faults.push('Failed to load '+r.url()))
  page.on('response',r=>{
    const asset=new URL(r.url())
    // GLB image views use same-origin blob URLs without an HTTP request.
    if(r.status()>=400||asset.origin!==url)faults.push(r.status()+' '+r.url())
    if(asset.protocol==='http:')requests.add(asset.pathname)
  })
  await page.goto(url+'/seasons.html')
  await page.locator('#left').evaluate(el=>el.decode())
  const click=async loc=>touch?loc.tap():loc.click()
  const hit=selector=>click(page.locator(selector))
  await hit('#morning')
  await page.waitForSelector('body.ready',{timeout:75000})
  page.setDefaultTimeout(8000)
  assert.equal(await page.locator('#weather').textContent(),'晨光')
  assert.equal(await page.evaluate(()=>typeof window.garden?.scene),'undefined')
  await page.evaluate(()=>{
    const canvas=document.querySelector('#garden')
    window.failures=[]
    canvas.addEventListener('webglcontextlost',()=>failures.push('lost'))
    const gl=canvas.getContext('webgl2')
    window.sampleDisplay=()=>new Promise(finish=>requestAnimationFrame(()=>{
      const mini=document.createElement('canvas')
      mini.width=72
      mini.height=42
      const view=mini.getContext('2d')
      view.drawImage(canvas,0,0,mini.width,mini.height)
      const data=view.getImageData(0,0,mini.width,mini.height).data
      let energy=0,mean=0
      for(let i=0;i<data.length;i+=4){
        const c=(data[i]+data[i+1]*2+data[i+2])*.25
        energy+=c*c
        mean+=c
      }
      mean/=mini.width*mini.height
      const dev=Math.sqrt(energy/(mini.width*mini.height)-mean*mean)
      finish({mean,dev,errors:[...failures],error:gl.getError(),width:canvas.width,height:canvas.height,
        heap:performance.memory?.usedJSHeapSize||0,fps:document.querySelector('#fps').textContent})
    }))
  })
  await page.keyboard.press('p')
  const weather=['晴昼','夜色','烟雨','夜雨','晨光','薄暮']
  const seen=Array.from({length:sites.length},()=>new Set())
  let done=0
  for(let pass=0;pass<(quick?1:6);pass++){
    for(let i=0;i<sites.length;i++){
      const site=pass%2===1?sites.length-1-i:i
      const id=(site+pass)%weather.length
      await hit('#map')
      await page.waitForSelector('#atlas[open]')
      await click(page.locator('.map-site').nth(site))
      await page.waitForSelector('#story:visible')
      const title=await page.locator('#story h2').textContent()
      assert.equal(title,sites[site].name)
      await hit('#story .close')
      await hit('#weather')
      await click(page.locator('#modes button').nth(id))
      assert.equal(await page.locator('#weather').textContent(),weather[id])
      await page.waitForTimeout(1150)
      if(!touch){
        await page.keyboard.down(pass%2?'ArrowRight':'ArrowLeft')
        await page.waitForTimeout(400)
        await page.keyboard.up(pass%2?'ArrowRight':'ArrowLeft')
      }
      if(!quick)await page.waitForTimeout(3150)
      const info=await page.evaluate(()=>sampleDisplay())
      assert(info.dev>3&&info.mean>6&&info.mean<250)
      assert.equal(info.error,0)
      assert.deepEqual(info.errors,[])
      assert.deepEqual(faults,[])
      seen[site].add(id)
      checks.push({site:title,weather:weather[id],...info})
      done++
      if(pass===0||pass===5)await page.screenshot({path:folder+'/'+pass+'-'+site+'.jpg',quality:90})
      const elapsed=(Date.now()-started)/1000
      writeFileSync(folder+'/report.json',JSON.stringify({touch,unpacked,checks,elapsed,files:routes.size,requests:[...requests],faults},null,2))
      if(done%8===0)console.log('Passed',done,'visit and weather combinations in',elapsed.toFixed(1)+'s')
    }
  }
  assert(seen.every(set=>set.size===(quick?1:6)))
  const models=[...routes.keys()].filter(url=>url.endsWith('.glb')).sort()
  assert(models.length>=13)
  assert.deepEqual([...requests].filter(url=>url.endsWith('.glb')).sort(),models)
  assert.equal([...requests].filter(url=>url.startsWith('/light/garden')).length,6)
  assert.deepEqual(faults,[])
  console.log('Local browser preview passed',checks.length,'visits. No network or console errors.')
}finally{
  await browser?.close()
  server.closeAllConnections()
  server.close()
}
