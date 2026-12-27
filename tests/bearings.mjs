// node tests/bearings.mjs bearings --fps=25
// --stroll runs only the slow walk. The default tests normal and Shift.
// Use the actual collision constructors in main.js order and a browser DOM,
// camera, input listener and Walker. No WebGL context or animation loop runs.
// No waypoint steering: each 40 ms stride uses only the displayed bearing.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const args=process.argv.slice(2)
const name=args.find(s=>!s.startsWith('--'))??'bearings'
const value=(key,def)=>args.find(s=>s.startsWith('--'+key+'='))?.slice(key.length+3)??def
const fps=Number(value('fps','25'))
const stroll=args.includes('--stroll')
assert(/^[A-Za-z0-9_-]+$/.test(name)&&Number.isFinite(fps)&&fps>=10&&fps<=240)
const files='screens/'+name
mkdirSync(files,{recursive:true})
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome']
  .find(p=>p&&existsSync(p))

// Preserve every registration, including asynchronous furniture, terrain,
// island stairs and the fine contacts computed from actual tree triangles.
const boot=[
  "import * as T from 'three'",
  "import {WalkWorld,Walker} from './movement.js'",
  "import {sites,floorAt} from './plan.js'",
  "import {views} from './lookouts.js'",
  "import {directions} from './directions.js'",
  "import {terrain} from './terrain.js'",
  "import {surfacesReady} from './surfaces.js'",
  "import {architecture,loadArchitecture} from './architecture.js'",
  "import {eastCourt} from './plan.js'",
  "import {wuzhu} from './wuzhu.js'",
  "import {walls} from './walls.js'",
  "import {landscape} from './landscape.js'",
  "import {rocks,loadLimestone} from './rocks.js'",
  "import {raiseHills} from './hills.js'",
  "import {addAccents} from './accents.js'",
  "import {scans} from './patina.js'",
  "const scene=new T.Scene(),world=new WalkWorld()",
  "const detail=scans(),assets=addAccents(scene,world)",
  "const buildings=loadArchitecture(),limestone=loadLimestone()",
  "await surfacesReady",
  "terrain(scene,world)",
  "architecture(scene,world,await buildings)",
  "walls(scene,world)",
  "const [outcrops,surfaces]=await Promise.all([limestone,detail])",
  "const trees=landscape(scene,world)",
  "raiseHills(scene,world,outcrops)",
  "rocks(scene,world,surfaces[2],outcrops)",
  "await wuzhu(scene,world,eastCourt.x,eastCourt.z)",
  "await Promise.all([assets,trees])",
  "const camera=new T.PerspectiveCamera(60,1,.045,240)",
  "const walker=new Walker(camera,document.getElementById('garden'),world)",
  "const fixture=window.fixture={world,camera,walker,sites,views,floorAt,toast:''}",
  "fixture.nav=directions(walker,message=>{fixture.toast=message})",
  "document.getElementById('walkWay').click()",
  "fixture.ready=true"
].join('\n')
const plugins=[{name:'directions-fixture',enforce:'pre',
  load(id){if(/[/\\]src[/\\]main\.js$/.test(id))return boot}
}]
const server=await createServer({plugins,cacheDir:'screens/bearings-cache',logLevel:'error',
  server:{host:'127.0.0.1',port:5317,open:false,hmr:false,watch:null}})
let browser
try{
  await server.listen()
  browser=await chromium.launch({headless:true,executablePath:browserPath,
    args:['--disable-gpu','--disable-gpu-compositing','--disable-webgl']})
  const page=await browser.newPage({viewport:{width:640,height:400}})
  const faults=[]
  page.on('pageerror',error=>{faults.push(error.message);console.error(error.stack)})
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,320))})
  page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'domcontentloaded',timeout:80000})
  await page.waitForFunction(()=>window.fixture?.ready||document.querySelector('#load.failed'),null,{timeout:80000})
  assert.deepEqual(faults,[])
  const setup=await page.evaluate(postcards=>{
    const {sites,views,world}=window.fixture
    const goals=sites.map(site=>site.visit??[site.x,site.z])
    const starts=sites.map((s,index)=>({group:'site',name:s.name,from:goals[index]}))
    for(const [name,p] of views)starts.push({group:'lookout',name,from:p.slice(0,2)})
    if(postcards)for(const site of sites)starts.push({group:'postcard',name:site.name,from:site.view.slice(0,2)})
    const obstacles=new Set([...world.cells.values()].flat())
    let circles=0
    for(const o of obstacles)if(o.r2!==undefined)circles++
    return {starts,names:sites.map(s=>s.name),goals,world:{circles,boxes:obstacles.size-circles,
      stemPatches:world.stems?.patches},views:views.length}
  },args.includes('--postcards'))
  assert(setup.world.stemPatches>0&&setup.world.circles>0&&setup.world.boxes>0)
  console.log('Collision registrations',setup.world,'sites',setup.names.length,'views',setup.views)
  const reports=[],summary=[]
  for(const fast of stroll?[false]:[false,true]){
    const speed=fast?4.5:stroll?1.32:2.55
    const journeys=[]
    for(const start of setup.starts){
      const group=await page.evaluate(batch,{start,fast,fps,stroll,speed})
      journeys.push(...group)
      for(const r of group)if(!r.ok)console.log(r.speed,r.source,'->',r.target,r.reason,r.end,r.remaining)
    }
    for(const group of new Set(journeys.map(r=>r.group))){
      const subset=journeys.filter(r=>r.group===group)
      const sum=key=>subset.reduce((total,r)=>total+r[key],0)
      const failed=subset.filter(r=>!r.ok).length
      const count={speed,group,routes:subset.length,failed,steps:sum('steps'),
        distance:+sum('travel').toFixed(2),replans:sum('plans'),eyeError:Math.max(...subset.map(r=>r.eye)),
        maxReversals:Math.max(...subset.map(r=>r.reversals)),maxGoalGap:Math.max(...subset.map(r=>r.gap))}
      console.log(count)
      summary.push(count)
    }
    reports.push(...journeys)
  }
  const failures=reports.filter(r=>!r.ok)
  const result={fps,setup,summary,failures,reports,faults}
  writeFileSync(files+'/report.json',JSON.stringify(result,null,2))
  console.log('Arrivals',reports.length-failures.length,'/',reports.length)
  assert.deepEqual(faults,[])
  assert.equal(failures.length,0,'See '+files+'/report.json for the last bearings and positions')
}finally{
  await browser?.close()
  await server.close()
}

function batch({start,fast,fps,stroll,speed}){
  const {world,walker,camera,nav,sites,floorAt}=window.fixture
  // The isolated fixture omits guide.js, where C switches this property.
  walker.strolling=stroll
  const {state}=nav,dt=1/fps
  const round=x=>+x.toFixed(5)
  const here=()=>[round(walker.pos.x),round(walker.pos.z)]
  const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',
    {code,key:code==='KeyW'?'w':'Shift',bubbles:true,cancelable:true,shiftKey:fast&&down}))
  function follow(site){
    const goal=site.visit??[site.x,site.z]
    const gap=()=>Math.hypot(walker.pos.x-goal[0],walker.pos.z-goal[1])
    const r={group:start.group,source:start.name,from:start.from,target:site.name,goal,
      speed,steps:0,plans:0,eye:0,travel:0,reversals:0,ok:false}
    nav.stop()
    window.fixture.toast=''
    const tail=[]
    const finish=reason=>{
      key('KeyW',false)
      key('ShiftLeft',false)
      r.end=here()
      r.gap=round(gap())
      r.travel=round(r.travel)
      r.remaining=round(state.distance)
      r.ok=!reason
      if(reason)Object.assign(r,{reason,tail,toast:window.fixture.toast})
      nav.stop()
      return r
    }
    if(!walker.place(...start.from,0))return finish('blocked start')
    if(!nav.begin(site))return finish('directions not enabled')
    if(walker.pos.x!==start.from[0]||walker.pos.z!==start.from[1])return finish('teleported')
    r.initial=round(state.distance)
    const limit=Math.ceil((state.distance*1.75+15)/(dt*r.speed))
    key('KeyW',true)
    if(fast)key('ShiftLeft',true)
    if(!walker.keys.has('KeyW')||walker.keys.has('ShiftLeft')!==fast)return finish('lost input')
    let prevAngle,version=-1,best=Infinity,lastProgress=0,stationary=0
    while(state.site){
      if(!Number.isFinite(state.angle+state.distance))return finish('invalid pointer')
      if(state.version!==version){
        r.plans++
        version=state.version
        if(prevAngle!==undefined&&Math.cos(state.angle-prevAngle)<-.63)r.reversals++
        prevAngle=state.angle
        if(state.distance<best-.08){best=state.distance;lastProgress=r.steps}
        tail.push({frame:r.steps,at:here(),left:round(state.distance),angle:round(state.angle),
          next:state.path.slice(1,4).map(p=>p.map(round))})
        if(tail.length>14)tail.shift()
      }
      const {x,z}=walker.pos
      walker.yaw=-state.angle
      walker.update(dt)
      nav.update()
      const p=walker.pos
      r.steps++
      const d=Math.hypot(p.x-x,p.z-z)
      if(stroll&&(!walker.strolling||d>speed*dt+1e-6))return finish('lost slow pace')
      stationary=d<1e-5?stationary+1:0
      r.travel+=d
      r.eye=Math.max(r.eye,Math.abs(camera.position.y-p.y-1.65))
      const floor=floorAt(p.x,p.z)
      if(!world.can(p.x,p.z)||r.eye>1e-6||floor===null||p.y-floor< -1e-6||p.y-floor>.121)return finish('unsafe step')
      if(stationary>=fps)return finish('blocked')
      if(state.site&&r.steps-lastProgress>=fps*6)return finish('no progress for six seconds')
      if(r.steps>limit)return finish('excess travel')
    }
    if(window.fixture.toast!=='已到达'+site.name)return finish('aborted')
    if(gap()>1.160001)return finish('early arrival')
    return finish()
  }
  return sites.map(follow)
}
