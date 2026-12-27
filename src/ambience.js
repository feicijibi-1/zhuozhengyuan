import {leafRain} from './banana-rain.js'
import {times,barriers,returnsAt} from './earshot.js'
import {inPond, ponds, islets} from './plan.js'
import {roofAt} from './shelter.js'
import {footsteps} from './footsteps.js'

const random=(a,b)=>a+Math.random()*(b-a)
const tau=2*Math.PI
const rays=Array.from({length:8},(_,i)=>[Math.cos(i*tau/8),Math.sin(i*tau/8)])
const banks=[...ponds,...islets].flatMap(bank=>bank.map(([x,z],i)=>{
  const [a,b]=bank[(i+1)%bank.length]
  const dx=a-x,dz=b-z
  return [x,z,dx,dz,1/(dx*dx+dz*dz)]
}))

// Local right in the walker's YXZ camera frame is (cos(yaw),0,-sin(yaw)).
function direction(x,z,yaw,height=0){
  const range=Math.hypot(x,z,height)||1
  const s=Math.sin(yaw),c=Math.cos(yaw)
  return {pan:(x*c-z*s)/range,front:(-x*s-z*c)/range,range}
}

// Reuse the rendered shorelines and roof coverage. Over a bridge the closest
// water lies underneath, so the direction bias is weaker than on a bank.
export function acousticField({x,z,y=0},yaw=0){
  let nearest=Infinity,dx=0,dz=0
  for(const [a,b,u,v,inverse] of banks){
    const t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)*inverse))
    const i=a+t*u-x,j=b+t*v-z
    const d=i*i+j*j
    if(d<nearest){nearest=d;dx=i;dz=j}
  }
  const above=inPond(x,z)
  const water=above?1:1/(1+nearest*.072)
  const waterPan=direction(dx,dz,yaw,1.7).pan*(above?-.27:.77)

  // Find a nearby change of roof coverage, on either side of the drip edge.
  const covered=roofAt(x,z)>y+1.65
  let depth=7,edgeX=0,edgeZ=0
  for(const [u,v] of rays){
    for(let d=.26;d<6.6;d+=.55){
      if((roofAt(x+d*u,z+d*v)>y+1.65)===covered)continue
      const w=1/(.65+d*d)
      edgeX+=u*w
      edgeZ+=v*w
      depth=Math.min(depth,d)
      break
    }
  }
  const cover=covered?Math.min(1,.34+.145*depth):0
  const eaves=depth===7?0:1/(1+.47*depth*depth)
  const eavePan=direction(edgeX,edgeZ,yaw,.72).pan*.86
  return {water,waterPan,cover,eaves,eavePan}
}

// Wrap damped impacts through the end of the buffer for click-free loops.
// A spare fall of large drops from a tiled roof sounds lower and more
// intermittent than rain on foliage or small overlapping water ripples.
function droplets(buffer,rate,kind){
  const rain=kind==='shower',edge=kind==='eaves'
  const density=edge?5:rain?155:46
  const splash=rain ? .76:edge ? .41:.14
  // Bake a small set of different impacts once. A shower has over 2,000
  // events, so synthesising every waveform at toggle time stalls movement.
  const impacts=Array.from({length:edge?31:53},()=>{
    const pitch=(rain?940:edge?505:350)*2**random(0,2.13)
    const decay=random(.004,.014)*(edge?1.8:rain ? .56:1)
    const sweep=random(.04,.15)/decay,fall=Math.exp(-1/(rate*decay))
    const shape=new Float32Array(Math.ceil(rate*decay*5))
    let amplitude=Math.min(1,1450/pitch)
    for(let k=0;k<shape.length;k++){
      const t=k/rate
      const wave=Math.sin(tau*pitch*t*(1+sweep*t))
      shape[k]=amplitude*Math.min(1,1400*t)*
        (wave*(1-splash)+splash*random(-1,1))
      amplitude*=fall
    }
    return shape
  })
  for(let side=0;side<buffer.numberOfChannels;side++){
    const data=buffer.getChannelData(side)
    for(let i=0;i<density*data.length/rate;i++){
      let at=Math.floor(Math.random()*data.length)
      const gain=random(.074,.38)
      const hit=impacts[Math.floor(Math.random()*impacts.length)]
      for(let k=0;k<hit.length;k++){
        data[at++]+=hit[k]*gain
        if(at===data.length)at=0
      }
    }
  }
}

function bed(ctx,master,kind,length,cutoff,q){
  const src=ctx.createBufferSource()
  const rate=Math.min(ctx.sampleRate,22050)
  const stereo=kind==='wind'||kind==='shower'
  const buffer=ctx.createBuffer(stereo?2:1,Math.ceil(length*rate),rate)
  const wash={wind:1,shower:.46,water:.116,eaves:0}[kind]
  for(let channel=0;channel<buffer.numberOfChannels;channel++){
    const data=buffer.getChannelData(channel)
    if(wash)for(let j=0;j<data.length;j++)data[j]=random(-wash,wash)
  }
  if(kind!=='wind')droplets(buffer,rate,kind)
  src.buffer=buffer
  src.loop=true
  const filter=ctx.createBiquadFilter(),amp=ctx.createGain(),pan=ctx.createStereoPanner()
  filter.type='bandpass'
  filter.frequency.value=cutoff
  filter.Q.value=q
  amp.gain.value=0
  src.connect(filter).connect(amp).connect(pan).connect(master)
  src.start()
  return {
    set(volume,bearing,frequency=cutoff){
      const now=ctx.currentTime
      amp.gain.setTargetAtTime(volume,now,.22)
      pan.pan.setTargetAtTime(bearing,now,.078)
      filter.frequency.setTargetAtTime(frequency,now,.23)
    }
  }
}

// Fixed perches on the willows, pines and camphors planted in landscape.js.
// One flock at a time. A call stays in its tree when the listener turns.
const perches=[
  [.04,-4.36],[4,-13.4],[10,-3],[17.6,-11.7],[-7.12,-29.8],[23,-28],
  [35,2],[22,13],[-30,-14],[-23,29.7],[-49,-10],[-64.7,8.2],[-52,-19],
  [5,0],[-6,13],[-29,27],[-32.5,-29.7],[18,23],[-47,5],[-61,29.8],
  [-36.2,24],[17,30.3],[-8.5,31],[-66,14],[-46,29.8],[-53,29]
]

function flock(ctx,master,grove){
  const voice=ctx.createPeriodicWave(new Float32Array(4),new Float32Array([0,1,.09,.032]))
  const low=ctx.createBiquadFilter(),amp=ctx.createGain(),pan=ctx.createStereoPanner()
  low.type='lowpass'
  low.connect(amp).connect(pan).connect(master)
  const active=new Set()
  let perch,nextCall
  function call(night){
    const pitch=night?random(3680,4200):random(1660,2610)
    const count=Math.floor(night?random(3,7):random(2,5))
    let at=ctx.currentTime+.02
    for(let i=0;i<count;i++){
      const oscillator=ctx.createOscillator(),envelope=ctx.createGain()
      const length=night ? .034:random(.073,.189)
      const f=night?pitch:pitch*random(.92,1.08)
      const bend=random(-.28,.34)
      const contour=Float32Array.from({length:23},(_,j)=>{
        const t=j/22
        return f*(night?1+.021*t:.94+bend*t+.18*Math.sin(t*3.8)+.017*Math.sin(t*23.7))
      })
      oscillator.setPeriodicWave(voice)
      oscillator.frequency.setValueCurveAtTime(contour,at,length)
      envelope.gain.setValueAtTime(0,at)
      envelope.gain.linearRampToValueAtTime((night ? .013:.061)*random(.54,1),at+length*.15)
      envelope.gain.exponentialRampToValueAtTime(.00001,at+length)
      oscillator.connect(envelope).connect(low)
      active.add(oscillator)
      oscillator.onended=()=>{
        oscillator.disconnect()
        envelope.disconnect()
        active.delete(oscillator)
      }
      oscillator.start(at)
      oscillator.stop(at+length)
      at+=length+(night ? .021:random(.043,.138))
    }
  }
  function update(time,pos,yaw,{cover,rain},night){
    const {x,z,y=0}=pos
    if(nextCall===undefined)nextCall=time+random(.68,1.65)
    const starting=time>=nextCall
    if(starting){
      const nearby=grove.filter(([a,b])=>Math.hypot(a-x,b-z)<27)
      const choices=nearby.length?nearby:perches
      perch=choices[Math.floor(Math.random()*choices.length)]
      call(night)
      nextCall=time+(night?random(2.4,6.1):random(4.8,11.7))*(1+1.33*rain)
    }
    if(!perch || !active.size)return
    const height=night?1.02:5.27
    const d=direction(perch[0]-x,perch[1]-z,yaw,height-y-1.65)
    const blocks=barriers(pos,perch[0],perch[1],height)
    const weight=(1-.48*cover)*(1-.55*rain)/((1+.0025*d.range*d.range)*(1+.42*blocks))
    // Place each new source before the onset, then follow any head movement
    // smoothly. The new call should not slide out of the previous tree.
    const place=(parameter,value,smoothing)=>starting?
      parameter.setValueAtTime(value,ctx.currentTime):
      parameter.setTargetAtTime(value,ctx.currentTime,smoothing)
    place(pan.pan,d.pan*.88,.044)
    place(amp.gain,weight,.062)
    place(low.frequency,(6680+1880*d.front)*(1-.47*cover)/(1+.74*blocks),.072)
  }
  function reset(){
    nextCall=undefined
    for(const oscillator of active)oscillator.stop(ctx.currentTime+.09)
    active.clear()
  }
  return {update,reset}
}

// Six early-return paths use fixed DelayNodes. Change the spatial
// weights with the listener's position instead of sweeping the delay,
// which would bend the pitch of a bird call each time the head turns.
export function earlyReturns(ctx,source,master){
  const soften=ctx.createBiquadFilter()
  soften.type='lowpass'
  soften.frequency.value=4280
  soften.Q.value=.41
  source.connect(soften)
  const taps=times.map(t=>{
    const delay=ctx.createDelay(.085)
    const amp=ctx.createGain(),pan=ctx.createStereoPanner()
    delay.delayTime.value=t
    amp.gain.value=0
    soften.connect(delay).connect(amp).connect(pan).connect(master)
    return {level:amp.gain,bearing:pan.pan}
  })
  let lastX=Infinity,lastZ=Infinity,lastY=Infinity,hits
  return function listen(pos,yaw){
    const {x,z,y=0}=pos
    if(!hits||(x-lastX)**2+(z-lastZ)**2+(y-lastY)**2>.013){
      hits=returnsAt(pos,roofAt(x,z))
      lastX=x;lastY=y;lastZ=z
    }
    const s=Math.sin(yaw),c=Math.cos(yaw)
    for(const [i,tap] of taps.entries()){
      const b=hits[i]
      const pan=(b.x*c-b.z*s)/Math.max(.018,b.energy)
      tap.level.setTargetAtTime(Math.min(.196,.59*b.energy),ctx.currentTime,.061)
      tap.bearing.setTargetAtTime(pan*.84,ctx.currentTime,.057)
    }
    return hits
  }
}

export function soundscape(ctx,grove=perches,canopy){
  const master=ctx.createGain()
  master.gain.value=0
  master.connect(ctx.destination)
  // Four persistent sources. Muted layers stay in phase between weather
  // changes and no new loops are created on successive toggles.
  const wind=bed(ctx,master,'wind',5.61,479,.61)
  const pond=bed(ctx,master,'water',8.77,910,.64)
  const rain=bed(ctx,master,'shower',6.89,2680,.63)
  const drops=bed(ctx,master,'eaves',9.51,1440,.56)
  const events=ctx.createGain()
  events.connect(master)
  const foliage=leafRain(ctx,events,canopy)
  const birds=flock(ctx,events,grove),walk=footsteps(ctx,events)
  const returns=earlyReturns(ctx,events,master)
  let lastMix,air,lastX,lastZ
  function update(time,pos,mode,walker){
    const dt=time-lastMix
    if(!air || dt>=.09 || dt<0 || Math.hypot(pos.x-lastX,pos.z-lastZ)>.9){
      const yaw=walker?.yaw??0
      const target=Number(mode.rain)
      const change=air?target-air.rain:0
      const wet=air?air.rain+Math.sign(change)*Math.min(Math.abs(change),Math.max(dt,0)*1.3):target
      air=acousticField(pos,yaw)
      air.rain=wet
      air.groundWet=mode.groundWet??wet
      lastMix=time
      lastX=pos.x
      lastZ=pos.z
      const {cover,water,waterPan,eaves,eavePan}=air
      const gust=1+.24*Math.sin(time*.37)+.17*Math.sin(time*.91)
      const surge=.92+.135*Math.sin(time*1.13)+.07*Math.sin(time*2.17)
      wind.set((mode.night ? .043:.074)*gust*(1-.53*wet)*(1-.46*cover),.16*Math.sin(yaw+.26),360+158*gust)
      pond.set(.294*water*surge*(1-.46*cover)*(1-.26*wet),waterPan)
      rain.set(.162*wet*(1-.63*cover)*(.92+.16*water),waterPan*.24,2640-1710*cover)
      drops.set(.26*(mode.eaveDrip??wet)*eaves,eavePan)
      returns(pos,yaw)
      birds.update(time,pos,yaw,air,mode.night)
    }
    // Keep gait at the controller's frame rate even though atmospheric
    // parameters are interpolated between less frequent field samples.
    foliage.update(time,pos,walker?.yaw??0,air.rain)
    walk.update(time,pos,walker,air)
  }
  function reset(){
    walk.reset()
    foliage.reset()
    birds.reset()
    air=undefined
  }
  return {master,update,reset}
}

export function ambience(walker){
  const grove=perches.concat(walker.world?.perches||[])
  let ctx,mix,enabled=false,sleepTimer
  function fade(){
    clearTimeout(sleepTimer)
    const audible=enabled && !document.hidden
    const volume=mix.master.gain
    volume.setTargetAtTime(audible ? .8:0,ctx.currentTime,audible ? .13:.03)
    if(audible)return ctx.resume()
    mix.reset()
    sleepTimer=setTimeout(()=>{
      if((!enabled || document.hidden) && ctx.state==='running')ctx.suspend()
    },220)
  }
  async function toggle(){
    if(!ctx){
      ctx=new AudioContext()
      mix=soundscape(ctx,grove,walker.world?.rainLeaves)
      document.addEventListener('visibilitychange',fade)
    }
    enabled=!enabled
    await fade()
    return enabled
  }
  function update(time,position,mode){
    if(enabled && !document.hidden && ctx.state==='running')mix.update(time,position,mode,walker)
  }
  return {toggle,update,get enabled(){return enabled}}
}
