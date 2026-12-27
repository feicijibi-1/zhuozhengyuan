// Render the real sky shader without foreground geometry. Translate the
// view below the pond and 110 m across the garden, keeping the orientation
// fixed. Distant sun, moon and clouds cannot acquire any parallax.
import assert from 'node:assert/strict'
import {session} from './stability.mjs'
import {studyInputs} from './pinned.mjs'
const label=process.argv[2]||'dome'
const touch=process.argv.includes('--touch')
const {plugins,versions,configure}=studyInputs('day')
await session(label,async page=>{
  const data=await page.evaluate(async()=>{
    const {three:T,scene,renderer,sky}=garden
    const u=sky.uniforms
    const {image}=u.panorama.value
    const src=scene.children.find(m=>m.material?.uniforms===u)
    const alone=new T.Scene(),obj=src.clone()
    alone.add(obj)
    const W=448,H=224,samples=[]
    const cam=new T.PerspectiveCamera(29,2,.1,420)
    const hdr=renderer.extensions.has('EXT_color_buffer_float')
    const type=hdr?T.HalfFloatType:T.UnsignedByteType
    const buffer=hdr?new Uint16Array(W*H*4):new Uint8Array(W*H*4)
    const rt=new T.WebGLRenderTarget(W,H,{depthBuffer:false,type})
    const prev=renderer.getRenderTarget()
    const value=x=>hdr?T.DataUtils.fromHalfFloat(x):x/255
    const names=['morning','evening','night','rain','cloudPhase','clearSun']
    const restore=names.map(k=>u[k].value)
    let count=0
    const capture=t=>{
      u.cloudPhase.value=t
      renderer.setRenderTarget(rt)
      renderer.render(alone,cam)
      renderer.readRenderTargetPixels(rt,0,0,W,H,buffer)
      const pixels=new Float32Array(W*H)
      let high=-1,lo=1e3,at=-1,sum=0,bright=0,near=0
      for(let i=0;i<pixels.length;i++){
        const a=value(buffer[i*4]),b=value(buffer[i*4+1]),c=value(buffer[i*4+2])
        const v=.2126*a+.7152*b+.0722*c
        if(!Number.isFinite(v)||v<0||v>100||buffer[i*4+3]===0)throw Error('Sky shader out of bounds')
        const d=Math.hypot(i%W+.5-W/2,Math.floor(i/W)+.5-H/2)
        pixels[i]=v
        if(v>high){at=i;high=v}
        lo=Math.min(v,lo)
        sum+=v
        if(d<=4)near=Math.max(near,v)
        if(v>=.98)bright++
      }
      count+=pixels.length
      return {pixels,stats:{t,high,lo,at,mean:sum/pixels.length,near,bright}}
    }
    const diff=(a,b)=>{
      let total=0,max=0
      for(let i=0;i<a.pixels.length;i++){
        const d=Math.abs(a.pixels[i]-b.pixels[i])
        total+=d
        max=Math.max(max,d)
      }
      return {mean:total/a.pixels.length,max}
    }
    const moon=new T.Vector3(.95,.432,-.095).normalize()
    const sun=u.sunPosition.value
    const seam=new T.Vector3(Math.cos(Math.PI-u.yaw.value),.39,Math.sin(Math.PI-u.yaw.value))
    const shots=[
      ['day',sun],['dawn',u.riseDirection.value],['dusk',u.setDirection.value],['moon',moon],
      ['mid-sky',moon],['rain',moon],['storm',moon],['zenith',new T.Vector3(.001,1,.003)],['seam',seam]
    ]
    for(const [name,target] of shots){
      u.night.value=Number(['moon','storm'].includes(name))
      u.rain.value=Number(['rain','storm'].includes(name))
      u.morning.value=Number(name==='dawn')
      u.evening.value=Number(name==='dusk')
      u.clearSun.value=1
      cam.position.set(0,0,0)
      cam.lookAt(target)
      const initial=capture(12.468)
      cam.position.set(88,-2.6,-67)
      const translated=capture(12.468)
      const step=capture(12.468+1/60),future=capture(132.468)
      samples.push({name,parallax:diff(initial,translated),step:diff(initial,step),later:diff(initial,future),...initial.stats})
    }
    for(const [i,k] of names.entries())u[k].value=restore[i]
    renderer.setRenderTarget(prev)
    rt.dispose()
    return {w:image.width,h:image.height,samples,hdr,count}
  })
  await page.emulateMedia({reducedMotion:'reduce'})
  const motion=await page.evaluate(async()=>{
    const next=()=>new Promise(r=>requestAnimationFrame(r))
    for(let i=0;i<3;i++)await next()
    const {cloudPhase,time}=garden.sky.uniforms
    const start=cloudPhase.value,initial=time.value
    for(let i=0;i<24;i++)await next()
    return {unchanged:cloudPhase.value-start,elapsed:time.value-initial,sample:inspectGarden.sample()}
  })
  console.log(data.w,data.h,data.count,data.hdr,'quiet drift',motion.unchanged)
  for(const s of data.samples)console.log(s.name,s.near.toFixed(3),s.high.toFixed(3),s.parallax.max,s.step.mean.toFixed(6),s.later.mean.toFixed(6))
  assert(data.w===(touch?4096:8192)&&data.h*4===data.w)
  assert(motion.elapsed>.05&&motion.unchanged===0)
  for(const s of data.samples){
    assert(s.parallax.max<1e-6,s.name+' parallax')
    assert(s.later.mean>s.step.mean*4,s.name+' drift')
    if(['day','dawn','dusk','moon'].includes(s.name))assert(s.near>.58&&s.near>=s.high*.94,s.name+' light alignment')
  }
  return {data,motion,versions}
},{width:touch?740:1200,height:touch?410:690,touch,plugins,configure})
