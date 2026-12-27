import {chromium} from 'playwright-core'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {shoreWidth as W,shoreHeight as H,shoreRate as rate,shoreX as X,shoreZ as Z} from '../src/shore.js'

const id=process.argv[2]
if(id)assert(/^[\w-]+$/.test(id))
const dir=id?'screens/'+id:'public/light'
mkdirSync(dir,{recursive:true})
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
let study
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,480))})
  let url=process.env.URL||'http://127.0.0.1:5186'
  if(id&&process.argv.some(a=>a.startsWith('--versions='))){
    const {studyInputs}=await import('../tests/pinned.mjs')
    const {createServer}=await import('vite')
    const {plugins,configure}=studyInputs('day')
    study=await createServer({plugins,logLevel:'error',server:{host:'127.0.0.1',port:5297,watch:null,hmr:false}})
    await study.listen()
    await configure(page)
    url=study.resolvedUrls.local[0].replace(/\/$/,'')
  }
  await page.goto(url+'/?bake=1')
  await page.waitForFunction(()=>window.garden?.scene,null,{timeout:60000}).catch(error=>{console.error(errors);throw error})
  const summary=await page.evaluate(async()=>{
    const {bakeShore}=await import('/tools/riparian.js')
    const {cells,summary}=bakeShore(garden.scene)
    window.shoreField=cells
    return summary
  })
  console.log('Waterline',summary)
  assert.deepEqual(errors,[])
  const parts=[]
  for(let i=0;i<W*H*4;i+=1024*1024){
    const data=await page.evaluate(i=>{
      const a=window.shoreField.subarray(i,i+1024*1024),parts=[]
      for(let j=0;j<a.length;j+=24576)parts.push(btoa(String.fromCharCode(...a.subarray(j,j+24576))))
      return parts.join('')
    },i)
    parts.push(Buffer.from(data,'base64'))
  }
  const data=Buffer.concat(parts)
  assert.equal(data.length,W*H*4)
  const sample=(x,z)=>{
    const i=(Math.floor((z-Z)*rate)*W+Math.floor((x-X)*rate))*4
    return Array.from(data.subarray(i,i+4))
  }
  const probes=[[-10,-2],[-17,1],[-17,3],[-12,7],[4,10],[20,-13],[-59,-17],[9,-9.4],[9.3,-14.5]]
  const values=probes.map(([x,z])=>[x,z,...sample(x,z)])
  console.log('X Z shade bed occlusion signed',values)
  const zipped=gzipSync(data,{level:9})
  console.log('Field bytes',zipped.length)
  const report=JSON.stringify({...summary,values,bytes:zipped.length},null,2)
  writeFileSync(id?dir+'/waterline.json':'screens/waterline.json',report)
  assert.equal(summary.unclosed,0)
  assert(summary.parts.pier>20&&summary.parts.ashlar>100&&summary.parts['叠石与驳岸']>100)
  assert(summary.exposed>1500&&summary.p99MM<1.4)
  assert(summary.pads>150)
  assert(summary.footings>1000&&summary.highestGap<0,'Unseated underwater footing')
  assert(sample(-17,1)[0]>160&&sample(20,-13)[3]===255)
  writeFileSync(dir+'/pond.volume',zipped)
}finally{await browser.close();await study?.close()}
