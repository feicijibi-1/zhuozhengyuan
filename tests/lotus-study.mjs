// The close crops use the same 1.65 m eye point and a narrower lens.
// Stage an alternate pair on this Vite server only, without touching the garden.
import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

function focus(x,z,a,b,y,fov){
  return [x,z,a,b,-Math.atan2(1.77-y,Math.hypot(a-x,b-z)),fov]
}
const locations={
  ...Object.fromEntries(views),
  open:focus(-22.4,3.67,-22,1,.72,15),
  dew:focus(-22.4,3.67,-22.7,1.85,.15,22),
  pearl:focus(-22.4,3.67,-22.706,2.297,.322,6),
  dewleaf:focus(-20,3.45,-21.275,1.258,-.073,6),
  beads:focus(-20,3.45,-22.449,1.218,.234,6),
  roll:focus(-20,3.45,-21.186,1.315,-.059,6),
  rim:focus(-20,3.45,-20.9,1.63,.14,24),
  bud:focus(-20,3.45,-21,1.95,.6,15),
  ivory:focus(-22.4,3.67,-22.34,2.05,.729,15),
  cup:focus(-20,3.45,-20.66,1.02,.38,13),
  pod:focus(-25,0,-22.8,.42,.444,12),
  lily:focus(-3,-2,-1.66,-5.25,-.313,13),
  lilyclose:focus(-3,-2,-3.76,-6.71,-.329,15),
  stack:focus(-25,0,-22,.45,.354,35),
  side:focus(-17,-2,-22,1,.55,17),
  canes:focus(-22.4,3.67,-22.24,1.43,.03,40),
  reflection:focus(-20,3.45,-23.1,-2,.29,45),
  shore:focus(-24.4,4.65,-21.6,7.9,.19,36)
}
const [label='inspection',...args]=process.argv.slice(2)
const option=(k,fallback)=>args.find(x=>x.startsWith('--'+k+'='))?.split('=')[1]??fallback
const stage=option('stage','')
const source=stage?'screens/lotus15'+stage:'src'
const touch=args.includes('--phone'),motion=args.includes('--motion')
const ratio=Number(option('ratio',touch?1.2:1.3)),seconds=Number(option('seconds',0))
const shots=args.filter(x=>!x.startsWith('--'))
if(!shots.length)shots.push('bridge','flower','lotus-water','pool','open','dew','rim','bud','ivory',
  'cup','pod','lily','lilyclose','stack','side','canes')
assert(shots.every(s=>locations[s]))
assert(/^[a-zA-Z0-9_-]*$/.test(stage))
const mode=option('weather','day')
const runtime=touch?{width:390,height:844,touch:true}:{width:1280,height:800}
if(stage){
  const modules=new Map(['lotus.js','lotus-spacing.js'].map(file=>[file,readFileSync(source+'/'+file,'utf8')]))
  runtime.plugins=[{
    name:'lotus-study',enforce:'pre',
    load(id){
      const name=id.match(/[/\\]src[/\\](lotus(?:-spacing)?\.js)(?:\?.*)?$/)?.[1]
      if(name)return modules.get(name)
    }
  }]
}
await session('lotus15'+label,async(page,files)=>{
  await page.emulateMedia({reducedMotion:motion?'no-preference':'reduce'})
  await page.evaluate(({ratio,mode})=>{
    const {renderer,sky}=garden
    renderer.setPixelRatio(ratio)
    renderer.setPixelRatio=()=>{}
    sky.mode.rain=mode.includes('rain')
    sky.mode.night=mode.includes('night')
    sky.mode.sun=['dawn','dusk'].includes(mode)?mode:'day'
  },{ratio,mode})
  await page.waitForFunction(()=>{
    const {mode,uniforms:u,source}=garden.sky
    return source===(mode.night?'moon':mode.sun)&&u.clearSun.value===1&&
      u.rain.value===Number(mode.rain)&&u.night.value===Number(mode.night)&&
      u.morning.value===Number(mode.sun==='dawn')&&u.evening.value===Number(mode.sun==='dusk')
  })
  const samples=[]
  for(const shot of shots){
    const value=await page.evaluate(async({spot,seconds})=>{
      const {walker,orientation,camera,scene,three:T}=garden
      const [x,z,yaw,pitch]=orientation(spot)
      if(!walker.place(x,z,yaw,pitch))return null
      camera.fov=spot[5]||Math.min(82,60+Math.max(0,1-camera.aspect)*40)
      camera.updateProjectionMatrix()
      const frame=()=>new Promise(requestAnimationFrame)
      for(let n=0;n<5;n++)await frame()
      const v=await new Promise(resolve=>requestAnimationFrame(()=>resolve(inspectGarden.sample())))
      v.eye=camera.position.y-walker.pos.y
      v.fov=camera.fov
      v.batches={}
      v.triangles=0
      v.direct=0
      v.instances=0
      v.calls=0
      const mvp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      const frustum=new T.Frustum().setFromProjectionMatrix(mvp)
      for(const m of scene.children){
        if(!m.visible||!m.name.startsWith('lotus-'))continue
        const n=m.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3
        const entry=v.batches[m.name.slice(6)]??=[0,0]
        entry[0]+=m.count
        entry[1]+=n
        v.triangles+=n
        if(!m.frustumCulled||frustum.intersectsObject(m)){
          v.direct+=n
          v.instances+=m.count
          v.calls++
        }
      }
      if(seconds>0){
        const ms=[],start=await frame()
        let dt=0,last=start
        do{
          const t=await frame()
          dt=(t-start)/1000
          if(dt>.4)ms.push(t-last)
          walker.yaw=yaw+.6*Math.sin(dt*2*Math.PI/seconds)
          walker.pitch=pitch+.105*Math.sin(dt*4*Math.PI/seconds)
          walker.sync()
          last=t
        }while(dt<seconds)
        walker.yaw=yaw
        walker.pitch=pitch
        walker.sync()
        await frame()
        ms.sort((a,b)=>a-b)
        v.pan={count:ms.length,fps:ms.length*1000/ms.reduce((a,b)=>a+b,0),
          p95:ms[Math.floor(ms.length*.95)],p99:ms[Math.floor(ms.length*.99)],long:ms.filter(t=>t>100).length}
      }
      return v
    },{spot:locations[shot],seconds})
    assert(value,'Invalid lookout '+shot)
    assert(Math.abs(value.eye-1.65)<1e-6)
    samples.push({shot,...value})
    console.log(shot,value.triangles,value.direct,value.calls,value.pan?.fps.toFixed(1)??'')
    await page.screenshot({path:files+'/'+shot+'.jpg',quality:95})
  }
  const shader=await page.evaluate(()=>{
    const {renderer,scene}=garden,gl=renderer.getContext()
    const counts={}
    for(const mesh of scene.children){
      if(!mesh.name.startsWith('lotus-'))continue
      const program=renderer.properties.get(mesh.material).currentProgram?.program
      if(!program)continue
      let n=0
      for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
        const u=gl.getActiveUniform(program,i)
        if([gl.SAMPLER_2D,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_3D,
            gl.SAMPLER_CUBE_SHADOW,gl.SAMPLER_CUBE,gl.SAMPLER_2D_ARRAY_SHADOW,
            gl.INT_SAMPLER_2D,gl.UNSIGNED_INT_SAMPLER_2D].includes(u.type))n+=u.size
      }
      counts[mesh.name]=n
    }
    return {counts,limit:gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),error:gl.getError()}
  })
  console.log('samplers',Object.keys(shader.counts).length,Math.max(...Object.values(shader.counts)),shader.limit)
  assert.equal(shader.error,0)
  return {samples,shader,mode,ratio,source,motion}
},runtime)
