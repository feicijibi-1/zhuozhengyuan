// Bake the garden from its actual mesh data. Supply a study label after the
// sun position to try a new volume without replacing the live garden.
import {chromium} from 'playwright-core'
import {existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {suns} from '../src/sun.js'
import {createServer} from 'vite'
const selection=process.argv[2]||'day'
if(!Object.hasOwn(suns,selection))throw Error('Expected day, dawn or dusk')
const label=process.argv[3]
if(label&&!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Invalid study name')
const passes=Number(process.argv[4]||3)
if(!Number.isInteger(passes)||passes<1||passes>5)throw Error('Expected one to five bounces')
const folder=label?'screens/'+label:'public/light'
mkdirSync(folder,{recursive:true})
const server=label?await createServer({logLevel:'error',server:{host:'127.0.0.1',port:5301,watch:null,hmr:false,open:false}}):null
const start=performance.now()
console.log('Bounce profile',selection,passes,folder)
const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
try{
  await server?.listen()
  const page=await browser.newPage({viewport:{width:1080,height:675}})
  if(label&&existsSync(folder+'/sky.volume')){
    await page.route('**/light/sky.volume',route=>route.fulfill({path:folder+'/sky.volume',contentType:'application/octet-stream'}))
  }
  const problems=[]
  page.on('pageerror',e=>problems.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error')problems.push(m.text())
    if(['log','warning','error'].includes(m.type()))console.log(m.text().slice(0,650))
  })
  const url=new URL(server?.resolvedUrls.local[0]||process.env.URL||'http://127.0.0.1:5186')
  url.search='bake=1&source='+selection
  await page.goto(url.href)
  await page.waitForFunction(()=>window.garden?.sky!=null,null,{timeout:60000})
  const packed=await page.evaluate(async passes=>{
    const {bakeIrradiance}=await import('/tools/irradiance.js')
    const bytes=await bakeIrradiance(window.garden,passes)
    const parts=[]
    for(let i=0;i<bytes.length;i+=24576)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
    return parts.join('')
  },passes)
  const raw=Buffer.from(packed,'base64')
  if(problems.length)throw Error(problems.join('\n'))
  if(raw.length!==256*180*24*6)throw Error('Diffuse volume has wrong dimensions')
  const compressed=gzipSync(raw,{level:8})
  writeFileSync(folder+'/'+suns[selection].irradiance+'.volume',compressed)
  console.log('Diffuse field and directional moments:',raw.length,'bytes. Gzip:',compressed.length)
  console.log('Bake seconds',((performance.now()-start)/1000).toFixed(1))
}finally{await browser.close();await server?.close()}
