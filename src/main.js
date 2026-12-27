import {surfacesReady} from './surfaces.js'
import {prepareGrove} from './tree-assets.js'
import {preparePaving} from './paving.js'
import {prepareLime} from './lime.js'
import {estateBuildings} from './estate.js'
import {estateGates} from './estate-gates.js'
import {penjing} from './penjing.js'
import {loquat} from './loquat.js'
import {loadEstateKit,buildEstate} from './estate-buildings.js'
import {shelter} from './shelter.js'
import {lookout,leafView} from './lookouts.js'
import * as T from 'three'
import {start,orientation,sites,floorAt,eastCourt} from './plan.js'
import {wuzhu} from './wuzhu.js'
import {distantTemple,loadPagoda} from './beisi.js'
import {WalkWorld, Walker} from './movement.js'
import {terrain} from './terrain.js'
import {architecture,loadArchitecture,inscription} from './architecture.js'
import {loadHillTops,raiseHills} from './hills.js'
import {walls} from './walls.js'
import {atmosphere} from './atmosphere.js'
import {loadPond} from './pond.js'
import {lotus} from './lotus.js'
import {dragonflies} from './dragonflies.js'
import {landscape} from './landscape.js'
import {rocks,loadLimestone} from './rocks.js'
import {groundcover} from './groundcover.js'
import {lanterns} from './lanterns.js'
import {guide} from './guide.js'
import {addAccents} from './accents.js'
import {contactPass} from './contact.js'
import {loadLight,ambientVisibility} from './skylight.js'
import {scans,ageBuildings,windowReflections} from './patina.js'
import {timberAge} from './timber-age.js'
import {firedClay} from './fired-clay.js'
import {captureMap} from './glazing.js'

const canvas=document.querySelector('#garden')
function progress(amount,label){
  const layer=document.querySelector('#load')
  if(layer.classList.contains('failed'))return
  layer.style.setProperty('--done',String(amount))
  layer.querySelector('span').textContent=label
}
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
renderer.info.autoReset=false
const scene=new T.Scene()
const camera=new T.PerspectiveCamera(60,1,.045,240)
const world=new WalkWorld()
const rainCover=shelter()
prepareGrove()
const pavingReady=preparePaving()
const limeReady=prepareLime()
const daylight=loadLight(renderer.capabilities.maxTextureSize)
const detail=scans()
const windows=captureMap()
const assets=addAccents(scene,world)
const buildings=loadArchitecture()
const estate=loadEstateKit()
const pagoda=loadPagoda()
const pond=loadPond()
const summits=loadHillTops()
const limestone=loadLimestone()
progress(.16,'铺设池岸')
await surfacesReady
terrain(scene,world)
const lamps=architecture(scene,world,await buildings)
buildEstate(scene,world,await estate,estateBuildings,lamps)
const streetTrees=estateGates(scene,world,lamps)
progress(.31,'载入亭台廊榭')
const masonry=walls(scene,world)
penjing(scene,world)
loquat(scene,world)
const [outcrops,surfaces]=await Promise.all([limestone,detail])
progress(.46,'载入花木山石')
// Place the trees first. Register the stones in the same task, before
// the pending tree GLB can resolve and trim the trunk collision cells.
// The result must be independent of which download won the race.
const trees=landscape(scene,world,streetTrees)
const mountSummits=raiseHills(scene,world,outcrops)
rocks(scene,world,surfaces[2],outcrops)
groundcover(scene)
const easternPavilion=wuzhu(scene,world,eastCourt.x,eastCourt.z)
lotus(scene)
const runSkimmer=await dragonflies(scene)
const [{hdr,mask,diffuse,fields}]=await Promise.all([daylight,assets,trees,pavingReady,easternPavilion,limeReady])
mountSummits(await summits,inscription)
const roofMap=await rainCover
progress(.64,'载入天光')
const sky=atmosphere(scene,camera,renderer,lamps,hdr,await pond,roofMap,fields)
masonry.wet=sky.uniforms.film
distantTemple(scene,sky,await pagoda)
const {update:updateLamps,field}=lanterns(scene,lamps)
const draw=contactPass(renderer,camera,sky.water,sky.sun,field)
const glass=await windows
windowReflections(scene,glass,sky.uniforms.night,sky.uniforms.film)
ageBuildings(scene,surfaces)
timberAge(scene)
firedClay(scene,surfaces[1],sky.uniforms.film)
ambientVisibility(scene,mask,sky.uniforms.rain,diffuse,sky.uniforms.night,roofMap,sky.uniforms.film)
const walker=new Walker(camera,canvas,world)
const view=new URLSearchParams(location.search).get('view')
const entry=lookout(view)??start
if(!walker.place(...orientation(entry)))walker.place(...orientation(start))
else if(leafView(view))walker.lens.setMagnification(leafView(view)[3])
const ui=import.meta.env.DEV&&new URLSearchParams(location.search).has('bake')?null:guide(walker,sky.mode)
await sky.prime()
canvas.ondblclick=()=>walker.lock()
// This garden is static. Water, lamp and weather animation uses uniforms.
scene.traverse(object=>{
  if(object.isMesh && object.material?.isShaderMaterial!==true){
    object.updateMatrix()
    object.matrixAutoUpdate=false
  }
})
let scale=1
function resize(){
  camera.aspect=innerWidth/innerHeight
  camera.fov=camera.aspect<1?Math.min(82,60+(1-camera.aspect)*40):60
  camera.updateProjectionMatrix()
  const handHeld=matchMedia('(pointer:coarse)').matches
  const limit=Math.sqrt((handHeld?2100000:3800000)/(innerWidth*innerHeight))
  renderer.setPixelRatio(Math.min(Math.max(handHeld?1:1.3,devicePixelRatio),1.65,limit)*scale)
  renderer.setSize(innerWidth,innerHeight,false)
}
resize()
window.addEventListener('resize',resize)
let last=performance.now()
let sampleAt=last+1500,samples=0,seconds=0
function resetTimer(){
  last=performance.now()
  sampleAt=last+1000
  samples=seconds=0
}
document.addEventListener('visibilitychange',resetTimer)
function adjustResolution(now,dt){
  if(now<sampleAt||document.hidden)return
  // Keep transitions and occasional driver stalls from dominating a window.
  seconds+=Math.min(dt,.095)
  samples++
  if(seconds<2.5)return
  const fps=samples/seconds
  let next=scale
  if(fps<26)next=Math.max(.65,scale-.125)
  else if(fps>54)next=Math.min(1,scale+.075)
  if(next!==scale){
    scale=next
    resize()
  }
  sampleAt=now
  samples=seconds=0
}
// Show the canvas and composite the live HUD behind the fading entry image.
// Static offscreen draws alone do not prime first-use compositor shaders.
let warmFrames=0
function frame(now){
  const dt=Math.max(0,Math.min(.15,(now-last)/1000))
  last=now
  adjustResolution(now,dt)
  walker.update(dt)
  renderer.info.reset()
  const ready=sky.update(now*.001,dt,glass?.ready(sky.mode))
  sky.touchWater(runSkimmer(camera,now*.001,dt,sky.uniforms))
  if(ready)glass?.update(sky.mode,dt)
  updateLamps(sky.uniforms.night.value+.165*sky.uniforms.evening.value)
  ui.update(now)
  draw(scene,dt)
  if(warmFrames<6){
    if(warmFrames===0)document.body.classList.add('entering')
    if(++warmFrames===6){
      resetTimer()
      document.body.classList.replace('entering','ready')
    }
  }
  requestAnimationFrame(frame)
}
if(import.meta.env.DEV) window.garden={three:T,renderer,scene,camera,world,walker,sites,orientation,floorAt,start,sky,ui,lamps,glass,air:draw.air,
  math:{Matrix4:T.Matrix4,Vector3:T.Vector3,Raycaster:T.Raycaster}}
if(!import.meta.env.DEV || !new URLSearchParams(location.search).has('bake')){
  sky.update(performance.now()*.001,0)
  updateLamps(sky.uniforms.night.value+.165*sky.uniforms.evening.value)
  progress(.79,'准备光影')
  await draw.prepare(scene)
  progress(.94,'绘制池中倒影')
  // Populate the reflection target and shadow atlas before the first input.
  await new Promise(requestAnimationFrame)
  draw(scene,0)
  progress(1,'入园')
  await new Promise(requestAnimationFrame)
  resetTimer()
  requestAnimationFrame(frame)
}
