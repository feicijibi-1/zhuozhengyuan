// Use a disposable, non-watching server for multi-minute tests. A concurrent
// Blender export must not invalidate the document half-way through a tour.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {views} from '../src/lookouts.js'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'

export async function session(name,run,{width=1280,height=800,touch=false,configure,params,plugins=[]}={}){
  const files='screens/'+name
  assert(/^[a-zA-Z0-9_-]+$/.test(name))
  mkdirSync(files,{recursive:true})
  const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
  const server=await createServer({plugins,logLevel:'error',server:{host:'127.0.0.1',port:5294,watch:null,hmr:false,open:false}})
  let browser
  try{
    await server.listen()
    browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch})
    const faults=new Set()
    page.on('console',msg=>{if(['warning','error'].includes(msg.type()))faults.add(msg.text().slice(0,3200))})
    page.on('pageerror',e=>faults.add(e.message))
    page.on('response',r=>{if(r.status()>=400)faults.add(r.status()+' '+r.url())})
    page.on('crash',()=>faults.add('Renderer process crashed'))
    if(configure)await configure(page)
    const url=new URL(server.resolvedUrls.local[0])
    if(params)url.search=new URLSearchParams(params)
    await page.goto(url.href)
    try{
      await page.waitForSelector('body.ready',{timeout:65000})
    }catch(error){
      const hint=await page.locator('#load').textContent({timeout:1000}).catch(()=>'')
      console.error('Loading failed',hint,Array.from(faults).slice(0,4))
      throw error
    }
    await page.keyboard.press('v')
    await page.evaluate(()=>{
      const gl=garden.renderer.getContext()
      const canvas=document.createElement('canvas')
      canvas.width=96
      canvas.height=54
      const context=canvas.getContext('2d',{willReadFrequently:true})
      const errors=[]
      gl.canvas.addEventListener('webglcontextlost',()=>errors.push('WebGL context lost'))
      const sample=()=>{
        const {camera,walker,world,renderer}=garden
        const {x,y,z}=walker.pos
        if(!world.can(x,z)||Math.abs(camera.position.y-y-1.65)>1e-6||!Number.isFinite(x+y+z))errors.push('Bad camera '+[x,y,z])
        const m=renderer.info.memory
        const error=gl.getError()
        if(error!==gl.NO_ERROR)errors.push('GL error '+error)
        context.drawImage(gl.canvas,0,0,canvas.width,canvas.height)
        const rgba=context.getImageData(0,0,canvas.width,canvas.height).data
        let sum=0,squares=0,white=0,black=0,n=rgba.length/4
        for(let i=0;i<rgba.length;i+=4){
          const l=.2126*rgba[i]+.7152*rgba[i+1]+.0722*rgba[i+2]
          sum+=l;squares+=l*l;white+=l>250;black+=l<3
        }
        const mean=sum/n,sigma=Math.sqrt(Math.max(0,squares/n-mean*mean))
        if(sigma<1.8||black/n>.91||white/n>.94)errors.push('Blank frame '+[mean,sigma])
        const {current:windowView,resident:atlases}=garden.glass
        if(atlases>2)errors.push('Unexpected reflection count '+atlases)
        return {mean,sigma,white:white/n,black:black/n,windowView,atlases,geometry:m.geometries,textures:m.textures,
          programs:renderer.info.programs.length,scale:renderer.getPixelRatio(),draws:renderer.info.render.calls,position:[x,y,z]}
      }
      window.inspectGarden={sample,errors}
    })
    const result=await run(page,files)
    const checks=await page.evaluate(()=>inspectGarden.errors)
    const summary={...result,width,height,touch,faults:[...faults,...checks]}
    writeFileSync(files+'/report.json',JSON.stringify(summary,null,2))
    assert.deepEqual(summary.faults,[])
  }finally{
    await browser?.close()
    await server.close()
  }
}

export async function pan(page,files,seconds=12,shots=views,allWeather=false){
  assert(seconds>=2)
  const report=[]
  for(const [index,[name,view]] of shots.entries()){
    const stats=await page.evaluate(async({view,index,seconds,allWeather})=>{
      const {walker,orientation,sky}=garden
      const [x,z,yaw,pitch]=orientation(view)
      if(!walker.place(x,z,yaw,pitch))throw Error('Cannot stand at '+[x,z])
      const frames=[],samples=[]
      const t0=performance.now()
      let prev=t0,lastCheck=-2,checked=false
      return new Promise(resolve=>{
        function move(t){
          const elapsed=(t-t0)/1000,u=elapsed/seconds
          const phase=u*2*Math.PI
          const period=allWeather?Math.min(5,Math.floor(Math.max(0,u)*6)):index%6
          sky.mode.rain=period===1||period===3
          sky.mode.night=period===2||period===3
          sky.mode.sun=period===4?'dawn':period===5?'dusk':'day'
          if(!checked&&elapsed>.72)frames.push(t-prev)
          checked=false
          prev=t
          if(elapsed-lastCheck>=1.4){
            samples.push(inspectGarden.sample())
            lastCheck=elapsed
            checked=true
          }
          walker.yaw=yaw+Math.sin(phase)*1.45
          walker.pitch=Math.max(-1.32,Math.min(1.32,pitch+.17*Math.sin(phase*2)))
          walker.sync()
          if(u<1)return requestAnimationFrame(move)
          frames.sort((a,b)=>a-b)
          const n=frames.length
          resolve({elapsed,n,meanFPS:n*1000/frames.reduce((t,f)=>t+f,0),p95:frames[Math.floor(.95*n)],
            p99:frames[Math.floor(.99*n)],longFrames:frames.filter(f=>f>=100).length,samples})
        }
        requestAnimationFrame(move)
      })
    },{view,index,seconds,allWeather})
    report.push({name,...stats})
    await page.screenshot({path:files+'/'+name+'.jpg',quality:88})
    const s=stats.samples.at(-1)
    console.log(name,stats.meanFPS.toFixed(1)+' fps','P95',stats.p95?.toFixed(1),'ms',s.textures+' textures',s.programs+' programs')
  }
  const sorted=report.map(s=>s.meanFPS).sort((a,b)=>a-b)
  console.log('Frames',report.reduce((a,b)=>a+b.n,0),'median fps',sorted[Math.floor(sorted.length*.5)].toFixed(1))
  return {test:'turn',seconds,allWeather,report}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const phone=process.argv.includes('--phone')
  const shots=process.argv.includes('--water')?views.filter(([n])=>['pool','lotus-water','ripples','bridge','flower','creek'].includes(n)):views
  await session(process.argv[2]||'survey',(page,files)=>pan(page,files,+(process.argv[3]||12),shots,process.argv.includes('--weather')),
    phone?{width:390,height:844,touch:true}:{})
}
