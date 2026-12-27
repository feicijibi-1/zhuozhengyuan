// node tests/trail-stress.mjs --count=24000 --seed=20261227 [--offset=6000] [--walk]
// Run the real planner in the CPU-only browser fixture used by bearings.
// Share its module-level boot list and the same fringe anchors as trails.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const args=process.argv.slice(2)
const opt=(key,def)=>args.find(s=>s.startsWith('--'+key+'='))?.slice(key.length+3)??def
const seed=Number(opt('seed',20261227)),count=Number(opt('count',24000)),offset=Number(opt('offset',0))
const walk=args.includes('--walk')
assert([seed,count,offset].every(v=>Number.isSafeInteger(v)&&v>=0)&&count>0)
const label=opt('name','trailStress-'+seed+'-'+offset+(walk?'-walking':''))
assert(/^[a-zA-Z0-9_-]+$/.test(label))
const folder='screens/'+label
mkdirSync(folder,{recursive:true})
const text=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const source=text('./bearings.mjs').match(/const boot=(\[[\s\S]*?\])\.join\(/)
const fringes=text('./trails.mjs').match(/const fringes=(\[[\s\S]*?\]\s*\])/)
assert(source&&fringes,'Check for changes to the walking test fixtures')
const lines=JSON.parse(source[1]),anchors=JSON.parse(fringes[1])
assert(anchors.every(p=>p.length===2)&&lines.includes('fixture.ready=true'))
const boot=lines.join('\n')
const server=await createServer({cacheDir:'screens/trail-stress-cache',logLevel:'error',
  plugins:[{name:'trail-stress',enforce:'pre',load(id){
    if(/[/\\]src[/\\]main\.js$/.test(id))return boot
  }}],server:{host:'127.0.0.1',port:5323,open:false,hmr:false,watch:null}})
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome']
  .find(p=>p&&existsSync(p))
let browser
const faults=[]
try{
  await server.listen()
  browser=await chromium.launch({headless:true,executablePath,
    args:['--disable-gpu','--disable-gpu-compositing','--disable-webgl']})
  const page=await browser.newPage({viewport:{width:640,height:400}})
  page.on('pageerror',e=>{console.error(e.stack);faults.push(e.message)})
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text())})
  page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'domcontentloaded',timeout:80000})
  await page.waitForFunction(()=>window.fixture?.ready,null,{timeout:80000})
  assert.deepEqual(faults,[])
  const setup=await page.evaluate(start,{seed,offset,walk,anchors})
  console.log('Fixture',setup,'count',count,'seed',seed,'offset',offset,'walk',walk)
  assert(setup.stems>0&&setup.circles>0&&setup.boxes>0)
  const failures=[],times=[]
  const begin=Date.now()
  let tested=0,segments=0
  function report(){
    const sorted=times.slice().sort((a,b)=>a-b)
    const p=f=>+sorted[Math.floor((sorted.length-1)*f)].toFixed(3)
    const seconds=(Date.now()-begin)/1000
    const result={seed,offset,count,tested,walk,segments,setup,seconds,failures,faults,
      routeMs:{median:p(.5),p95:p(.95),p99:p(.99),max:p(1)}}
    writeFileSync(folder+'/report.json',JSON.stringify(result,null,2))
    console.log(tested,'/',count,seconds+'s',failures.length+' failures',result.routeMs)
  }
  while(tested<count){
    const next=await page.evaluate(n=>window.nextTrials(n),Math.min(count-tested,100))
    for(const item of next.failures)console.log('Failure',JSON.stringify(item))
    failures.push(...next.failures)
    times.push(...next.times)
    tested+=next.times.length
    segments=next.segments
    if(tested===count||tested===100||tested%1000===0||next.failures.length)report()
  }
  assert.deepEqual(faults,[])
  assert.equal(failures.length,0,'See '+folder+'/report.json')
}finally{
  await browser?.close()
  await server.close()
}

async function start({seed,offset,walk,anchors}){
  const {planner}=await import('/src/trails.js')
  const {world,sites,views}=window.fixture
  const route=planner(world)
  const destination=site=>site.visit??[site.x,site.z]
  anchors.push(...sites.map(destination),...views.map(v=>v[1]),...sites.map(s=>s.view))
  const obstacles=new Set([...world.cells.values()].flat())
  const circles=[...obstacles].filter(o=>o.r2!==undefined).length
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(let j=0;j<7*offset;j++)rand()
  let index=offset
  const done=new Set()
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
  window.nextTrials=n=>{
    const failures=[],times=[]
    for(let j=0;j<n;j++,index++){
      const initialSeed=seed
      const anchor=anchors[Math.floor(rand()*anchors.length)].slice(0,2)
      const p={x:anchor[0],z:anchor[1]}
      const history=[anchor]
      for(let k=0;k<3;k++){
        const d=rand()*(k===0?24:6),a=rand()*Math.PI*2
        world.move(p,d*Math.cos(a),d*Math.sin(a))
        history.push([p.x,p.z])
      }
      const from=[p.x,p.z],site=sites[index%sites.length],goal=destination(site)
      if(!world.can(...from))throw Error('Invalid walking anchor '+from)
      const t=performance.now(),points=route(...from,site)
      times.push(performance.now()-t)
      const fail=(reason,extra)=>failures.push({index,initialSeed,from,goal,site:site.name,reason,history,...extra})
      if(!points.length||distance(points[0],from)>1e-6||distance(points.at(-1),goal)>1e-6){
        fail('unreachable')
        continue
      }
      if(!walk)continue
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],key=a+'|'+b
        if(done.has(key))continue
        done.add(key)
        let bad=false
        for(const steps of [1,Math.ceil(distance(a,b)/.051)]){
          const x=(b[0]-a[0])/steps,z=(b[1]-a[1])/steps
          const q={x:a[0],z:a[1]}
          for(let k=0;k<steps;k++)world.move(q,x,z)
          if(distance(b,[q.x,q.z])>1e-6){
            fail(steps===1?'slide':'frame-dependent slide',{a,b,q})
            bad=true
            break
          }
        }
        if(bad)break
      }
    }
    return {failures,times,segments:done.size}
  }
  return {anchors:anchors.length,sites:sites.length,views:views.length,circles,
    boxes:obstacles.size-circles,stems:world.stems?.patches}
}
