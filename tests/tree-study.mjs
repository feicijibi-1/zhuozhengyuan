// Compare staging exports on the same walkable viewpoints as the production
// garden. Only this isolated Playwright page receives the alternate tree pair.
import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import {readFileSync,statSync} from 'node:fs'
import assert from 'node:assert/strict'

const points={
  ...Object.fromEntries(views),
  shore:[-25,2,-24,-4,.46],
  silk:[-25,0,-25,-4,.365],
  bark:[-29.6,0,-31.09,-3.55,.22],
  backlit:[-17,-2,-29,-4,.32],
  willow:[-3,-2,.04,-4.36,.58],
  willowbank:[-14,-2,.04,-4.36,.225],
  island:[-6.4,-2,7,-5,.183],
  pine:[3,-2,5,0,.54],
  pinenorth:[7,-14,4,-13.4,.47],
  pinebank:[-25,4,-26,19,.21],
  pinelimb:[-29,23,-29,27,.42],
  pinecrown:[-29,23,-29,27,.925],
  pineshape:[-23,23,-29,27,.453],
  pinefrond:[-27,24,-29,27,.81],
  twig:[7,-11.3,4,-13.4,.71],
  pineold:[-28.1,25.3,-29,27,.24],
  pinescar:[-28.1,25.3,-29,27,.714],
  shoreknot:[-31,-1.86,-29.85,-3.78,.54],
  shoreheel:[-31,-1.86,-31.09,-3.55,-.63],
  willowscar:[-2.76,-2,.04,-4.36,.371],
  camphorknot:[-10,-34,-12,-36,.738],
  camphorheel:[-11,-34,-12,-36,-.485],
  twigshade:[-21,23,-29,27,.28],
  willowroot:[-30.7,0,-31.09,-3.55,.11],
  crust:[-31,-1.86,-31.09,-3.55,.087],
  leaves:[-25,-.57,-25,-4,.666],
  maple:[-34,15,-31,17,.54],
  leaf:[-31,18,-31,17.2,.41],
  grove:[-30.5,20,-31,17.2,.47],
  camphor:[-15,-31,-12,-36,.55],
  camphorlight:[-9,-32,-12,-36,.82],
  camphorlimb:[-13,-34,-12,-36,.91],
  westridge:[-17,4,-31,14,.52],
  skytops:[7,-22,3,-32,.41],
  south:[5,30,-20,19,.21],
  far:[38,6,-31,-12,.12],
  east:[36,1,35,2,.415],
  moongate:[-34,-6,-46,-6,.1]
}
const [label='inspection',...args]=process.argv.slice(2)
const option=(key,def)=>args.find(s=>s.startsWith('--'+key+'='))?.split('=')[1]??def
const stage=option('stage','')
const source=stage?'screens/crown15'+stage:''
const mobile=args.includes('--phone')
const moving=args.includes('--motion')
const names=args.filter(s=>!s.startsWith('--'))
if(!names.length)names.push('bridge','shore','silk','bark','backlit','willow','willowbank','island',
  'pine','pinenorth','pinelimb','maple','grove','camphor','skytops','tower','framed','far','boat','east')
assert(names.every(n=>points[n]))
assert(/^[a-zA-Z0-9_-]*$/.test(stage))
const ratio=Number(option('ratio',mobile?1.2:1.3))
const seconds=Number(option('seconds',0))
const glb=stage?source+'/garden_trees.glb':'public/models/garden_trees.glb'
async function canopyChecks(){
  const {scene,camera,renderer,world,three:T,floorAt}=garden
  const {hills,onDeck,pathDistance}=await import('/src/plan.js')
  const trees=scene.children.filter(o=>o.name.startsWith('园树 · '))
  const view=camera.clone(),matrix=new T.Matrix4()
  const stats={}
  const old=renderer.shadowMap.needsUpdate
  renderer.shadowMap.needsUpdate=true
  try{
    for(const [x,z] of scene.userData.planting)for(const distance of [0,18,46]){
      view.position.set(x+distance,1.65,z)
      view.updateMatrixWorld()
      scene.onBeforeRender(renderer,scene,view)
      for(const mesh of trees)if(mesh.visible)for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix)
        const M=matrix.elements
        if(Math.hypot(x-M[12],z-M[14])>.002)continue
        const p=mesh.geometry.attributes.position
        const name=mesh.name.slice(5)+'['+x+','+z+']'
        if(stats[name])continue
        const checks={n:p.count,eye:0,route:0,low:0,roof:0,min:99,yaw:Math.atan2(-M[2],M[0])}
        const leaf=mesh.name.endsWith('Leaves')
        for(let j=0;j<p.count;j++){
          const v=p.getX(j),u=p.getY(j),w=p.getZ(j)
          const y=M[1]*v+M[5]*u+M[9]*w+M[13]
          checks.min=Math.min(checks.min,y)
          if(y>7.6||!leaf)continue
          const a=M[0]*v+M[4]*u+M[8]*w+M[12]
          const b=M[2]*v+M[6]*u+M[10]*w+M[14]
          if(y<4.01){
            const height=floorAt(a,b)
            if(height!==null&&y-height<2.04&&world.can(a,b)){
              checks.firstLow??={x:a,y,z:b,above:y-height,index:j}
              checks.low++
              if(Math.abs(y-height-1.65)<.17)checks.eye++
              if(onDeck(a,b,.17)||pathDistance(a,b)<1.18)checks.route++
            }
          }
          for(const h of hills){
            if(Math.hypot(a-h.x,b-h.z)<2.6&&y<(h.sign>0?6.5:7.5)){
              checks.firstRoof??={x:a,y,z:b,index:j}
              checks.roof++
            }
          }
        }
        stats[name]=checks
      }
    }
  }finally{
    renderer.shadowMap.needsUpdate=old
    scene.onBeforeRender(renderer,scene,camera)
  }
  return stats
}
const runtime=mobile?{width:390,height:844,touch:true}:{width:1280,height:800}
if(stage){
  // Override the pair before the first import. The production files remain
  // untouched while this disposable server prepares its own shaders.
  const js=readFileSync(source+'/tree-assets.js','utf8')
  const blob=readFileSync(glb)
  runtime.plugins=[{
    name:'botanical-study',
    enforce:'pre',
    load(id){
      if(/[/\\]src[/\\]tree-assets\.js(?:\?.*)?$/.test(id))return js
    }
  }]
  runtime.configure=page=>page.route('**/models/garden_trees.glb',route=>route.fulfill({
    status:200,contentType:'model/gltf-binary',body:blob
  }))
}
await session('crown15'+label,async(page,files)=>{
  await page.emulateMedia({reducedMotion:moving?'no-preference':'reduce'})
  const weather=option('weather','day')
  await page.evaluate(({ratio,weather})=>{
    const {renderer,sky}=garden
    renderer.setPixelRatio(ratio)
    renderer.setPixelRatio=()=>{}
    sky.mode.night=weather.includes('night')
    sky.mode.rain=weather.includes('rain')
    sky.mode.sun=['dawn','dusk'].includes(weather)?weather:'day'
    const gl=renderer.getContext()
    const errors=[]
    gl.canvas.addEventListener('webglcontextlost',()=>errors.push('Lost WebGL context'))
    const sample=()=>{
      const {walker,camera,world,scene}=garden
      const {x,y,z}=walker.pos
      const eye=camera.position.y-y
      if(!world.can(x,z)||!Number.isFinite(x+y+z)||Math.abs(eye-1.65)>1e-6)errors.push('Invalid position '+[x,y,z,eye])
      const error=gl.getError()
      if(error!==gl.NO_ERROR)errors.push('GL error '+error)
      const batches={}
      let trees=0,calls=0
      for(const m of scene.children){
        if(!m.visible||!m.name.startsWith('园树 · '))continue
        const n=m.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3
        batches[m.name.slice(5)]=[m.count,n]
        trees+=n
        calls++
      }
      if(!trees)errors.push('No visible trees')
      const {render,memory,programs}=renderer.info
      return {eye,x,z,trees,calls,batches,triangles:render.triangles,draws:render.calls,
        geometries:memory.geometries,textures:memory.textures,programs:programs.length,
        resolution:[gl.canvas.width,gl.canvas.height]}
    }
    window.inspectGarden={sample,errors}
  },{ratio,weather})
  await page.waitForFunction(()=>{
    const {mode,uniforms:u,source}=garden.sky
    return source===(mode.night?'moon':mode.sun)&&u.clearSun.value===1&&
      u.rain.value===Number(mode.rain)&&u.night.value===Number(mode.night)&&
      u.morning.value===Number(mode.sun==='dawn')&&u.evening.value===Number(mode.sun==='dusk')
  })
  const status=await page.evaluate(()=>{
    const {scene,world}=garden
    const trees=scene.children.filter(m=>m.name.startsWith('园树 · '))
    const geometry={}
    for(const m of trees)geometry[m.name.slice(5)]=[m.geometry.attributes.position.count,
      (m.geometry.index?.count??m.geometry.attributes.position.count)/3]
    let contact=2166136261
    const signatures=[]
    for(const [k,shapes] of world.stems?.cells??[]){
      contact=Math.imul(contact^k,16777619)
      for(const shape of shapes){
        let h=Math.imul(2166136261^k,16777619)
        for(const n of new Uint32Array(shape.buffer)){
          contact=Math.imul(contact^n,16777619)
          h=Math.imul(h^n,16777619)
        }
        signatures.push(h>>>0)
      }
    }
    const sorted=signatures.sort((a,b)=>a-b).reduce((h,n)=>Math.imul(h^n,16777619),2166136261)>>>0
    return {geometry,patches:world.stems?.patches,contact:contact>>>0,sorted,planting:scene.userData.planting}
  })
  const clearance=args.includes('--audit')?await page.evaluate(canopyChecks):null
  const samples=[]
  for(const name of names){
    const sample=await page.evaluate(async({view,seconds})=>{
      const {walker,orientation}=garden
      const [x,z,yaw,pitch]=orientation(view)
      if(!walker.place(x,z,yaw,pitch))return null
      const wait=()=>new Promise(requestAnimationFrame)
      for(let i=0;i<3;i++)await wait()
      const sample=inspectGarden.sample()
      if(seconds>0){
        const frames=[]
        let start=await wait(),last=start,elapsed=0
        do{
          const now=await wait()
          elapsed=(now-start)*.001
          if(elapsed>.4)frames.push(now-last)
          last=now
          walker.yaw=yaw+Math.sin(2*Math.PI*elapsed/seconds)*.76
          walker.pitch=pitch+.145*Math.sin(4*Math.PI*elapsed/seconds)
          walker.sync()
        }while(elapsed<seconds)
        frames.sort((a,b)=>a-b)
        sample.pan={n:frames.length,p95:frames[Math.floor(.95*frames.length)],p99:frames[Math.floor(.99*frames.length)],
          fps:1000*frames.length/frames.reduce((s,f)=>s+f,0),long:frames.filter(t=>t>100).length}
        walker.yaw=yaw
        walker.pitch=pitch
        walker.sync()
        await wait()
      }
      return sample
    },{view:points[name],seconds})
    assert(sample,'Not walkable: '+name)
    samples.push({name,...sample})
    console.log(name,sample.trees,sample.calls,sample.pan?.fps?.toFixed(1)??'')
    await page.screenshot({path:files+'/'+name+'.jpg',quality:95})
  }
  assert.equal(samples.length,names.length)
  const reference=option('reference','')
  if(reference){
    assert(/^[a-zA-Z0-9_-]+$/.test(reference))
    const previous=JSON.parse(readFileSync('screens/crown15'+reference+'/report.json')).status
    assert.deepEqual(status.planting,previous.planting)
    assert.equal(status.patches,previous.patches)
    assert.equal(status.sorted,previous.sorted,'Stem contacts changed')
  }
  if(args.includes('--strict')){
    assert(clearance,'Pass --audit to check all canopy levels')
    for(const [name,result] of Object.entries(clearance))
      assert(!result.low&&!result.route&&!result.eye&&!result.roof,'Canopy intrusion: '+name+' '+JSON.stringify(result))
  }
  return {source,bytes:statSync(glb).size,ratio,moving,weather,status,clearance,samples}
},runtime)
