import {floorAt, hillFloor, onDeck, onTerrace, pathDistance} from './plan.js'

// The surface of Xiao Feihong is stone. Only the run between its red posts
// couples a little of the impact into the hollow timber gallery.
export function surfaceAt(x,z){
  if(z>=108||x>=184)return 'stone'
  if(Math.abs(x+16)<6 && Math.abs(z-23)<1.346)return 'gallery'
  if(onDeck(x,z) || onTerrace(x,z) || hillFloor(x,z)!==null)return 'stone'
  const edge=pathDistance(x,z)
  if(edge<=1.325)return 'pebbles'
  return edge<=1.5?'stone':'grass'
}

const pressing=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown']
function walking(walker){
  if(!walker)return true
  return walker.enabled!==false && (walker.stick.x!==0 || walker.stick.y!==0 ||
    pressing.some(key=>walker.keys.has(key)))
}

// Count the distance the collision solver actually accepted. A placement
// clears the walker's input. The second check also rejects discontinuities
// when a long frame, tab switch or relocation skips over the path.
export function strides(){
  const initial=.63
  let x,z,previous,lastMotion,phase=initial,side=-1
  function reset(){
    previous=undefined
    phase=initial
  }
  function advance(time,pos,walker){
    const dt=time-previous
    const delta=Math.hypot(pos.x-x,pos.z-z)
    previous=time
    x=pos.x
    z=pos.z
    if(!(dt>0 && dt<=.42) || delta>4.65*Math.min(.15,dt)+.013 || !walking(walker)){
      phase=initial
      return
    }
    if(delta<.0001){
      if(time-lastMotion>.16)phase=initial
      return
    }
    const ground=floorAt(x,z)
    if(ground===null || (pos.y!==undefined && Math.abs(pos.y-ground)>.035)){
      phase=initial
      return
    }
    const speed=Math.min(4.5,delta/Math.min(.15,dt))
    const step=.54+.19*speed
    phase+=delta/step
    lastMotion=time
    if(phase<1)return
    phase-=1
    side=-side
    return {speed,side,surface:surfaceAt(x,z)}
  }
  return {reset,advance}
}

// Two short, independently damped contacts and a rolling sole. Excitation
// and resonances are baked together into one mono buffer per footfall.
export function footstepBuffer(ctx,surface,wet,cover){
  const rate=Math.min(24000,ctx.sampleRate)
  const buffer=ctx.createBuffer(1,Math.round(.265*rate),rate)
  const data=buffer.getChannelData(0)
  const grass=surface==='grass',pebbles=surface==='pebbles',timber=surface==='gallery'
  const chance=()=>Math.random()*2-1
  const pitch=1+.069*chance()
  const toe=.061+.012*chance()
  const scuff=grass ? .205:pebbles ? .126:.049
  const flecks=grass ? .014:pebbles ? .086:.056
  const body=grass ? .095:pebbles ? .122:.152
  let low=0,mid=0,soft=0,grit=0
  for(let i=0;i<data.length;i++){
    const t=i/rate,n=chance()
    low+=.055*(n-low)
    mid+=.33*(n-mid)
    soft+=.12*(mid-soft)
    grit*=.88
    if(chance()>.99)grit=Math.random()
    const heel=Math.min(1,430*t)*Math.exp(-t*54)
    const tip=t<toe?0:Math.min(1,(t-toe)*222)*Math.exp((toe-t)*39)
    const weight=heel+.61*tip
    const roll=Math.min(1,t*29)*Math.exp(-t*(grass?15:23))
    // Damp soil gives underfoot, wet hard surfaces add a brief bright flick.
    let value=weight*(low*1.08+(mid-soft)*(grass ? .13:.34)+(n-mid)*flecks)
    // Compression of the sole starts with a low, short falling thump,
    // followed by quieter contact under the ball of the foot.
    value+=body*(heel*Math.sin(t*(835-2380*t)*pitch)+.38*tip*Math.sin((t-toe)*1090*pitch))
    value+=roll*(mid-low)*(scuff+grit*(grass ? .33:pebbles ? .54:.044))
    if(!grass)value+=wet*(n-mid)*(.073*tip+.081*heel)*(.54+grit)
    if(timber)value+=.105*Math.sin(t*661*pitch)*Math.exp(-t*27)+
      .057*Math.sin(t*1459*pitch)*Math.exp(-t*47)
    data[i]=value*Math.min(1,t*780,(buffer.duration-t)*29)
  }
  if(pebbles){
    // Tiny contacts across the patterned stone path are irregular, never
    // a second regularly timed heel strike.
    for(let k=0;k<7;k++){
      const at=Math.floor(rate*(.008+Math.random()*.121))
      let level=(.031+Math.random()*.062)*(1-.33*wet)
      for(let j=0;j<rate*.007;j++){
        data[at+j]+=chance()*level
        level*=.97
      }
    }
  }
  if(cover>.08){
    const delay=Math.floor(rate*(.017+.003*chance()))
    for(let i=data.length-1;i>=delay;i--)data[i]+=data[i-delay]*cover*.123
  }
  return buffer
}

export function footsteps(ctx,out){
  const pace=strides()
  function update(time,pos,walker,weather){
    const step=pace.advance(time,pos,walker)
    if(!step)return
    const {speed,side,surface}=step
    const {water,cover,rain}=weather
    const grass=surface==='grass'
    const wet=(weather.groundWet??rain)*(1-.87*cover)*(.78+.22*water)
    const sample=ctx.createBufferSource(),volume=ctx.createGain(),pan=ctx.createStereoPanner()
    sample.buffer=footstepBuffer(ctx,surface,wet,cover)
    sample.playbackRate.value=.908+.041*speed+.049*Math.random()
    pan.pan.value=side*.105
    volume.gain.value=(.081+.019*speed)*(.88+.2*Math.random())*
      (grass ? .72-.17*wet:1-.13*wet)*(surface==='gallery' ? .89:1)
    sample.connect(volume).connect(pan).connect(out)
    sample.onended=()=>{
      sample.disconnect()
      volume.disconnect()
      pan.disconnect()
    }
    sample.start()
  }
  return {update,reset:pace.reset}
}
