// node tests/hefeng-study.mjs hf15-name [--asset=hf15-study] [--all] [--quick]
// A staged Blender export can replace the model and its label placements in
// this non-watching server alone. The project and other previews stay live.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {start} from '../src/plan.js'

const argv=process.argv.slice(2),name=argv[0]
const study=argv.find(s=>s.startsWith('--asset='))?.slice(8)
const selected=argv.find(s=>s.startsWith('--pick='))?.slice(7).split(',')
const quick=argv.includes('--quick'),full=argv.includes('--all')
const mobile=argv.includes('--phone')
const settle=argv.includes('--settle')
const valid=n=>assert(/^hf15[\w-]{1,46}$/.test(n))
valid(name)
if(study)valid(study)
const folder='screens/'+name
assert(!existsSync(folder),'Use a new capture directory')
mkdirSync(folder,{recursive:true})
const asset=study?'screens/'+study:undefined
const glb=asset?join(asset,'hefeng.glb'):'public/models/hefeng.glb'
const description=asset?join(asset,'pavilion.js'):'src/pavilion.js'
assert(existsSync(glb)&&existsSync(description))
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const stage={
  name:'pavilion-study',enforce:'pre',
  load(id){
    if(asset&&id.endsWith('/src/pavilion.js'))return readFileSync(description,'utf8')
  },
  configureServer(server){
    if(!asset)return
    server.middlewares.use((req,res,next)=>{
      if(req.url.split('?')[0]!=='/models/hefeng.glb')return next()
      res.setHeader('Content-Type','model/gltf-binary')
      res.setHeader('Cache-Control','no-store')
      res.end(readFileSync(glb))
    })
  }
}
const server=await createServer({logLevel:'error',plugins:[stage],cacheDir:'screens/hf15work/vite',
  server:{host:'127.0.0.1',port:5287,watch:null,hmr:false,open:false}})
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
  report.ops=await page.evaluate(async()=>{
    const {scene,three:T,world}=garden
    const root=scene.getObjectByName('荷风四面亭')
    root.updateMatrixWorld(true)
    const parts={},total=new T.Box3()
    let triangles=0
    const fix=v=>v.toArray().map(x=>+x.toFixed(5))
    root.traverse(o=>{
      if(!o.isMesh)return
      const g=o.geometry,t=(g.index?.count??g.attributes.position.count)/3*(o.count||1)
      const box=new T.Box3().setFromObject(o,true)
      total.union(box)
      for(const a of Object.values(g.attributes))if(!a.array.every(Number.isFinite))throw Error(o.name+' data')
      triangles+=t
      parts[o.name]={t,lo:fix(box.min.clone().sub(root.position)),hi:fix(box.max.clone().sub(root.position))}
    })
    const ray=new T.Raycaster(),lamp=root.getObjectByName('八棱宫灯'),m=new T.Matrix4()
    lamp.getMatrixAt(0,m)
    m.premultiply(lamp.matrixWorld)
    const p=new T.Vector3().setFromMatrixPosition(m),s=new T.Vector3().setFromMatrixScale(m).y/.28
    ray.set(p.clone().add(new T.Vector3(0,.5*s,0)),new T.Vector3(0,1,0))
    const hanger=ray.intersectObject(root,true).find(h=>h.distance>.02)
    if(!hanger||hanger.distance>.365*s+.006)throw Error('Unsupported lantern')
    // Registration is independent of the camera views. Project every corner
    // of the six text surfaces back onto its curved or straight timber board.
    const boards=root.getObjectByName('BaoZhuLian'),offsets=[],probe=new T.Vector3()
    let protectedVertices=0
    for(const o of root.children){
      if(!o.isMesh||o.isInstancedMesh)continue
      const position=o.geometry.attributes.position
      const text=/^(题额|上联|下联)/.test(o.name)
      const back=new T.Vector3(0,0,-1).transformDirection(o.matrixWorld)
      for(let j=0;j<position.count;j++){
        probe.fromBufferAttribute(position,j).applyMatrix4(o.matrixWorld)
        if(probe.y<root.position.y+2){
          if(!world.contact(probe.x,probe.z))throw Error('Obstacle footprint '+[o.name,j])
          protectedVertices++
        }
        if(!text)continue
        ray.set(probe,back)
        let d=ray.intersectObject(boards)[0]?.distance
        if(d===undefined){
          // Ink and wood terminate on the same vertical edge. When an exact
          // boundary lies outside after Float32 rounding, probe 0.1 mm in.
          probe.z+=Math.sign(o.position.z+root.position.z-probe.z)*.0001
          ray.set(probe,back)
          d=ray.intersectObject(boards)[0]?.distance
        }
        if(!(d>.001&&d<.006))throw Error('Ink registration '+[o.name,j,d])
        offsets.push(d)
      }
    }
    const registration={checked:offsets.length,min:Math.min(...offsets),max:Math.max(...offsets)}
    if(offsets.length<100)throw Error('Missing labels')
    // Look for an obstruction at the actual eye height on both paths
    // around the table. Narrowing the radius here avoids the bench overhang.
    const trace=[]
    for(const z of [-2.94,-1.06]){
      for(let i=0;i<=28;i++){
        const x=-11.26+i*.09
        if(!world.can(x,z))throw Error('Blocked bypass '+[x,z])
        ray.set(new T.Vector3(x,1.77,z),new T.Vector3(0,1,0))
        const hit=ray.intersectObject(root,true)[0]
        if(!hit||hit.distance<.28)throw Error('Head clearance '+[x,z,hit?.distance])
        trace.push(hit.distance)
      }
    }
    const plan=await import('/src/plan.js')
    const crossings=[]
    for(const side of [-1,1])for(const sign of [-1,1]){
      const pts=[[-4,0],[-1.48,0],[-1,.94],[1,.94],[1.48,0],[4,0]].map(([x,z])=>[-10+x*sign,-2+z*side])
      const pos={x:pts[0][0],z:pts[0][1]}
      for(const [x,z] of pts.slice(1)){
        world.move(pos,x-pos.x,z-pos.z)
        if(Math.hypot(pos.x-x,pos.z-z)>.0001)throw Error('Crossing blocked '+[side,sign,x,z])
      }
      crossings.push({side,sign,end:[pos.x,pos.z]})
    }
    const audit=(await import('/tests/route.mjs')).auditRoutes(garden,plan)
    return {triangles,parts,span:fix(total.getSize(new T.Vector3())),lamp:fix(p),
      hanger:hanger.distance,aboveEyes:Math.min(...trace),registration,protectedVertices,crossings,audit}
  })
  console.log(report.ops.triangles,'triangles',report.ops.span,report.ops.audit.ok,'route',report.ops.aboveEyes,'clearance')
  assert(report.ops.audit.ok)
  const frames=[
    ['entry',start,60],
    ['river',[-24.7,4,-10,-2,.123],25],
    ['west',[-17,-2,-10,-2,.228],56],
    ['roof',[-17,-2,-10,-2,.375],31],
    ['inscription',[-15.6,-2,-10,-2,.132],53],
    ['wing',[-17,1.3,-12.92,-.1,.527],26],
    ['rise',[-11.66,-2,-10,-2,1.037],74],
    ['seat',[-11.18,-2.94,-10,-4.05,-.412],58],
    ['table',[-11.6,-2,-10,-2,-.445],63],
    ['east',[-2,-2,-10,-2,.208],48],
    ['dawn',[-17,-2,-10,-2,.208],56,'dawn'],
    ...(full?[
      ['all',[-17,-2,-10,-2,.228],84],
      ['island',[-24.7,4,-10,-2,.103],33],
      ['fret',[-14.88,-1.71,-11.9,-1.6,.317],32],
      ['braces',[-11.05,-2,-12.1,-3.07,.72],55],
      ['finial',[-24.7,4,-10,-2,.277],9],
      ['kneeler',[-17,1.3,-13.397,-.043,.568],21],
      ['head',[-10.83,-2,-10,-2,1.207],95],
      ['slab',[-10.86,-2,-10,-2,-.833],61],
      ['pillar',[-13.68,-2.55,-12.05,-3.185,-.634],45],
      ['detail',[-15.88,-2,-13.521,-2,.535],21],
      ['south',[5,14.68,-10,-2,.091],18],
      ['side',[-17,4,-10,-2,.198],38],
      ['from-inside',[-10,-2.94,-25,1,.082],68],
      ['soffit',[-10,-2.94,-10,-2,1.162],72],
      ['lantern',[-11.77,-2,-10,-2,.478],43],
      ['dusk',[-2,-2,-10,-2,.205],48,'dusk'],
      ['rain',[-17,4,-10,-2,.204],44,'rain'],
      ['night',[-11.66,-2,-10,-2,.775],71,'night']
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
      const {camera,renderer,walker}=garden
      if(!mobile){camera.fov=fov;camera.updateProjectionMatrix()}
      for(let i=0;i<(settle?22:4);i++)await new Promise(requestAnimationFrame)
      const gl=renderer.getContext()
      const eye=+((camera.position.y-walker.pos.y).toFixed(6))
      return {eye,gl:gl.getError(),fov:camera.fov,draws:renderer.info.render.calls,
        trianglePasses:renderer.info.render.triangles,scale:renderer.getPixelRatio()}
    },{fov,mobile,settle})
    assert.equal(frame.eye,1.65)
    assert.equal(frame.gl,0)
    await page.screenshot({path:folder+'/'+id+'.jpg',quality:94})
    report.views.push({id,view,light,...frame})
    console.log(id)
  }
  assert(report.views.length)
  assert.deepEqual(faults,[])
}finally{
  writeFileSync(folder+'/report.json',JSON.stringify(report,null,2))
  await browser?.close()
  await server.close()
}
