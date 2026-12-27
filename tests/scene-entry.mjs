// Compare the two shipped builds, including the initial URL settings.
// No DEV hooks, asset interception, clock overrides or camera placement.
import {chromium} from 'playwright-core'
import {existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const web=process.env.URL||'http://127.0.0.1:4173/'
const local=pathToFileURL(resolve('拙政园漫游-光庭版.html')).href
const dir='screens/entry22'
mkdirSync(dir,{recursive:true})
const entries=[
  ['rain22','rain','烟雨'],['dawnbridge','dawn','晨光'],['furongRound','day','晴昼'],
  ['redbridge','storm','夜雨'],['hallwater','dusk','薄暮'],['isle22','night','夜色']
]
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const viewport={width:1920,height:1080}
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
const results=[],faults=[]
try{
  for(const [view,light,label] of entries){
    const row={view,light,label}
    let reference=null
    for(const source of ['web','offline']){
      const offline=source==='offline'
      const page=await browser.newPage({viewport,offline})
      const url=new URL(offline?local:web)
      url.search=new URLSearchParams({view:'scene-'+view,light})
      const id=light+'-'+source
      page.on('crash',()=>faults.push('crash '+id))
      page.on('pageerror',error=>faults.push([id,error.message]))
      page.on('console',m=>{if(m.type()==='error')faults.push([id,m.text().slice(0,300)])})
      page.on('response',r=>{if(r.status()>=400)faults.push([id,r.status(),r.url()])})
      await page.route('**/*',route=>{
        const uri=new URL(route.request().url())
        if(['data:','blob:'].includes(uri.protocol)||(offline?uri.href===url.href:uri.origin===url.origin))return route.continue()
        faults.push([id,uri.href.slice(0,200)])
        return route.abort()
      })
      await page.goto(url.href,{timeout:90000,waitUntil:'domcontentloaded'})
      await page.waitForSelector('body.ready',{state:'attached',timeout:95000})
      await page.waitForSelector('#load',{state:'hidden'})
      assert.equal(await page.textContent('#weather'),label)
      assert.equal(await page.locator('#siteList .map-site').count(),30)
      await page.keyboard.press('v')
      const check=await page.evaluate(async()=>{
        const canvas=document.querySelector('#garden'),gl=canvas.getContext('webgl2')
        const sample=document.createElement('canvas')
        sample.width=80;sample.height=45
        const ctx=sample.getContext('2d',{willReadFrequently:true})
        ctx.imageSmoothingQuality='high'
        // Allow the rain film to form before comparing two independent starts.
        const until=performance.now()+2500
        do await new Promise(requestAnimationFrame);while(performance.now()<until)
        ctx.drawImage(canvas,0,0,80,45)
        const bytes=ctx.getImageData(0,0,80,45).data
        const pixels=[]
        for(let i=0;i<bytes.length;i+=4)pixels.push(.2126*bytes[i]+.7152*bytes[i+1]+.0722*bytes[i+2])
        const mean=pixels.reduce((s,x)=>s+x,0)/pixels.length
        const sigma=Math.sqrt(pixels.reduce((s,x)=>s+(x-mean)**2,0)/pixels.length)
        return {mean,sigma,pixels,size:[canvas.width,canvas.height],error:gl.getError()}
      })
      const {pixels,...measurement}=check
      assert.equal(measurement.error,0,id)
      assert(measurement.sigma>4,id)
      await page.screenshot({path:dir+'/'+id+'.jpg',quality:97})
      if(reference)row.meanError=pixels.reduce((s,x,i)=>s+Math.abs(reference[i]-x),0)/pixels.length
      else reference=pixels
      row[source]=measurement
      await page.close()
      console.log(id,measurement.mean.toFixed(2),measurement.sigma.toFixed(2))
      assert.deepEqual(faults,[])
    }
    results.push(row)
    assert(row.meanError<18,'Check for an incorrect starting position or lighting in '+view+' '+row.meanError)
  }
}finally{
  writeFileSync(dir+'/report.json',JSON.stringify({viewport,results,faults},null,2))
  await browser.close()
}
console.log('Pairs',results.length,'worst difference',Math.max(...results.map(s=>s.meanError)))
