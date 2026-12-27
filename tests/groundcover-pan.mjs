// Run sequentially with the same pinned garden, changing one module at a time.
// node tests/groundcover-pan.mjs ground20-old --versions=baseline20 --candidate=saved --masks
// node tests/groundcover-pan.mjs ground20-new --versions=baseline20 --candidate=groundcover --masks
// node tests/groundcover-pan.mjs ground20-fans --versions=baseline20 --candidate=cypress
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {studyInputs,option} from './pinned.mjs'
import {session} from './stability.mjs'
import {stands} from './stands20.mjs'

const label=process.argv[2]
assert(/^ground20[-_][a-z0-9_-]+$/i.test(label))
const candidate=option('candidate')||'groundcover'
const pinned=studyInputs('day',true)
assert(pinned.versions.length,'Use --versions=baseline20 or an equivalent saved scene')
assert(['saved','groundcover','cypress','both'].includes(candidate))
const source={},sha256={}
for(const key of ['groundcover','cypress']){
  const saved=pinned.versions.map(v=>'screens/loops/'+v+'/src/'+key+'.js').find(existsSync)
  assert(saved,'Missing saved '+key)
  source[key]=readFileSync(candidate==='both'||candidate===key?'src/'+key+'.js':saved,'utf8')
  sha256[key]=createHash('sha256').update(source[key]).digest('hex')
}
const plugins=[{name:'groundcover-fork',enforce:'pre',load(id){
  const key=id.replaceAll('\\','/').match(/\/src\/(groundcover|cypress)\.js$/)?.[1]
  if(key)return source[key]
}},...pinned.plugins]
const configure=async page=>{
  await pinned.configure(page)
  await page.route('**/light/*',route=>{
    const name=new URL(route.request().url()).pathname.split('/').pop()
    const path=pinned.versions.map(v=>'screens/loops/'+v+'/public/light/'+name).find(existsSync)
    if(path)return route.fulfill({path,contentType:name.endsWith('.webp')?'image/webp':'application/octet-stream'})
    return route.fallback()
  })
}
const shots=[
  ['bridge','亭桥全景',[-24.7,4,-10,-3,.055],1],
  ['near','北墙近景',[3.07,-36.18,3.86,-38.92,-.29],2.25],
  ['fern','香樟根际',[-11,-34,-12,-36,-.485],1.63],
  ['edge','池畔石隙',[-31,-1.86,-31.09,-3.55,-.42],1.82],
  ['lane','西廊南望',[-34,7,-31,14,-.166],1.4],
  ['north','北岸逆光',[-15,-31,-12,-36,-.18],1.68],
  ['east','东墙林缘',[38,6,42.1,6.6,-.21],1.45],
  ['band','北墙杜鹃',[7,-31,3.8,-38.9,-.134],1],
  ['reach','岸边地被',[7,-22,3.8,-38.9,-.071],4.52],
  ['west','香洲后林',[-17,4,-31,14,-.044],4.15],
  ['shore','隔水看岸',[-17,-2,-31.09,-3.55,-.094],3.67],
  ['pine','岛上松下',[7,-14,4,-13.4,-.317],1.76],
  ['gallery','西廊借景',[-34,7,-34,-23,-.01],1],
  ['twig','香洲翼角柏梢',[-17,4,-36.54,18.61,.373],6],
  ['bank','池岸杜鹃',[-17,-2,-31.09,-3.55,-.094],6],
  ['bed','树下杜鹃',[7,-22,1.82,-38.9,-.118],6],
  ...stands.trees.filter(([id])=>['curtain','wetland','slope','glare'].includes(id))
]
const only=option('only')?.split(',')
const chosen=only?only.map(name=>shots.find(s=>s[0]===name)):
  candidate==='cypress'?shots.slice(-4):shots
assert(chosen.every(Boolean),'Unrecognised shot')
const touch=process.argv.includes('--touch')
const width=Number(option('width')||(touch?390:1360)),height=touch?844:Math.round(width*5/8)
const timings=Number(option('frames')||0)
const profiles=process.argv.includes('--masks')||process.argv.includes('--mask-only')

// Lock the projection and vary only the distance along the viewing ray.
// Reuse the planted mesh, RGBA atlas and complete application shader chain.
// The offscreen target has a transparent background. Summed alpha includes
// partially covered MSAA pixels, with no contribution from hidden layers.
async function silhouettes(){
  const {three:T,renderer,scene,walker}=garden
  const {breezeUniforms}=await import('/src/wind.js')
  walker.lens.setMagnification(1)
  for(let k=0;k<3;k++)await new Promise(requestAnimationFrame)
  const before={target:renderer.getRenderTarget(),color:renderer.getClearColor(new T.Color()),
    alpha:renderer.getClearAlpha(),auto:renderer.autoClear,shadow:renderer.shadowMap.needsUpdate,
    wind:breezeUniforms.windStrength.value}
  const studio=new T.Scene()
  const lamp=new T.DirectionalLight(0xffedcb,1.69)
  lamp.position.set(3.8,5.5,1.7)
  studio.add(lamp,new T.HemisphereLight(0xeaf1f9,0xb4a692,1.63))
  const camera=new T.OrthographicCamera(-1,1,1,-1,.04,36)
  const lookup=key=>scene.children.find(g=>g.name==='林下 · '+key)
  const copies=[]
  const make=src=>{
    const mesh=new T.InstancedMesh(src.geometry,src.material,1)
    mesh.frustumCulled=false
    mesh.setMatrixAt(0,new T.Matrix4())
    mesh.setColorAt(0,new T.Color(1,1,1))
    copies.push(mesh)
    return mesh
  }
  const stages={}
  const target=new T.WebGLRenderTarget(96,96,{samples:4})
  try{
    renderer.shadowMap.needsUpdate=false
    renderer.autoClear=true
    renderer.setClearColor(0,0)
    breezeUniforms.windStrength.value=0
    for(const kind of ['azalea','fern'])for(let j=0;j<2;j++){
      const fern=kind==='fern',label=fern?'frond':'far'
      const near=make(lookup(kind+j)),far=make(lookup(label+j)||lookup(label))
      const blend=Boolean(far.geometry.attributes.shootJoint)
      studio.add(near,far)
      const bySize={}
      for(const size of [96,48]){
        target.setSize(size,size)
        const pixels=new Uint8Array(size*size*4)
        const n=fern?25:33,start=fern?5:7.5
        const frames=size===96?Array.from({length:n+1},(_,k)=>k):[0,n]
        const rows=frames.map(i=>({metres:+(start+i*.1).toFixed(1),alpha:0,green:0,change:0}))
        const angles=8
        let worst=0
        for(let k=0;k<angles;k++){
          const angle=Math.PI*2*k/angles
          let last=null,area=0
          for(const row of rows){
            const d=row.metres
            const close=d*d<(fern?52:110)
            near.visible=blend||close
            far.visible=blend||!close
            camera.position.set(d*Math.cos(angle),.48+d*.14,d*Math.sin(angle))
            camera.lookAt(0,.48,0)
            // readRenderTargetPixels restores the resolved framebuffer. Rebind
            // the multisample draw buffer before every subsequent measurement.
            renderer.setRenderTarget(target)
            renderer.render(studio,camera)
            renderer.readRenderTargetPixels(target,0,0,size,size,pixels)
            renderer.setRenderTarget(null)
            let count=0,delta=0,green=0
            for(let i=3;i<pixels.length;i+=4){
              count+=pixels[i]
              green+=pixels[i-2]
              if(last)delta+=Math.abs(last[i]-pixels[i])
            }
            if(count===0||count>size*size*255*.75)throw Error('Unexpected coverage '+kind+' '+count)
            const change=last?delta/Math.max(area,count):0
            worst=Math.max(worst,change)
            row.alpha+=count/(255*angles)
            row.green+=255*green/(count*angles)
            row.change+=change/angles
            last=pixels.slice()
            area=count
          }
        }
        if(!worst)throw Error("Stale resolved mask for "+kind)
        const low=rows[0],high=rows.at(-1)
        bySize[size]={ratio:high.alpha/low.alpha,brightness:high.green/low.green,
          maxAvg:Math.max(...rows.map(r=>r.change)),worst,rows}
      }
      stages[kind+j]=bySize
      studio.remove(near,far)
    }
  }finally{
    renderer.setRenderTarget(before.target)
    renderer.autoClear=before.auto
    renderer.setClearColor(before.color,before.alpha)
    renderer.shadowMap.needsUpdate=before.shadow
    breezeUniforms.windStrength.value=before.wind
    target.dispose()
    for(const mesh of copies)mesh.dispose()
  }
  return stages
}

// Look aside while using the inspection lens, then release it without
// walking or rotating. Both wide frames should submit exactly the same
// plants, including peripheral vegetation omitted by the narrow frustum.
async function release(view){
  const {scene,walker,camera,orientation}=garden
  const step=async()=>{
    for(let k=0;k<5;k++)await new Promise(requestAnimationFrame)
  }
  const list=()=>{
    const ids=new Set()
    for(const mesh of scene.children){
      if(!mesh.isInstancedMesh||!mesh.visible||!mesh.name.startsWith('林下 · '))continue
      const data=mesh.instanceMatrix.array
      for(let k=0;k<mesh.count;k++){
        const i=k*16
        ids.add(mesh.name+' '+data[i+12]+' '+data[i+14])
      }
    }
    return ids
  }
  if(!walker.place(...orientation(view)))throw Error('The lens test could not reach the gallery')
  walker.lens.setMagnification(1)
  const original=walker.yaw
  walker.yaw=original+.29
  walker.sync()
  await step()
  walker.yaw=original
  walker.sync()
  await step()
  const wide=list()
  walker.lens.setMagnification(4)
  walker.yaw=original+.29
  walker.sync()
  await step()
  walker.yaw=original
  walker.sync()
  await step()
  const narrow=list(),zoom=camera.zoom
  walker.lens.setMagnification(1)
  await step()
  const restored=list()
  return {wide:wide.size,narrow:narrow.size,restored:restored.size,zoom,released:camera.zoom,
    missing:[...wide].filter(k=>!restored.has(k)).length,unexpected:[...restored].filter(k=>!wide.has(k)).length}
}

await session(label,async(page,files)=>{
  const results=[]
  for(const [key,body] of Object.entries(source))writeFileSync(files+'/'+key+'.js',body)
  const planting=await page.evaluate(touch=>{
    const {scene,renderer}=garden
    renderer.setPixelRatio(touch?1:1.25)
    renderer.setPixelRatio=()=>{}
    return scene.userData.planting
  },touch)
  await page.mouse.move(width/2,height/2)
  const masks=profiles?await page.evaluate(silhouettes):null
  if(masks)for(const [name,row] of Object.entries(masks)){
    const {ratio,brightness,maxAvg,worst}=row[96]
    console.log(name,'area / light / step / worst / small footprint',
      ...[ratio,brightness,maxAvg,worst,row[48].ratio].map(f=>f.toFixed(3)))
    if(['groundcover','both'].includes(candidate)){
      assert(maxAvg<.22&&worst<.29,name+' changes abruptly')
      assert(Math.abs(1-ratio)<.15&&Math.abs(1-row[48].ratio)<.18,name+' silhouette changed')
      assert(Math.abs(1-brightness)<.17,name+' brightness changed')
    }
  }
  const masked=process.argv.includes('--no-ground')
  if(masked)await page.evaluate(()=>{
    const {scene}=garden,prior=scene.onBeforeRender
    scene.onBeforeRender=function(...args){
      prior.apply(this,args)
      for(const mesh of scene.children){
        if(mesh.isInstancedMesh&&mesh.name.startsWith('林下 · '))mesh.visible=false
      }
    }
  })
  if(!process.argv.includes('--mask-only'))for(const [key,title,view,zoom] of chosen){
    const metrics=await page.evaluate(async({view,zoom,timings})=>{
      const {camera,walker,orientation,sky,renderer,scene}=garden
      const wait=()=>new Promise(requestAnimationFrame)
      if(!walker.place(...orientation(view)))return null
      walker.lens.setMagnification(zoom)
      // In the pinned baseline, a new focal length alone does not
      // repopulate the visibility cache. Frame each shot afresh.
      const goal=walker.yaw
      walker.yaw=goal+.23
      walker.sync()
      await wait()
      walker.yaw=goal
      walker.sync()
      for(let k=0;k<9;k++)await wait()
      const budget={}
      let total=0
      for(const obj of scene.children){
        if(!obj.isInstancedMesh||!obj.visible||!obj.name.startsWith('林下 · '))continue
        const tag=obj.name.split(' · ')[1]
        const count=obj.count,triangles=count*obj.geometry.index.count/3
        budget[tag]={count,triangles}
        total+=triangles
      }
      const result={eye:camera.position.y-walker.pos.y,mag:camera.zoom,time:sky.uniforms.time.value,
        ...inspectGarden.sample(),triangles:renderer.info.render.triangles,total,budget}
      if(timings){
        const frames=[]
        let t=await wait()
        for(let i=0;i<timings;i++){const now=await wait();frames.push(now-t);t=now}
        frames.sort((a,b)=>a-b)
        result.fps=1000*frames.length/frames.reduce((s,a)=>s+a,0)
        result.p95=frames[Math.floor(frames.length*.95)]
      }
      return result
    },{view,zoom,timings})
    assert(metrics,key+' is blocked')
    assert(Math.abs(metrics.eye-1.65)<1e-6&&Math.abs(zoom-metrics.mag)<.005)
    assert(Math.abs(metrics.time-12.468)<.001,'Water and wind were not pinned')
    console.log(key,metrics.total,metrics.draws,metrics.triangles,metrics.fps?.toFixed(2)||'')
    await page.screenshot({path:files+'/'+key+'.jpg',quality:97})
    results.push({key,title,view,zoom,...metrics})
  }
  let cache=null
  if(profiles&&!process.argv.includes('--mask-only')){
    cache=await page.evaluate(release,shots.find(s=>s[0]==='gallery')[2])
    await page.screenshot({path:files+'/released.jpg',quality:97})
    assert.equal(cache.zoom,4)
    assert.equal(cache.released,1)
    if(['groundcover','both'].includes(candidate))assert.equal(cache.missing+cache.unexpected,0)
    console.log('Lens',cache)
  }
  return {versions:pinned.versions,candidate,sha256,planting,results,masks,cache,masked}
},{width,height,touch,plugins,configure})
