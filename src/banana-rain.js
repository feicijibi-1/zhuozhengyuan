import {barriers} from './earshot.js'

// Impacts on a broad wet leaf: a very fast noise transient, two flexural
// modes and the shorter return from the rim. Each impact lasts 175 ms.
// No audio files, microphone, or clock shared by unrelated beds.
function impulse(ctx,hz,tone){
  const rate=Math.min(ctx.sampleRate,32000)
  const envelope=ctx.createBuffer(1,Math.ceil(rate*.175),rate)
  const samples=envelope.getChannelData(0)
  const tau=Math.PI*2
  let air=0,skin=0
  for(let i=0;i<samples.length;i++){
    const t=i/rate,n=Math.random()*2-1
    air+=.68*(n-air)
    skin+=.19*(air-skin)
    const bend=hz*t*(1+.11*Math.exp(-55*t))
    const rim=Math.max(0,t-.012)
    const body=.35*Math.sin(tau*bend)*Math.exp(-61*t)
      +.15*Math.sin(tau*bend*2.66+.35)*Math.exp(-89*t)
    const spray=(n-air)*.51*Math.exp(-340*t)+(air-skin)*Math.exp(-97*t)
    const echo=(.14*Math.sin(tau*hz*3.19*rim)+.89*(air-skin))*Math.exp(-173*rim)
    samples[i]=Math.min(1,i/5)*((.75+.4*tone)*body+spray)+tone*echo*Math.min(1,rim*990)
  }
  return envelope
}

export function arrival(leaf,pos,yaw){
  const x=leaf.x-pos.x,z=leaf.z-pos.z,h=leaf.y-(pos.y+1.65)
  const distance=Math.max(.001,Math.hypot(x,z,h))
  if(distance>=25)return null
  const blocked=barriers(pos,leaf.x,leaf.z,leaf.y)
  const side=x*Math.cos(yaw)-z*Math.sin(yaw)
  const front=-x*Math.sin(yaw)-z*Math.cos(yaw)
  const level=(.87+.13*front/distance)*(.5+.5*Math.cos(Math.PI*distance/25))
    /(1+.045*distance*distance)/(1+1.67*blocked)
  return {gain:level,bearing:.89*side/distance,delay:distance/343}
}

// A droplet is emitted only when its corresponding leaf starts to bend.
// The same clock, period and phase drive the vertex shader. When the tab
// wakes after a long pause, skip the missed events rather than replay them.
export function leafRain(ctx,output,canopy){
  let last
  const bank=[]
  function update(t,pos,yaw,wet){
    const prev=last
    last=t
    if(wet<.002||!canopy?.length||!Number.isFinite(prev)||prev>=t||t-prev>.35)return
    for(const leaf of canopy){
      const {cycle,phase,weight}=leaf
      const instance=Math.floor((t+phase)/cycle)
      if(Math.floor((prev+phase)/cycle)===instance)continue
      const ray=arrival(leaf,pos,yaw)
      if(!ray||ray.gain<.014)continue
      const source=ctx.createBufferSource()
      const id=Math.floor((1-weight)*7.9)
      source.buffer=bank[id]??=impulse(ctx,241+id*58,.41+id*.068)
      source.playbackRate.value=.93+.16*Math.random()
      const gain=ctx.createGain(),pan=ctx.createStereoPanner()
      gain.gain.value=.38*wet*ray.gain*(.45+.55*weight)*(.72+.45*Math.random())
      pan.pan.value=ray.bearing
      source.connect(gain).connect(pan).connect(output)
      source.onended=()=>{source.disconnect();gain.disconnect();pan.disconnect()}
      const event=instance*cycle-phase
      source.start(ctx.currentTime+Math.max(0,event+ray.delay-t))
    }
  }
  return {update,reset(){last=undefined}}
}
