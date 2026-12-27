// Exercise the production Walker on animation frames, using the real elapsed
// time and joystick input. A rotation is made at each corner. Unlike the
// synchronous collision test, the street, weather and reflections are visible
// to the renderer throughout this test.
import {session} from './stability.mjs'
import {itinerary} from './route.mjs'
import * as plan from '../src/plan.js'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
const section=itinerary(plan)
const loops=Number(process.argv[3]||2)
assert(Number.isInteger(loops)&&loops>=1&&loops<=4)
const compact=process.argv.includes('--touch')
const reverse=process.argv.includes('--reverse')
const courtyard=process.argv.includes('--courtyard')
const westbound=section.slice().reverse()
const length=line=>line.slice(1).reduce((sum,point,index)=>sum+
  Math.hypot(line[index][0]-point[0],line[index][1]-point[1]),0)
const hall=westbound.findIndex(([x,z])=>x===5&&z===22)
const court=westbound.slice(hall,hall+7)
const offset=length(westbound.slice(0,hall+1)),distance=length(court)
const speed=Math.min(1,Math.max(.4,Number(process.env.WALK_RATIO||1)))
const name=process.argv[2]||'stroll'
await session(name,async(page,files)=>{
  const route=courtyard?Array.from({length:loops},()=>court.slice(1)).flat():Array.from({length:loops},(_,i)=>
    ((i+Number(reverse))%2?[...section].reverse():section).slice(1)).flat()
  if(courtyard){
    assert.deepEqual(court[0],court.at(-1))
    assert(await page.evaluate(pt=>{
      Object.assign(garden.sky.mode,{night:true,rain:true})
      return garden.walker.place(pt[0],pt[1],Math.PI/2)
    },court[0]))
    await page.waitForFunction(()=>garden.glass.current==='storm'&&garden.sky.uniforms.rain.value===1)
    await page.waitForTimeout(900)
  }
  await page.evaluate(({route,speed,legs,courtyard,offset,distance:lap})=>{
    const {walker,world,camera,sky,floorAt,renderer}=garden
    const update=walker.update.bind(walker)
    const p=walker.pos
    const info=window.traverse={
      finished:false,error:'',leg:0,steps:0,gate:0,reached:[],eyes:0,meters:0,
      started:performance.now(),samples:[],types:[],worst:0,frameMs:[],inspection:[],
      gap:0,loops:0,legs,roof:0
    }
    let checkAt=0,dead=0,clock=0,oldTime=0,lastPoint=0
    const scenes=['day','rain','night rain','night','dawn','dusk']
    walker.clear()
    walker.update=dt=>{
      if(info.finished||info.error)return update(dt)
      const now=performance.now()
      if(oldTime){
        const ms=now-oldTime
        info.frameMs.push(ms)
        info.worst=Math.max(info.worst,ms)
        if(ms>=75)info.inspection.push({elapsed:now-info.started,ms,leg:info.leg,meters:info.meters,
          x:p.x,z:p.z,shown:document.visibilityState,programs:renderer.info.programs.length,
          textures:renderer.info.memory.textures,weather:info.types.at(-1)})
      }
      oldTime=now
      const [x,z]=route[info.leg]
      const dx=x-p.x,dz=z-p.z
      const d=Math.hypot(dx,dz)
      const desired=Math.atan2(-dx,-dz)
      const turn=Math.atan2(Math.sin(desired-walker.yaw),Math.cos(desired-walker.yaw))
      const rate=2.94*dt
      walker.yaw+=Math.max(-rate,Math.min(rate,turn))
      walker.pitch=-.085+.062*Math.sin(clock*.44)
      const shouldWalk=Math.abs(turn)<rate+.000005
      const distance=Math.min(d,2.55*speed*dt)
      walker.stick.y=shouldWalk&&dt>0?distance/(2.55*dt):0
      const px=p.x,pz=p.z
      update(dt)
      const delta=Math.hypot(p.x-px,p.z-pz)
      info.meters+=delta
      if(delta>0)info.steps++
      clock+=dt
      if((px<-39)!==(p.x<-39))info.gate++
      if(shouldWalk&&delta<.00001&&d>.0001)dead+=dt
      else dead=0
      const eye=Math.abs(camera.position.y-p.y-1.65)
      info.eyes=Math.max(info.eyes,eye)
      const ground=floorAt(p.x,p.z)
      info.gap=Math.max(info.gap,p.y-ground)
      if(dead>.6||clock-lastPoint>70||!world.can(p.x,p.z)||ground===null||!Number.isFinite(ground+eye)||
          eye>1e-6||p.y+1e-5<ground||p.y-ground>.22||delta>2.55*dt+.0002){
        info.error='Invalid motion '+JSON.stringify({leg:info.leg,clock,p,x,z,ground,eye,dead,delta,dt})
        walker.clear()
      }
      if(Math.hypot(x-p.x,z-p.z)<.00001){
        info.leg++
        info.reached.push([clock,info.leg,x,z,p.y])
        lastPoint=clock
        if(info.leg%legs===0)info.loops++
        if(info.leg===route.length){
          info.finished=true
          info.elapsed=(performance.now()-info.started)/1000
          walker.clear()
        }
      }
      const weather=courtyard?Math.floor((offset+info.meters%lap)/79):
        (Math.floor(info.meters/79)+info.loops)%scenes.length
      sky.mode.rain=weather===1||weather===2
      sky.mode.night=weather===2||weather===3
      sky.mode.sun=weather>=4?scenes[weather]:'day'
      if(info.types.at(-1)!==scenes[weather])info.types.push(scenes[weather])
    }
    function verify(t){
      if(t>=checkAt&&!info.error){
        info.samples.push({clock,leg:info.leg,m:info.meters,weather:info.types.at(-1),...inspectGarden.sample()})
        checkAt=t+2500
      }
      if(!info.error&&!info.finished)requestAnimationFrame(verify)
    }
    requestAnimationFrame(verify)
  },{route,speed,legs:(courtyard?court:section).length-1,courtyard,offset,distance})
  let last=-1
  for(;;){
    await page.waitForTimeout(2000)
    const state=await page.evaluate(()=>{
      const {leg,loops,finished,error,meters,types,frameMs,started}=traverse
      return {leg,loops,finished,error,m:Math.round(meters),weather:types.at(-1),fps:frameMs.length*1000/(performance.now()-started)}
    })
    if(state.error)throw Error(state.error)
    const n=Math.floor(state.m/50)
    if(n!==last||state.finished){
      last=n
      console.log(state.leg,'of',route.length,'legs',state.m+'m',state.weather,state.fps.toFixed(1)+'fps')
      await page.screenshot({path:files+'/at-'+String(n).padStart(2,'0')+'.jpg',quality:89})
      writeFileSync(files+'/progress.json',JSON.stringify(state))
    }
    if(state.finished)break
  }
  const result=await page.evaluate(()=>{
    const {frameMs,started,...report}=traverse
    frameMs.sort((a,b)=>a-b)
    return {...report,frames:frameMs.length,fps:frameMs.length/report.elapsed,
      p95:frameMs[Math.floor(.95*frameMs.length)],p99:frameMs[Math.floor(.99*frameMs.length)],
      over100ms:frameMs.filter(v=>v>100).length}
  })
  assert.equal(result.gate,courtyard?0:loops*2)
  assert.equal(result.loops,loops)
  assert.equal(new Set(result.types).size,courtyard?2:6)
  assert.equal(new Set(result.samples.filter(s=>s.atlases===1).map(s=>s.windowView)).size,courtyard?2:6)
  assert(result.eyes<.00001)
  assert(Math.abs(result.meters-(courtyard?distance:length(section))*loops)<.02)
  const {elapsed,meters,eyes,gap,fps,p95,p99,frames,over100ms}=result
  console.log({elapsed,meters,eyes,gap,fps,p95,p99,frames,over100ms,worst:result.worst})
  return {test:'continuous walk',result,speed,reverse,courtyard}
},compact?{width:390,height:844,touch:true}:{width:1280,height:800})
