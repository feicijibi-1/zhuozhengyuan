import {views} from '../src/lookouts.js'
import { chromium } from 'playwright-core'
import { existsSync,mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
const azimuth=process.argv[3]
const folder='screens/'+(process.argv[2]||'details')
mkdirSync(folder,{recursive:true})
const faults=[]
const quick=process.argv.includes('--light')
const width=quick?1120:1536
try{
  const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}})
  page.on('console',m=>{if(['warning','error'].includes(m.type())){faults.push(m.text());console.log(m.text().slice(0,400))}})
  page.on('pageerror',e=>{console.warn(e.message);faults.push(e.message)})
  const root=process.env.URL||'http://127.0.0.1:5186'
  const url=new URL(root)
  if(azimuth&&Number.isFinite(+azimuth))url.searchParams.set('azimuth',azimuth)
  if(process.argv.includes('--direct'))url.searchParams.set('indirect','0')
  await page.goto(url.href)
  await page.waitForSelector('body.ready',{timeout:45000})
  await page.keyboard.press('v')
  assert(await page.isHidden('#hud'))
  const ponds=process.argv.includes('--ponds')
  const compare=process.argv.includes('--indoor')
  for(const [name,view] of ponds?views.slice(-3):compare?views.filter(([name])=>['tower','passage','hall','tea','bridge','carving','autumn-window'].includes(name)):quick?views.slice(0,3):views){
    const placed=await page.evaluate(view=>{
      const {walker,orientation,camera}=garden
      return walker.place(...orientation(view))&&Math.abs(camera.position.y-walker.pos.y-1.65)<.00001
    },view)
    if(!placed){faults.push(name+' position');continue}
    await page.waitForTimeout(370)
    await page.screenshot({path:folder+'/'+name+'.jpg',quality:95})
  }
  await page.keyboard.press('Escape')
  assert(await page.isVisible('#hud'))
  assert.deepEqual(faults,[])
  console.log('Camera positions, V and Esc, rendering OK',folder)
}finally{await browser.close()}
