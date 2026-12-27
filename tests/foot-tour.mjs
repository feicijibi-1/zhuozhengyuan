// A complete walk using the production controller and rendering loop.
// Drive the same two axes as touch controls. Never place the visitor
// between stops. A fixed time step makes failures exactly repeatable.
import assert from 'node:assert/strict'
import {writeFileSync,readFileSync} from 'node:fs'
import {session} from './stability.mjs'
import {option} from './pinned.mjs'
import {sites} from '../src/plan.js'

const name=process.argv[2],light=option('light')||'day'
const rate=Number(option('hz')||24),width=Number(option('width')||1280),height=width*9/16
const itinerary=['gate','lanxue','zhuiyun','furong','shuxiang','tianquan','exit-east',
  8,7,6,3,4,'wave','daoying','fucui','fan','liuting','taying','bonsai','yiliang',
  5,2,1,0,'canglang','pipa','haitang','tingyu','linglong','exit-south','gate']
if(process.argv.includes('--reverse'))itinerary.reverse()
assert.equal(new Set(itinerary).size,sites.length)
assert(Number.isInteger(rate)&&rate>=8&&rate<=90)
assert(Number.isInteger(height))
const configure=async page=>{
  await page.route('**/src/main.js',async route=>{
    const response=await route.fetch()
    const js=await response.text()
    const frozen=js.replace(/requestAnimationFrame\(frame\)/g,'window.testHold ? window.tickTour=frame : requestAnimationFrame(frame)')
      .replace('adjustResolution(now,dt)\n  walker.update(dt)','walker.update(dt)')
    assert.notEqual(frozen,js)
    await route.fulfill({response,body:frozen})
  })
}
await session(name,async(page,dir)=>{
  const t0=Date.now()
  const circuit=await page.evaluate(async({rate,itinerary,light})=>{
    window.testHold=true
    while(!window.tickTour)await new Promise(requestAnimationFrame)
    const {planner}=await import('/src/trails.js')
    const {walker,world,sites,start,orientation,sky,renderer,glass}=garden
    if(!walker.place(...orientation(start)))throw Error('Blocked origin')
    walker.enabled=true
    renderer.setPixelRatio(1)
    renderer.setPixelRatio=()=>{}
    const plan=planner(world)
    const legs=[],p=walker.pos
    let x=p.x,z=p.z,length=0
    for(const id of itinerary){
      const site=Number.isInteger(id)?sites[id]:sites.find(s=>s.id===id)
      const path=plan(x,z,site)
      if(!path.length)throw Error('Route '+site.name)
      const goal=site.visit||[site.x,site.z]
      const end=path.at(-1)
      if(Math.hypot(end[0]-goal[0],end[1]-goal[1])>1e-6)throw Error('Wrong destination')
      const startLength=length
      for(const [a,b] of path.slice(1)){
        length+=Math.hypot(a-x,b-z)
        x=a
        z=b
      }
      legs.push({id,name:site.name,path,length:length-startLength})
    }
    window.circuit={legs,rate,time:performance.now(),distance:0,frame:0}
    for(let i=0;i<36;i++)tickTour(circuit.time+=1000/rate)
    if(glass.current!==light)throw Error('Unexpected profile '+[glass.current,light])
    return {length,count:legs.length}
  },{rate,itinerary,light})
  console.log('Walk',light,circuit.count,'stops',circuit.length.toFixed(2),'m')
  const records=[]
  for(let index=0;index<circuit.count;index++){
    const r=await page.evaluate(index=>{
      const {walker,camera,renderer,world,floorAt}=garden
      const {legs,rate}=circuit
      const {id,name,path,length}=legs[index],p=walker.pos
      const dt=1/rate,step=2.55*dt,stats=[]
      let maxDrift=0,eyeError=0,maxDrop=0,peak=0,worst=0,minimum=Infinity,maximum=-Infinity
      let peakHeight=0,peakGround=0,previous=null,maxTurn=0,at=null
      const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
      function move(x,z,heading){
        const dx=x-p.x,dz=z-p.z
        const turn=Math.max(-2.36*dt,Math.min(2.36*dt,wrap(heading-walker.yaw)))
        walker.yaw+=turn
        maxTurn=Math.max(maxTurn,Math.abs(turn))
        const pitch=.066+.066*Math.sin((circuit.distance+9)/8.25)
        walker.pitch+=(pitch-walker.pitch)*Math.min(1,3*dt)
        const c=Math.cos(walker.yaw),s=Math.sin(walker.yaw)
        walker.stick.x=(dx*c-dz*s)/step
        walker.stick.y=(-dx*s-dz*c)/step
        const y=p.y,g0=floorAt(p.x,p.z)
        tickTour(circuit.time+=1000/rate)
        circuit.frame++
        circuit.distance+=Math.hypot(dx,dz)
        const g=floorAt(p.x,p.z)
        const drift=Math.hypot(p.x-x,p.z-z)
        maxDrift=Math.max(maxDrift,drift)
        if(!world.can(p.x,p.z)||drift>1e-5||g===null||p.y<g-1e-6||p.y>g+.68)throw Error('Lost route '+[name,circuit.frame,x,z,p.x,p.y,p.z,g])
        const eye=Math.abs(camera.position.y-p.y-1.65)
        eyeError=Math.max(eyeError,eye)
        peakHeight=Math.max(peakHeight,Math.abs(p.y-y))
        peakGround=Math.max(peakGround,Math.abs(g0-g))
        maxDrop=Math.max(maxDrop,p.y-g)
        if(eye>1e-6||Math.abs(g0-g)>=.21)throw Error('Step '+[name,x,z,eye,g0,g])
        const f=inspectGarden.sample()
        if(inspectGarden.errors.length)throw Error(name+' '+[x,z]+' '+inspectGarden.errors[0])
        const jump=previous===null?0:Math.abs(f.mean-previous)
        if(jump>worst){worst=jump;at=[x,z,walker.yaw,previous,f.mean]}
        peak=Math.max(peak,renderer.info.render.triangles)
        minimum=Math.min(minimum,f.sigma)
        maximum=Math.max(maximum,Math.max(f.black,f.white))
        previous=f.mean
        stats.push([+x.toFixed(3),+z.toFixed(3),+g.toFixed(3),+f.mean.toFixed(2),+f.sigma.toFixed(2),f.draws,
          renderer.info.render.triangles,f.geometry,f.textures,f.programs])
      }
      for(let j=1;j<path.length;j++){
        const [x,z]=path[j-1],[u,v]=path[j]
        const dx=u-x,dz=v-z,d=Math.hypot(dx,dz),n=Math.ceil(d/step)
        const yaw=Math.atan2(-dx,-dz)
        for(let i=1;i<=n;i++)move(x+dx*i/n,z+dz*i/n,yaw)
      }
      for(let k=0;k<Math.ceil(rate*.42);k++)move(p.x,p.z,walker.yaw)
      const [gx,gz]=path.at(-1)
      if(Math.hypot(gx-p.x,gz-p.z)>1e-5||Math.abs(p.y-floorAt(p.x,p.z))>1e-6)throw Error('Unstable at '+name)
      return {id,name,length,frames:stats.length,maxDrift,eyeError,maxDrop,peakHeight,peakGround,maxTurn,peak,
        minimum,maximum,worst,at,stats}
    },index)
    writeFileSync(dir+'/walk-'+index+'.json',JSON.stringify(r))
    const {stats,...summary}=r
    records.push(summary)
    const seconds=(Date.now()-t0)/1000
    writeFileSync(dir+'/ongoing.json',JSON.stringify({records,seconds}))
    console.log(index,r.name,r.length.toFixed(1),r.frames,Math.round(seconds)+'s')
  }
  const max=k=>Math.max(...records.map(r=>r[k]))
  const frames=records.reduce((s,r)=>s+r.frames,0)
  const result={light,rate,seconds:(Date.now()-t0)/1000,frames,distance:circuit.length,
    peak:max('peak'),drift:max('maxDrift'),eyeError:max('eyeError'),jump:max('worst'),
    drop:max('maxDrop'),step:max('peakGround'),records}
  console.log('Complete',frames,'frames',result.jump,'largest mean change',result.drop,'feet above floor')
  return result
},{configure,width,height,params:{light}})
const report=JSON.parse(readFileSync('screens/'+name+'/report.json'))
assert.equal(report.records.length,itinerary.length)
assert(report.frames>report.distance/2.55*rate)
assert(report.eyeError<1e-6&&report.drift<1e-5)
