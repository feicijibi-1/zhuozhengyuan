import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {lookout} from '../src/lookouts.js'

const folder=resolve(process.argv[2]||'.')
const frames=JSON.parse(readFileSync(join(folder,'screens/vistas16/report.json'))).frames
const url=pathToFileURL(join(folder,'screens/vistas16/园中二十四景.html')).href
const out='screens/'+(process.argv[2]?'bookUnpacked':'book18')
mkdirSync(out,{recursive:true})
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>p&&existsSync(p))
const browser=await chromium.launch({executablePath,headless:true})
try{
  const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:1366,height:864}})
  const errors=[],seen=new Set(),links=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text())})
  page.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))errors.push(r.url())})
  page.setDefaultTimeout(7000)
  await page.goto(url)
  await page.locator('#image').evaluate(el=>el.decode())
  await page.screenshot({path:out+'/opening.jpg',quality:92})
  for(let i=0;i<frames.length;i++){
    const [img,width,height,to]=await page.evaluate(async()=>{
      const p=document.getElementById('image')
      await p.decode()
      return [p.src,p.naturalWidth,p.naturalHeight,document.getElementById('visit').href]
    })
    assert.equal(width,2560)
    assert.equal(height,1440)
    const id=img.split('/').at(-1).slice(0,-4)
    const record=frames.find(f=>f.id===id)
    assert(record)
    assert.equal(record.eye,1.65)
    seen.add(id)
    const target=new URL(to)
    assert.equal(fileURLToPath(target),join(folder,'拙政园漫游-荷风写实版.html'))
    assert(existsSync(fileURLToPath(target)))
    assert.equal(target.searchParams.get('light'),record.light)
    const key=target.searchParams.get('view')
    const [x,z]=lookout(key)
    const delta=Math.hypot(record.view[0]-x,record.view[1]-z)
    assert(delta<=11)
    links.push({id,key,light:record.light,offset:delta})
    await page.keyboard.press('ArrowRight')
  }
  assert.equal(seen.size,24)
  for(const [width,height] of [[320,620],[390,844],[568,320],[740,360],[750,940],[1366,864]]){
    await page.setViewportSize({width,height})
    await page.tap('#book')
    assert.equal(await page.locator('dialog[open] #list button').count(),24)
    await page.locator('#list button').nth(13).tap()
    assert.equal(await page.textContent('#title'),'树杪看塔')
    await page.locator('#image').evaluate(el=>el.decode())
    await page.tap('#prev')
    assert.equal(await page.textContent('#title'),'一窗远借')
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight&&
      document.getElementById('image').clientHeight>140))
    if(width===390){
      await page.locator('#film button').first().tap()
      await page.locator('#image').evaluate(el=>el.decode())
      assert.equal(await page.textContent('#title'),'柳下初晴')
      await page.evaluate(async()=>{
        const thumbs=Array.from(document.querySelectorAll('#film button'))
        await Promise.all(thumbs.slice(0,8).map(item=>item.firstChild.decode()))
        for(const item of thumbs){
          const parent=item.getBoundingClientRect(),child=item.firstChild.getBoundingClientRect()
          if(child.top<parent.top-1||child.bottom>parent.bottom+1)throw Error('Thumbnail is outside its button')
        }
      })
      await page.screenshot({path:out+'/narrow.jpg',quality:90})
    }
  }
  const landing=[]
  for(const [id,name,key] of [['borrowed','晴昼','wuzhu'],['silk','晨光','bridge'],['study','薄暮','hall']]){
    await page.goto(url+'#'+id)
    await page.waitForFunction(name=>document.getElementById('image')?.src.endsWith('/'+name+'.jpg'),id)
    await page.click('#visit')
    await page.waitForSelector('body.ready',{timeout:65000})
    assert.equal(await page.textContent('#weather'),name)
    assert.equal(new URL(page.url()).searchParams.get('view'),key)
    await page.click('#map')
    await page.waitForSelector('#atlas[open]')
    const point=await page.locator('#large').evaluate(c=>{
      const {width,height}=c
      const copy=document.createElement('canvas')
      copy.width=width
      copy.height=height
      const g=copy.getContext('2d',{willReadFrequently:true})
      g.drawImage(c,0,0)
      const p=g.getImageData(0,0,width,height).data
      let count=0,x=0,z=0
      for(let i=0;i<p.length;i+=4){
        if(p[i]!==189||p[i+1]!==51||p[i+2]!==34)continue
        count++
        x+=(i/4)%width+.5
        z+=Math.floor(i/4/width)+.5
      }
      return [x/count*136/width-81,z/count*96/height-48]
    })
    const [x,z]=lookout(key)
    assert(Math.hypot(point[0]-x,point[1]-z)<.65)
    assert(await page.evaluate(()=>!navigator.onLine))
    landing.push({id,name,key,point})
  }
  assert.deepEqual(errors,[])
  writeFileSync(out+'/report.json',JSON.stringify({links,landing,errors},null,2))
  console.log('24 full-size photographs and offline links, six viewports, three playable arrivals verified.',landing)
}finally{await browser.close()}
