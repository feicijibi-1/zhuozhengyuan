// Compare locally, without the preview server, directly from the extracted folder.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const root=process.argv[2]||'dist'
const galleries=['seasons.html','realism.html'].map(file=>resolve(root,file))
for(const file of galleries)assert(existsSync(file))
const path=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const browser=await chromium.launch({headless:true,executablePath:path})
try{
  const context=await browser.newContext({offline:true,viewport:{width:1180,height:754}})
  const page=await context.newPage()
  const faults=[]
  page.on('pageerror',err=>faults.push(err.message))
  page.on('console',m=>{if(['warning','error'].includes(m.type()))faults.push(m.text())})
  page.on('request',request=>{if(request.url().startsWith('http'))faults.push(request.url())})
  const unique=new Set()
  for(const file of galleries){
    await page.goto(pathToFileURL(file).href)
    const nav=page.locator('nav button')
    assert.equal(await nav.count(),19)
    for(const type of ['#times','#versions']){
      await page.click(type)
      for(let i=0;i<19;i++){
        await nav.nth(i).click()
        const ids=await page.evaluate(async()=>{
          const pictures=[document.querySelector('#left'),document.querySelector('#right')]
          await Promise.all(pictures.map(el=>el.decode()))
          return pictures.map(el=>[el.src,el.naturalWidth,el.naturalHeight])
        })
        for(const [src,w,h] of ids){
          assert(src.startsWith('file:'))
          assert.equal(w,1536)
          assert.equal(h,864)
          unique.add(src)
        }
      }
    }
  }
  assert.equal(unique.size,95)
  assert.deepEqual(faults,[])
  console.log('Offline file viewer opened 95 local images across two galleries. No server requests or browser errors.')
}finally{await browser.close()}
