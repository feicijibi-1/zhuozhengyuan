// node tests/eaves-study.mjs eaves17-name [--asset=eaves17-study] [--all] [--quick]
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
const mobile=argv.includes('--phone')
const settle=argv.includes('--settle')
const valid=n=>assert(/^eaves17[\w-]{1,46}$/.test(n))
valid(name)
if(study)valid(study)
const folder='screens/'+name
assert(!existsSync(folder),'Use a new capture directory')
mkdirSync(folder,{recursive:true})
const asset=study?'screens/'+study:undefined
const glb=asset?join(asset,'garden_roofs.glb'):'public/models/garden_roofs.glb'
const description=asset?join(asset,'architecture.js'):'src/architecture.js'
assert(existsSync(glb)&&existsSync(description))
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const stage={
  name:'eave-study',enforce:'pre',
  load(id){
    if(asset&&id.endsWith('/src/architecture.js'))return readFileSync(description,'utf8')
  },
  configureServer(server){
    if(!asset)return
    server.middlewares.use((req,res,next)=>{
      if(req.url.split('?')[0]!=='/models/garden_roofs.glb')return next()
      res.setHeader('Content-Type','model/gltf-binary')
      res.setHeader('Cache-Control','no-store')
      res.end(readFileSync(glb))
    })
  }
}
const server=await createServer({logLevel:'error',plugins:[stage],cacheDir:'screens/eaves17work/vite',
  server:{host:'127.0.0.1',port:5289,watch:null,hmr:false,open:false}})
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
  report.levels=await page.evaluate(async()=>{
    const {scene,walker,renderer,orientation,camera}=garden
    const targets={
      yuanxiang:[[5,22],[-54,17]],ducks:[[-54,17],[5,22]],
      jianshan:[[-21,-25],[5,22]],boat:[[-25,13],[-21,-25]],
      rainbow:[[-16,23],[-21,-25]]
    }
    const records={}
    const baseFov=camera.fov,baseZoom=camera.zoom
    const next=()=>new Promise(requestAnimationFrame)
    const movement=async(point,mesh)=>{
      if(!walker.place(...orientation([...point,mesh.parent.position.x+.2,mesh.parent.position.z+.2,.23])))throw Error('Invalid roof probe '+point)
      camera.fov=60
      camera.updateProjectionMatrix()
      for(let i=0;i<3;i++)await next()
      return mesh.geometry
    }
    for(const [id,[nearPoint,farPoint]] of Object.entries(targets)){
      const mesh=scene.getObjectByName(id)
      const near=await movement(nearPoint,mesh)
      const far=await movement(farPoint,mesh)
      if(!Object.keys(near.attributes).every(k=>near.attributes[k]===far.attributes[k]))throw Error('Duplicated roof attributes')
      if(!far.index.array.every(n=>n<near.attributes.position.count))throw Error('Invalid far index')
      if(far.index.count>near.index.count)throw Error('Far roof triangle count')
      const a=far.index.array
      for(let j=0;j<a.length;j+=3){
        if(a[j]===a[j+1]||a[j]===a[j+2]||a[j+1]===a[j+2])throw Error('Zero-length edge')
      }
      if(await movement(nearPoint,mesh)!==near)throw Error('Lost close '+id)
      if(await movement(farPoint,mesh)!==far)throw Error('Lost distance '+id)
      camera.zoom=6
      camera.updateProjectionMatrix()
      await next()
      if(mesh.geometry!==near)throw Error('6x lost close '+id)
      camera.zoom=1
      camera.updateProjectionMatrix()
      await next()
      if(mesh.geometry!==far)throw Error('1x lost distance '+id)
      records[id]={zoomRetained:true,near:near.index.count/3,far:far.index.count/3,shared:true,vertices:near.attributes.position.count}
    }
    camera.fov=baseFov
    camera.zoom=baseZoom
    camera.updateProjectionMatrix()
    if(renderer.getContext().getError())throw Error('WebGL probe error')
    return records
  })
  console.log('Roof LOD',report.levels)
  report.ops=await page.evaluate(async()=>{
    const {scene,three:T,world}=garden
    const plan=await import('/src/plan.js')
    const parts={}
    let triangles=0,vertices=0
    const ray=new T.Raycaster()
    const fix=v=>v.toArray().map(x=>+x.toFixed(6))
    scene.updateMatrixWorld(true)
    for(const [id,width,depth,zOff=0] of [
      ['boat',4.22,8.60,.28],['ducks',13.90,9.63],['jianshan',11.71,7.76],
      ['rainbow',12,2.69],['yuanxiang',13.97,8.49]
    ]){
      const o=scene.getObjectByName(id)
      if(!o?.isMesh||!o.castShadow||!o.receiveShadow)throw Error(id+' not casting/receiving')
      const g=o.geometry,t=(g.index?.count??g.attributes.position.count)/3
      g.computeBoundingBox()
      const box=g.boundingBox
      for(const a of Object.values(g.attributes))if(!a.array.every(Number.isFinite))throw Error(o.name+' non-finite data')
      if(!g.index.array.every(n=>n<g.attributes.position.count))throw Error(id+' bad index')
      triangles+=t
      vertices+=g.attributes.position.count
      let low=1000,holes=0,can=0
      for(let iz=-4;iz<=4;iz++)for(let ix=-8;ix<=8;ix++){
        const pos=new T.Vector3(ix*width/16,0,iz*depth/8+zOff).applyMatrix4(o.matrixWorld)
        const {x,z}=pos,base=plan.floorAt(x,z)
        if(base===null||!world.can(x,z))continue
        can++
        ray.set(new T.Vector3(x,base+1.65,z),new T.Vector3(0,1,0))
        const hit=ray.intersectObject(o,false)[0]
        if(!hit)holes++
        else low=Math.min(low,hit.distance)
      }
      if(low<=.5||!can||box.min.y<=2.15)throw Error(id+' eye clearance')
      parts[id]={t,lo:fix(box.min),hi:fix(box.max),vertices:g.attributes.position.count,can,holes,
        clearance:+low.toFixed(5),groups:g.groups.length,material:o.material.name,attributes:Object.keys(g.attributes)}
    }
    const audit=(await import('/tests/route.mjs')).auditRoutes(garden,plan)
    return {triangles,vertices,parts,audit}
  })
  console.log(report.ops.triangles,'triangles',report.ops.vertices,'vertices',report.ops.audit.ok,'route')
  assert(report.ops.audit.ok)
  const frames=[
    ['entry',start,60],
    ['boat',lookout('boat'),58],
    ['bow',[-24.8,4.1,-25,11,.36],56],
    ['boat-knee',[-28.65,17.65,-28.12,14.87,.571],33],
    ['boat-end',[-29.54,22.07,-27.72,18.22,.838],28],
    ['yuan',[5,34,5,22,.238],59],
    ['yuan-ridge',[5,34,9.76,22,.378],16],
    ['yuan-tail',[5.22,30.34,5,27.62,.60],24],
    ['yuan-corner',[-5.81,29.56,-2.81,27.03,.603],29],
    ['yuan-under',[5,26.29,5.13,27.2,1.091],44],
    ['tower',lookout('tower'),61],
    ['tower-corner',[-30.16,-17.6,-27.87,-20.1,.535],31],
    ['ducks',[-42,7,-54,17,.183],57],
    ['ducks-cap',[-42,7,-47.82,12.51,.391],21],
    ['bridge',[-5.4,23,-16,23,.226],52],
    ['bridge-gable',[-6.64,23,-9.104,23,.622],36],
    ['bridge-inside',[-15,23,-17,24.05,.7],48],
    ...(full?[
      ['yuan-wing',[-6.45,30.11,-3.07,27.32,.513],23],
      ['tower-wide',[-24.93,0,-21,-25,.186],31],
      ['tower-top',[-17,-1.84,-21,-25,.297],13],
      ['tower-line',[2.32,-9.4,-21,-25,.179],22],
      ['boat-joint',[-29.46,13.08,-27.75,12.09,.596],32],
      ['boat-corner',[-29.84,19.52,-27.84,18.31,1.101],31],
      ['ducks-block',[-52.77,24.37,-52.61,21.948,.679],25],
      ['ducks-corner',[-42,22.88,-46.75,22.27,.413],35],
      ['ducks-cap-end',[-41.41,17,-47.753,20.615,.515],17],
      ['qilin-east',[21.23,23.8,10.45,24.55,.325],10],
      ['qilin-south',[14.36,35,10.45,24.54,.316],10],
      ['lion-east',[19,16.85,10.45,19.44,.382],11],
      ['yuan-song',[15.63,22,10.45,22,.779],23],
      ['yuan-side',[-6.41,22,-3.24,22,.832],50],
      ['yuan-gable',[-7.4,22,-3.75,22,.714],32],
      ['yuan-hall',[5,22,5.68,19.63,1.025],64],
      ['yuan-hill',[2.32,-9.4,5,22,.034],24],
      ['yuan-valley',[5.83,29.01,5.63,27.58,.907],13],
      ['yuan-soffit',[5.66,27.49,5.25,26.93,1.209],35],
      ['tower-lower',[-30.46,-24.67,-28.05,-25,.584],30],
      ['tower-peak',[-33.45,-14.74,-25.49,-24.88,.525],19],
      ['tower-side',[-32.64,-24.89,-21,-25,.389],53],
      ['tower-detail',[-31.37,-25.86,-27.85,-25.13,.74],28],
      ['tower-hall',[-21,-25,-20,-27.2,.886],70],
      ['boat-tier',[-26.35,24.04,-25,15.2,.513],35],
      ['boat-hit',[-29,22,-26.62,16.23,.773],17],
      ['boat-ridge',[-25,4.07,-22.83,10,.453],19],
      ['boat-left',[-31.65,11.52,-25,13,.314],53],
      ['boat-side',[-32.4,13.28,-28,13.7,.296],21],
      ['boat-under',[-25,9.03,-26,8.61,1.167],52],
      ['ducks-side',[-43,17,-49,17,.48],38],
      ['ducks-front',[-54,28.46,-54,17,.199],60],
      ['ducks-roof',[-60,25.77,-60.32,22.62,.566],38],
      ['ducks-under',[-54,21.15,-54.21,21.84,1.28],48],
      ['ducks-ridge',[-54,29.2,-58.4,17,.34],18],
      ['bridge-corner',[-7.53,20.35,-9.35,20.94,.616],22],
      ['bridge-eave',[-23.84,19.24,-22.3,20.94,.525],29],
      ['bridge-under',[-19.26,23.74,-19.78,24.29,1.039],52],
      ['dawn',lookout('tower'),61,'dawn'],
      ['dusk',lookout('boat'),58,'dusk'],
      ['rain',[5.22,30.34,5,27.62,.601],24,'rain'],
      ['night',[-6.64,23,-9.104,23,.622],36,'night']
    ]:[])
  ]
  for(const [id,view,fov,light='day'] of frames){
    if(selected&&!selected.includes(id))continue
    const placed=await page.evaluate(({view,light})=>{
      const {sky,walker,orientation}=garden
      Object.assign(sky.mode,{night:light==='night',rain:light==='rain',sun:['dawn','dusk'].includes(light)?light:'day'})
      return walker.place(...orientation(view))?view:null
    },{view,light})
    if(!placed){faults.push(id+' cannot stand at '+view.slice(0,2));continue}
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
      const roofs=Object.fromEntries(['yuanxiang','ducks','jianshan','boat','rainbow'].map(id=>[id,scene.getObjectByName(id).geometry.index.count/3]))
      return {eye,gl:gl.getError(),roofs,fov:camera.fov,draws:renderer.info.render.calls,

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
    report.views.push({id,view:placed,light,...frame})
    console.log(id)
  }

  report.shaders=await page.evaluate(()=>{
    const {scene,renderer}=garden,gl=renderer.getContext()
    const units=gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)
    const targets=['boat','ducks','jianshan','rainbow','yuanxiang'].map(id=>scene.getObjectByName(id))
    const programs=targets.map(o=>{
      const m=o.material,s=renderer.properties.get(m)
      const program=s.currentProgram?.program
      if(!program)throw Error(m.name+' missing roof program')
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
  console.log('Maximum active roof samplers',report.shaders.maxUsed,'of',report.shaders.units)

  assert(report.views.length)
  assert.deepEqual(faults,[])
}finally{
  writeFileSync(folder+'/report.json',JSON.stringify(report,null,2))
  await browser?.close()
  await server.close()
}
