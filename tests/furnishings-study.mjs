// node tests/furnishings-study.mjs tea16-name [--asset=tea16-study] [--all] [--quick]
// A staged Blender export can replace the model and its materials in
// this non-watching server alone. The project and other previews stay live.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {start} from '../src/plan.js'
import {lookout} from '../src/lookouts.js'

const argv=process.argv.slice(2),name=argv[0]
const study=argv.find(s=>s.startsWith('--asset='))?.slice(8)
const selected=argv.find(s=>s.startsWith('--pick='))?.slice(7).split(',')
const quick=argv.includes('--quick'),full=argv.includes('--all')
const mobile=argv.includes('--phone'),cycles=argv.includes('--cycles')
const settle=argv.includes('--settle'),forceFar=argv.includes('--force-far')
const valid=n=>assert(/^tea16[\w-]{1,46}$/.test(n))
valid(name)
if(study)valid(study)
const folder='screens/'+name
assert(!existsSync(folder),'Use a new capture directory')
mkdirSync(folder,{recursive:true})
const asset=study?'screens/'+study:undefined
const glb=asset?join(asset,'furnishings.glb'):'public/models/furnishings.glb'
const description=asset?join(asset,'accents.js'):'src/accents.js'
assert(existsSync(glb)&&existsSync(description))
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const stage={
  name:'tea-room-study',enforce:'pre',
  load(id){
    if(asset&&id.endsWith('/src/accents.js'))return readFileSync(description,'utf8')
  },
  configureServer(server){
    if(!asset)return
    server.middlewares.use((req,res,next)=>{
      if(req.url.split('?')[0]!=='/models/furnishings.glb')return next()
      res.setHeader('Content-Type','model/gltf-binary')
      res.setHeader('Cache-Control','no-store')
      res.end(readFileSync(glb))
    })
  }
}
const server=await createServer({logLevel:'error',plugins:[stage],cacheDir:'screens/tea16work/vite',
  server:{host:'127.0.0.1',port:5288,watch:null,hmr:false,open:false}})
const faults=[],report={source:glb,bytes:statSync(glb).size,faults,views:[]}
let browser
try{
  await server.listen()
  browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
  const width=mobile?390:quick?1120:1536,height=mobile?844:Math.round(width*9/16)
  const page=await browser.newPage({viewport:{width,height},hasTouch:mobile})
  page.on('console',m=>{if(['warning','error'].includes(m.type()))faults.push(m.text().slice(0,650))})
  page.on('pageerror',e=>faults.push(e.message))
  page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
  page.on('crash',()=>faults.push('Renderer crashed'))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('body.ready',{timeout:110000})
  await page.keyboard.press('v')
  report.lod=await page.evaluate(async({tea,forceFar})=>{
    const {scene,walker,orientation}=garden
    const meshes=scene.children.filter(o=>o.userData.furnishing)
    const far=meshes.map(o=>o.geometry)
    if(!walker.place(...orientation(tea)))throw Error('No tea viewpoint')
    for(let i=0;i<8;i++)await new Promise(requestAnimationFrame)
    const near=meshes.map(o=>o.geometry)
    const count=batch=>batch.reduce((sum,g)=>sum+g.index.count/3,0)
    const shared=near.every((g,i)=>Object.keys(g.attributes).every(k=>g.attributes[k]===far[i].attributes[k]))
    if(!shared)throw Error('LOD copied an attribute')
    for(const g of far){
      if(!g.index.array.every(n=>n<g.attributes.position.count))throw Error('Coarse index out of range')
    }
    if(forceFar){
      const prior=scene.onBeforeRender
      scene.onBeforeRender=function(...args){
        prior.apply(this,args)
        meshes.forEach((o,i)=>o.geometry=far[i])
      }
    }
    return {close:count(near),distance:count(far),shared,forceFar}
  },{tea:lookout('tea'),forceFar})
  console.log('Index levels',report.lod)
  report.ops=await page.evaluate(async()=>{
    const {scene,three:T,world}=garden
    const objects=scene.children.filter(o=>o.userData.furnishing)
    if(objects.length!==3)throw Error('Expected three furniture batches')
    const parts={},total=new T.Box3(),probe=new T.Vector3(),matrix=new T.Matrix4()
    let triangles=0,protectedVertices=0
    const fix=v=>v.toArray().map(x=>+x.toFixed(6))
    for(const o of objects){
      if(!o.isInstancedMesh||o.count!==4)throw Error(o.name+' instance count')
      const g=o.geometry,t=(g.index?.count??g.attributes.position.count)/3
      g.computeBoundingBox()
      const box=g.boundingBox
      total.union(box)
      for(const a of Object.values(g.attributes))if(!a.array.every(Number.isFinite))throw Error(o.name+' data')
      triangles+=t
      parts[o.name]={t,lo:fix(box.min),hi:fix(box.max),instances:o.count,vertices:g.attributes.position.count}
      const p=g.attributes.position
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,matrix)
        matrix.premultiply(o.matrixWorld)
        for(let j=0;j<p.count;j++){
          probe.fromBufferAttribute(p,j).applyMatrix4(matrix)
          if(!world.contact(probe.x,probe.z))throw Error('Obstacle footprint '+[o.name,i,j,probe.x,probe.z])
          protectedVertices++
        }
      }
    }
    const ray=new T.Raycaster(),surface=[]
    for(const [tag,x,z] of [['pot',-.28,-.338],['tray',-.21,-.194],['tea1',-.482,-.257],['tea2',-.079,-.257],
          ['bench',.064,-.177],['seat1',-1.209,.237],['seat2',1.209,.237]]){
      ray.set(new T.Vector3(x+1.55,2,z+19.55),new T.Vector3(0,-1,0))
      const hit=ray.intersectObjects(objects)[0]
      if(!hit)throw Error('Surface hole '+tag)
      const y=+(hit.point.y-.12).toFixed(6)
      surface.push({tag,y,name:hit.object.name,normal:+hit.face.normal.y.toFixed(4),uv:hit.uv?.toArray()})
      if(tag==='bench'&&Math.abs(y-.852)>.001)throw Error('Table height '+y)
      if(tag.startsWith('tea')&&(y<.925||y>.952))throw Error('Tea surface '+y)
    }
    const audit=(await import('/tests/route.mjs')).auditRoutes(garden,await import('/src/plan.js'))
    return {triangles,parts,span:fix(total.getSize(new T.Vector3())),protectedVertices,surface,audit}
  })
  console.log(report.ops.triangles,'triangles per suite',report.ops.span,report.ops.audit.ok,'route')
  assert(report.ops.audit.ok)
  const frames=[
    ['entry',start,60],
    ['tea',lookout('tea'),60],
    ['still',[1.55,20.58,1.55,19.24,-.345],42],
    ['lotus',[1.993,20.51,1.973,19.211,-.088],27],
    ['petal',[1.803,20.52,1.855,19.222,.053],13],
    ['leaves',[2.26,20.49,1.999,19.16,-.205],21],
    ['vase',[1.79,20.56,2.008,19.151,-.421],21],
    ['tray',[1.502,20.494,1.301,19.262,-.509],17],
    ['cups',[.927,20.552,1.242,19.245,-.494],12],
    ['spout',[.66,20.572,1.239,19.218,-.442],10],
    ['seat',[.79,20.81,.342,19.745,-.681],44],
    ['grain',[.723,20.867,.34,19.566,-.486],23],
    ['wing',[2.819,20.956,2.1,19.296,-.461],25],
    ['western',[-57.35,18.52,-57.35,20.24,-.306],60],
    ...(full?[
      ['hall',lookout('hall'),60],
      ['wide',[5,21.86,1.36,19.453,-.203],37],
      ['east',[8.45,20.88,8.45,19.16,-.306],60],
      ['approach',[3.77,20.46,2.694,19.578,-.639],41],
      ['back',[1.58,18.398,1.55,19.55,-.303],66],
      ['glaze',[.934,20.53,1.27,19.22,-.469],9],
      ['lip',[1.167,20.508,1.071,19.291,-.531],7],
      ['bore',[.06,20.49,1.119,19.21,-.373],7.3],
      ['bud',[2.30,20.54,2.169,19.159,-.053],11],
      ['wedge',[.90,20.62,.678,19.758,-.802],9],
      ['joint',[.715,20.64,.454,19.492,-.536],10],
      ['weave',[.308,20.531,.35,19.776,-1.01],26],
      ['rail',[.178,20.698,.29,19.86,-.861],23],
      ['apron',[2.626,21.164,2.15,19.385,-.486],18],
      ['western-seat',[-56.139,18.669,-56.141,20.071,-.627],43],
      ['western-cups',[-50.307,18.798,-50.369,20.142,-.501],15],
      ['dawn',lookout('tea'),60,'dawn'],
      ['dusk',[-57.35,18.52,-57.35,20.24,-.306],60,'dusk'],
      ['rain',lookout('tea'),60,'rain'],
      ['night',lookout('tea'),60,'night'],
      ['night-cups',[1.502,20.494,1.301,19.262,-.509],17,'night']
    ]:[])
  ]
  for(const [id,view,fov,light='day'] of frames){
    if(selected&&!selected.includes(id))continue
    const ok=await page.evaluate(({view,light})=>{
      const {sky,walker,orientation}=garden
      Object.assign(sky.mode,{night:light==='night',rain:light==='rain',sun:['dawn','dusk'].includes(light)?light:'day'})
      return walker.place(...orientation(view))
    },{view,light})
    if(!ok){faults.push(id+' cannot stand at '+view.slice(0,2));continue}
    await page.waitForFunction(light=>{
      const {sky,glass}=garden
      const u=sky.uniforms
      return glass.current===light&&glass.resident===1&&u.clearSun.value===1&&
        u.night.value===Number(light==='night')&&u.rain.value===Number(light==='rain')&&
        u.morning.value===Number(light==='dawn')&&u.evening.value===Number(light==='dusk')
    },light,{timeout:35000})
    const frame=await page.evaluate(async({fov,mobile,settle})=>{
      const {scene,camera,renderer,walker}=garden
      if(!mobile){camera.fov=fov;camera.updateProjectionMatrix()}
      let remaining=settle?22:4
      for(let i=0;i<76&&remaining>0;i++){
        await new Promise(requestAnimationFrame)
        remaining--
        if(!mobile&&camera.fov!==fov){
          camera.fov=fov
          camera.updateProjectionMatrix()
          remaining=Math.max(remaining,5)
        }
      }
      const gl=renderer.getContext()
      const eye=+((camera.position.y-walker.pos.y).toFixed(6))
      return {eye,gl:gl.getError(),fov:camera.fov,draws:renderer.info.render.calls,
        furniture:scene.children.filter(o=>o.userData.furnishing).reduce((n,o)=>n+o.geometry.index.count/3,0),
        trianglePasses:renderer.info.render.triangles,scale:renderer.getPixelRatio()}
    },{fov,mobile,settle})
    assert.equal(frame.eye,1.65)
    if(!mobile)assert.equal(frame.fov,fov)
    assert.equal(frame.gl,0)
    await page.screenshot({path:folder+'/'+id+'.jpg',quality:94})
    if(argv.includes('--timings')){
      frame.passes=await page.evaluate(async()=>{
        const {sky,renderer}=garden,history=[]
        const info=sky.water.userData
        let water=info.reflections,stone=info.pavementReflections
        for(let i=0;i<36;i++){
          await new Promise(requestAnimationFrame)
          const {calls,triangles}=renderer.info.render
          history.push({pond:info.reflections-water,pavement:info.pavementReflections-stone,calls,triangles})
          water=info.reflections
          stone=info.pavementReflections
        }
        return history
      })
    }
    report.views.push({id,view,light,...frame})
    console.log(id)
  }
  if(cycles&&!forceFar)report.revisits=await page.evaluate(async({entry,tea,western,lod})=>{
    const {scene,camera,renderer,walker,orientation}=garden
    const gl=renderer.getContext(),records=[]
    camera.fov=60
    camera.updateProjectionMatrix()
    for(let i=0;i<4;i++)for(const [name,view] of [['entry',entry],['tea',tea],['western',western]]){
      if(!walker.place(...orientation(view)))throw Error('Return blocked: '+name)
      for(let j=0;j<5;j++)await new Promise(requestAnimationFrame)
      const group=scene.children.filter(o=>o.userData.furnishing)
      const triangles=group.reduce((sum,o)=>sum+o.geometry.index.count/3,0)
      const ids=group.map(o=>o.geometry.id).join('-')
      if(triangles!==(name==='entry'?lod.distance:lod.close))throw Error('LOD failed at '+name)
      if(group.some(o=>o.count!==4))throw Error('Lost a placement')
      if(gl.getError())throw Error('WebGL fault revisiting '+name)
      records.push({name,ids,triangles,textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries})
    }
    if(new Set(records.map(r=>r.ids)).size>(lod.close===lod.distance?1:2))throw Error('Geometry churn')
    return records
  },{entry:start,tea:lookout('tea'),western:[-57.35,18.52,-57.35,20.24,-.306],lod:report.lod})
  report.shaders=await page.evaluate(()=>{
    const {scene,renderer}=garden,gl=renderer.getContext()
    const units=gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)
    const targets=scene.children.filter(o=>o.userData.furnishing)
    const programs=targets.map(o=>{
      const m=o.material,s=renderer.properties.get(m)
      const program=s.currentProgram?.program
      if(!program||!s.uniforms?.uLampField||!s.uniforms?.furnishFinish)throw Error(m.name+' missing lamp or furnishing data')
      const samplers=[]
      const types=['SAMPLER_2D','SAMPLER_3D','SAMPLER_CUBE','SAMPLER_2D_ARRAY','SAMPLER_2D_SHADOW',
        'SAMPLER_CUBE_SHADOW','SAMPLER_2D_ARRAY_SHADOW','INT_SAMPLER_2D','UNSIGNED_INT_SAMPLER_2D'].map(k=>gl[k])
      for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
        const u=gl.getActiveUniform(program,i)
        if(types.includes(u.type))samplers.push({name:u.name,size:u.size})
      }
      const used=samplers.reduce((n,v)=>n+v.size,0)
      if(used>units||used>16||used<2)throw Error(m.name+' sampler budget '+used)
      return {name:m.name,type:m.type,used,samplers}
    })
    return {units,programs,maxUsed:Math.max(...programs.map(p=>p.used)),gl:gl.getError()}
  })
  assert.equal(report.shaders.gl,0)
  console.log('Maximum active furniture samplers',report.shaders.maxUsed,'of',report.shaders.units)
  for(const sample of report.views){
    if(sample.id==='entry'||forceFar)assert.equal(sample.furniture,report.lod.distance)
    else assert.equal(sample.furniture,report.lod.close)
  }
  assert(report.views.length)
  assert.deepEqual(faults,[])
}finally{
  writeFileSync(folder+'/report.json',JSON.stringify(report,null,2))
  await browser?.close()
  await server.close()
}
