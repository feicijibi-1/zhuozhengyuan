import {keys as pages} from '../tools/book-scenes.mjs'
import {session} from './stability.mjs'
import {option,studyInputs} from './pinned.mjs'
import {stands} from './stands20.mjs'
import {existsSync,writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const args=process.argv.slice(2)
const label=args[0]||'study20'
const light=option('light')||'day'
const all=option('set')==='book'?pages:option('only')?.split(',')
function advisoryViews(run){
  assert(/^[A-Za-z0-9_-]+$/.test(run))
  const {warnings}=JSON.parse(readFileSync('screens/'+run+'/report.json'))
  return warnings.map(({at:[x,z],object:{origin:[u,,v],name},kind},i)=>{
    const herb=kind==='herbs'
    return [kind+i,name,[x,z,herb?x: u,herb?z-1:v,herb?-.98:.99],1]
  })
}
const items=option('advisories')?advisoryViews(option('advisories')):
  all?all.map(key=>Object.values(stands).flat().find(v=>v[0]===key)):stands[option('set')]||Object.values(stands).flat()
assert(items.length&&items.every(Boolean))
const dry=args.includes('--scout')
const touch=args.includes('--touch')
const width=Number(option('width')||(touch?390:1536)),height=Number(option('height')||(touch?844:Math.round(width*9/16)))
const seconds=Number(option('seconds')||0)
const pinned=studyInputs(light,!seconds)
const configure=async page=>{
  await pinned.configure(page)
  if(!pinned.versions.length||pinned.field)return
  // Also fix light volumes and glass, if the working scene has been rebaked.
  await page.route('**/light/*',route=>{
    const file=new URL(route.request().url()).pathname.split('/').at(-1)
    for(const key of pinned.versions){
      const path='screens/loops/'+key+'/public/light/'+file
      if(existsSync(path))return route.fulfill({path,contentType:file.endsWith('.webp')?'image/webp':'application/octet-stream'})
    }
    return route.fallback()
  })
}
await session(label,async(page,files)=>{
  const report=[],blocked=[]
  const fixedDpr=Number(option('dpr')||(touch?1:1.3))
  await page.evaluate(r=>{
    const painter=garden.renderer
    painter.setPixelRatio(r)
    painter.setPixelRatio=()=>{}
  },fixedDpr)
  for(const [id,name,view,zoom] of items){
    const current=await page.evaluate(async({view,zoom,seconds,dry})=>{
      const {walker,orientation,sky,camera,world,renderer,scene,three:T}=garden
      if(!walker.place(...orientation(view))){
        for(let k=1;k<=25;k++){
          for(let j=0;j<16;j++){
            const p=[...view],angle=2*Math.PI*j/16
            p[0]+=Math.cos(angle)*.105*k;p[1]+=Math.sin(angle)*.105*k
            if(world.can(...p.slice(0,2)))return {blocked:true,nearest:p.slice(0,2)}
          }
        }
        return {blocked:true}
      }
      const wait=()=>new Promise(requestAnimationFrame)
      if(walker.lens.setMagnification)walker.lens.setMagnification(zoom)
      else{
        // The earlier build only provides centric zoom via a wheel.
        const n=Math.ceil(Math.log(zoom)/.72)
        for(let i=0;i<n;i++)walker.canvas.dispatchEvent(new WheelEvent('wheel',{
          clientX:innerWidth/2,clientY:innerHeight/2,deltaY:-Math.log(zoom)/.00204/n,cancelable:true}))
      }
      for(let i=0;i<55;i++){
        await wait()
        if(i>11&&Math.abs(camera.zoom-zoom)<.0001)break
      }
      const yaw=walker.yaw,pitch=walker.pitch
      const frame=await new Promise(resolve=>requestAnimationFrame(()=>resolve({
        ...inspectGarden.sample(),tri:renderer.info.render.triangles
      })))
      const cameraData={eye:camera.position.y-walker.pos.y,zoom:camera.zoom,yaw,pitch,time:sky.uniforms.time.value}
      const groups={},levels=[0,0,0],trees=[]
      const m=new T.Matrix4(),v=new T.Vector3()
      for(const o of scene.children){
        if(!o.visible||!o.isMesh||!o.count)continue
        const match=o.name.match(/(\d)_Leaves$/)
        if(!match)continue
        const l=Number(match[1]),tris=o.geometry.index.count/3
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,m)
          v.setFromMatrixPosition(m)
          const dx=+v.x.toFixed(2),dz=+v.z.toFixed(2)
          const d=Math.hypot(v.x-camera.position.x,v.z-camera.position.z)
          trees.push([dx,dz,+d.toFixed(2),l])
        }
        levels[l]+=o.count
        groups[o.name.slice(5)]=[o.count,tris*o.count]
      }
      let stats
      if(seconds){
        const values=[],geometry=[],calls=[]
        let prev=await wait(),t=prev
        const t0=t
        do{
          t=await wait()
          const a=2*Math.PI*(t-t0)/1000/seconds
          values.push(t-prev)
          geometry.push(renderer.info.render.triangles)
          calls.push(renderer.info.render.calls)
          prev=t
          walker.yaw=yaw+(.88/Math.sqrt(zoom))*Math.sin(a)
          walker.pitch=pitch+.123*Math.sin(2*a)
          walker.sync()
        }while(t-t0<seconds*1000)
        walker.yaw=yaw;walker.pitch=pitch;walker.sync()
        await wait()
        values.sort((a,b)=>a-b)
        const mean=a=>Math.round(a.reduce((x,y)=>x+y,0)/a.length)
        stats={n:values.length,fps:1000*values.length/(t-t0),p95:values[Math.floor(.95*values.length)],
          p99:values[Math.floor(.99*values.length)],worst:values.at(-1),long:values.filter(f=>f>=75).length,
          tris:mean(geometry),calls:mean(calls)}
      }
      return {frame,camera:cameraData,levels,trees,groups,stats}
    },{view,zoom,seconds,dry})
    if(current.blocked){
      blocked.push({id,view,nearest:current.nearest})
      console.log('Blocked',id,current.nearest)
      continue
    }
    const camera=current.camera
    assert(Math.abs(camera.eye-1.65)<1e-6)
    assert(Math.abs(camera.zoom-zoom)<.004,id+' zoom '+camera.zoom+' vs '+zoom)
    if(!seconds)assert(Math.abs(camera.time-12.468)<1e-5)
    report.push({id,name,view,zoom,...current})
    if(!args.includes('--no-images'))await page.screenshot({path:files+'/'+id+'.jpg',quality:96})
    if(current.stats){
      const {n,fps,p95,worst,tris}=current.stats
      console.log(id,n,fps.toFixed(2),p95.toFixed(1),worst.toFixed(1),tris)
      writeFileSync(files+'/ongoing.json',JSON.stringify(report))
    }
  }
  console.log('Captured',report.length,'of',items.length,'at',light,'with',blocked.length,'blocked')
  assert(dry||!blocked.length)
  return {report,blocked,light,versions:pinned.versions,dpr:fixedDpr}
},{width,height,touch,plugins:pinned.plugins,params:{light},configure})
