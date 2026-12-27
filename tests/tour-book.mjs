import {chromium} from 'playwright-core'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {keys} from '../tools/book-scenes.mjs'

const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const local=pathToFileURL(resolve('拙政园漫游-光庭对照.html')).href
const url=process.env.URL||'http://127.0.0.1:4173/'
const dir='screens/journal-audit'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({headless:true,executablePath,args:['--enable-unsafe-swiftshader']})
const results=[],faults=[]
try{
  for(const [width,height] of [[1456,900],[390,844],[320,640],[857,600]]){
    const mobile=width<600
    const source=width===857?new URL('journal.html',url).href:local
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile})
    page.on('pageerror',e=>faults.push(e.message))
    page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,256))})
    page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
    if(source===local)await page.context().setOffline(true)
    await page.goto(source+'#furongRound')
    await page.waitForFunction(()=>document.querySelectorAll('.rail button').length>0)
    const btns=page.locator('.rail button')
    assert.equal(await btns.count(),keys.length)
    const check=async key=>{
      const result=await page.evaluate(async()=>{
        await document.fonts.ready
        const [a,b]=[document.getElementById('past'),document.getElementById('current')]
        await Promise.all([a.decode(),b.decode()])
        return {size:[a.naturalWidth,b.naturalWidth,a.naturalHeight,b.naturalHeight],
          id:location.hash.slice(1),link:document.getElementById('walk').href,
          page:document.documentElement.scrollWidth,pressed:document.querySelectorAll('[aria-current=true]').length,
          text:document.querySelector('h2').textContent}
      })
      assert.deepEqual(result.size,[1920,1920,1080,1080])
      assert.equal(result.id,key)
      assert.equal(result.pressed,1)
      assert(result.page<=width,width+' width overflow')
      assert.equal(new URL(result.link).searchParams.get('view'),'scene-'+key)
      if(source===local)assert(decodeURI(result.link).includes('拙政园漫游-光庭版.html?'))
    }
    await check(keys[0])
    await page.screenshot({path:dir+'/'+width+'.jpg',quality:94,fullPage:true})
    for(let i=0;i<keys.length;i++){
      if(mobile)await btns.nth(i).tap()
      else await btns.nth(i).click()
      await check(keys[i])
    }
    await page.click('#next')
    await check(keys[0])
    await page.click('#prev')
    await check(keys.at(-1))
    const reveal=page.locator('#reveal')
    const box=await reveal.boundingBox()
    if(mobile)await page.touchscreen.tap(box.x+box.width*.72,box.y+box.height*.45)
    else{
      await page.mouse.move(box.x+box.width*.4,box.y+box.height*.5)
      await page.mouse.down()
      await page.mouse.move(box.x+box.width*.72,box.y+box.height*.5,{steps:10})
      await page.mouse.up()
    }
    const pct=+(await reveal.inputValue())
    assert(Math.abs(pct-72)<2)
    await reveal.press('ArrowLeft')
    assert(Math.abs(Number(await reveal.inputValue())-pct+2)<.11)
    await page.click('#reset')
    assert.equal(await reveal.inputValue(),'40')
    await btns.nth(keys.indexOf('rearRain')).click()
    await check('rearRain')
    await page.screenshot({path:dir+'/rain'+width+'.jpg',quality:93,fullPage:true})
    if(process.argv.includes('--enter')&&[1456,390,857].includes(width)){
      await page.click('#walk')
      await page.waitForSelector('body.ready',{state:'attached',timeout:95000})
      await page.waitForSelector('#load',{state:'hidden'})
      await page.waitForTimeout(800)
      await page.screenshot({path:dir+'/enter'+width+'.jpg',quality:93})
    }
    results.push({width,height,pct,pairs:keys.length,offline:source===local})
    await page.close()
    console.log(width,'ok')
  }
}finally{
  writeFileSync(dir+'/test.json',JSON.stringify({results,faults},null,2))
  await browser.close()
}
assert.deepEqual(faults,[])
