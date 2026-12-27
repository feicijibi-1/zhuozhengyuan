import {session} from './stability.mjs'
import {readFileSync} from 'node:fs'
import {lookout} from '../src/lookouts.js'
import assert from 'node:assert/strict'

const shots={
  shrub:[lookout('leaf-shrub'),2.25],
  shrubside:[[3,-38.48,4,-42,-.79],1.85],
  cypress:[[-34,17,-37,18,.866],2.2],
  near:[[-25,-.57,-25,-4,.666],3.8],
  curtain:[[-25,0,-25,-4,.365],2.1],
  willow:[[-3,-2,.04,-4.36,.58],2.25],
  back:[[-17,-2,-29,-4,.32],2.76],
  grove:[[-15,-31,-12,-36,.55],2.3],
  tips:[[43.03,13.94,43.27,13.73,1.12],2],
  east:[[42.18,11.6,44.08,11.6,.78],2.36],
  sun:[[-9,-32,-12,-36,.82],3.58],
  camphor:[[-13,-34,-12,-36,.91],2.3],
  pine:[[-27,24,-29,27,.81],2.4],
  canes:[[42.17,11.66,44.1,10.92,.634],2.48],
  bamboo:[[42.19,11.65,44.36,9.2,.472],3.31],
  pad:[lookout('flower'),2.72],pond:[lookout('lotus-water'),3.6],
  shore:[lookout('pool'),2.6],bridge:[lookout('bridge'),1],
  tower:[lookout('wuzhu'),4]
}
const [folder='leaves',...args]=process.argv.slice(2)
const mobile=args.includes('--touch')
const opts=mobile?{width:390,height:844,touch:true}:{width:1280,height:800}
if(args.includes('--before')){
  const dir='screens/leaf19base/'
  opts.plugins=[{name:'original-vegetation',enforce:'pre',load(id){
    const path=id.replaceAll('\\','/').split('?')[0]
    if(/\/src\/(tree-assets|landscape|lotus|groundcover|cypress)\.js$/.test(path))return readFileSync(dir+path.split('/').at(-1),'utf8')
  }}]
  opts.configure=p=>p.route('**/models/garden_trees.glb',route=>route.fulfill({
    status:200,contentType:'model/gltf-binary',body:readFileSync(dir+'garden_trees.glb')
  }))
}
const nameList=args.filter(s=>!s.startsWith('--'))
await session(folder,async(page,files)=>{
  const perf=args.includes('--perf')
  await page.emulateMedia({reducedMotion:perf?'no-preference':'reduce'})
  await page.evaluate(()=>{
    const {renderer}=garden
    renderer.setPixelRatio(1.3)
    renderer.setPixelRatio=()=>{}
  })
  await page.mouse.move(opts.width/2,opts.height/2)
  const results=[]
  for(const name of nameList.length?nameList:Object.keys(shots)){
    const [view,zoom]=shots[name]
    const ok=await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),view)
    assert(ok,'Blocked '+name)
    const ticks=Math.ceil(Math.log(zoom)/.72)
    for(let i=0;i<ticks;i++)await page.mouse.wheel(0,-Math.log(zoom)/.00204/ticks)
    await page.waitForTimeout(620)
    const frame=await page.evaluate(()=>new Promise(res=>requestAnimationFrame(()=>{
      const {camera,walker,renderer}=garden
      res({...inspectGarden.sample(),eye:camera.position.y-walker.pos.y,yaw:walker.yaw,pitch:walker.pitch,zoom:camera.zoom,tri:renderer.info.render.triangles})
    })))
    assert(Math.abs(frame.eye-1.65)<1e-6)
    assert(Math.abs(frame.zoom-zoom)<.012,name+' zoom '+frame.zoom)
    if(perf){
      frame.pan=await page.evaluate(async()=>{
        const {walker,renderer}=garden
        const yaw=walker.yaw, pitch=walker.pitch
        const frames=[],tri=[]
        const tick=()=>new Promise(requestAnimationFrame)
        let t0=await tick(),t=t0
        while(t-t0<4600){
          const next=await tick()
          frames.push(next-t)
          t=next
          const s=(t-t0)*Math.PI/2300
          walker.yaw=yaw+.41*Math.sin(s)
          walker.pitch=pitch+.097*Math.sin(s*2)
          walker.sync()
          tri.push(renderer.info.render.triangles)
        }
        walker.yaw=yaw;walker.pitch=pitch;walker.sync()
        frames.sort((a,b)=>a-b)
        await tick()
        return {fps:1000*frames.length/(t-t0),p95:frames[Math.floor(.95*frames.length)],peak:frames.at(-1),
          averageTriangles:Math.round(tri.reduce((a,b)=>a+b,0)/tri.length)}
      })
      console.log(name,frame.pan.fps.toFixed(2),frame.pan.p95.toFixed(1),frame.pan.averageTriangles)
    }
    results.push({name,view,...frame})
    await page.screenshot({path:files+'/'+name+'.jpg',quality:97})
  }
  console.log('Verified',results.length,'close views',results.map(f=>f.name))
  return {results}
},opts)
