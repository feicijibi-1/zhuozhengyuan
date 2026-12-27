// Stage candidate fish privately at a fixed instant of the same swim.
// With no --stage the live pond, model and water composition are used.
// node tests/carp-study.mjs check --audit --perf bridge ogon eye tail
// node tests/carp-study.mjs pads --cover scarlet rear
// node tests/carp-study.mjs rain --touch --weather=rain pool pale crest
// node tests/carp-study.mjs light --touch --climate --reduced eye
import {session} from './stability.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {populate,trace} from '../src/koi.js'
import {waterY} from '../src/plan.js'

const [label='gallery',...args]=process.argv.slice(2)
const stage=args.find(s=>s.startsWith('--stage='))?.slice(8)
const folder=stage?'screens/carp15'+stage:'src'
const phone=args.includes('--touch')
const audit=args.includes('--audit')
const reduced=args.includes('--reduced')
const checks=args.filter(s=>!s.startsWith('--'))
const file=folder+'/carp.glb'
const weather=args.find(s=>s.startsWith('--weather='))?.slice(10)??'day'
assert(/^[a-zA-Z0-9_-]+$/.test(stage??'src'))
const plugins=[{
  name:'carp-sample',enforce:'pre',
  load(id){
    if(!/[/\\]src[/\\]pond\.js$/.test(id))return
    let source=readFileSync(folder+'/pond.js','utf8')
    if(stage)source=source.replace("import.meta.env.BASE_URL+'models/carp.glb'","'/"+file+"'")
    assert(source.includes('if(!reduced.matches)clock.value+=dt'))
    return source.replace('if(!reduced.matches)clock.value+=dt',
      'if(Number.isFinite(window.sampleFish))clock.value=window.sampleFish;else if(!reduced.matches)clock.value+=dt')
      .replace('world.add(fish)','world.add(fish);window.fishSample={mesh:fish,rt,material,clock}')
  },
  transform(source,id){
    if(!/[/\\]src[/\\]main\.js$/.test(id))return
    return source.replace('sky.update(now*.001,dt,','sky.update(window.sampleFish??now*.001,dt,')
      +'\nwindow.drawKoiFrame=()=>draw(scene,0)'
  },
  configureServer(server){
    if(stage)server.middlewares.use((req,res,next)=>{
      if(req.url!=='/'+file)return next()
      res.setHeader('Content-Type','model/gltf-binary')
      res.end(readFileSync(file))
    })
  }
}]
const points={
  bridge:[-24.4,4.65,0,6,60],
  school:[-24.4,4.65,0,9,29],
  ogon:[-24.4,4.65,0,9.3,15],
  face:[-24.4,4.65,0,9.3,7.5,.173],
  fin:[-24.4,4.65,0,9.3,7.7,.062],
  tail:[-24.4,4.65,0,9.3,8,-.194],
  pale:[-24.4,4.65,2,14.5,14],
  pearl:[-24.4,4.65,2,14.5,6.8,.15],
  scarlet:[-19.05,3.45,3,30,15],
  dusk:[-19.05,3.45,5,23.4,15],
  gold:[-19.05,3.45,4,2,13],
  eye:[-19.05,3.45,4,2,6,.17],
  scale:[-19.05,3.45,4,2,5,.024],
  rear:[-19.05,3.45,4,2,8,-.164],
  crest:[5,14.68,7,1.5,14],
  marks:[5,14.68,8,14,15],
  west:[-54,11.04,11,2,22],
  pool:[-19.05,3.45,4,2,60]
}
if(!checks.length)checks.push(...Object.keys(points))
const school=populate()
async function selectWeather(page,weather){
  await page.evaluate(weather=>{
    const {sky}=garden
    sky.mode.rain=weather==='rain'||weather==='night-rain'
    sky.mode.night=weather==='night'||weather==='night-rain'
    sky.mode.sun=['dusk','dawn'].includes(weather)?weather:'day'
  },weather)
  await page.waitForFunction(()=>{
    const {mode,uniforms:u,source}=garden.sky
    return source===(mode.night?'moon':mode.sun)&&u.clearSun.value===1&&
      u.rain.value===Number(mode.rain)&&u.night.value===Number(mode.night)&&
      u.morning.value===Number(mode.sun==='dawn')&&u.evening.value===Number(mode.sun==='dusk')
  })
}
await session('carp15'+label,async(page,files)=>{
  await page.evaluate(()=>{
    const {renderer}=garden
    renderer.setPixelRatio(1.36)
    renderer.setPixelRatio=()=>{}
  })
  await selectWeather(page,weather)
  const reports=[]
  for(const id of checks){
    const [x,z,index,time,fov,offset=0]=points[id]
    const fish=school[index],motion={}
    trace(fish,time,motion)
    const a=motion.x+motion.dx*offset*fish.scale,b=motion.z+motion.dz*offset*fish.scale
    const target=waterY-motion.depth*.636
    const pitch=-Math.atan2(1.77-target,Math.hypot(a-x,b-z))
    const sample=await page.evaluate(async({view,time,fov})=>{
      const {camera,walker,orientation}=garden
      if(!walker.place(...orientation(view)))throw Error('Blocked '+view)
      camera.fov=fov===60?Math.min(82,60+40*Math.max(0,1-camera.aspect)):fov
      camera.updateProjectionMatrix()
      window.sampleFish=time
      for(let i=0;i<7;i++)await new Promise(requestAnimationFrame)
      const {mesh,clock,rt}=fishSample
      const g=mesh.geometry
      g.computeBoundingBox()
      const {min,max}=g.boundingBox
      return {frame:inspectGarden.sample(),count:mesh.count,triangles:g.index.count/3,
        extent:[min.toArray(),max.toArray()],clock:clock.value,eye:camera.position.y-walker.pos.y,
        size:[rt.width,rt.height],fov:camera.fov}
    },{view:[x,z,a,b,pitch],time,fov})
    assert(Math.abs(sample.eye-1.65)<1.e-6)
    assert(Math.abs(sample.clock-time)<1.e-6)
    await page.screenshot({path:files+'/'+id+'.jpg',quality:96})
    if(audit){
      sample.layers=await page.evaluate(layers)
      assert.equal(sample.layers.lostBody,0,'Body alpha decreased at '+id)
      assert.equal(sample.layers.badEdge,0,'Fin alpha on the periphery changed at '+id)
      assert.equal(sample.layers.frameDrift,0,'The isolated frame moved at '+id)
    }
    if(args.includes('--cover')&&['rear','scarlet'].includes(id)){
      const {reveal,pads,...cover}=await page.evaluate(occlusion)
      writeFileSync(files+'/'+id+'-revealed.jpg',Buffer.from(reveal,'base64'))
      writeFileSync(files+'/'+id+'-covered.jpg',Buffer.from(pads,'base64'))
      console.log(id,cover)
      assert(cover.behind>500&&cover.open>500,'Missing pad or fish in '+id)
      assert(cover.variance<=2,'Occlusion frame was unstable')
      assert(cover.leaks===0,'Fish visible through the interior of a lily pad')
      sample.cover=cover
    }
    reports.push({id,...sample})
  }
  console.log(folder,reports.length,reports[0].triangles,reports[0].size,reports[0].extent)
  if(audit){
    const sum=field=>reports.reduce((s,r)=>s+r.layers[field],0)
    const fins=sum('fins'),body=sum('body'),added=sum('overlaid'),lost=sum('lostBody')
    assert(fins&&body&&added,'No visible overlap, include eye or ogon in the run')
    console.log({fins,body,added,lost,finAlpha:sum('finAlpha')/(255*fins),bodyAlpha:sum('bodyAlpha')/(255*body)})
  }
  const light=[]
  if(args.includes('--climate')){
    // Same pose and depth. Inspect the linear, premultiplied render target
    // first, then save the composited pond, including night tint and fog.
    for(const climate of ['day','dawn','dusk','night','night-rain','rain','day']){
      await selectWeather(page,climate)
      const sample=await page.evaluate(async()=>{
        for(let i=0;i<6;i++)await new Promise(requestAnimationFrame)
        const {rt,clock}=window.fishSample
        const data=new Uint8Array(4*rt.width*rt.height)
        garden.renderer.readRenderTargetPixels(rt,0,0,rt.width,rt.height,data)
        let r=0,g=0,b=0,a=0
        for(let i=0;i<data.length;i+=4){r+=data[i];g+=data[i+1];b+=data[i+2];a+=data[i+3]}
        return {t:clock.value,a,r:r/a,g:g/a,b:b/a,frame:inspectGarden.sample()}
      })
      assert(sample.a>0&&sample.a===(light[0]?.a??sample.a),'Silhouette changed with the weather')
      light.push({climate,...sample})
      await page.screenshot({path:files+'/light-'+light.length+'-'+climate+'.jpg',quality:96})
    }
    for(const channel of ['r','g','b'])assert(Math.abs(light[0][channel]-light.at(-1)[channel])<.0001)
    assert(Math.abs(light[0].g-light.find(q=>q.climate==='rain').g)>.001,'No response to rain')
    console.log('Linear colours',light.map(m=>[m.climate,...[m.r,m.g,m.b].map(x=>+x.toFixed(3))]))
  }
  if(reduced){
    const held=await page.evaluate(async()=>{
      delete window.sampleFish
      const {mesh,clock}=window.fishSample
      const positions=mesh.instanceMatrix.array.slice(),time=clock.value
      for(let i=0;i<30;i++)await new Promise(requestAnimationFrame)
      return clock.value===time&&mesh.instanceMatrix.array.every((q,i)=>q===positions[i])
    })
    assert(held,'A reduced-motion fish kept swimming')
  }
  const timing=args.includes('--perf')?await page.evaluate(benchmark):null
  if(timing)console.log(timing)
  return {reports,folder,weather,timing,light,reduced}
},{width:phone?390:1280,height:phone?844:800,touch:phone,plugins,
  configure:reduced?page=>page.emulateMedia({reducedMotion:'reduce'}):undefined})

// Confirm that translucent dorsal rays are blended over a depth-tested back
// and that opaque tissue never acquires a hole where a ray crosses it.
async function layers(){
  const {rt,material}=window.fishSample
  const [body,film]=material
  const read=async()=>{
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    const data=new Uint8Array(4*rt.width*rt.height)
    garden.renderer.readRenderTargetPixels(rt,0,0,rt.width,rt.height,data)
    const gl=garden.renderer.getContext()
    if(gl.getError()!==gl.NO_ERROR)throw Error('Fish target readback failed')
    return data
  }
  let both,scales,fins
  try{
    both=await read()
    film.visible=false
    scales=await read()
    film.visible=true
    body.visible=false
    fins=await read()
  }finally{
    body.visible=film.visible=true
  }
  const again=await read()
  const r={lostBody:0,body:0,bodyAlpha:0,fins:0,finAlpha:0,overlaid:0,frameDrift:0,badEdge:0}
  for(let i=3;i<both.length;i+=4){
    const a=both[i],b=scales[i],f=fins[i]
    if(a!==again[i])r.frameDrift++
    if(b){
      r.body++
      r.bodyAlpha+=b
      if(a<b)r.lostBody++
      if(f&&a>b)r.overlaid++
    }else if(f){
      r.fins++
      r.finAlpha+=f
      if(a!==f)r.badEdge++
    }
  }
  return r
}

// Keep wakes, surface reflection and the camera fixed. Suppress only the
// school texture and repeat both frames without the leaves. Erode the mask
// by two pixels so that the antialiased edge is not counted as a leak.
function occlusion(){
  const {renderer,scene,sky,three:T}=garden
  const leaves=[]
  scene.traverse(o=>{if(o.visible&&/^lotus-(pad|lilyPad|rim|curl)$/.test(o.name))leaves.push(o)})
  const gl=renderer.getContext()
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
  const layer=sky.water.material.uniforms.underwater,live=layer.value
  const empty=new T.DataTexture(new Uint8Array(4),1,1)
  empty.needsUpdate=true
  // Read alpha from the animated leaf geometry itself. Changes in ambient
  // occlusion and bloom can reach pixels outside the projected silhouette.
  const leafMask=()=>{
    const mask=new T.WebGLRenderTarget(w,h)
    const saved=renderer.getRenderTarget(),clear=renderer.getClearAlpha()
    const hidden=[],data=new Uint8Array(w*h*4)
    const background=scene.background
    scene.traverse(o=>{
      if(o.visible&&(o.isMesh||o.isLine||o.isPoints||o.isSprite)&&!leaves.includes(o))hidden.push(o)
    })
    try{
      for(const o of hidden)o.visible=false
      scene.background=null
      renderer.setClearAlpha(0)
      renderer.setRenderTarget(mask)
      renderer.render(scene,garden.camera)
      renderer.readRenderTargetPixels(mask,0,0,w,h,data)
      return data
    }finally{
      for(const o of hidden)o.visible=true
      scene.background=background
      renderer.setRenderTarget(saved)
      renderer.setClearAlpha(clear)
      mask.dispose()
    }
  }
  const read=(map,show)=>{
    for(const o of leaves)o.visible=show
    layer.value=map
    window.drawKoiFrame()
    const out=new Uint8Array(w*h*4)
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,out)
    return out
  }
  try{
    const a=read(live,true)
    const pads=renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1]
    const b=read(empty,true),c=read(empty,false),d=read(live,false)
    const reveal=renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1]
    const e=read(live,true)
    const projected=leafMask()
    const delta=(q,r,k)=>Math.max(Math.abs(q[k]-r[k]),Math.abs(q[k+1]-r[k+1]),Math.abs(q[k+2]-r[k+2]))
    if(gl.getError()!==gl.NO_ERROR)throw Error('Pad layers readback failed')
    let variance=0,behind=0,leaks=0,open=0,boundary=0
    const mask=new Uint8Array(w*h)
    for(let i=0;i<mask.length;i++){
      const k=4*i
      variance=Math.max(variance,delta(a,e,k))
      if(delta(c,d,k)<8)continue
      if(projected[k+3]>240)mask[i]=1
      if(!projected[k+3]&&delta(a,b,k)>6)open++
    }
    for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
      const i=y*w+x
      if(!mask[i])continue
      let interior=true
      for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)if(!mask[i+w*j+k])interior=false
      if(!interior){boundary++;continue}
      behind++
      if(delta(a,b,i*4)>3)leaks++
    }
    return {open,behind,boundary,leaks,variance,reveal,pads}
  }finally{
    for(const o of leaves)o.visible=true
    layer.value=live
    empty.dispose()
  }
}

async function benchmark(){
  const {camera,walker,orientation,renderer}=garden
  delete window.sampleFish
  if(!walker.place(...orientation([-24.4,4.65,-23.55,7.4,-.646])))throw Error('Benchmark blocked')
  camera.fov=60
  camera.updateProjectionMatrix()
  const intervals=[]
  const tick=()=>new Promise(requestAnimationFrame)
  const start=await tick()
  let t=start
  while(t-start<10500){
    const now=await tick()
    if(t-start>1400)intervals.push(now-t)
    t=now
  }
  intervals.sort((a,b)=>a-b)
  const n=intervals.length,frame=inspectGarden.sample()
  return {frames:n,fps:1000*n/intervals.reduce((a,b)=>a+b,0),p95:intervals[Math.floor(.95*n)],
    slow:intervals.filter(v=>v>=100).length,draws:frame.draws,triangles:renderer.info.render.triangles,
    count:fishSample.mesh.count,textures:frame.textures,programs:frame.programs}
}
