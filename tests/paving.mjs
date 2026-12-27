// Compare every painted RGBA byte and vertex in a disposable browser context.
// No WebGL renderer or serving game is required for this CPU-only check.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const args=process.argv.slice(2)
const rounds=Number(args.find(v=>v.startsWith('--rounds='))?.split('=')[1]??2)
assert(Number.isInteger(rounds)&&rounds>0&&rounds<=10)
const original=args.includes('--legacy')?'/screens/loops/paving18orig/src/paving.js':'/src/paving.js'
const candidate=args.includes('--staged')?'/screens/paving18work/paving.js':'/src/paving.js'
const probe={name:'isolated-paving-probe',enforce:'pre',
  configureServer(server){
    server.middlewares.use('/paving-probe',(_,res)=>{
      res.setHeader('Content-Type','text/html')
      res.end('<!doctype html><link rel="icon" href="data:,"><title>Paving check</title>')
    })
  },
  load(id){
    const [path,query]=id.split('?')
    const mode=new URLSearchParams(query).get('pavement')
    if(args.includes('--parallel')&&path.endsWith('/src/surfaces.js')){
      return readFileSync('screens/loops/open15c/src/surfaces.js','utf8')
    }
    if(path.endsWith('/src/terrain.js')&&mode){
      const source=mode==='sync'?original:candidate
      return readFileSync('src/terrain.js','utf8').replace("'./paving.js'","'"+source+"?pavement="+mode+"'")
    }
    if(path.endsWith('/screens/loops/paving18orig/src/paving.js')){
      return readFileSync(path,'utf8').replace("'./textures.js'","'/src/textures.js'")
    }
  }
}
const server=await createServer({logLevel:'error',plugins:[probe],
  server:{host:'127.0.0.1',port:5298,watch:null,hmr:false,open:false}})
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome']
  .find(p=>p&&existsSync(p))
const faults=[],measurements=[]
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  browser=await chromium.launch({executablePath,headless:true,args:['--disable-gpu']})
  for(let i=0;i<rounds+2;i++){
    const mode=i<rounds?'thread':i===rounds?'blocked':'detached'
    const page=await browser.newPage({viewport:{width:480,height:320}})
    page.on('pageerror',e=>faults.push(e.message))
    page.on('console',m=>{if(m.type()==='error')faults.push(m.text())})
    page.on('request',r=>{if(new URL(r.url()).origin!==origin)faults.push(r.url())})
    page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
    await page.goto(origin+'/paving-probe')
    const result=await page.evaluate(async({mode,first,candidate})=>{
      const {WalkWorld}=await import('/src/movement.js')
      const {terrain:baseline}=await import('/src/terrain.js?pavement=sync')
      const {terrain:test}=await import('/src/terrain.js?pavement=worker')
      const {preparePaving}=await import(candidate+'?pavement=worker')
      const {surfacesReady}=await import('/src/surfaces.js')
      const check=(ok,why)=>{if(!ok)throw Error(why)}
      let allocated=0,closed=0,transferred=0
      const Native=window.Worker
      window.Worker=class extends Native {
        constructor(...args){
          if(mode==='blocked')throw new DOMException('Probe worker unavailable')
          super(...args)
          allocated++
        }
        postMessage(payload,buffers){
          transferred=buffers.reduce((sum,b)=>sum+b.byteLength,0)
          if(mode==='detached'){
            structuredClone(payload,{transfer:buffers})
            throw new DOMException('Probe disconnected after transfer')
          }
          return super.postMessage(payload,buffers)
        }
        terminate(){closed++;super.terminate()}
      }
      const times={}
      const outputs={}
      for(const key of first?['thread','sync']:['sync','thread']){
        const parallel=key==='thread'
        const pending=parallel&&preparePaving()
        if(parallel&&mode!=='blocked')check(pending===preparePaving(),'duplicate worker')
        await surfacesReady
        const children=[],scene={add:o=>children.push(o)}
        const world=new WalkWorld()
        const t=performance.now()
        if(parallel)test(scene,world)
        else baseline(scene,world)
        const assembled=performance.now()
        const finished=await pending
        const ready=performance.now()
        if(parallel)check(finished===(mode==='thread'),'incorrect fallback '+mode)
        times[key]={main:+(assembled-t).toFixed(2),ready:+(ready-t).toFixed(2)}
        outputs[key]=children
      }
      check(allocated===closed&&closed===(mode==='blocked'?0:1),'worker lifetime')
      let geometry=0,vertices=0
      const images={}
      function equal(a,b,key){
        check(a&&b&&a.constructor===b.constructor&&a.byteLength===b.byteLength,'buffer '+key)
        const x=new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
        const y=new Uint8Array(b.buffer,b.byteOffset,b.byteLength)
        for(let j=0;j<x.length;j++)if(x[j]!==y[j])throw Error(key+' differs at byte '+j)
        return x.length
      }
      const {sync,thread}=outputs
      check(sync.length===thread.length,'element count')
      for(let i=0;i<sync.length;i++){
        const a=sync[i],b=thread[i],left=a.geometry,right=b.geometry
        check(a.name===b.name&&a.material.name===b.material.name,'object identity')
        check(Object.keys(left.attributes).length===Object.keys(right.attributes).length,'attribute count')
        vertices+=left.attributes.position.count
        for(const [name,attribute] of Object.entries(left.attributes)){
          geometry+=equal(attribute.array,right.attributes[name].array,name)
        }
        for(const [key,m,n] of [['index',left,right],['instanceMatrix',a,b],['instanceColor',a,b]]){
          if(m[key]||n[key])geometry+=equal(m[key]?.array,n[key]?.array,key)
        }
        if(!['paving','slab'].includes(a.material.name))continue
        const material=m=>[m.roughness,m.vertexColors,m.normalScale.toArray(),m.customProgramCacheKey()]
        check(JSON.stringify(material(a.material))===JSON.stringify(material(b.material)),'surface properties')
        for(const key of ['map','normalMap']){
          const x=a.material[key],y=b.material[key]
          const flags=m=>[m.name,m.isCanvasTexture,m.wrapS,m.wrapT,m.repeat.toArray(),m.anisotropy,m.colorSpace,
            m.flipY,m.image.width,m.image.height]
          check(JSON.stringify(flags(x))===JSON.stringify(flags(y)),'texture properties')
          check(x!==y&&x.image!==y.image,'shared result')
          const raw=t=>t.image.getContext('2d').getImageData(0,0,t.image.width,t.image.height).data
          images[x.name]=equal(raw(x),raw(y),x.name)
        }
      }
      return {times,transferred,vertices,geometry,images,mode}
    },{mode,first:i%2===0,candidate})
    assert.equal(Object.keys(result.images).length,4)
    assert.equal(Object.values(result.images).reduce((n,v)=>n+v,0),27262976)
    if(mode==='thread')measurements.push(result.times)
    if(i===0)console.log(JSON.stringify(result))
    else console.log(mode,JSON.stringify(result.times))
    assert.deepEqual(faults,[])
    await page.close()
  }
  const med=sample=>{
    const list=sample.sort((a,b)=>a-b)
    return +((list[Math.floor(list.length/2)]+list[Math.ceil(list.length/2)-1])/2).toFixed(2)
  }
  console.log('Median terrain assembly (ms)',med(measurements.map(t=>t.sync.main)),med(measurements.map(t=>t.thread.main)))
  console.log('Including worker completion (ms)',med(measurements.map(t=>t.sync.ready)),med(measurements.map(t=>t.thread.ready)))
}finally{
  await browser?.close()
  await server.close()
}
