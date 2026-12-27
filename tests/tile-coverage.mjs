// node tests/tile-coverage.mjs [--json]
// node tests/tile-coverage.mjs --hill=screens/island20A/hill_pavilions.glb --strict
// Node 24. Real asset geometry, assembly transforms and material hooks. No
// image fetches or GL context. Areas are model surface areas, not pixels.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {partitions,passages} from '../src/estate.js'
import {resolve} from 'node:path'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const json=process.argv.includes('--json')
const strict=process.argv.includes('--strict')
const hill=process.argv.find(s=>s.startsWith('--hill='))?.slice(7)??'public/models/hill_pavilions.glb'
assert(/\.glb$/i.test(hill),'--hill expects the path to a GLB file')
const started=performance.now()
globalThis.self=globalThis
// Read embedded atlas dimensions from the real image header. No pixel
// decoding is needed to measure texel densities and world-space coverage.
globalThis.createImageBitmap=async blob=>{
  const b=Buffer.from(await blob.arrayBuffer())
  if(b[0]===137&&b[1]===80)return {width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}}
  if(b.readUInt16BE(0)===0xffd8){
    for(let i=2;i+9<b.length;){
      if(b[i++]!==255)break
      const marker=b[i++],n=b.readUInt16BE(i)
      if(n<2)break
      if([192,193,194,195].includes(marker))return {width:b.readUInt16BE(i+5),height:b.readUInt16BE(i+3),close(){}}
      i+=n
    }
  }
  return {width:0,height:0,close(){}}
}
globalThis.ProgressEvent=class{constructor(t,opt){Object.assign(this,opt)}}
globalThis.matchMedia=()=>({matches:false})
globalThis.innerWidth=1440
globalThis.location={search:''}
globalThis.Image=class{async decode(){}}
const root=new URL('../',import.meta.url)
const source=new URL('src/',root)
const hooks=registerHooks({
  load(url,context,next){
    const m=next(url,context)
    if(!url.startsWith(source.href)||!url.endsWith('.js'))return m
    let text=m.source.toString()
    // Build the same shared material maps as the browser, but without
    // decoding bitmaps. Track the original ordered emissions of each cap.
    if(url.endsWith('/surfaces.js'))text=text.replace("if(typeof document!=='undefined')for","for")
    if(url.endsWith('/walls.js')){
      const tag=(a,b)=>{
        assert(text.includes(a),'Review wall fixture: '+a)
        text=text.replace(a,b)
      }
      tag('const xyz = [], uv = [],','let roofStart=-1;const pieces=[],perimeter=[];const mark=()=>{roofStart=indices.length}\n'+
        'const trace=(type,fn)=>(...args)=>{const i=indices.length;fn(...args);pieces.push([i,indices.length,type,!!args[4]])}\n'+
        'const xyz = [], uv = [],')
      tag('function tiles(){part=1}', 'function tiles(){mark();part=1}')
      tag('  wall.tiles()', "  group.userData.cover=divider?'divider':'panel-'+[originX,originZ,start,end].join('_')\n  wall.tiles()")
      tag('    work.tiles()', "    group.userData.cover='passage-'+i\n    work.tiles()")
      tag('  roof.tiles()', "  group.userData.cover=name||'gallery'\n  roof.tiles()")
      tag('  clay.tiles()', "  group.userData.cover='wave'\n  clay.tiles()")
      tag('const mesh = new T.Mesh(g, material)','const mesh = new T.Mesh(g, material)\n    mesh.userData.trace={roofStart,pieces,perimeter}')
      tag('finish, rib, drip, polygon, smooth','finish,mark,perimeter,rib:trace("roll",rib),drip:trace("drip",drip),polygon,smooth')
      tag('const s=i*width\n    const shade=.94','const s=i*width\n    wall.perimeter.push(width)\n    const shade=.94')
    }
    return {...m,source:"import.meta.env={BASE_URL:'public/',DEV:false};\n"+text}
  }
})
const {architecture,loadArchitecture}=await import('../src/architecture.js')
const {walls}=await import('../src/walls.js')
const {wuzhu}=await import('../src/wuzhu.js')
const {hills,eastCourt,orientation,floorAt}=await import('../src/plan.js')
const {WalkWorld}=await import('../src/movement.js')
const {ageBuildings,windowReflections}=await import('../src/patina.js')
const {lanterns}=await import('../src/lanterns.js')
const {ambientVisibility}=await import('../src/skylight.js')
const {timberAge}=await import('../src/timber-age.js')
const {firedClay}=await import('../src/fired-clay.js')
hooks.deregister()
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const b=readFileSync(new URL(url,root))
  return this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
}
const scene=new T.Scene(),world=new WalkWorld()
const data=await loadArchitecture()
const lamps=architecture(scene,world,data)
walls(scene,world)
await wuzhu(scene,world,eastCourt.x,eastCourt.z)
const packet=readFileSync(resolve(hill))
const summit=await new GLTFLoader().parseAsync(packet.buffer.slice(packet.byteOffset,packet.byteOffset+packet.byteLength),'')
for(const h of hills){
  const obj=summit.scene.getObjectByName(h.id)
  obj.position.set(h.x,h.high,h.z)
  obj.material.side=T.DoubleSide
  obj.material.map.anisotropy=8
  obj.castShadow=obj.receiveShadow=true
  scene.add(obj)
}
lanterns(scene,lamps)
const wet={value:0},night={value:0},volume=new T.Data3DTexture()
windowReflections(scene,null,night,wet)
ageBuildings(scene,[new T.Texture(),new T.Texture(),new T.Texture()])
timberAge(scene)
const layer=firedClay(scene,new T.Texture(),wet)
assert.equal(layer.counts.detailed,6)
assert.equal(layer.counts.early,3)
const members=partitions.length+passages.length+1+3+1
assert.equal(layer.counts.coping,members)
scene.add(Object.assign(new T.DirectionalLight(),{castShadow:true}))
ambientVisibility(scene,volume,wet,[volume,volume,new T.Texture()],night,new T.Texture(),wet)
scene.updateMatrixWorld(true)
const tiled=[...data.roofs.values(),...['LiuJiao','wuzhu','xuexiang','daishuang'].map(id=>scene.getObjectByName(id))]
const caps=[]
scene.traverse(o=>{if(o.isMesh&&o.userData.trace?.roofStart>=0)caps.push(o)})
assert.equal(tiled.length,9)
assert.equal(caps.length,members)
assert.equal(new Set(caps.map(wallID)).size,members)
const compact=n=>+n.toFixed(5)
const percent=(n,d)=>d?+(100*n/d).toFixed(2):null
const stamps=new Map(),typesByMesh=new Map()
const roundEnd=id=>id==='xuexiang'||id==='daishuang'
function shaderInfo(o){
  const mat=o.material
  assert(mat.isMeshStandardMaterial&&mat.vertexColors&&mat.map&&o.castShadow&&o.receiveShadow)
  const proto={...T.ShaderLib.standard,uniforms:{}}
  mat.onBeforeCompile(proto)
  assert.equal(proto.uniforms.kilnWet,wet,o.name)
  assert.equal(proto.uniforms.kilnStrength,layer.strength)
  assert(proto.fragmentShader.includes('float waterFilm=')&&proto.vertexShader.includes('vFired=vec4('))
  if(o.userData.trace){
    const clay=o.geometry.getAttribute('clayPart'),index=o.geometry.index
    assert.equal(clay.count,o.geometry.getAttribute('position').count)
    for(let i=0;i<index.count;i++){
      const part=clay.getX(index.getX(i))
      assert.equal(part>0,i>=o.userData.trace.roofStart,'Tagged granite on '+o.name)
      if(i%3!==0)assert.equal(part,clay.getX(index.getX(i-i%3)),'Mixed clay face')
    }
  }
  assert.equal(proto.uniforms.wetness,wet)
  assert(proto.uniforms.skyAccess&&proto.uniforms.bounceField)
  assert(!/\b(?:undefined|NaN)\b/.test(proto.fragmentShader))
  const baseCount=Object.values(mat).filter(x=>x?.isTexture).length
  const hooks=Object.values(proto.uniforms).filter(x=>x?.value?.isTexture).length
  // Account for the sky environment and the garden's directional shadow.
  const samplers=baseCount+hooks+2
  assert(samplers<=16,o.name+' more than sixteen fragment samplers')
  const owners=[]
  scene.traverse(mesh=>{if(mesh.material===mat)owners.push(mesh.name||mesh.parent.name||'wall')})
  const key=mat.customProgramCacheKey()
  return {name:mat.name,textureRepeat:mat.map.repeat.toArray(),samplers,
    pixels:[mat.map.image.width,mat.map.image.height],
    roughness:mat.roughness,normalMap:!!mat.normalMap,weather:!!proto.uniforms.archRain,
    timber:key.match(/-timber-(\w+)/)?.[1]??null,path:!!proto.uniforms.rainRoof,owners}
}
function wallID(obj){
  const key=obj.parent.userData.cover
  assert(key,'Every section must carry a distinct survey ID')
  return key
}
function atlas(id,u,s){
  // Match weathering.js in the gaps. Nominal pan/roll field starts at .018.
  if(s<.41)return 'pan'
  if(s<.647)return 'timber'
  if(s<.744)return 'ridge'
  if(s<.824)return 'plaster'
  if(id==='LiuJiao'||roundEnd(id)){
    // The old UV set reserves U >= .52 for the pale fillet.
    if(u>.5)return 'lime'
    return u>(id==='LiuJiao'?.229:.268)?'drip':'cap'
  }
  // Detailed atlas uses four impressions of each press, on one row.
  return s<.87?'lime':u<.5?'cap':'drip'
}
function wallTags(o){
  const {roofStart,pieces}=o.userData.trace
  assert(Number.isInteger(roofStart/3))
  const t=Array(o.geometry.index.count/3).fill('other')
  t.fill('coping',roofStart/3)
  for(const [start,end,kind,tip] of pieces){
    assert(start>=roofStart)
    t.fill(kind,start/3,end/3)
    if(kind==='roll'&&tip)t.fill('mouth',start/3+8,end/3)
  }
  return t
}
const protectedKeys=new Set(['other','timber','plaster'])
const tileKeys=new Set(['pan','cap','drip','lime','ridge','roll','mouth','coping'])
// The fraction of a triangle below a given band edge for an affine UV.
function below(x,a,b,c){
  if(x<=a)return 0
  if(x>=c)return 1
  if(x<b)return (x-a)**2/((b-a)*(c-a))
  return 1-(c-x)**2/((c-a)*(c-b))
}

// Rejoin split normals at exactly coincident exported positions. Separate
// the two classes of fired clay, even where their lips touch. Procedural
// tips have distinct emission ranges, including the shared mortar joint.
function stampGroups(xyz,n,wall){
  const parent=new Int32Array(n).fill(-1),types=[],welded=new Map(),boxes=new Map()
  const root=i=>{
    while(parent[i]!==i){
      parent[i]=parent[parent[i]]
      i=parent[i]
    }
    return i
  }
  function node(i,kind){
    if(parent[i]===-1){
      const key=kind+' '+xyz[i*3]+' '+xyz[i*3+1]+' '+xyz[i*3+2]
      if(!welded.has(key))welded.set(key,i)
      parent[i]=welded.get(key)
      types[i]=kind
    }
    return root(i)
  }
  function add(kind,i,l,m){
    if(wall)return
    const a=node(i,kind)
    parent[node(l,kind)]=a
    parent[node(m,kind)]=a
  }
  function finish(o){
    const v=new T.Vector3()
    if(wall){
      for(const [start,end,part,tip] of o.userData.trace.pieces){
        if(part==='roll'&&!tip)continue
        const first=start+(part==='roll'?24:0)
        const box=new T.Box3()
        for(let j=first;j<end;j++)box.expandByPoint(v.fromArray(xyz,o.geometry.index.getX(j)*3))
        boxes.set(start,{kind:part==='roll'?'mouth':'drip',box})
      }
    }else for(let i=0;i<n;i++){
      if(parent[i]<0)continue
      const r=root(i)
      if(!boxes.has(r))boxes.set(r,{kind:types[i],box:new T.Box3()})
      boxes.get(r).box.expandByPoint(v.fromArray(xyz,i*3))
    }
    const result={}
    for(const {kind,box} of boxes.values()){
      const list=result[kind]??=[]
      list.push({center:box.getCenter(new T.Vector3()),extent:box.getSize(new T.Vector3())})
    }
    return result
  }
  return {add,finish}
}
function scan(o,far=false){
  const wall=!!o.userData.trace,id=wall?wallID(o):o.name
  const types=wall?wallTags(o):null
  const g=o.geometry
  const {position:p,uv,normal,color}=g.attributes
  assert(g.index&&normal.count===p.count&&uv.count===p.count&&color.count===p.count)
  const {map}=o.material
  if(!wall)assert(map.repeat.x===16&&map.repeat.y===1&&!map.flipY)
  const samples={}
  const u=new Float64Array(p.count),s=new Float64Array(p.count)
  const kind=[]
  const xyz=new Float64Array(p.count*3)
  const faceTypes=Array(g.index.count/3)
  const groups=far?null:stampGroups(xyz,p.count,wall)
  const v=new T.Vector3()
  for(let i=0;i<p.count;i++){
    u[i]=uv.getX(i)*map.repeat.x
    s[i]=wall?uv.getY(i)*map.repeat.y:1-uv.getY(i)*map.repeat.y
    if(!wall)kind.push(atlas(id,u[i],s[i]))
    v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)
    assert(Number.isFinite(v.x+v.y+v.z+u[i]+s[i]))
    v.toArray(xyz,i*3)
  }
  const stats={count:0,area:0,tile:0,tileArea:0,flat:0,badUV:0,plasterBleed:0,other:0}
  const mixed={}
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  for(let j=0;j<g.index.count;j+=3){
    const i=g.index.getX(j),l=g.index.getX(j+1),m=g.index.getX(j+2)
    assert(i<p.count&&l<p.count&&m<p.count)
    a.fromArray(xyz,3*i)
    b.fromArray(xyz,3*l)
    c.fromArray(xyz,3*m)
    const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y)
    const area=b.sub(a).cross(c.sub(a)).length()*.5
    const du=Math.abs((u[l]-u[i])*(s[m]-s[i])-(u[m]-u[i])*(s[l]-s[i]))
    const type=wall?types[j/3]:kind[i]===kind[l]&&kind[i]===kind[m]?kind[i]:'mixed'
    faceTypes[j/3]=type
    if(type==='cap'||type==='drip'||type==='mouth')groups?.add(type,i,l,m)
    if(type==='mixed'){
      const key=[...new Set([kind[i],kind[l],kind[m]])].sort().join('/')
      mixed[key]=(mixed[key]??0)+1
      const band=[s[i],s[l],s[m]].sort((a,b)=>a-b)
      stats.plasterBleed+=area*(below(.826,...band)-below(.743,...band))
    }
    const sample=samples[type]??={count:0,area:0,minY:Infinity,maxY:-Infinity,
      minS:Infinity,maxS:-Infinity,minU:Infinity,maxU:-Infinity,flat:0,uvZero:0,zeroArea:0,uvArea:0}
    sample.count++
    sample.area+=area
    sample.minY=Math.min(sample.minY,lo)
    sample.maxY=Math.max(sample.maxY,hi)
    sample.minS=Math.min(sample.minS,s[i],s[l],s[m])
    sample.maxS=Math.max(sample.maxS,s[i],s[l],s[m])
    sample.minU=Math.min(sample.minU,u[i],u[l],u[m])
    sample.maxU=Math.max(sample.maxU,u[i],u[l],u[m])
    sample.uvArea+=du/2
    if(area<1e-10)sample.flat++
    else if(du<1e-12){
      sample.uvZero++
      sample.zeroArea+=area
    }
    stats.count++
    stats.area+=area
    if(tileKeys.has(type)){
      stats.tile++
      stats.tileArea+=area
      if(area<1e-10)stats.flat++
      else if(du<1e-12)stats.badUV+=area
    }else if(protectedKeys.has(type))stats.other++
  }
  assert.equal(stats.count,stats.tile+stats.other+(samples.mixed?.count??0))
  if(!far){
    stamps.set(id,groups.finish(o))
    typesByMesh.set(o,faceTypes)
  }
  stats.plasterBleed=compact(stats.plasterBleed)
  stats.coverPct=percent(stats.tileArea,stats.area)
  stats.uvPct=percent(stats.tileArea-stats.badUV,stats.tileArea)
  stats.area=compact(stats.area)
  stats.tileArea=compact(stats.tileArea)
  stats.badUV=compact(stats.badUV)
  for(const row of Object.values(samples))for(const k in row)row[k]=compact(row[k])
  return {id,...stats,samples,mixed,shader:shaderInfo(o)}
}
const close=[...tiled,...caps].map(o=>scan(o))
// Every old cap ends in a return ring 47 mm behind its face. Test a
// candidate UV repair on paper only. None of these vertices may be shared
// by an untouched ridge, fascia or truss, and no triangle can collapse.
function shellDiagnostic(o){
  const {index,attributes:{position:p,uv}}=o.geometry
  const selected=typesByMesh.get(o)
  const front=new Map(),used=new Set(),triangles=[]
  const u=i=>uv.getX(i)*16,s=i=>1-uv.getY(i)
  for(let j=0;j<index.count;j+=3){
    const row=[0,1,2].map(k=>index.getX(k+j))
    if(selected[j/3]!=='mixed'){
      for(const i of row)used.add(i)
      continue
    }
    triangles.push(row)
    for(const i of row){
      if(s(i)>.8)continue
      assert(Math.abs(s(i)-.694)<.00002)
      if(!front.has(i))front.set(i,new Set())
      for(const k of row)if(s(k)>.8)front.get(i).add(k)
    }
  }
  const corrected=new Map()
  let shared=0,err=0
  for(const [i,candidates] of front){
    if(used.has(i))shared++
    const distance=k=>Math.hypot(p.getX(k)-p.getX(i),p.getY(k)-p.getY(i),p.getZ(k)-p.getZ(i))
    const k=[...candidates].sort((a,b)=>distance(a)-distance(b))[0]
    err=Math.max(err,Math.abs(distance(k)-.047))
    corrected.set(i,[.173+1.08*(u(k)-.173),.908+1.08*(s(k)-.908)])
  }
  let collapsed=0
  for(const row of triangles){
    const [a,b,c]=row.map(i=>corrected.get(i)??[u(i),s(i)])
    assert([a,b,c].every(([x,y])=>x>.10&&x<.245&&y>.834&&y<.985))
    if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))<1e-11)collapsed++
  }
  return {id:o.name,crossBand:triangles.length,backVertices:front.size,shared,collapsed,depthErrorMM:compact(err*1000)}
}
const shells=tiled.filter(o=>roundEnd(o.name)).map(shellDiagnostic)
const impressions=[]
const middle=values=>values.sort((a,b)=>a-b)[Math.floor(values.length*.5)]
for(const [id,parts] of stamps){
  for(const [kind,list] of Object.entries(parts)){
    const spacing=list.map(({center},i)=>{
      let shortest=Infinity
      for(let j=0;j<list.length;j++)if(i!==j)shortest=Math.min(shortest,center.distanceTo(list[j].center))
      return shortest
    })
    impressions.push({id,kind,count:list.length,
      heightMM:Math.round(middle(list.map(({extent})=>extent.y))*1000),
      spacingMM:Math.round(middle(spacing)*1000)})
  }
}
const perimeter=caps.filter(o=>o.userData.trace.perimeter.length).map(o=>{
  const series=o.userData.trace.perimeter
  return {wall:wallID(o),count:series.length,spacingMM:Math.round(middle(series)*1000)}
})
assert.equal(perimeter.length,partitions.length)
if(!json)console.table(close.map(({id,count,tile,tileArea,coverPct,uvPct,flat,mixed,shader})=>({
  id,count,tile,tileArea,coverPct,uvPct,flat,mixed:Object.keys(mixed).join('+'),weather:shader.weather,
  timber:shader.timber,path:shader.path,samplers:shader.samplers
})))
const poses={
  boat:[-29,22,-25,13,.357],ducks:[-42,7,-54,17,.15],jianshan:[-29,-15,-21,-25,.307],
  rainbow:[-5.4,23,-16,23,.12],yuanxiang:[5,34,5,22,.18],LiuJiao:[-17,-2,-10,-2,.20],
  wuzhu:[34,11.6,39.55,11.6,.313],xuexiang:[9.03,-9.4,2.32,-9.4,.307],
  daishuang:[6.93,-9.4,13.85,-9.4,.322],divider:[-43.84,-6,-34,-6,.456],gallery:[-30,0,-34,0,.52]
}
function cameraAt(pose,zoom=1){
  const [x,z,yaw,pitch]=orientation(pose)
  assert(floorAt(x,z)!==null)
  const cam=new T.PerspectiveCamera(60,1.6,.045,240)
  cam.position.set(x,1.65+floorAt(x,z),z)
  cam.rotation.set(pitch,yaw,0,'YXZ')
  cam.zoom=zoom
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
  return cam
}
function change(cam){scene.onBeforeRender({shadowMap:{needsUpdate:false}},scene,cam)}

// Compare only opaque architectural occluders in this fixture. At each
// station, inspect the nearest five candidates of each kind, then report
// the first ceramic surface actually hit. A 900 px reference height is used.
function project(id,pose){
  const cam=cameraAt(pose)
  const parts=stamps.get(id)
  const ray=new T.Raycaster()
  const records=[]
  const vis=new T.Vector3()
  for(const [kind,list] of Object.entries(parts)){
    const candidates=list.filter(({center})=>{
      vis.copy(center).project(cam)
      return Math.max(Math.abs(vis.x),Math.abs(vis.y))<.985&&Math.abs(vis.z)<=1
    }).sort((a,b)=>a.center.distanceTo(cam.position)-b.center.distanceTo(cam.position))
    for(const {center,extent} of candidates.slice(0,5)){
      const length=center.distanceTo(cam.position)
      const depth=-vis.copy(center).applyMatrix4(cam.matrixWorldInverse).z
      ray.near=.045
      ray.far=length+.12
      ray.set(cam.position,center.clone().sub(cam.position).normalize())
      const [hit]=ray.intersectObjects(scene.children,true)
      if(!hit||!typesByMesh.has(hit.object))continue
      const target=hit.object.userData.trace?wallID(hit.object):hit.object.name
      const face=typesByMesh.get(hit.object)[hit.faceIndex]
      if(target!==id||face!==kind&&!(face==='mixed'&&kind==='cap'))continue
      records.push({kind,point:center.toArray().map(compact),metres:+length.toFixed(2),
        px:+(450*cam.projectionMatrix.elements[5]*extent.y/depth).toFixed(1),candidates:candidates.length})
      break
    }
  }
  return {id,pose,records}
}
const probes=Object.entries(poses).map(([id,pose])=>project(id,pose))
const far=[]
for(const [id,o] of data.roofs){
  const near=o.geometry
  const [x,z]=id==='ducks'||id==='jianshan'?[5,22]:[-54,17]
  const look=[x,z,o.parent.position.x,o.parent.position.z,.12]
  change(cameraAt(look))
  const low=o.geometry
  assert(low!==near&&low.index.count<near.index.count,id+' far mode')
  for(const [name,attr] of Object.entries(near.attributes))assert.equal(low.attributes[name],attr)
  const stats=scan(o,true)
  assert(!stats.samples.mixed&&stats.flat===0,id+' far UV remap')
  far.push(stats)
  change(cameraAt(look,6))
  assert.equal(o.geometry,near,id+' did not recover at 6x')
}
function totals(items){
  const sum=fn=>items.reduce((s,row)=>s+fn(row),0)
  const tileArea=sum(r=>r.tileArea),area=sum(r=>r.area)
  return {triangles:sum(r=>r.count),clayAndLime:sum(r=>r.tile),protected:sum(r=>r.other),
    mixed:sum(r=>r.samples.mixed?.count??0),plasterBleed:compact(sum(r=>r.plasterBleed)),
    coveredM2:compact(tileArea),coveredPct:percent(tileArea,area),
    nonsingularUV:percent(tileArea-sum(r=>r.badUV),tileArea),zeroFace:sum(r=>r.flat)}
}
const summary={glb:totals(close.slice(0,9)),procedural:totals(close.slice(9)),
  summit:totals(close.filter(r=>roundEnd(r.id))),mainNear:totals(close.slice(0,5)),mainFar:totals(far)}
const details={hill,bytes:packet.byteLength,summary,close,far,impressions,perimeter,shells,probes,elapsed:Math.round(performance.now()-started)}
if(!json){
  console.log(hill,packet.byteLength,'bytes')
  console.table(summary)
  console.table(impressions)
  console.table(perimeter)
  console.table(shells)
  console.table(probes.map(({id,records})=>({id,visible:records.map(r=>r.kind+' '+r.metres+'m '+r.px+'px').join(' | ')})))
}
else console.log(JSON.stringify(details))

for(const r of close){
  // Short new cross-walls and passage caps can be less than 10 m².
  // Demand at least the area of their two full tile courses, using the
  // actual span. Keep the original threshold for the reference roofs.
  const panel=r.id.startsWith('panel-')?r.id.slice(6).split('_').map(Number):null
  const gap=r.id.startsWith('passage-')?passages[Number(r.id.slice(8))]:null
  const minArea=panel ? .8*(panel[3]-panel[2]):gap? .87*(Math.hypot(gap[2]-gap[0],gap[3]-gap[1])+.32):10
  assert(r.tileArea>minArea&&r.uvPct>85,r.id+' missing non-singular clay UVs')
  if(r.samples.pan)assert(r.shader.pixels.every(n=>n>=512),r.id+' unreadable roof atlas')
  if(r.samples.pan)assert.equal(r.samples.pan.uvZero,0,r.id+' collapsed overlap field')
  assert.equal(r.flat,0,r.id+' zero-area tile triangle')
  if(roundEnd(r.id)){
    assert(Object.keys(r.mixed).every(k=>k==='cap/ridge'),r.id+' new cross-band faces')
  }else assert.equal(r.samples.mixed,undefined,r.id+' cross-band faces')
}
for(const r of [...tiled]){
  const id=r.name,s=close.find(row=>row.id===id).samples
  for(const key of ['cap','drip','ridge','pan','lime','timber'])assert(s[key]?.count>0,id+' missing '+key)
  assert(s.pan.minS>.016&&s.pan.maxS<.405,id+' pan field exceeds the tile strip')
  assert(s.ridge.minS>.649&&s.ridge.maxS<.742,id+' ridge interferes with the plaster strip')
  assert.equal(s.cap.uvZero,0,id+' cap mask has collapsed UVs')
  if(id!=='LiuJiao')assert.equal(s.drip.uvZero,0,id+' collapsed drip mask')
  for(const part of ['cap','drip']){
    const row=impressions.find(r=>r.id===id&&r.kind===part)
    assert(row.count>55&&row.spacingMM>125&&row.spacingMM<240,id+' disconnected '+part)
    if(part==='cap')assert(row.heightMM>80&&row.heightMM<145,id+' cap scale')
  }
}
assert(summary.mainFar.triangles<summary.mainNear.triangles)
for(const r of shells){
  assert.equal(r.shared,0)
  assert.equal(r.collapsed,0)
  assert(r.depthErrorMM<.025,r.id+' unmatched cap rings')
}
for(const id of ['gallery','divider']){
  const rows=impressions.filter(r=>r.id===id)
  assert(rows.length===2&&rows[0].count===rows[1].count,id+' unpaired drip pieces')
  assert(rows[0].count>=350,id+' lost a roof slope')
}
assert(probes.filter(r=>r.records.length).length>=9,'Inaccessible eaves in the survey')
if(strict)assert.equal(summary.summit.mixed,0,'Hill cap triangles interpolate through the plaster strip')
