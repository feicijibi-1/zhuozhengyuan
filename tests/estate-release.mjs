import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const base=process.env.URL||'http://127.0.0.1:4173/'
const dir='screens/estate-release'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({headless:true,executablePath,args:['--enable-unsafe-swiftshader']})
const results=[]
try{
  const page=await browser.newPage({viewport:{width:1360,height:765}})
  const faults=[]
  page.on('pageerror',e=>faults.push(e.message))
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,256))})
  page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin===new URL(base).origin||['blob:','data:'].includes(url.protocol))return r.continue()
    faults.push('Unexpected request '+url.href)
    return r.abort()
  })
  for(const [label,query] of [['entrance',''],['mesh','?view=stone-lab'],['hybrid','?view=stone-lab&splat=1']]){
    await page.goto(new URL(query,base).href)
    await page.waitForSelector('body.ready',{state:'attached',timeout:95000})
    await page.waitForSelector('#load',{state:'hidden'})
    assert.equal(await page.locator('#siteList .map-site').count(),30)
    if(!query){
      await page.click('#sound')
      await page.waitForFunction(()=>document.querySelector('#sound').getAttribute('aria-pressed')==='true',null,{timeout:8000})
      await page.click('#sound')
    }else await page.keyboard.press('v')
    const stats=await page.evaluate(async()=>{
      for(let i=0;i<8;i++)await new Promise(requestAnimationFrame)
      const canvas=document.querySelector('#garden')
      const gl=canvas.getContext('webgl2')
      const d=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
      d.drawImage(canvas,0,0,80,40)
      const data=d.getImageData(0,0,80,40).data
      let a=0,b=0
      for(let i=0;i<data.length;i+=4){a+=data[i+1];b+=data[i+1]**2}
      const sd=Math.sqrt(b/3200-(a/3200)**2)
      const splat=performance.getEntriesByType('resource').filter(r=>r.name.endsWith('xiuyun.splat')).length
      return {sd,error:gl.getError(),splat,title:document.title}
    })
    assert.equal(stats.error,0)
    assert(stats.sd>10)
    assert.equal(stats.splat,Number(label==='hybrid'))
    await page.screenshot({path:dir+'/'+label+'.jpg',quality:94})
    results.push({label,...stats})
    console.log(label,stats)
    assert.deepEqual(faults,[])
  }
  writeFileSync(dir+'/report.json',JSON.stringify({base,results,faults},null,2))
}finally{await browser.close()}
