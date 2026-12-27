// node tests/canopy-pan.mjs --cpu
// node tests/canopy-pan.mjs canopy20 --compare
// node tests/canopy-pan.mjs canopy20old --versions=baseline20
// node tests/canopy-pan.mjs canopy20new --against=canopy20old
// --wide adds virtual 10 cm distance samples to the real walks.
// --wide-only isolates these sweeps. Neither teleports the actual walker.
// The scene selects actual instances on a walk. A second projection locks
// the camera in place while leaving all distance and LOD inputs untouched.
// Turn wind off, keep the real vertex, discard and alpha-to-coverage logic.
import assert from 'node:assert/strict'
import {existsSync,readFileSync,mkdirSync,writeFileSync,statSync} from 'node:fs'
import {resolve} from 'node:path'
import {floorAt} from '../src/plan.js'

const args=process.argv.slice(2)
const option=(name,value)=>args.find(a=>a.startsWith('--'+name+'='))?.split('=')[1]??value
const label=args.find(a=>!a.startsWith('--'))??'canopy-pan'
const fps=Number(option('fps',30)),width=Number(option('width',960)),height=width*5/8
assert(/^[\w-]+$/.test(label))
assert(Number.isInteger(width)&&Number.isInteger(height)&&width>=320&&width<=1920)
assert(Number.isFinite(fps)&&fps>=10&&fps<=60)
const version=option('versions','baseline20')
assert(/^[A-Za-z0-9_-]+$/.test(version))
const baseline=resolve('screens/loops',version)
const against=option('against')
if(against)assert(/^[\w-]+$/.test(against)&&against!==label&&!args.includes('--before')&&!args.includes('--compare'))
const out=resolve('screens',label)
const stages=against?['after']:args.includes('--compare')?['before','after']:(args.includes('--before')||option('versions'))?['before']:['after']
const routes=[
  // name, root x/z, height, nominal selection distance, two ends of a clear walk
  ['willow12',10,-3,9.35,12,[-5,-2],[.05,-2]],
  ['pine12',4,-13.4,9.6,12,[10,-27.6],[10,-22]],
  ['grove12',14,-28,12.6,12,[7,-22],[7,-15.2]],
  ['willow34',10,-3,9.35,34,[-25.46,4.23],[-20.5,4.23]],
  ['pine34',-29,27,10,34,[1.5,34],[8.8,34]],
  ['grove34',10.65,-13.01,9.9,34,[-23.8,4],[-17,4]],
].map(([id,x,z,h,threshold,a,b])=>({id,x,z,h,threshold,a,b}))
const wanted=option('only','').split(',').filter(Boolean)
const paths=wanted.length?routes.filter(r=>wanted.includes(r.id)):routes
assert(paths.length>0&&wanted.every(w=>paths.some(p=>p.id===w)))
const wideOnly=args.includes('--wide-only')
const config={width,height,fps,paths,pan:!wideOnly&&!args.includes('--depth-only'),
  depth:!wideOnly&&!args.includes('--pan-only'),live:!args.includes('--locked-only')}
if(wideOnly||args.includes('--wide')){
  const step=Number(option('wide-step',.1))
  assert(step>=.02&&step<=.2)
  config.sweep={step,12:[9,15.8],34:[28.5,38.6]}
}
assert(config.pan||config.depth||config.sweep)

let reference
if(against){
  const ref=JSON.parse(readFileSync(resolve('screens',against,'report.json'),'utf8'))
  assert.equal(ref.version,version)
  const {sweep:prior,...base}=ref.config,{sweep,...live}=config
  assert.deepEqual(base,live,'Use identical options for both runs')
  if(prior&&sweep)assert.deepEqual(prior,sweep)
  if(wideOnly)assert(prior,'The reference needs a virtual sweep')
  assert.deepEqual(ref.before.faults,[])
  reference=ref.before
}

// Share exactly the CPU collision setup of the direction-following audit,
// including the secondary hulls for stems and the historic building assets.
const source=readFileSync(new URL('./bearings.mjs',import.meta.url),'utf8')
const fixture=JSON.parse(source.match(/const boot=(\[[\s\S]*?\])\.join\(/)[1])
assert(fixture.includes('fixture.ready=true'))
const boot=fixture.join('\n')+'\n'+[
  "import {pathDistance,onDeck,onTerrace} from './plan.js'",
  "import {breezeUniforms} from './wind.js'",
  "import {planner} from './trails.js'",
  'Object.assign(fixture,{T,scene,breezeUniforms,pathDistance,onDeck,onTerrace,route:planner(world)})',
  'window.measureMasks='+measureMasks.toString(),
  'window.radialPositions='+radialPositions.toString(),
  'window.runStudy='+runStudy.toString(),
].join('\n')
const plans=[]
for(const route of paths){
  const {id,x,z,h,a,b,threshold}=route
  const distance=([u,v])=>Math.hypot(x-u,z-v,h/2-floorAt(u,v)-1.65)
  const range=[distance(a),distance(b)].sort((a,b)=>a-b)
  assert(range[0]<threshold&&range[1]>threshold+(threshold===12?1.5:2),id+' misses an LOD boundary')
  const n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])*fps/2.55)
  for(let i=0;i<=n;i++){
    const x=a[0]+(b[0]-a[0])*i/n,z=a[1]+(b[1]-a[1])*i/n
    assert.equal(floorAt(x,z),floorAt(...a),id+' leaves the level walkway')
  }
  const plan={id,range:range.map(v=>+v.toFixed(2)),frames:config.pan?2*n+1:0}
  if(config.sweep){
    const eye=floorAt(...a)+1.65
    const samples=radialPositions(route,[a[0],eye,a[1]],config.sweep)
    let prior=0
    for(const [u,v,d] of samples){
      assert(Math.abs(d-Math.hypot(u-x,v-z,h*.5-eye))<1e-8)
      assert(d>prior&&(!prior||d-prior<=config.sweep.step+1e-8))
      prior=d
    }
    const band=threshold===12?[10.2,14.5]:[29.7,37.5]
    assert(samples[0][2]<band[0]&&samples.at(-1)[2]>band[1])
    plan.virtualRange=config.sweep[threshold]
    plan.virtualFrames=2*samples.length-1
  }
  plans.push(plan)
}
if(args.includes('--cpu')){
  // A known two-layer fixture exercises coverage, curvature and depth units.
  const metrics=measureMasks(16,16)
  const front=new Uint8Array(16*16*4),back=front.slice()
  for(let i=0;i<128;i++){
    front.set([255,100,15,255],4*i)
    back.set([255,120,15,255],4*i)
  }
  const depth=metrics.depth(front,back,12.75)
  assert.equal(depth.medianMetres,1)
  assert.equal(depth.thinPct,0)
  assert.equal(depth.grazingPct,100)
  assert.equal(metrics.diff(front,back).changedPct,0)
  const normals=new Uint8Array(front.length)
  for(let k=0;k<normals.length;k+=4)normals.set([128,128,255,255],k)
  const planes=metrics.facet(front,back,normals,12.75,20,.08)
  assert(planes.facetPct>95&&planes.thinFacetPct===0)
  assert(metrics.facet(front,front,normals,12.75,20,.08).thinFacetPct>95)
  back.fill(0,0,4*64)
  assert.equal(metrics.diff(front,back).changedPct,50)
  const sizes=stages.map(stage=>statSync(resolve(stage==='before'?baseline:'.','public/models/garden_trees.glb')).size)
  if(reference){
    const paired=compare(reference,reference)
    assert(paired.walks.every(p=>p.oldPeak===p.newPeak))
    assert(paired.views.every(p=>p.oldArea===p.newArea))
  }
  console.table(plans)
  console.log({sizes,depth,planes,frames:plans.reduce((s,r)=>s+r.frames,0),
    virtualFrames:plans.reduce((s,r)=>s+(r.virtualFrames||0),0)})
}else{
  const {chromium}=await import('playwright-core')
  const {createServer}=await import('vite')
  const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome']
    .find(p=>p&&existsSync(p))
  const report={config,plans,version:against||stages.includes('before')?version:null,against,
    notes:{
      optics:'60 degree vertical FOV, 1x lens and 1.65 m above ground. Isolated tree, no other occluders or wind.',
      transition:'Fixed projection holds the crown in place. Moving uses the actual frame. Percentages are coverage-weighted symmetric difference divided by union.',
      virtual:'Separate radial distance probes. The real camera stays on its walkable anchor. Only the LOD selection camera moves along the viewing bearing. No virtual probe counts as a walk.',
      churn:'Total fixed pixel change divided by the difference between endpoints. One means monotone coverage.',
      side:'Rays cross the front and back leaf layers. Use only fully covered MSAA pixels for depth. Area is a perspective estimate in square metres.',
      facet:'At least four sampled neighbours, and 65% of tested hits, align within 12 degrees and 8 cm of a common tangent plane at 18–28 cm projected separation.'
    }}
  if(reference)report.before=reference
  mkdirSync(out,{recursive:true})
  const browser=await chromium.launch({headless:true,executablePath,args:['--enable-unsafe-swiftshader']})
  try{
    for(const stage of stages){
      const t0=Date.now()
      const root=stage==='before'?baseline:resolve('.')
      const server=await createServer({root,configFile:false,cacheDir:resolve(out,'.vite-'+stage),logLevel:'error',
        plugins:[{name:'isolated-canopies',enforce:'pre',
        // This fixture never paints the HUD. Archived snapshots have no
        // node_modules directory from which the UI font can be served.
        transformIndexHtml(html){return html.replace(/<link rel="stylesheet"[^>]*>/g,'')},
        load(id){
          if(/[/\\]src[/\\]main\.js$/.test(id))return boot
        }}],server:{host:'127.0.0.1',port:5341,open:false,hmr:false,watch:null}})
      const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
      const faults=[]
      page.on('console',m=>{
        if(m.text().startsWith('canopy:'))console.log(stage,m.text())
        if(['warning','error'].includes(m.type())){faults.push(m.text().slice(0,1600));console.log(faults.at(-1))}
      })
      page.on('pageerror',e=>{console.log(e.stack);faults.push(e.message)})
      page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
      try{
        await server.listen()
        await page.goto(server.resolvedUrls.local[0],{waitUntil:'domcontentloaded',timeout:75000})
        await page.waitForFunction(()=>typeof window.runStudy==='function',null,{timeout:70000})
        const {images,...data}=await page.evaluate(c=>window.runStudy(c),config)
        for(const [id,url] of Object.entries(images)){
          writeFileSync(resolve(out,stage+'-'+id+'.png'),Buffer.from(url.split(',')[1],'base64'))
        }
        const seconds=(Date.now()-t0)*.001
        report[stage]={...data,seconds,faults}
        console.log(stage,seconds.toFixed(1)+'s',data.summary)
        // Retain the measurements if the archive and current camera lists
        // have drifted. Comparing nonmatching views must still fail.
        if(report.before&&report.after){
          writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2))
          report.comparison=compare(report.before,report.after)
        }
        writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2))
        assert.deepEqual(faults,[])
      }finally{
        await page.close()
        await server.close()
      }
    }
  }finally{await browser.close()}
}

function radialPositions({x,z,h,threshold},[u,eye,v],sweep){
  const [start,end]=sweep[threshold]
  const axis=Math.hypot(u-x,v-z)
  const n=Math.ceil((end-start)/sweep.step-1e-9)
  return Array.from({length:n+1},(_,i)=>{
    const distance=start+(end-start)*i/n
    const t=Math.sqrt(distance**2-(h*.5-eye)**2)/axis
    return [x+t*(u-x),z+t*(v-z),distance]
  })
}

function compare(before,after){
  assert.equal(before.summary.samples,after.summary.samples)
  // Pair observations, never pool a new viewpoint with an old one. Report
  // all direction pairs so a weak side cannot hide behind one dense view.
  function pair(oldList,newList){
    assert.equal(oldList.length,newList.length)
    return oldList.map(({stats:a,frames},i)=>{
      const {stats:b,frames:f}=newList[i]
      assert.equal(a.id,b.id)
      assert.equal(a.direction,b.direction)
      const poses=list=>list.map(x=>[x.position,x.distance])
      assert.deepEqual(poses(frames),poses(f))
      return {path:a.id+'-'+a.direction,oldPeak:a.peakPct,newPeak:b.peakPct,
        oldCoarse:a.peakCoarsePct,newCoarse:b.peakCoarsePct,oldMove:a.movingMax,newMove:b.movingMax}
    })
  }
  const walks=pair(before.traces,after.traces)
  const virtual=before.virtual?.length&&after.virtual?.length?pair(before.virtual,after.virtual):[]
  assert.equal(before.sides.length,after.sides.length)
  const views=before.sides.map((a,i)=>{
    const b=after.sides[i]
    assert.deepEqual([a.id,a.band,a.sector,a.position],[b.id,b.band,b.sector,b.position])
    return {id:a.id,band:a.band,sector:a.sector,oldThin:a.thinPct,newThin:b.thinPct,
      oldDepth:a.medianMetres,newDepth:b.medianMetres,oldArea:a.area,newArea:b.area,
      oldFacets:a.facetPct,newFacets:b.facetPct}
  })
  const sides=[]
  for(const id of new Set(views.map(v=>v.id))){
    for(const band of [21,43]){
      const group=views.filter(v=>v.id===id&&v.band===band)
      const min=k=>Math.min(...group.map(v=>v[k]))
      const max=k=>Math.max(...group.map(v=>v[k]))
      const mean=k=>+(group.reduce((sum,v)=>sum+v[k],0)/group.length).toFixed(3)
      sides.push({id,band,n:group.length,oldThin:mean('oldThin'),newThin:mean('newThin'),
        oldFacets:mean('oldFacets'),newFacets:mean('newFacets'),
        oldWorst:max('oldThin'),newWorst:max('newThin'),oldMinArea:min('oldArea'),newMinArea:min('newArea')})
    }
  }
  console.table(walks)
  if(virtual.length)console.table(virtual)
  console.table(sides)
  return {walks,virtual,sides,views}
}

function measureMasks(width,height){
  const round=n=>+n.toFixed(4)
  // Weighted symmetric difference treats a 1/4-covered sample as 1/4 leaf.
  // A second measurement combines 6x6 blocks before differencing, preserving
  // changes to the large silhouette while attenuating sub-pixel pinholes.
  const cells=Math.ceil(width/6)
  const rowOffset=Int32Array.from({length:height},(_,y)=>Math.floor(y/6)*cells)
  const colOffset=Int32Array.from({length:width},(_,x)=>Math.floor(x/6))
  const delta=new Int32Array(cells*Math.ceil(height/6))
  function diff(a,b){
    let area=0,lost=0,gained=0
    delta.fill(0)
    let p=0
    for(let y=0;y<height;y++){
      const row=rowOffset[y]
      for(let x=0;x<width;x++,p+=4){
        const before=a[p],after=b[p]
        area+=before
        const change=after-before
        if(change===0)continue
        if(change>0)gained+=change
        else lost-=change
        delta[row+colOffset[x]]+=change
      }
    }
    const union=area+gained
    if(!union||!area)throw Error('Empty leaf mask')
    let coarse=0
    for(let i=0;i<delta.length;i++)coarse+=Math.abs(delta[i])
    const total=area*2+gained-lost
    return {changedPct:round(100*(lost+gained)/union),areaPct:round(100*(gained-lost)/area),
      changedPixels:round((lost+gained)/255),
      coarsePct:round(200*coarse/(total+coarse)),pixels:round((area+gained-lost)/255)}
  }
  // Only fully covered pixels contribute to thickness. At a partial edge,
  // multisample resolve would mix the leaf depths with the clear colour.
  function depth(front,back,span){
    let n=0,thin=0,grazing=0,clipped=0,pixels=0,rays=0,invalid=0
    const histogram=new Int32Array(256)
    for(let k=0;k<front.length;k+=4){
      pixels+=front[k]/255
      if(front[k])rays++
      if(front[k]!==255||back[k]!==255)continue
      if(front[k+1]===0||back[k+1]===255){clipped++;continue}
      const d=back[k+1]-front[k+1]
      if(d< -1){invalid++;continue}
      histogram[Math.max(0,d)]++
      if(d*span/255<=.14)thin++
      if(front[k+2]<.16*255)grazing++
      n++
    }
    if(!n||invalid)throw Error('Bad depth pairing '+JSON.stringify({n,invalid,clipped}))
    function percentile(f){
      let total=0
      for(let i=0;i<256;i++)if((total+=histogram[i])>=f*n)return round(i*span/255)
    }
    return {pixels:round(pixels),full:n,rays,clipped,medianMetres:percentile(.5),p85Metres:percentile(.85),
      thinPct:round(100*thin/n),grazingPct:round(100*grazing/n)}
  }
  // A surface can be a broad flat fan even with a second layer behind it.
  // Measure separated hits with a common local plane, using *geometric*
  // normals reconstructed from screen-space derivatives. A cluster needs
  // at least four neighbours 18–28 cm away within 12 degrees and 8 cm.
  // The position tolerance includes the two independently rounded R8
  // depths. Exclude silhouette pixels resolved from different samples.
  function facet(front,back,normals,span,centre,metres){
    const reach=[]
    const angleLimit=Math.cos(12*Math.PI/180)
    for(const [r,offset] of [[.18,0],[.28,.5]])for(let j=0;j<8;j++){
      const a=(j+offset)*Math.PI/4
      const dx=Math.round(r*Math.cos(a)/metres),dy=Math.round(r*Math.sin(a)/metres)
      if((dx||dy)&&!reach.some(v=>v[0]===dx&&v[1]===dy))reach.push([dx,dy])
    }
    let count=0,broad=0,single=0,full=0
    const pixelSlope=metres/centre
    for(let k=0;k<front.length;k+=4){
      if(front[k]!==255)continue
      full++
      const i=k/4,x=i%width,y=Math.floor(i/width)
      const nx=normals[k]-127.5,ny=normals[k+1]-127.5,nz=normals[k+2]-127.5
      const L=Math.sqrt(nx*nx+ny*ny+nz*nz)
      if(L<124)continue
      count++
      const projected=pixelSlope*((x+.5-width/2)*nx+(y+.5-height/2)*ny)-nz
      const z=centre+(front[k+1]/255-.5)*span
      let n=0,coplanar=0
      for(const [dx,dy] of reach){
        if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height)continue
        const q=k+4*(dx+dy*width)
        if(front[q]!==255)continue
        n++
        const a=normals[q]-127.5,b=normals[q+1]-127.5,c=normals[q+2]-127.5
        const length=Math.sqrt(a*a+b*b+c*c)
        if(length<124||Math.abs(nx*a+ny*b+nz*c)<L*length*angleLimit)continue
        const t=centre+(front[q+1]/255-.5)*span
        const delta=(t-z)*projected+t*pixelSlope*(dx*nx+dy*ny)
        if(Math.abs(delta)<L*.08)coplanar++
      }
      if(coplanar>=4&&coplanar>=.65*n){
        broad++
        if((back[k+1]-front[k+1])*span/255<=.14)single++
      }
    }
    if(!count)throw Error('No geometric normal samples')
    return {facetPct:round(100*broad/count),thinFacetPct:round(100*single/count),
      validNormalPct:round(100*count/full)}
  }
  return {diff,depth,facet}
}

// Executed in a disposable page. Only real tree batches are drawn. The
// controller, walkable routes, visibility, hysteresis, wind attributes,
// instance indices, UVs, alpha tests and any simultaneous LODs stay live.
function runStudy({width,height,fps,paths,pan,depth,live,sweep}){
  const {T,world,scene,camera,walker,pathDistance,onDeck,onTerrace,floorAt,breezeUniforms}=window.fixture
  const ensure=(value,message)=>{if(!value)throw Error(message)}
  const metrics=window.measureMasks(width,height)
  const renderer=new T.WebGLRenderer({antialias:true})
  renderer.setSize(width,height,false)
  renderer.setClearColor(0,0)
  renderer.shadowMap.needsUpdate=false
  const gl=renderer.getContext()
  const samples=Math.min(4,renderer.capabilities.maxSamples)
  const target=new T.WebGLRenderTarget(width,height,{samples})
  camera.aspect=width/height
  camera.updateProjectionMatrix()
  scene.updateMatrixWorld(true)
  breezeUniforms.windStrength.value=0
  const leaves=scene.children.filter(m=>m.isInstancedMesh&&m.name.startsWith('园树 · ')&&m.name.endsWith('_Leaves'))
  ensure(leaves.length>0,'No tree batches')
  const layer=new T.Scene()
  layer.matrixWorldAutoUpdate=false
  const uniforms={
    testedRoot:{value:new T.Vector2()},locked:{value:false},fixedProjection:{value:new T.Matrix4()},
    invertProbe:{value:false},sampleRange:{value:new T.Vector2()},normalProbe:{value:false}
  }
  const main=/void\s+main\s*\(\s*\)\s*\{/
  function append(source,code){
    const end=source.lastIndexOf('}')
    ensure(end>0,'Bad shader terminator')
    return source.slice(0,end)+code+source.slice(end)
  }
  for(const material of new Set(leaves.map(m=>m.material))){
    const original=material.onBeforeCompile
    material.onBeforeCompile=function(shader,renderer){
      original.call(this,shader,renderer)
      Object.assign(shader.uniforms,uniforms)
      const vs=shader.vertexShader,fs=shader.fragmentShader
      ensure(main.test(vs)&&main.test(fs)&&fs.includes('vViewPosition'),'Unsupported leaf program')
      shader.vertexShader=`
        uniform vec2 testedRoot;
        uniform bool locked;
        uniform mat4 fixedProjection;
      `+append(vs.replace(main,head=>head+`
        if(distance(instanceMatrix[3].xz,testedRoot)>.003){
          gl_Position=vec4(0.,0.,2.,1.);
          return;
        }
      `),`
        if(locked)gl_Position=fixedProjection*modelMatrix*instanceMatrix*vec4(transformed,1.);
      `)
      // Normal incidence is measured from the actual deformed triangle,
      // independent of shading normals. The second pass sends farthest
      // covered leaves to the depth test first by reversing depth only.
      shader.fragmentShader=`
        uniform bool invertProbe,normalProbe;
        uniform vec2 sampleRange;
      `+append(fs.replace(main,head=>head+`
        vec3 probeN=cross(dFdx(vViewPosition),dFdy(vViewPosition));
        float incidence=abs(dot(normalize(probeN),normalize(vViewPosition)));
      `),`
        gl_FragColor.rgb=normalProbe ? vec3(.5)+.5*normalize(probeN) :
          vec3(1.,.5+(vViewPosition.z-sampleRange.x)/sampleRange.y,incidence);
        gl_FragDepth=invertProbe?1.-gl_FragCoord.z:gl_FragCoord.z;
      `)
    }
  }
  const images={},traces=[],sides=[],virtual=[]
  const round=n=>+n.toFixed(5)
  const percent=(a,q)=>{
    const sorted=a.slice().sort((x,y)=>x-y)
    return sorted[Math.floor((a.length-1)*q)]
  }
  let selected,eyeError=0,draws=0,viewer=camera
  function select(p){
    selected=p
    const {x,z,h}=p
    ensure(scene.userData.planting.some(([a,b,c])=>Math.hypot(x-a,z-b,h-c)<.001),
      'Missing target '+p.id+' at '+[x,z,h])
    uniforms.testedRoot.value.set(x,z)
  }
  function view(){
    const {x,z,h}=selected
    const {x:u,y,z:w}=walker.pos
    const dx=u-x,dz=w-z
    walker.yaw=Math.atan2(dx,dz)
    walker.pitch=Math.atan2(h*.67-y-1.65,Math.hypot(dx,dz))
    walker.sync()
    camera.updateMatrixWorld(true)
    eyeError=Math.max(eyeError,Math.abs(camera.position.y-y-1.65))
    ensure(camera.zoom===1&&camera.fov===60&&eyeError<1e-6&&world.can(u,w),'Bad viewpoint '+[u,w])
    return activate(camera)
  }
  function activate(source){
    viewer=source
    const {x,z,h}=selected
    const {x:u,y,z:w}=source.position
    const distance=Math.hypot(u-x,w-z,h*.5-y)
    uniforms.sampleRange.value.set(distance,Math.max(13,h*1.45))
    scene.onBeforeRender(renderer,scene,source)
    layer.children.length=0
    const levels=[]
    for(const mesh of leaves){
      if(!mesh.visible)continue
      const m=mesh.instanceMatrix.array
      for(let j=0;j<mesh.count;j++){
        const k=j*16
        if(Math.hypot(m[k+12]-x,m[k+14]-z)>.003)continue
        layer.children.push(mesh)
        levels.push(mesh.name.split('_').at(-2))
        break
      }
    }
    ensure(levels.length>0,'Missing active leaves '+selected.id+' '+[u,w])
    return {position:[round(u),round(w)],distance:round(distance),levels:levels.sort().join('+')}
  }
  const pixels=()=>new Uint8Array(width*height*4)
  function render(dest,lock=false,reverse=false,normal=false){
    uniforms.locked.value=lock
    uniforms.invertProbe.value=reverse
    uniforms.normalProbe.value=normal
    // Readback binds the resolved texture, not the MSAA framebuffer.
    renderer.setRenderTarget(target)
    renderer.render(layer,viewer)
    renderer.setRenderTarget(null)
    renderer.readRenderTargetPixels(target,0,0,width,height,dest)
    draws++
    ensure(gl.getError()===gl.NO_ERROR,'WebGL error on '+selected.id)
  }
  // Centre crops are for the contact sheets only. All statistics are
  // evaluated on the original perspective raster, never on a resample.
  function sheet(cols,rows){
    const canvas=document.createElement('canvas')
    canvas.width=cols*width
    canvas.height=rows*height
    const ctx=canvas.getContext('2d')
    const image=ctx.createImageData(width,height)
    const rgba=image.data
    const labels=[]
    let left=width,right=0,top=height,bottom=0
    return {
      put(col,row,label,a,b,range){
        labels[col+row*cols]=label
        for(let i=0;i<width*height;i++){
          const j=4*(width*(height-1-Math.floor(i/width))+i%width)
          const u=a[4*i],v=b?b[4*i]:u
          if(u||v){
            const x=i%width,y=height-1-Math.floor(i/width)
            left=Math.min(left,x)
            right=Math.max(right,x)
            top=Math.min(top,y)
            bottom=Math.max(bottom,y)
          }
          if(range&&u>0){
            const span=(b[4*i+1]-a[4*i+1])*range/u
            const thin=span<=.14
            rgba[j]=u*(thin ? .99:.07)
            rgba[j+1]=u*(thin ? .52:.5+Math.min(.4,span*.16))
            rgba[j+2]=u*(thin ? .17:.95)
          }else{
            const base=.21*Math.min(u,v)
            rgba[j]=b?base+Math.max(0,u-v):u
            rgba[j+1]=b?base+Math.max(0,v-u):u
            rgba[j+2]=b?base+Math.max(0,v-u):u
          }
          rgba[j+3]=255
        }
        ctx.putImageData(image,width*col,height*row)
      },
      save(id){
        const side=cols===4
        const w=side?318:452,h=side?232:325
        const card=document.createElement('canvas')
        card.width=cols*w
        card.height=rows*(h+31)+47
        const c=card.getContext('2d')
        c.fillStyle='#111924'
        c.fillRect(0,0,card.width,card.height)
        c.fillStyle='#eef4fa'
        c.font='16px sans-serif'
        c.fillText(id+'   /   '+(side?'Orange: at most 14 cm of depth. Blue: deeper layers. Grey: no reachable camera.':
          'Worst fixed-projection step. Red: lost coverage. Cyan: gained coverage.'),14,29)
        const dw=right-left+1,dh=bottom-top+1
        const scale=Math.min((w-20)/dw,(h-12)/dh,3)
        for(let i=0;i<rows*cols;i++){
          const col=i%cols,row=Math.floor(i/cols)
          const x=col*w,y=47+row*(h+31)
          c.fillStyle=labels[i]?'#000':'#2e3541'
          c.fillRect(x+1,y,w-2,h)
          c.drawImage(canvas,col*width+left,row*height+top,dw,dh,x+(w-dw*scale)/2,y+(h-dh*scale)/2,dw*scale,dh*scale)
          c.fillStyle='#d9e6f5'
          c.font='14px sans-serif'
          c.fillText(labels[i]??(i*30+'°'),x+12,y+h+20)
        }
        images[id]=card.toDataURL()
      }
    }
  }

  // A virtual probe steps along the horizontal bearing of a real, fixed
  // viewpoint. Preserve the physical eye height and frozen projection so
  // neither the mask alignment nor the gameplay camera leaves that anchor.
  function walk(p,probe=false){
    select(p)
    const {x,z,h,threshold}=p
    const distance=([u,v])=>Math.hypot(u-x,v-z,h/2-floorAt(u,v)-1.65)
    const [a,b]=[p.a,p.b].sort((a,b)=>distance(a)-distance(b))
    const length=Math.hypot(a[0]-b[0],a[1]-b[1])
    const strides=Math.ceil(length*fps/2.55)
    const point=i=>[a[0]+(b[0]-a[0])*i/strides,a[1]+(b[1]-a[1])*i/strides]
    const mid=threshold+(threshold===12?.75:1.)
    let anchor
    for(let i=0;i<=strides;i++){
      const pos=point(i)
      if(probe&&!world.can(...pos))continue
      ensure(world.can(...pos),p.id+' obstacle at '+pos)
      if(!anchor||Math.abs(distance(pos)-mid)<Math.abs(distance(anchor)-mid))anchor=pos
    }
    ensure(anchor&&walker.place(...anchor,0),'Bad projection anchor')
    view()
    uniforms.fixedProjection.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)

    const id=(probe?'virtual-':'')+p.id
    const movingCamera=live&&!probe
    const samples=probe?window.radialPositions(p,camera.position.toArray(),sweep):null
    const steps=probe?samples.length-1:strides
    const dt=probe?null:length/(strides*2.55)
    const virtualCamera=probe?camera.clone():null
    function observe(i,sign){
      if(probe){
        const [u,w,d]=samples[i]
        virtualCamera.position.set(u,camera.position.y,w)
        virtualCamera.lookAt(x,.67*h,z)
        virtualCamera.updateMatrixWorld(true)
        const result=activate(virtualCamera)
        ensure(Math.abs(result.distance-d)<1e-5,id+' distance error')
        return result
      }
      if(!sign){
        ensure(walker.place(...a,0),'Bad walk start')
      }else{
        const ux=sign*(b[0]-a[0])/length,uz=sign*(b[1]-a[1])/length
        const {yaw}=walker
        walker.stick.x=ux*Math.cos(yaw)-uz*Math.sin(yaw)
        walker.stick.y=-ux*Math.sin(yaw)-uz*Math.cos(yaw)
        walker.update(dt)
        const [expectedX,expectedZ]=point(i)
        ensure(Math.hypot(walker.pos.x-expectedX,walker.pos.z-expectedZ)<1e-5,p.id+' path deflection')
      }
      return view()
    }

    let locked=pixels(),prior=pixels(),actual=movingCamera?pixels():null,priorActual=movingCamera?pixels():null
    let previous=observe(0,0)
    render(prior,true)
    if(movingCamera)render(priorActual)
    const chart=sheet(3,2)
    for(const [row,sign] of [1,-1].entries()){
      const direction=sign===1?'out':'in'
      const frames=[],events=[]
      const start=previous,entry=prior.slice()
      let max=null
      for(let i=1;i<=steps;i++){
        const now=observe(sign===1?i:steps-i,sign)
        render(locked,true)
        if(movingCamera)render(actual)
        const fixed=metrics.diff(prior,locked),moving=movingCamera?metrics.diff(priorActual,actual):null
        const frame={i,...now,fixed,moving}
        if(!max||fixed.changedPct>max.fixed.changedPct){
          max=frame
          chart.put(0,row,direction+'  '+previous.distance.toFixed(3)+' m  LOD '+previous.levels,prior)
          chart.put(1,row,direction+'  '+now.distance.toFixed(3)+' m  LOD '+now.levels,locked)
          chart.put(2,row,fixed.changedPct.toFixed(2)+'% changed',prior,locked)
        }
        if(now.levels!==previous.levels)events.push({at:now.distance,from:previous.levels,to:now.levels,i})
        frames.push(frame)
        previous=now
        ;[prior,locked]=[locked,prior]
        ;[priorActual,actual]=[actual,priorActual]
      }
      const changed=frames.filter(f=>f.fixed.changedPct>.05)
      const net=metrics.diff(entry,prior)
      const total=frames.reduce((sum,f)=>sum+f.fixed.changedPixels,0)
      const stats={id,direction,peakPct:max.fixed.changedPct,at:max.distance,
        startLevels:start.levels,endLevels:previous.levels,netPct:net.changedPct,
        churn:net.changedPixels?round(total/net.changedPixels):null,
        peakCoarsePct:Math.max(...frames.map(f=>f.fixed.coarsePct)),
        peakAreaPct:Math.max(...frames.map(f=>Math.abs(f.fixed.areaPct))),
        changingFrames:changed.length,overlapFrames:frames.filter(f=>f.levels.includes('+')).length,
        changeRange:changed.length?[changed[0].distance,changed.at(-1).distance]:null,
        movingP95:movingCamera?percent(frames.map(f=>f.moving.changedPct),.95):null,
        movingMax:movingCamera?Math.max(...frames.map(f=>f.moving.changedPct)):null}
      ensure(!movingCamera||stats.movingMax>0,'Motion did not reach the mask target')
      console.log('canopy:',id,direction,JSON.stringify(stats))
      const output=probe?virtual:traces
      output.push({stats,events,anchor:anchor.map(round),start,dt,frames})
    }
    chart.save(id)
  }

  // Choose the closest reachable viewpoint to each azimuth. Keep a fixed
  // distance band per study and prefer the path or bridge over unpaved land.
  function bearings(p,band){
    select(p)
    const {x,z,h}=p
    const chart=sheet(4,3)
    let hits=0
    const front=pixels(),back=pixels(),normals=pixels()
    for(let k=0;k<12;k++){
      const options=[]
      for(let angle=-14;angle<=14;angle+=2)for(let dr=-4;dr<=6;dr+=.5){
        const a=(k*30+angle)*Math.PI/180
        const r=Math.sqrt((band+dr)**2-(h/2-1.65)**2)
        const u=x+r*Math.cos(a),v=z+r*Math.sin(a)
        if(!world.can(u,v))continue
        const paved=onDeck(u,v)||onTerrace(u,v)||pathDistance(u,v)<1.1
        const cost=Math.abs(angle)*.19+Math.abs(dr)+(paved?0:2.5)
        options.push({cost,position:[u,v]})
      }
      const point=options.sort((a,b)=>a.cost-b.cost)
        .find(o=>window.fixture.route(...o.position,window.fixture.sites[0]).length)?.position
      if(!point)continue
      ensure(walker.place(...point,0),'Bad side sample')
      const pose=view()
      render(front)
      render(back,false,true)
      render(normals,false,false,true)
      const span=uniforms.sampleRange.value.y
      const measure=metrics.depth(front,back,span)
      const metres=pose.distance*2*Math.tan(Math.PI/6)/height
      const area=round(measure.pixels*metres**2)
      const facets=metrics.facet(front,back,normals,span,pose.distance,metres)
      sides.push({id:p.id,band,sector:k*30,...pose,...measure,...facets,area})
      const caption=k*30+'°    thin '+measure.thinPct.toFixed(1)+'%    flat '+facets.facetPct.toFixed(1)+'%'
      chart.put(k%4,Math.floor(k/4),caption,front,back,span)
      hits++
    }
    ensure(hits>=3,'Not enough directions for '+p.id+'/'+band)
    chart.save(p.id+'-sides-'+band)
  }
  if(pan)for(const p of paths)walk(p)
  if(depth){
    const done=new Set()
    for(const p of paths){
      const key=[p.x,p.z].join(',')
      if(done.has(key))continue
      done.add(key)
      for(const band of [21,43])bearings(p,band)
    }
  }
  if(sweep)for(const p of paths)walk(p,true)
  const peak=list=>Math.max(0,...list)
  const summary={draws,samples,eyeError,sideViews:sides.length,
    peakSwitchPct:peak(traces.map(t=>t.stats.peakPct)),peakCoarsePct:peak(traces.map(t=>t.stats.peakCoarsePct)),
    medianThinPct:depth?percent(sides.map(s=>s.thinPct),.5):null,
    medianFacetPct:depth?percent(sides.map(s=>s.facetPct),.5):null,
    medianDepth:depth?percent(sides.map(s=>s.medianMetres),.5):null}
  if(sweep)summary.virtualPeakPct=peak(virtual.map(t=>t.stats.peakPct))
  target.dispose()
  renderer.dispose()
  return {images,summary,traces,sides,virtual}
}

