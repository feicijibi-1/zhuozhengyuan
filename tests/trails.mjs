import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'

// Use the installed garden, including furnishings, root and culm contacts.
// No test camera is exposed to a running game or to the preview server.
const server=await createServer({logLevel:'error',server:{
  host:'127.0.0.1',port:5297,open:false,hmr:false,watch:null,
}})
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome']
  .find(p=>p&&existsSync(p))
const value=(name,fallback)=>process.argv.includes(name)?Number(process.argv[process.argv.indexOf(name)+1]):fallback
const count=value('--roam',500),seed=value('--seed',37219)
assert(Number.isSafeInteger(count)&&count>=0&&Number.isSafeInteger(seed))
let browser
try{
  await server.listen()
  browser=await chromium.launch({headless:true,executablePath,args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage({viewport:{width:720,height:420}})
  const faults=[]
  page.on('pageerror',error=>faults.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')faults.push(msg.text())})
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('body.ready',{timeout:70000})
  const stats=await page.evaluate(async options=>{
    const {world,walker,camera}=window.garden
    const {sites,start,floorAt,hillFloor,onDeck,onTerrace,pathDistance}=await import('/src/plan.js')
    const {views}=await import('/src/lookouts.js')
    const {planner}=await import('/src/trails.js')
    const route=planner(world),destination=s=>s.visit??[s.x,s.z]
    const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
    const failures=[],costs={},samples=[]
    let steps=0,total=0,eye=0,grass=0
    const current=()=>[walker.pos.x,walker.pos.z]
    function follow(group,from,site,run=false){
      const [x,z]=from,goal=destination(site)
      if(!world.can(x,z))throw Error('Invalid walking probe '+from)
      const before=current()
      const t0=performance.now()
      const points=route(x,z,site)
      const ms=performance.now()-t0
      const error=(reason,p)=>failures.push({group,from:[x,z],goal,reason,p,points})
      if(!points.length)return error('unreachable')
      if(distance(current(),before)>1e-8)return error('moved live player')
      if(distance(from,points[0])>1e-7||distance(goal,points.at(-1))>1e-7)return error('endpoints')
      if(!walker.place(x,z,0))return error('bad start')
      const entry={from:[x,z],goal,ms,distance:0,legs:points.length-1}
      costs[group]??=[]
      costs[group].push(ms)
      samples.push(entry)
      walker.keys.add('KeyW')
      if(run)walker.keys.add('ShiftLeft')
      const speed=run?4.5:2.55,dt=run ? .075 : .02
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i]
        const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz)
        if(!Number.isFinite(length)||length<1e-7)return error('invalid segment',a)
        const test={x:a[0],z:a[1]}
        world.move(test,dx,dz)
        if(distance(b,[test.x,test.z])>1e-6)return error('blocked or sliding',[test.x,test.z])
        const count=Math.ceil(length/(speed*dt))
        walker.yaw=Math.atan2(-dx,-dz)
        for(let step=1;step<=count;step++){
          walker.update(length/(speed*count))
          const {x,y,z}=walker.pos
          steps++
          const deviation=Math.hypot(a[0]+dx*step/count-x,a[1]+dz*step/count-z)
          if(!world.can(x,z)||deviation>1e-6)return error('W deflected',[x,z])
          if(y<floorAt(x,z)-1e-6||y>floorAt(x,z)+.121)return error('off floor',[x,y,z])
          eye=Math.max(eye,Math.abs(camera.position.y-y-1.65))
          if(group==='sites'&&step%5===1&&hillFloor(x,z)===null&&!onDeck(x,z)&&!onTerrace(x,z)&&pathDistance(x,z)>1.325)grass++
        }
        entry.distance+=length
        total+=length
      }
      if(distance(goal,current())>1e-6)return error('did not arrive',current())
    }
    walker.enabled=true
    follow('cold',start,sites[7])
    for(const source of sites)for(const target of sites)follow('sites',destination(source),target)
    for(const source of sites)for(const target of sites)follow('postcards',source.view,target,true)
    for(const [,p] of views)for(const target of sites)follow('lookouts',p,target,true)
    const fringes=[
      [-71,-41],[-70,40],[-40,-40],[-38,40],[45,-40],[45,40],[40,37],[29,32],
      [-38.25,-9],[-39.8,-15],[-39.8,19],[-62,-35],[-58,32],[-37,-33],
      [-21,-27],[-22,-23],[-10,-1.04],[5,14.34],[-35,-17],[7,-9.4],[4.9,-9.4],
      [-34.5,8.22],[-33.2,1.82],[-11.25,-1.9],[25,26],[-16,35],[-66,-29]
    ]
    for(let i=0;i<fringes.length;i++)follow('fringes',fringes[i],sites[i%sites.length],true)
    // These regression cases begin inside narrow but accessible gaps,
    // reached after sliding on the real controller's projected contact.
    follow('fringes',[-38.116676353457805,-19.75450776722488],sites[5],true)
    follow('fringes',[-37.80472935736179,12.61598716210574],sites[3],true)
    follow('fringes',[25.753275767497783,23.178851059179724],sites[5],true)
    follow('fringes',[-57.672271853953426,-28.644690522320186],sites[3],true)
    follow('fringes',[-23.450617372528587,33.24794870157838],sites[0],true)
    // Generate free positions by actual movement from known reachable
    // anchors. An arbitrary dry coordinate inside an isolated rock pocket
    // may support a character even though it has no exit to the path.
    walker.clear()
    const done=new Set()
    {
      let seed=options.seed
      const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
      const anchors=[...fringes,...sites.map(destination),...views.map(v=>v[1]),...sites.map(s=>s.view)]
      for(let j=0;j<options.count;j++){
        if(j%100===0)await new Promise(requestAnimationFrame)
        const from=anchors[Math.floor(rand()*anchors.length)]
        const p={x:from[0],z:from[1]}
        for(let k=0;k<3;k++){
          const d=rand()*(k===0?24:6),a=rand()*Math.PI*2
          world.move(p,d*Math.cos(a),d*Math.sin(a))
        }
        const label=[p.x,p.z]
        if(!world.can(...label))throw Error('Invalid anchor')
        const site=sites[j%sites.length],goal=destination(site),t=performance.now()
        const points=route(...label,site),ms=performance.now()-t
        costs.roam??=[]
        costs.roam.push(ms)
        samples.push({from:label,ms,goal})
        if(!points.length||distance(points[0],label)>1e-6||distance(points.at(-1),goal)>1e-6){
          failures.push({from:label,reason:'unreachable',goal})
          continue
        }
        for(let i=1;i<points.length;i++){
          const a=points[i-1],b=points[i],tag=a+'|'+b
          if(done.has(tag))continue
          done.add(tag)
          const q={x:a[0],z:a[1]}
          world.move(q,b[0]-q.x,b[1]-q.z)
          if(distance(b,[q.x,q.z])>1e-6){
            failures.push({from:label,goal,reason:'slide',a,b,q})
            break
          }
          // A different frame cadence must also reach the same point.
          const n=Math.ceil(distance(a,b)/.051),r={x:a[0],z:a[1]}
          for(let k=0;k<n;k++)world.move(r,(b[0]-a[0])/n,(b[1]-a[1])/n)
          if(distance(b,[r.x,r.z])>1e-6){
            failures.push({from:label,goal,reason:'frame-dependent slide',a,b,r})
            break
          }
        }
      }
    }
    // A UI may shorten a displayed route as the player progresses.
    // Editing that result must not mutate the plan or its shortest-path trees.
    const path=route(start[0],start[1],sites[3]),expected=JSON.stringify(path)
    for(const point of path)point[0]+=100
    if(expected!==JSON.stringify(route(start[0],start[1],sites[3])))failures.push('shared waypoints')
    if(route(-10,-2,sites[1]).length||route(5,5,sites[0]).length||route(NaN,0,sites[3]).length){
      failures.push('invalid origin accepted')
    }
    if(grass>0)failures.push({grass})
    if(eye>1e-6)failures.push({eye})
    const times={}
    for(const [group,list] of Object.entries(costs)){
      list.sort((a,b)=>a-b)
      const pct=f=>+list[Math.floor((list.length-1)*f)].toFixed(2)
      times[group]={count:list.length,median:pct(.5),p95:pct(.95),p99:pct(.99),max:pct(1),over16:list.filter(t=>t>16.67).length}
    }
    return {times,walkedMetres:+total.toFixed(1),steps,eye,grass,roamSegments:done.size,
      slow:samples.sort((a,b)=>b.ms-a.ms).slice(0,6),failures}
  },{count,seed})
  const {failures,...summary}=stats
  console.log(JSON.stringify(summary,null,2))
  if(failures.length)console.error('Failures',failures.length,JSON.stringify(failures.slice(0,12)))
  assert.deepEqual(faults,[])
  assert.equal(failures.length,0)
}finally{
  await browser?.close()
  await server.close()
}
