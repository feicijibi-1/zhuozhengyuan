import {chromium} from 'playwright-core'
import {existsSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {bands,resolution,cols,rows,left,top} from '../src/earshot.js'
import assert from 'node:assert/strict'
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,480))})
  await page.goto((process.env.URL||'http://127.0.0.1:5186')+'/?bake=1')
  await page.waitForFunction(()=>window.garden?.scene||document.querySelector('#load.failed'),null,{timeout:60000})
  assert.deepEqual(errors,[])
  const {image,counts,cuts}=await page.evaluate(async()=>{
    const {acousticSections}=await import('/tools/sections.js')
    const {bytes,counts,cuts}=acousticSections(garden.scene)
    const parts=[]
    for(let i=0;i<bytes.length;i+=24576)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
    return {image:parts.join(''),counts,cuts}
  })
  const data=Buffer.from(image,'base64')
  const get=(x,z)=>data[Math.floor((z-top)*resolution)*cols+Math.floor((x-left)*resolution)]
  const cross=z=>Array.from({length:15},(_,i)=>get(-39+(i-7)/resolution,z))
  const doorway=cross(-6),partition=cross(5)
  const summary={counts,cuts,doorway,partition,bands,occupied:data.filter(v=>v).length}
  console.log(summary)
  assert.deepEqual(errors,[])
  assert.equal(data.length,cols*rows)
  assert(counts.house>1000&&counts.wall>100&&counts.stone>50)
  assert(cuts.every(n=>n>250))
  assert(!doorway.some(v=>v&2)&&partition.some(v=>v&2))
  const file=gzipSync(data,{level:9})
  writeFileSync('public/light/baffles.volume',file)
  writeFileSync('screens/sound-field.json',JSON.stringify({...summary,bytes:file.length},null,2))
  console.log('Acoustic sections',file.length,'bytes')
}finally{await browser.close()}
