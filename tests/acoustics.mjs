// A fresh module graph keeps the shelter singleton shared between the
// dry run and the mixer, even when the development server is reloading.
// All nodes are created on OfflineAudioContext. No speaker device is opened.
import assert from 'node:assert/strict'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {strides,surfaceAt} from '../src/footsteps.js'

for(const [x,z,expected] of [
  [5,22,'stone'],[-24.7,4,'stone'],[9.03,-9.4,'stone'],[13.85,-9.4,'stone'],
  [-16,23,'gallery'],[-9.4,23,'stone'],[5,34,'pebbles'],[1,35,'pebbles'],[1,38,'grass']
])assert.equal(surfaceAt(x,z),expected)
for(const fps of [10,30,60,120])for(const [speed,steps] of [[.33,1],[1.32,3],[2.55,5],[4.5,7]]){
  const gait=strides()
  const feet=[]
  for(let frame=0;frame<=fps*2;frame++){
    const t=frame/fps
    const step=gait.advance(t,{x:2+speed*t,z:22,y:.12})
    if(step)feet.push(step.side)
  }
  assert.equal(feet.length,steps,'real distance should determine cadence')
  assert(feet.every((side,i)=>i===0 || side!==feet[i-1]))
  for(let i=0;i<30;i++)assert.equal(gait.advance(2.1+i/60,{x:2+speed*2,z:22,y:.12}),undefined)
  assert.equal(gait.advance(2.61,{x:-16,z:23,y:.12}),undefined)
}

const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:5298,watch:null,hmr:false,open:false}})
await server.listen()
const browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text())})
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    window.AudioContext=window.webkitAudioContext=class {
      constructor(){throw Error('Real audio hardware is disabled in this test')}
    }
  })
  const url=new URL('/acoustics-test.html',server.resolvedUrls.local[0])
  // Use the real guide controls without starting the renderer or downloading
  // any scene assets. There is no live audio destination in this document.
  const body=readFileSync(new URL('../index.html',import.meta.url),'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace(/<link rel="stylesheet"[^>]*>/g,'')
  await page.route(url.href,r=>r.fulfill({contentType:'text/html',body}))
  await page.goto(url.href)
  const report=await page.evaluate(async()=>{
    const {shelter,roofAt}=await import('/src/shelter.js')
    const {WalkWorld,Walker}=await import('/src/movement.js')
    const {barriers,times}=await import('/src/earshot.js')
    const {soundscape,acousticField,earlyReturns}=await import('/src/ambience.js')
    const {guide}=await import('/src/guide.js')
    const {footstepBuffer}=await import('/src/footsteps.js')
    await shelter()
    const check=(v,message)=>{if(!v)throw Error(message)}
    let seed
    const reseed=()=>{seed=20261226}
    reseed()
    Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
    function stats(data){
      let power=0,high=0,peak=0
      for(let i=0;i<data.length;i++){
        const s=data[i]
        power+=s*s
        high+=(s-(data[i-1]||0))**2
        peak=Math.max(peak,Math.abs(s))
      }
      return {rms:Math.sqrt(power/data.length),peak,brightness:Math.sqrt(high/(power||1))}
    }
    const point=(x,z,y=.12)=>({x,y,z})
    const near=point(-24.7,4),far=point(25,37,0),hall=point(5,22),edge=point(5,17)
    const a=acousticField(hall,Math.PI/2),b=acousticField(hall,-Math.PI/2)
    const c=acousticField(edge,Math.PI/2),d=acousticField(edge,-Math.PI/2)
    check(a.cover>.84 && !acousticField(near,0).cover,'roof mask mismatch '+JSON.stringify([a,acousticField(near,0)]))
    check(c.eaves>a.eaves*3,'eave proximity')
    check(Math.abs(c.eavePan)>.12 && Math.abs(c.eavePan+d.eavePan)<.0001,'drip direction')
    check(Math.abs(a.waterPan)>.2 && Math.abs(a.waterPan+b.waterPan)<.0001,'water direction')
    check(acousticField(point(9.03,-9.4),0).water===1,'creek is missing')

    const sr=44100
    const mouth=barriers(point(-42,-6,0),-36,-6,1.65)
    const wall=barriers(point(-42,5,0),-36,5,1.65)
    check(mouth===0&&wall>.98,'acoustic aperture '+[mouth,wall])
    const {eastCourt:{x:eastX,z:eastZ}}=await import('/src/plan.js')
    const terrace=point(eastX,eastZ)
    const height=roofAt(eastX,eastZ)
    const east=[]
    check(height>5&&height<6,'Missing pavilion canopy '+height)
    for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
      const ray=offset=>{
        const x=eastX+dz*offset,z=eastZ-dx*offset
        return barriers(point(x,z),x+dx*2.42,z+dz*2.42,1.77)
      }
      const through=ray(0),sides=[ray(-1.62),ray(1.62)]
      east.push({through,sides})
      check(through===0&&Math.min(...sides)>.4,'Pavilion aperture '+JSON.stringify(east))
    }
    async function room(p,yaw){
      const time=.35
      const offline=new OfflineAudioContext(2,Math.ceil((time+.14)*sr),sr)
      const src=offline.createBufferSource()
      const signal=offline.createBuffer(1,1,sr)
      signal.getChannelData(0)[0]=.9
      src.buffer=signal
      const bounce=earlyReturns(offline,src,offline.destination)
      const sectors=bounce(p,yaw)
      const active=sectors.filter(q=>q.energy>.000001).length
      src.start(time)
      const rendered=await offline.startRendering()
      const channels=[rendered.getChannelData(0),rendered.getChannelData(1)]
      const taps=times.map((t,i)=>{
        const a=Math.floor((time+t)*sr)-3
        const b=a+Math.floor(sr*.003)
        const e=channels.map(data=>Math.max(...data.subarray(a,b).map(Math.abs)))
        if(sectors[i].energy>1e-5)check(e[0]+e[1]>1e-7,'missing reflection at '+t)
        else check(e[0]+e[1]<.000001,'ghost reflection at '+t)
        return e
      })
      const left=stats(channels[0]),right=stats(channels[1])
      return {left:left.peak,right:right.peak,energy:Math.hypot(left.rms,right.rms),active,taps}
    }
    const side=point(-40.51,5,0)
    const rooms={hall:await room(hall,0),pond:await room(near,0),east:await room(terrace,0),
      moon:await room(point(-40.51,-6,0),0),partition:await room(side,0),turn:await room(side,Math.PI)}
    check(rooms.east.energy>rooms.pond.energy,'Pavilion missing reflections')
    const {partition:l,turn:r}=rooms
    const flipped=Math.abs(l.left-r.right)+Math.abs(l.right-r.left)
    check(flipped<.000001&&l.right>l.left,'reflections failed to turn with the listener '+JSON.stringify([l,r]))
    check(rooms.hall.energy>rooms.pond.energy,'hall missing early reflections '+JSON.stringify(rooms))
    const short=new OfflineAudioContext(1,sr,sr)
    const impacts={}
    for(const surface of ['grass','stone','pebbles','gallery','wet']){
      reseed()
      const wet=surface==='wet'
      const data=footstepBuffer(short,wet?'stone':surface,wet?1:0,0).getChannelData(0)
      impacts[surface]=stats(data)
      check(impacts[surface].rms>.008 && impacts[surface].peak<1,'clipped or silent footstep')
      check(Math.abs(data[0])<.0001 && Math.abs(data.at(-1))<.0001,'step discontinuity')
    }
    check(impacts.grass.brightness<impacts.stone.brightness,'grass should soften a strike')
    check(impacts.gallery.rms>impacts.stone.rms,'covered timber resonance')
    check(impacts.wet.brightness>impacts.stone.brightness,'wet contact')

    // Schedule weather changes and real walker motion on a virtual clock.
    // Node factories still call the browser's native Web Audio implementation.
    function offline(seconds){
      const engine=new OfflineAudioContext(2,Math.round(seconds*sr),sr)
      const log={time:0,loops:0,steps:[],calls:[],pans:[],state:'suspended'}
      const ctx={
        sampleRate:sr,destination:engine.destination,
        get currentTime(){return log.time},
        get state(){return log.state},
        async resume(){log.state='running'},
        async suspend(){log.state='suspended'},
        createBufferSource(){
          const src=engine.createBufferSource()
          const start=src.start.bind(src)
          src.start=(time=log.time)=>{
            if(src.loop)log.loops++
            else log.steps.push(time)
            start(time)
          }
          return src
        },
        createOscillator(){
          const oscillator=engine.createOscillator()
          log.calls.push(log.time)
          return oscillator
        },
        createStereoPanner(){
          const node=engine.createStereoPanner(),events=[]
          log.pans.push(events)
          for(const name of ['setValueAtTime','setTargetAtTime']){
            const set=node.pan[name].bind(node.pan)
            node.pan[name]=(value,time,...tail)=>{
              events.push([time,value])
              return set(value,time,...tail)
            }
          }
          return node
        }
      }
      for(const method of ['createGain','createBiquadFilter','createBuffer','createPeriodicWave','createDelay']){
        ctx[method]=engine[method].bind(engine)
      }
      return {engine,ctx,log}
    }

    // Leaf impacts use the actual frond positions from the current garden.
    // They are sparse one-shots and must remain silent outside the courtyard.
    const {tingyuPlants}=await import('/src/plantain.js')
    const {leafRain,arrival}=await import('/src/banana-rain.js')
    const foliageScene={userData:{},add(mesh){mesh.geometry.dispose()}},worldBeds=new WalkWorld()
    foliageScene.userData.planting=[]
    tingyuPlants(foliageScene,worldBeds)
    const leaves=worldBeds.rainLeaves
    check(leaves.length>=40,'missing broad blades')
    const observer={x:35.31,z:49.42,y:0}
    const heading=arrival(leaves[0],observer,0)
    const reversed=arrival(leaves[0],observer,Math.PI)
    check(Math.abs(heading.bearing+reversed.bearing)<1e-6,'leaf panning did not reverse')
    check(heading.delay>0&&heading.delay<.042,'leaf propagation delay')
    async function leafTest(pos,wet){
      reseed()
      const {engine,ctx,log}=offline(6)
      const drops=leafRain(ctx,ctx.destination,leaves)
      for(let i=0;i<360;i++){
        log.time=i/60
        drops.update(log.time,pos,0,wet)
      }
      const audio=await engine.startRendering()
      const levels=stats(audio.getChannelData(0))
      return {count:log.steps.length,peak:levels.peak}
    }
    const gardenRain={near:await leafTest(observer,.97),dry:await leafTest(observer,0),
      far:await leafTest({x:86,z:119,y:0},1)}
    check(gardenRain.near.count>20&&gardenRain.near.peak>.01&&gardenRain.near.peak<.75,'invalid plantain impulses')
    check(!gardenRain.dry.count&&!gardenRain.far.count,'leaf rain leaked beyond the garden')
    const setup=[]
    async function field(position,rain,night=false){
      reseed()
      const {engine,ctx,log}=offline(2.4)
      const start=performance.now()
      const mix=soundscape(ctx)
      setup.push(performance.now()-start)
      mix.master.gain.value=.8
      const listener={yaw:.2,keys:new Set(),stick:{x:0,y:0}}
      for(let frame=0;frame<24;frame++){
        const t=frame/10
        log.time=t
        if(log.calls.length===0 || t-log.calls[0]<.12)listener.yaw=.2
        else listener.yaw=.2+Math.PI
        mix.update(t,position,{night,rain},listener)
      }
      check(log.loops===4 && log.steps.length===0,'ambient node accumulation or idle footfalls')
      check(log.calls.length>0,'no bird or insect call')
      const turns=log.pans[log.loops]
      check(turns[0][1]*turns.at(-1)[1]<0,'call should remain anchored during yaw')
      const rendered=await engine.startRendering()
      const left=rendered.getChannelData(0),right=rendered.getChannelData(1)
      const result=stats(left.subarray(Math.floor(sr*.4)))
      check(result.rms>.0001 && result.peak<.6,'silent or overloaded ambience')
      check(left.some((x,i)=>Math.abs(x-right[i])>.001),'mono sound field')
      return result
    }
    const levels={
      far:await field(far,false),bank:await field(near,false),rain:await field(near,true),
      eaves:await field(edge,true),hall:await field(hall,true),night:await field(far,false,true)
    }
    check(levels.bank.rms>levels.far.rms*1.08,'water should gather near the bank '+JSON.stringify(levels))
    check(levels.rain.rms>levels.bank.rms*1.06,'rain layer')
    check(levels.hall.rms<levels.rain.rms*.82,'roof should shelter the rain')
    check(levels.hall.brightness<levels.rain.brightness,'filtered rain')
    check(levels.night.rms<levels.far.rms,'night should be quieter')

    // One continuous render across a shower, the eave, a dry hall and a
    // return outdoors. This catches stale filters as well as duplicate loops.
    const changing=offline(9)
    const garden=soundscape(changing.ctx)
    garden.master.gain.value=.8
    for(let i=0;i<90;i++){
      const t=i/10
      changing.log.time=t
      const position=t<3.5||t>=6.4?near:t<4?edge:hall
      garden.update(t,position,{rain:t>=1.4 && t<6,night:false})
    }
    check(changing.log.loops===4 && !changing.log.steps.length,'weather or teleport retriggered sources')
    const weather=(await changing.engine.startRendering()).getChannelData(0)
    const levelAt=t=>stats(weather.subarray(Math.round(t*sr),Math.round((t+.66)*sr))).rms
    const curve=[.55,2.75,5.15,7.97].map(levelAt)
    check(curve[1]>curve[0] && curve[2]<curve[1]*.68 && curve[3]>curve[2],'weather transition')

    const {engine,ctx,log}=offline(10)
    let instances=0
    window.AudioContext=class {constructor(){instances++;return ctx}}
    const world=new WalkWorld()
    const walker=new Walker({position:{set(){}},rotation:{set(){}}},document.querySelector('#garden'),world)
    const mode={night:false,rain:false}
    const ui=guide(walker,mode),mix=ui.sound
    const button=document.querySelector('#sound')
    const toggle=async()=>{
      await button.onclick()
      check(button.getAttribute('aria-pressed')===String(mix.enabled),'audio button disagrees with engine')
    }
    let frame=0
    function advance(n){
      for(let i=0;i<n;i++){
        log.time=frame++/60
        walker.update(1/60)
        ui.update(log.time*1000)
      }
    }
    check(walker.place(2,22,-Math.PI/2),'starting position')
    advance(10)
    check(!instances && !mix.enabled && button.getAttribute('aria-pressed')==='false','must be off by default')
    await toggle()
    walker.keys.add('ArrowLeft')
    advance(24)
    check(!log.steps.length,'turning emitted a footfall')
    check(walker.place(2,22,-Math.PI/2),'reset')
    walker.keys.add('KeyW')
    advance(120)
    check(log.steps.length===5,'walking cadence')
    walker.clear()
    advance(36)
    check(walker.place(7.15,22,0) && log.steps.length===5,'stop')
    advance(2)
    check(walker.place(-16,23,-Math.PI/2),'teleport to bridge')
    advance(12)
    check(log.steps.length===5,'short or long teleport generated a step')
    world.box(-15.6,23,.27,1)
    walker.keys.add('KeyW')
    advance(44)
    check(log.steps.length===5,'blocked movement is silent')
    walker.clear()
    walker.stick.x=1
    advance(30)
    check(log.steps.length>5,'touch walk')
    document.querySelector('#modes').children[2].click()
    check(mode.rain,'rain control')
    advance(16)
    await toggle()
    const count=log.steps.length
    advance(45)
    check(!mix.enabled && log.steps.length===count,'steps continued while muted')
    await toggle()
    walker.clear()
    advance(12)
    check(instances===1 && log.loops===4 && log.steps.length===count,'resume was not clean')
    let hidden=true
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden})
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise(resolve=>setTimeout(resolve,270))
    check(ctx.state==='suspended','audio not suspended on tab hide')
    hidden=false
    document.dispatchEvent(new Event('visibilitychange'))
    check(ctx.state==='running','audio did not resume')
    await toggle()
    walker.dispose()
    const output=await engine.startRendering()
    const data=output.getChannelData(0)
    const peak=stats(data).peak
    check(peak>.008 && peak<.65 && stats(data.subarray(9*sr)).peak<.00001,'mix levels or mute tail')
    return {gardenRain,levels,impacts,curve,aperture:{mouth,wall,height,east},rooms,setupMs:setup,steps:count,loops:log.loops,peak,instances}
  })
  assert.deepEqual(errors,[])
  mkdirSync('screens',{recursive:true})
  writeFileSync('screens/acoustics.json',JSON.stringify(report,null,2))
  console.log('Offline Web Audio, movement, weather, orientation and mute OK')
  console.log(JSON.stringify(report,(_,v)=>typeof v==='number'?+v.toFixed(5):v,2))
}finally{
  await browser.close()
  await server.close()
}
