// For a study run: node tools/estate-radiance.mjs study22 256 192 3
// Resume the identical dataset after interruption with --resume.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync,writeFileSync,readFileSync,mkdirSync,renameSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {patches} from '../src/light-layout.js'
import {studyInputs,option} from '../tests/pinned.mjs'
import assert from 'node:assert/strict'
import {suns} from '../src/sun.js'
const label=process.argv[2]
assert(/^[a-zA-Z0-9_-]+$/.test(label))
const root='screens/'+label
mkdirSync(root,{recursive:true})
const samples=Number(process.argv[3]||512),rays=Number(process.argv[4]||256),passes=Number(process.argv[5]||3)
const resolution=Number(option('resolution')||3072)
const profiles=(option('sun')||'day,dawn,dusk').split(',')
const scatterRays=Number(option('scatter')||Math.floor(rays/2))
const selected=patches.filter(p=>!option('tiles')||option('tiles').split(',').includes(String(p.id)))
assert(selected.length&&profiles.every(id=>id==='sky'||Object.hasOwn(suns,id)))
for(const [n,a,b] of [[samples,64,4096],[rays,32,1024],[scatterRays,16,512],[passes,1,5],[resolution,1024,6144]])
  assert(Number.isSafeInteger(n)&&n>=a&&n<=b)
const resume=process.argv.includes('--resume')
const {plugins,configure}=studyInputs('day')
const server=await createServer({plugins,logLevel:'error',server:{host:'127.0.0.1',port:5312,watch:null,hmr:false,open:false}})
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
const logPath=root+'/bake.json'
const phase=Number(option("phase")||0)
assert(Number.isInteger(phase)&&phase>=0&&phase<=8)
const params={phase,samples,rays,scatterRays,passes,resolution,versions:option('versions')||null}
const log=resume&&existsSync(logPath)?JSON.parse(readFileSync(logPath)):({params,tiles:{},started:new Date()})
assert.deepEqual(log.params,params,'Study settings changed. Choose a fresh output directory')
const hash=b=>createHash('sha256').update(b).digest('hex')
let messages=[]
function save(){writeFileSync(logPath,JSON.stringify(log,null,2))}
const start=Date.now()
async function processPatch(spec){
  const names=['sky',...profiles.filter(p=>p!=='sky')]
  const path=name=>root+'/'+name+'-'+spec.id+'.raw'
  const history=log.tiles[spec.id]??={}
  const done=name=>resume&&history[name]&&existsSync(path(name))&&history[name].digest===hash(readFileSync(path(name)))
  if(names.every(done))return
  const page=await browser.newPage({viewport:{width:860,height:540}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text().slice(0,780))
    if(m.type()==='log')messages.push(m.text().slice(0,280))
  })
  try{
    await configure(page)
    await page.goto(server.resolvedUrls.local[0]+'?bake=1')
    await page.waitForFunction(()=>window.garden?.scene,null,{timeout:95000})
    assert.deepEqual(errors,[])
    for(const name of names){
      if(done(name)){
        if(name==='sky'){
          const data=readFileSync(path(name))
          await page.evaluate(text=>{window.access=Uint8Array.from(atob(text),c=>c.charCodeAt(0))},data.toString('base64'))
        }
        continue
      }
      const t=Date.now()
      messages=[]
      const out=await page.evaluate(async ({spec,params,name})=>{
        let bytes
        if(name==='sky'){
          const {skyPatch}=await import('/tools/sky-patches.js')
          window.access=bytes=await skyPatch({...spec,...params})
        }else{
          const {bouncePatch}=await import('/tools/irradiance.js')
          const {suns,direction}=await import('/src/sun.js')
          const profile=suns[name]
          bytes=bouncePatch(garden,window.access,{...spec,...params,profile,sun:direction(profile)})
        }
        const parts=[]
        for(let i=0;i<bytes.length;i+=24576)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
        return parts.join('')
      },{spec,params,name})
      assert.deepEqual(errors,[])
      const data=Buffer.from(out,'base64')
      assert.equal(data.length,256*180*24*(name==='sky'?10:6))
      let low=0,high=0
      for(let i=0;i<256*180*24;i+=17){
        if(data[i]<42)low++
        if(data[i]>90)high++
      }
      assert(low>10&&high>10,'No light range at '+name+' '+spec.id)
      writeFileSync(path(name)+'.partial',data)
      renameSync(path(name)+'.partial',path(name))
      const seconds=(Date.now()-t)/1000
      history[name]={seconds,low,high,digest:hash(data),messages}
      save()
      console.log(spec.id,name,seconds.toFixed(2),'seconds',Math.round((Date.now()-start)/1e3),'total')
    }
  }catch(error){console.error(errors,messages.slice(-5));throw error}
  finally{await page.close()}
}
try{
  await server.listen()
  console.log('Local illumination',label,params)
  for(const spec of selected)await processPatch(spec)
  log.finished=new Date()
  save()
}finally{await browser.close();await server.close()}
