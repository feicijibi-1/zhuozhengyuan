// Deterministic first-person walk-through reel and visual regression pass.
// Every frame is rendered by the running Three.js project with its own
// shadow, reflection, exposure and weather. No interpolation of stills.
import {session} from '../tests/stability.mjs'
import {shots,pose} from './film-shots.mjs'
import {option} from '../tests/pinned.mjs'
import {writeFileSync,mkdirSync,existsSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const id=process.argv[2]
assert(/^[a-zA-Z0-9_-]+$/.test(id))
const only=option('only')?.split(',')
const items=shots.filter(s=>!only||only.includes(s[0]))
const render=process.argv.includes('--render'),resume=process.argv.includes('--resume')
const fps=Number(option('fps')||30),width=Number(option('width')||(render?2560:1280))
const height=width*9/16,ratio=Number(option('ratio')||1)
const probes=Number(option('probes')||4)
assert(items.length&&Number.isInteger(height)&&width>=640&&width*ratio<=4096)
assert([24,25,30,50,60].includes(fps)&&Number.isInteger(probes)&&probes>1)
const folder='screens/'+id
const fit=n=>String(n).padStart(5,'0')
const plan={width,height,fps,items:[],render,ratio}
let frames=0
for(const shot of items){
  const count=render?fps*shot[3]:probes
  plan.items.push({shot,offset:frames,count,points:Array.from({length:count},(_,i)=>pose(shot,i/(count-1)))})
  frames+=count
}
plan.frames=frames
const configure=async page=>{
  // Only this development session advances the frame clock manually.
  await page.route('**/src/main.js',async route=>{
    const response=await route.fetch()
    const js=await response.text()
    const frozen=js.replace(/requestAnimationFrame\(frame\)/g,'window.movieHold ? window.nextShot=frame : requestAnimationFrame(frame)')
      .replace('adjustResolution(now, dt);','').replace('adjustResolution(now,dt);','')
    assert.notEqual(js,frozen)
    await route.fulfill({response,body:frozen})
  })
}
await session(id,async(page,dir)=>{
  mkdirSync(dir+'/frames',{recursive:true})
  const manifest=dir+'/timeline.json'
  if(resume&&existsSync(manifest))assert.deepEqual(JSON.parse(readFileSync(manifest)),plan)
  writeFileSync(manifest,JSON.stringify(plan))
  const scenes=[],clock=Date.now()
  await page.exposeFunction('saveGardenFrame',(number,source)=>{
    assert(Number.isInteger(number)&&number>0&&number<=frames)
    const data=Buffer.from(source.slice(source.indexOf(',')+1),'base64')
    assert(data.length>5000&&data[0]===255&&data[1]===216)
    writeFileSync(dir+'/frames/'+fit(number)+'.jpg',data)
  })
  await page.evaluate(async({width,height,ratio})=>{
    window.movieHold=true
    while(!window.nextShot)await new Promise(requestAnimationFrame)
    const {renderer,camera,walker}=garden
    walker.enabled=false
    renderer.setPixelRatio(ratio)
    renderer.setSize(width,height,false)
    renderer.setPixelRatio=()=>{}
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    window.movieTime=18000
    window.picture=document.createElement('canvas')
    picture.width=width
    picture.height=height
    const ctx=picture.getContext('2d',{alpha:false})
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality='high'
  },{width,height,ratio})
  for(const [k,clip] of plan.items.entries()){
    const [key,name,profile]=clip.shot
    const path=dir+'/'+key+'.json'
    if(resume&&existsSync(path)&&clip.points.every((_,i)=>existsSync(dir+'/frames/'+fit(clip.offset+i+1)+'.jpg'))){
      scenes.push(JSON.parse(readFileSync(path)))
      continue
    }
    const data=await page.evaluate(async({profile,clip,fps,render,k})=>{
      const {sky,world,glass,orientation,walker,floorAt,renderer,camera}=garden
      const mode=sky.mode,q=picture.getContext('2d'),logs=[]
      const setPose=(point,first)=>{
        const [x,z,yaw,pitch]=orientation(point)
        if(first){
          if(!walker.place(x,z,yaw,pitch))throw Error('Blocked '+clip.shot[0])
        }else{
          const p=walker.pos
          world.move(p,x-p.x,z-p.z)
          if(Math.hypot(p.x-x,p.z-z)>.0001)throw Error('Walk stopped '+[x,z,p.x,p.z])
          p.y=floorAt(x,z)
          walker.pitch=pitch
          walker.yaw=yaw
        }
        walker.sync()
        walker.lens.setMagnification(point[5])
      }
      setPose(clip.points[0],true)
      mode.sun=profile==='dusk'||profile==='dawn'?profile:'day'
      mode.rain=profile==='rain'||profile==='storm'
      mode.night=profile==='storm'||profile==='night'
      const finalSun=mode.night?'moon':mode.sun
      // Wait for real sky and glass textures to decode. Settle temporal
      // exposure and clear cached rain films between different shots.
      await sky.prime()
      let target=19420+17100*k
      for(let i=0;i<300;i++){
        const ready=glass.ready(mode)
        sky.update(target/1000,.1,ready)
        if(ready)glass.update(mode,.1)
        if(i>20&&sky.source===finalSun&&glass.current===profile&&glass.resident===1)break
        if(i===299)throw Error('Sky did not settle '+profile)
        await new Promise(r=>setTimeout(r,22))
      }
      target-=1000
      for(let i=0;i<10;i++)nextShot(target+=100)
      for(let i=0;i<clip.count;i++){
        setPose(clip.points[i],i===0)
        nextShot(target+(i+1)*1000/fps)
        const st=inspectGarden.sample()
        if(Math.abs(camera.position.y-floorAt(walker.pos.x,walker.pos.z)-1.65)>1e-5)throw Error('Eye offset')
        const n=clip.offset+i+1
        const source=renderer.domElement
        if(source.width!==picture.width)q.drawImage(source,0,0,picture.width,picture.height)
        const data=(source.width===picture.width?source:picture).toDataURL('image/jpeg',render?.976:.94)
        await saveGardenFrame(n,data)
        logs.push([n,st.mean,st.sigma,st.black,st.white,st.draws,renderer.info.render.triangles,st.position[1]])
      }
      return {logs,time:target*.001,weather:profile,exposure:logs[0][1]}
    },{clip,profile,fps,render,k})
    writeFileSync(path,JSON.stringify(data))
    scenes.push(data)
    console.log(key,profile,clip.count,'frames',Math.round((Date.now()-clock)/1000),'s')
  }
  return {frames,scenes,render}
},{configure,width,height,params:{light:items[0][2]}})
