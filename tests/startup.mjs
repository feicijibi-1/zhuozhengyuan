// Time-to-view and time-to-first-turn. The sampling loop does not read
// pixels synchronously or insert gl.finish() calls into the frame stream.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {option,studyInputs} from './pinned.mjs'

const folder='screens/'+(process.argv[2]||'startup')
const touch=process.argv.includes('--touch')
const all=process.argv.includes('--all')
const repetitions=+(process.argv[3]||1)
assert(Number.isInteger(repetitions)&&repetitions>0&&repetitions<=6)
const {versions,plugins,configure}=studyInputs('day')
const detailed=process.argv.includes('--profile')
if(detailed)plugins.push({name:'startup-breakdown',transform(code,id){
  if(!id.endsWith('/src/main.js'))return
  // Insert isolated User Timing marks. Normal entry and build remain unchanged.
  const marks={
    renderer:'const renderer=new T.WebGLRenderer',
    begin:'const rainCover=shelter()',terrain:'terrain(scene,world)',
    buildings:'const lamps=architecture(',walls:'walls(scene,world)',
    trees:'const trees=landscape(',hills:'const mountSummits=raiseHills(',
    surfaces:'const surfaces=await detail',rocks:'rocks(scene,world,',
    understory:'groundcover(scene)',lotus:'lotus(scene)',assets:'const [{hdr,',
    summits:'mountSummits(await summits,',roof:'const roofMap=await rainCover',
    sky:'const sky=atmosphere(',lamps:'const {update:updateLamps,',contact:'const draw=contactPass(',
    windows:'const glass=await windows',patina:'ageBuildings(scene,surfaces)',
    light:'ambientVisibility(scene,mask,',walker:'const walker=new Walker(',
    prime:'await sky.prime()',layout:'let scale=1',prepass:'sky.update(performance.now()*.001,0)',
    shaders:'await draw.prepare(scene)',beforeFrame:"progress(.94,",draw:'draw(scene,0)',present:"progress(1,",interactive:'resetTimer()\n  requestAnimationFrame(frame)'
  }
  for(const [key,probe] of Object.entries(marks)){
    if(code.includes(probe))code=code.replace(probe,"performance.mark('garden:"+key+"')\n"+probe)
  }
  return code
}})
const cases=option('only')?.split(',')??(all?['day','night','rain','storm','dawn','dusk']:['day','dawn','dusk'])
const browserPath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const host=await createServer({plugins,logLevel:'error',server:{host:'127.0.0.1',port:5295,watch:null,hmr:false,open:false}})
mkdirSync(folder,{recursive:true})
const tests=[],faults=[]
let browser
try{
  await host.listen()
  browser=await chromium.launch({executablePath:browserPath,headless:true,args:['--enable-unsafe-swiftshader']})
  for(let run=0;run<repetitions;run++)for(const id of cases){
    const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1360,height:816},hasTouch:touch})
    page.on('console',m=>{if(['warning','error'].includes(m.type()))faults.push(m.text().slice(0,250))})
    page.on('pageerror',m=>faults.push(m.message))
    page.on('response',response=>{if(response.status()>=400)faults.push(response.url())})
    await page.addInitScript(({rest,hide})=>{
      const history=window.startup={elapsed:[],start:0,pose:null,tasks:[],complete:false}
      const observer=new PerformanceObserver(list=>{
        for(const e of list.getEntries())history.tasks.push([Math.round(e.startTime),Math.round(e.duration)])
      })
      observer.observe({type:'longtask',buffered:true})
      function sample(){
        const t=performance.now()
        history.elapsed.push(t-history.last)
        history.last=t
        const {walker}=garden
        const u=(t-history.start)/1000
        walker.yaw=history.yaw+.93*Math.sin(1.61*Math.max(0,u-rest))
        walker.sync()
        if(u>=4.5&&history.elapsed.length>=60){history.complete=true;return}
        requestAnimationFrame(sample)
      }
      const ready=new MutationObserver(()=>{
        if(document.body?.classList.contains('ready')&&window.garden){
          ready.disconnect()
          const {sky,renderer,walker}=garden
          if(hide)document.getElementById("hud").hidden=true
          history.start=history.last=performance.now()
          history.yaw=walker.yaw
          const mode=sky.mode
          history.pose={id:sky.source,rain:sky.uniforms.rain.value,night:sky.uniforms.night.value,
            morning:sky.uniforms.morning.value,evening:sky.uniforms.evening.value,mode:{...mode}}
          history.programs=renderer.info.programs.length
          requestAnimationFrame(sample)
        }
      })
      ready.observe(document,{attributes:true,attributeFilter:['class'],subtree:true})
    },{rest:Number(option('rest')||0),hide:process.argv.includes('--hide')})
    await configure(page)
    await page.goto(host.resolvedUrls.local[0]+'?view=bridge&light='+id)
    await page.waitForFunction(()=>window.startup?.complete||document.getElementById('load')?.classList.contains('failed'),null,{timeout:90000})
    if(faults.length)console.warn('Startup issues',faults)
    assert.deepEqual(faults,[])
    const result=await page.evaluate(()=>{
      const {elapsed,start,tasks,pose,programs}=window.startup
      const values=[...elapsed].sort((a,b)=>a-b)
      const ready=performance.getEntriesByType('resource').filter(e=>e.name.includes('.volume')).map(e=>e.name.split('/').pop())
      const marks=performance.getEntriesByType('mark').filter(e=>e.name.startsWith('garden:'))
      const parts=Object.fromEntries(marks.map((e,i)=>[e.name.slice(7),Math.round((marks[i+1]?.startTime??start)-e.startTime)]))
      parts.imports=Math.round(marks[0]?.startTime||0)
      return {start,pose,parts,programs,after:garden.renderer.info.programs.length,
        frames:elapsed.length,first:elapsed.slice(0,4),max:values.at(-1),p95:values[Math.floor(values.length*.95)],
        over100:values.filter(f=>f>=100).length,steadyMax:Math.max(...elapsed.slice(3)),tasks,ready}
    })
    const dark=id==='night'||id==='storm'
    assert.equal(result.pose.id,dark?'moon':id==='rain'?'day':id)
    assert.equal(result.pose.morning,Number(id==='dawn'))
    assert.equal(result.pose.evening,Number(id==='dusk'))
    assert.equal(result.pose.night,Number(dark))
    assert.equal(result.pose.rain,Number(id==='rain'||id==='storm'))
    assert.equal(result.ready.includes('first-light.volume'),id==='dawn')
    assert.equal(result.ready.includes('last-light.volume'),id==='dusk')
    tests.push({id,run,...result})
    console.log(id,run,'ready',result.start.toFixed(0),'first',result.first.map(Math.round),'max',result.max.toFixed(0),'after first three',result.steadyMax.toFixed(0),'over 100ms',result.over100)
    if(detailed)console.log('Stages',result.parts)
    writeFileSync(folder+'/report.json',JSON.stringify({tests,touch,faults,versions},null,2))
    await page.close()
  }
  assert.deepEqual(faults,[])
}finally{
  await browser?.close()
  await host.close()
}
