// node tests/dragonflies.mjs checks --audit --perf --ripples red amber dip last far
// node tests/dragonflies.mjs still --audit --quiet --touch natural far
// Inspect the pair of Blender assets with the scene's real colours,
// reflection, wind and 1.65 m walker. Narrow lenses are optical diagnostics.
import {session} from './stability.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const [label='flight',...args]=process.argv.slice(2)
const option=(key,def)=>args.find(s=>s.startsWith('--'+key+'='))?.slice(key.length+3)??def
const stage=option('stage','')
const folder=stage?'screens/dragon15'+stage:'src'
const glb=stage?folder+'/dragonflies.glb':'public/models/dragonflies.glb'
const touch=args.includes('--touch'),quiet=args.includes('--quiet')
const scenarios=args.filter(s=>!s.startsWith('--'))
assert(/^[a-zA-Z0-9_-]+$/.test(label)&&/^[a-zA-Z0-9_-]*$/.test(stage))
const virtual=process.cwd().replaceAll('\\','/')+'/src/dragon15sample.js'
const plugins=[{
  name:'dragonfly-study',enforce:'pre',
  resolveId(id){if(id==='virtual:skimmer')return virtual},
  load(id){
    if(id!==virtual)return
    return readFileSync(folder+'/dragonflies.js','utf8')
      .replace("import.meta.env.BASE_URL+'models/dragonflies.glb'","'/"+glb+"'")
      .replaceAll("from './","from '/src/")
  },
  transform(source,id){
    if(!/[/\\]src[/\\]main\.js$/.test(id))return
    // Only this private server installs the diagnostic clock. If the garden
    // has already been integrated, intercept its real module instead.
    if(source.includes('dragonflies(scene)')){
      if(stage)source=source.replace("from './dragonflies.js'","from 'virtual:skimmer'")
      const init=/const\s+runSkimmer\s*=\s*await\s+dragonflies\(scene\)/
      const hook=/runSkimmer\(camera,\s*now\*\.001,\s*dt,\s*sky\.uniforms\)/
      assert(init.test(source)&&hook.test(source),'Live skimmer call changed')
      return source.replace(init,match=>match+'\n'+driver)
        .replace(hook,'testStep(camera,now*.001,dt,sky.uniforms)')
    }
    const hook='const ready=sky.update(now*.001,dt,glass?.ready(sky.mode))'
    assert(source.includes(hook))
    source="import {dragonflies} from 'virtual:skimmer'\n"+source
    return source.replace('lotus(scene)','lotus(scene)\nconst runSkimmer=await dragonflies(scene)\n'+driver)
      .replace(hook,hook+'\n  testStep(camera,now*.001,dt,sky.uniforms)')
  },
  configureServer(server){
    server.middlewares.use((req,res,next)=>{
      if(req.url!=='/'+glb)return next()
      res.setHeader('Content-Type','model/gltf-binary')
      res.end(readFileSync(glb))
    })
  }
}]
const driver=[
  "const hideInsects={rain:{value:1},night:{value:0},morning:{value:0},evening:{value:0}}",
  "const study=window.flightStudy={t:0,active:true,update:runSkimmer,last:null}",
  "study.draw=()=>draw(scene,0)",
  "function testStep(cam,t,dt,weather){",
  " if(!study.active)return runSkimmer(cam,t,dt,hideInsects)",
  " if(study.t===null)return study.last=runSkimmer(cam,t,dt,weather)",
  " runSkimmer(cam,t,0,hideInsects)",
  " return study.last=runSkimmer(cam,t,study.t,weather)",
  "}"
].join('\n')
const locations={
  red:[-20,3.45,1.92,'朱红',0],
  redside:[-22.4,3.67,2.04,'朱红',0],
  patrol:[-20,3.45,2.1,'朱红',13.46],
  amber:[-25,0,2.22,'金黄',0],
  gold:[-22.4,3.67,1.42,'金黄',0],
  launch:[-25,0,2.47,'金黄',5.03],
  pass:[-20,3.45,1.73,'金黄',6.49],
  hover:[-19.05,3.45,3.44,'金黄',9.663],
  dip:[-19.05,3.45,3.83,'金黄',10.2295],
  splash:[-19.05,3.45,4.28,'金黄',12.4925],
  last:[-19.05,3.45,4.28,'金黄',14.7555],
  tip:[-20,3.45,14,'朱红',0],
  natural:[-20,3.45,60,'朱红',0],
  bridge:[-24.7,4,60,'朱红',0],
  water:[-19.05,3.45,60,'金黄',10.2295],
  far:[5,22,60,'朱红',12.4]
}
if(!scenarios.length)scenarios.push('natural','tip','red','amber','hover','dip','water')
await session('dragon15'+label,async(page,files)=>{
  await page.evaluate(()=>garden.renderer.setPixelRatio(1.36))
  const views=[]
  for(const id of scenarios){
    assert(locations[id],'Unknown view '+id)
    const sample=await page.evaluate(async({id,settings})=>{
      const {scene,walker,camera,orientation,renderer,three:T}=garden
      const [x,z,fov,tag,t]=settings
      const frame=()=>new Promise(requestAnimationFrame)
      flightStudy.t=t
      if(!walker.place(x,z,0,0))throw Error('Blocked camera at '+[x,z])
      for(let k=0;k<4;k++)await frame()
      const root=scene.getObjectByName('赤蜻 · '+tag)
      const target=root.localToWorld(new T.Vector3(0,.004,.008))
      const pitch=-Math.atan2(camera.position.y-target.y,Math.hypot(target.x-x,target.z-z))
      const view=id==='bridge'?[-24.7,4,-10,-3,.055]:[x,z,target.x,target.z,pitch]
      walker.place(...orientation(view))
      camera.fov=fov===60?Math.min(82,60+40*Math.max(0,1-camera.aspect)):fov
      camera.updateProjectionMatrix()
      for(let j=0;j<6;j++)await frame()
      const sample=inspectGarden.sample()
      const fly=scene.children.filter(o=>o.name.startsWith('赤蜻 · '))
      let calls=0,tris=0
      const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4()
        .multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      for(const insect of fly)if(insect.visible)for(const part of insect.children){
        if(!frustum.intersectsObject(part))continue
        calls++
        tris+=part.geometry.index.count/3
      }
      return {id,ring:flightStudy.last,calls,tris,visible:root.visible,eye:camera.position.y-walker.pos.y,
        at:root.position.toArray(),eyePoint:camera.position.toArray(),sample}
    },{id,settings:locations[id]})
    console.log(id,sample.calls,sample.tris,sample.ring??'-',sample.at.map(a=>+a.toFixed(4)))
    assert(Math.abs(sample.eye-1.65)<1e-6)
    if(id==='far')assert(!sample.visible)
    if(quiet)assert(!sample.ring)
    views.push(sample)
    await page.screenshot({path:files+'/'+id+'.jpg',quality:97})
  }
  const ripples=args.includes('--ripples')?await rippleStudy(page,files):null
  const cost=args.includes('--perf')?await page.evaluate(flightCost):null
  if(cost)console.log(JSON.stringify(cost))
  const audit=args.includes('--audit')?await page.evaluate(auditFlight):null
  if(audit){
    console.log(JSON.stringify(audit))
    assert(audit.rain&&audit.night)
    assert.deepEqual(audit.issues,[])
    assert(audit.feet.flat().every(d=>d!==null&&d<=.025&&d>-.4))
    assert(audit.deck>.25&&audit.vegetation>0&&audit.pair>.175)
    assert(audit.water>.004&&audit.minimumWing>.003)
    assert(audit.maximumSpeed<4)
    assert.equal(audit.dips,quiet?0:3)
    assert(audit.eventError<.00065)
    if(!quiet){
      assert(audit.signal>0)
      const sites=[[-19.049,2.035],[-18.813,2.273],[-18.964,1.781]]
      for(const [i,pulse] of audit.events.entries()){
        const expected=4.33+4.768+(i+.487)*2.263
        assert(Math.abs(pulse.start-expected)<1./120)
        assert(Math.hypot(pulse.x-sites[i][0],pulse.z-sites[i][1])<.0005)
        assert(Math.abs(pulse.end-1.16)<1./120)
      }
    }
  }
  return {views,source:folder,quiet,audit,cost,ripples}
},{width:touch?390:1280,height:touch?844:800,touch,plugins,
  configure:page=>{
    page.on('pageerror',error=>console.warn(error))
    page.on('console',m=>{if(m.type()==='error')console.warn(m.text().slice(0,300))})
    return page.emulateMedia({reducedMotion:quiet?'reduce':'no-preference'})
  }})

// The live main.js hook supplies the impact vector. Render the exact same
// frame with only that vector disabled, then enabled, then disabled again.
// Project changed pixels onto the pond to measure the advancing wavefront.
async function rippleFrame({x,z,t,age,lens,save}){
  const {camera,renderer,sky,walker,orientation,three:T}=garden
  const {waterY}=await import('/src/plan.js')
  const frame=()=>new Promise(requestAnimationFrame)
  const px=-19.05,pz=3.45
  const pitch=-Math.atan2(1.77-waterY,Math.hypot(x-px,z-pz))
  if(!walker.place(...orientation([px,pz,x,z,pitch])))throw Error('Blocked camera at bridge bend')
  camera.fov=lens
  camera.updateProjectionMatrix()
  flightStudy.t=t
  for(let i=0;i<4;i++)await frame()
  const material=sky.water.material
  const signal=flightStudy.last?.slice()??null
  const actual=material.uniforms.skimmerImpact.value.toArray()
  const gl=renderer.getContext()
  const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
  const aperture=Math.min(width,height,Math.ceil(height*(lens>=60 ? .21 : .52))*2)
  const left=Math.floor((width-aperture)/2),bottom=Math.floor((height-aperture)/2)
  const read=()=>{
    const pixels=new Uint8Array(aperture*aperture*4)
    flightStudy.draw()
    gl.readPixels(left,bottom,aperture,aperture,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    return pixels
  }
  const encode=()=>save?renderer.domElement.toDataURL('image/jpeg',.966).split(',')[1]:null
  const first=read()
  const on=encode()
  sky.touchWater(null)
  const still=read()
  const off=encode()
  sky.touchWater(signal)
  const second=read()
  if(gl.getError()!==gl.NO_ERROR)throw Error('Failed water readback')
  const e=camera.matrixWorld.elements,p=camera.projectionMatrix.elements
  let count=0,clear=0,peak=0,outside=0,variance=0,weight=0,radius=0
  let a=0,b=0,c=0,d=0,h=0,g=0,f=0,r=0
  const expected=.239*Math.max(0,age)
  for(let j=0;j<aperture;j++){
    const v=(2*(j+bottom+.5)/height-1)/p[5]
    for(let i=0;i<aperture;i++){
      const k=(i+j*aperture)*4
      let delta=0
      for(let q=k;q<k+3;q++){
        variance=Math.max(variance,Math.abs(first[q]-second[q]))
        delta=Math.max(delta,Math.abs(still[q]-first[q]))
      }
      if(delta<2)continue
      const u=(2*(i+left+.5)/width-1)/p[0]
      const scale=(waterY-e[13])/(u*e[1]+v*e[5]-e[9])
      const dx=e[12]+scale*(u*e[0]+v*e[4]-e[8])-x
      const dz=e[14]+scale*(u*e[2]+v*e[6]-e[10])-z
      const rr=dx*dx+dz*dz
      const dist=Math.sqrt(rr)
      if(Math.abs(dist-expected)>.09)outside++
      count++
      if(delta>=4)clear++
      peak=Math.max(peak,delta)
      const w=delta
      weight+=w
      radius+=w*dist
      a+=w*dx
      b+=w*dz
      c+=w*dx*dx
      d+=w*dz*dz
      h+=w*dx*dz
      f+=w*dx*rr
      g+=w*dz*rr
      r+=w*rr
    }
  }
  // Weighted least-squares circle fit, relative to the reported tail tip.
  let center=null
  if(weight>0){
    c-=a*a/weight
    d-=b*b/weight
    h-=a*b/weight
    f-=a*r/weight
    g-=b*r/weight
    const det=2*(c*d-h*h)
    if(det>1.e-12)center=[(f*d-g*h)/det,(g*c-f*h)/det]
  }
  return {age,lens,actual,signal,expected,variance,weight,count,clear,peak,outside,
    eye:camera.position.y-walker.pos.y,
    radius:weight?radius/weight:null,center,on,off}
}

async function rippleStudy(page,files){
  const samples=[]
  const natural=await page.evaluate(()=>Math.min(82,60+Math.max(0,1-garden.camera.aspect)*40))
  for(const [site,[x,z]] of [[-19.049,2.035],[-18.813,2.273],[-18.964,1.781]].entries()){
    const start=4.33+4.768+(site+.487)*2.263
    const rows=[]
    for(const [age,lens] of [[-.024,natural],[.018,natural],[.096,natural],[.26,natural],
      [.507,natural],[.782,natural],[1.05,natural],[1.145,natural],[1.18,natural],[.091,16],[.26,16]]){
      const save=age===.26||lens===16
      const frame=await page.evaluate(rippleFrame,{x,z,t:start+age,age,lens,save})
      const {on,off,...row}=frame
      rows.push(row)
      if(save){
        const path=files+'/pulse'+(site+1)+'-'+Math.round(lens)+'-'+Math.round(age*1000)
        writeFileSync(path+'.jpg',Buffer.from(on,'base64'))
        writeFileSync(path+'-still.jpg',Buffer.from(off,'base64'))
      }
      const drift=row.center?Math.hypot(...row.center):0
      console.log('pulse',site+1,Math.round(lens),age,row.count,row.clear,row.peak,row.variance,row.outside,
        Math.round(row.radius*1000),Math.round(drift*1000))
      assert(Math.abs(row.eye-1.65)<1.e-5)
      assert(row.variance<4,'Water frame changed during the paired readback')
      if(quiet||age<0||age>=1.16){
        assert.equal(row.signal,null)
        assert.equal(row.actual[3],0)
        assert.equal(row.clear,0)
        continue
      }
      assert(row.signal&&row.actual.every((v,i)=>Math.abs(v-row.signal[i])<1.e-6))
      assert(Math.hypot(row.signal[0]-x,row.signal[1]-z)<.0001)
      assert(Math.abs(row.signal[2]-age)<1.e-5&&row.signal[3]>.2)
      if(age>=.09&&age<.8){
        assert(row.clear>60&&row.peak>=5,'Near-camera wavefront not visible')
        assert(row.center&&drift<.026,'Rendered ring is off centre')
        assert(Math.abs(row.radius-row.expected)<.028,'Unexpected expansion speed')
        assert(row.outside<Math.max(10,row.count*.01),'Wave beyond local contact')
      }
    }
    if(!quiet){
      const normal=rows.filter(r=>r.lens===natural)
      const at=t=>normal.find(r=>r.age===t)
      const crest=at(.26),late=at(1.05),end=at(1.145)
      assert(at(.507).radius>crest.radius&&at(.782).radius>at(.507).radius)
      // For an expanding ring the illuminated area grows with radius.
      // Compare the residual per unit circumference, not the raw total.
      const density=row=>row.weight/Math.max(.015,row.expected)
      assert(density(late)<density(crest)*.84,'Ripple failed to attenuate')
      assert(density(end)<density(crest)*.08,'Ripple remained at expiry')
    }
    samples.push({site:site+1,x,z,start,rows})
  }
  return samples
}

async function flightCost(){
  const {scene,camera,walker,renderer,orientation}=garden
  const next=()=>new Promise(requestAnimationFrame)
  const rows=[]
  walker.place(...orientation([-20,3.45,-21,1.95,-.578]))
  camera.fov=60
  camera.updateProjectionMatrix()
  flightStudy.t=null
  for(const active of [false,true,true,false]){
    flightStudy.active=active
    for(let i=0;i<16;i++)await next()
    const values=[]
    let start=await next(),t=start,triangles=0,calls=0
    do{
      const last=t
      t=await next()
      values.push(t-last)
      triangles+=renderer.info.render.triangles
      calls+=renderer.info.render.calls
    }while(t-start<3500)
    values.sort((a,b)=>a-b)
    const n=values.length
    rows.push({active,n,ms:t-start,fps:n*1000/(t-start),p95:values[Math.floor(.95*n)],
      calls:Math.round(calls/n),triangles:Math.round(triangles/n),long:values.filter(v=>v>100).length})
    inspectGarden.sample()
  }
  flightStudy.active=true
  flightStudy.t=0
  return rows
}

async function auditFlight(){
  const {scene,three:T,walker,orientation,camera}=garden
  const {breezeUniforms:b}=await import('/src/wind.js')
  const {waterY,onDeck,inPond}=await import('/src/plan.js')
  walker.place(...orientation([-20,3.45,-21,1.95,-.48]))
  camera.fov=60
  camera.updateProjectionMatrix()
  await new Promise(requestAnimationFrame)
  const {update}=flightStudy
  const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches
  const light={rain:{value:0},night:{value:0},morning:{value:0},evening:{value:0}}
  const groups=scene.children.filter(o=>o.name.startsWith('赤蜻 · '))
  const prev=groups.map(o=>o.position.clone())
  const V=T.Vector3
  const m=new T.Matrix4(),v=new V()
  const support=[null,null],cells=[]
  scene.updateMatrixWorld(true)
  for(const o of scene.children){
    if(!o.name.startsWith('lotus-'))continue
    for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,m)
      m.premultiply(o.matrixWorld)
      const c=new V().setFromMatrixPosition(m)
      if(c.x< -24.7||c.x> -17.6||c.z< -2||c.z>3.5)continue
      const k=o.name==='lotus-bud'&&Math.hypot(c.x+21,c.z-1.95)<.001?0:
        o.name==='lotus-pod'&&Math.hypot(c.x+22.8,c.z-.42)<.001?1:-1
      const box=new T.Box3()
      const p=o.geometry.attributes.position
      for(let j=0;j<p.count;j++)box.expandByPoint(v.fromBufferAttribute(p,j).applyMatrix4(m))
      const swell=.071*T.MathUtils.smoothstep(box.max.y-waterY,.053,1.42)
      if(k>=0)support[k]={o,i,highest:box.max.y}
      // Only X and Z bend by centimetres. The vertical shortening of
      // a petiole in wind.js stays below 4 mm at maximum strength.
      box.expandByVector(new V(.042+swell,.046,.042+swell))
      cells.push({box,radius:.042+swell,k,name:o.name+'#'+i,
        matrix:m.clone(),shape:o.geometry})
    }
  }
  function hidden(key){
    light[key].value=1
    const result=update(camera,0,10.2295,light)
    light[key].value=0
    return !result&&!groups.some(o=>o.visible)
  }
  const rain=hidden('rain'),night=hidden('night')
  b.windStrength.value=0
  update(camera,0,0,light)
  const ray=new T.Raycaster(new V(),new V(0,-1,0),0,.05)
  const feet=[]
  for(const [j,g] of groups.entries()){
    g.updateMatrixWorld(true)
    const p=g.children.find(o=>o.name.endsWith('Body')).geometry.attributes.position
    const pos=[]
    for(let i=0;i<p.count;i++)if(p.getY(i)<.00055)pos.push(new V().fromBufferAttribute(p,i))
    const gaps=[]
    for(const side of [-1,1])for(const z of (j===0?[-.000432,.000064,.00056]:[-.000835,.000125,.001086])){
      const claw=pos.filter(q=>side*q.x>0&&Math.abs(q.z-z)<.00015).sort((a,b)=>a.y-b.y)[0]
      const toe=claw.clone().applyMatrix4(g.matrixWorld)
      ray.ray.origin.set(toe.x,toe.y+.025,toe.z)
      const {o,i}=support[j]
      const hit=ray.intersectObject(o).find(h=>h.instanceId===i)
      gaps.push(hit?+(1000*(toe.y-hit.point.y)).toFixed(3):null)
    }
    feet.push(gaps)
  }
  const nearest=new V()
  function clearance(item,center){
    const coarse=item.box.distanceToPoint(center)
    if(coarse>.005)return coarse
    if(!item.tris){
      const p=item.shape.attributes.position,index=item.shape.index?.array
      const v=Array.from({length:p.count},(_,j)=>new V().fromBufferAttribute(p,j).applyMatrix4(item.matrix))
      item.tris=[]
      for(let n=0;n<(index?.length??v.length);n+=3){
        item.tris.push(new T.Triangle(v[index?.[n]??n],v[index?.[n+1]??n+1],v[index?.[n+2]??n+2]))
      }
    }
    let closest=Infinity
    for(const triangle of item.tris){
      triangle.closestPointToPoint(center,nearest)
      closest=Math.min(closest,nearest.distanceToSquared(center))
    }
    return Math.sqrt(closest)-item.radius
  }
  let edge=100,vegetation=100,pair=100,slowest=0,water=100,eventError=0,minimumWing=100
  let dips=0,last=-1,signal=0,issues=[],events=[]
  const count=4096
  const start=performance.now()
  b.windStrength.value=quiet?0:1
  for(let i=0;i<count;i++){
    const t=i/120
    b.gardenTime.value=t
    const wave=update(camera,t,1/120,light)
    if(wave){
      if(last<0||wave[2]<last){
        dips++
        events.push({start:t+1/120-wave[2],x:wave[0],z:wave[1]})
      }
      events.at(-1).end=wave[2]
      last=wave[2]
      if(wave[2]<.02){
        const g=groups[1]
        const tip=new V(0,.00505,.03454).applyQuaternion(g.quaternion).add(g.position)
        eventError=Math.max(eventError,Math.hypot(tip.x-wave[0],tip.z-wave[1],tip.y-waterY))
        signal++
      }
    }
    pair=Math.min(pair,groups[0].position.distanceTo(groups[1].position)-.084)
    for(const [j,g] of groups.entries()){
      const {x,y,z}=g.position
      if(i>0)slowest=Math.max(slowest,g.position.distanceTo(prev[j])*120)
      prev[j].copy(g.position)
      edge=Math.min(edge,Math.min(x+23.875,-18.125-x,2.875-z)-.042)
      if(onDeck(x,z,.042)||!inPond(x,z))issues.push([i,j,'deck'])
      for(const item of cells){
        if(item.k===j)continue
        const dist=clearance(item,g.position)
        vegetation=Math.min(vegetation,dist)
        if(dist<.0001&&issues.length<8)issues.push([i,j,item.name])
      }
      const holder=support[j]
      if(y<waterY+.065||y<holder.highest+.044){
        g.updateMatrixWorld(true)
        for(const wing of g.children){
          const p=wing.geometry.attributes.position
          if(wing.name.endsWith('Body'))continue
          const e=wing.matrixWorld.elements
          for(let k=0;k<p.count;k++){
            const h=e[1]*p.getX(k)+e[5]*p.getY(k)+e[9]*p.getZ(k)+e[13]
            water=Math.min(water,h-waterY)
            if(g.position.distanceToSquared(new V(j?-22.775:-21.014,holder.highest,j?.415:2.002))<.12*.12)
              minimumWing=Math.min(minimumWing,h-holder.highest)
          }
        }
      }
    }
  }
  const inspectMs=performance.now()-start
  const t0=performance.now()
  for(let i=0;i<12000;i++)update(camera,i/60,1/60,light)
  const microseconds=(performance.now()-t0)/12
  return {count,inspectMs,microseconds,quiet,rain,night,feet,cells:cells.length,vegetation,pair,
    deck:edge,maximumSpeed:slowest,water,minimumWing,dips,eventError,signal,events,issues:issues.slice(0,8)}
}
