import {chromium} from 'playwright-core'
import {foliageViews} from '../src/lookouts.js'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const source=process.env.PREVIEW_URL||'http://127.0.0.1:4173'
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(f=>f&&existsSync(f))
const out='screens/leaf19gallery'
mkdirSync(out,{recursive:true})
const [before,after]=['before','after'].map(set=>JSON.parse(readFileSync('screens/leaf19'+set+'/report.json')))
const errors=[],checks=[]
const browser=await chromium.launch({executablePath,headless:true})
try{
  for(const offline of [false,true]){
    const page=await browser.newPage({offline,viewport:offline?{width:390,height:844}:{width:1410,height:865},hasTouch:offline})
    page.setDefaultTimeout(9500)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text())})
    page.on('requestfailed',r=>errors.push(r.url().slice(0,180)))
    page.on('request',r=>{if(offline&&/^https?:/.test(r.url()))errors.push(r.url())})
    await page.goto(offline?pathToFileURL('枝叶对比.html').href:source+'/leaves.html')
    const picker=page.locator('nav button')
    assert.equal(await picker.count(),foliageViews.length)
    for(const [i,[id,title,view,zoom]] of foliageViews.entries()){
      const [old,now]=[before,after].map(set=>set.results.find(item=>item.name===id))
      for(const record of [old,now]){
        assert.deepEqual(record.view,view)
        assert(Math.abs(record.eye-1.65)<1e-5)
        assert(Math.abs(record.zoom-zoom)<.01)
      }
      assert.equal(old.yaw,now.yaw)
      assert.equal(old.pitch,now.pitch)
      if(offline)await picker.nth(i).tap()
      else await picker.nth(i).click()
      const state=await page.evaluate(async()=>{
        const images=[document.getElementById('left'),document.getElementById('right')]
        await Promise.all(images.map(img=>img.decode()))
        return {links:images.map(img=>[img.src,img.naturalWidth,img.naturalHeight]),
          to:document.getElementById('enter').href,wide:document.documentElement.scrollWidth>innerWidth}
      })
      assert(!state.wide)
      for(const [k,set] of ['before','after'].entries()){
        const [url,w,h]=state.links[k]
        assert(url.endsWith('/screens/leaf19'+set+'/'+id+'.jpg'),url)
        assert(w===1280&&h===800)
      }
      assert.equal(new URL(state.to).searchParams.get('view'),'leaf-'+id)
      if(!i)await page.screenshot({path:out+(offline?'/mobile.jpg':'/desktop.jpg'),quality:91})
    }
    const index=offline?6:0
    const [name,,,zoom]=foliageViews[index]
    await picker.nth(index).click()
    await page.click('#enter')
    await page.waitForSelector('body.ready',{timeout:80000})
    assert.equal(new URL(page.url()).searchParams.get('view'),'leaf-'+name)
    const mag=page.locator('#magnification')
    await mag.waitFor({state:'visible'})
    assert(Math.abs(parseFloat(await page.textContent('#magnification span'))-zoom)<.06)
    if(offline)await mag.tap()
    else await page.keyboard.press('Escape')
    await mag.waitFor({state:'hidden'})
    await page.click('#map')
    await page.waitForSelector('#atlas[open]')
    checks.push({offline,name,zoom,pairs:foliageViews.length})
    await page.close()
  }
  assert.deepEqual(errors,[])
  console.log('Paired viewpoints, offline and local entry, lens reset and map checked',checks)
}finally{
  writeFileSync(out+'/report.json',JSON.stringify({checks,errors},null,2))
  await browser.close()
}
