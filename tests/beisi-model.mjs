// node tests/beisi-model.mjs [--render] [--stage=a]
// Validate the exported, Y-up asset. Optional images are isolated from the
// garden: a neutral inspection light, then a long view and a normal lens.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'

const args=process.argv.slice(2)
const stage=args.find(s=>s.startsWith('--stage='))?.slice(8)
assert(/^[a-zA-Z0-9_-]+$/.test(stage??'final'))
const folder='screens/beisi15'+(stage??'final')
const path=(stage?folder:'public/models')+'/beisi.glb'
const file=readFileSync(path)
const model=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'')
const meshes=[]
model.scene.traverse(o=>{if(o.isMesh)meshes.push(o)})
assert.equal(meshes.length,1)
const tower=meshes[0],g=tower.geometry,p=g.attributes.position
assert.equal(tower.name,'Beisi')
assert(!tower.material.map&&tower.material.vertexColors&&tower.material.opacity===1)
assert(!tower.material.transparent&&!Array.isArray(tower.material))
assert(tower.matrixWorld.equals(new T.Matrix4()))
for(const v of [p,g.attributes.normal,g.attributes.color]){
  assert.equal(v.count,p.count)
  assert(v.array.every(Number.isFinite))
}
const bounds=new T.Box3().setFromObject(model.scene)
const {min,max}=bounds
assert(min.y===0&&max.y===76)
assert(Math.hypot(min.x+max.x,min.z+max.z)<1e-5)
const tris=g.index.count/3
assert(tris<30000)
const v=new T.Vector3(),u=new T.Vector3(),w=new T.Vector3()
let degenerate=0
for(let i=0;i<g.index.count;i+=3){
  v.fromBufferAttribute(p,g.index.getX(i))
  u.fromBufferAttribute(p,g.index.getX(i+1))
  w.fromBufferAttribute(p,g.index.getX(i+2))
  if(u.sub(v).cross(w.sub(v)).lengthSq()<1e-16)degenerate++
}
assert.equal(degenerate,0)
// Local radial maxima mark the eight hips of a tier. Ignore the stone
// footing and the finial. Merge vertically adjacent points on the same lip.
const sectors=Array.from({length:8},()=>[])
for(let i=0;i<p.count;i++){
  v.fromBufferAttribute(p,i)
  const r=Math.hypot(v.x,v.z)
  if(r<8.1||v.y<3||v.y>57)continue
  const theta=Math.atan2(v.x,v.z)*4/Math.PI
  if(Math.abs(theta-Math.round(theta))<.46)continue
  sectors[(Math.floor(theta)+8)%8].push([r,v.y])
}
const profiles=sectors.map(points=>{
  const hips=[]
  for(const [r,y] of points.sort((a,b)=>b[0]-a[0])){
    if(hips.some(p=>Math.abs(p[1]-y)<3.95))continue
    hips.push([+r.toFixed(3),+y.toFixed(3)])
  }
  return hips.sort((a,b)=>a[1]-b[1])
})
for(const profile of profiles)assert.deepEqual(profile,profiles[0])
assert.equal(profiles[0].length,9)
const distance=(max.y-1.65)/Math.tan(4.6*Math.PI/180)
const result={path,vertices:p.count,tris,degenerate,bytes:file.byteLength,draws:meshes.length,
  bounds:[min.toArray(),max.toArray()],distance,hipCandidates:profiles[0]}
console.log(result)
if(args.includes('--render')){
  mkdirSync(folder,{recursive:true})
  const {chromium}=await import('playwright-core')
  const {createServer}=await import('vite')
  const plugins=[{name:'beisi-preview',enforce:'pre',load(id){
    if(/[/\\]src[/\\]main\.js$/.test(id))return [
      "import * as T from 'three'",
      "import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'",
      "window.beisiPreview="+preview.toString()
    ].join('\n')
  }}]
  const server=await createServer({plugins,logLevel:'error',cacheDir:'screens/beisi-cache',
    server:{host:'127.0.0.1',port:5321,watch:null,hmr:false,open:false}})
  const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome']
    .find(s=>s&&existsSync(s))
  let browser
  try{
    await server.listen()
    browser=await chromium.launch({headless:true,executablePath,args:['--enable-unsafe-swiftshader']})
    const tab=await browser.newPage()
    const errors=[]
    tab.on('pageerror',e=>errors.push(e.message))
    tab.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text())})
    await tab.goto(server.resolvedUrls.local[0])
    await tab.waitForFunction(()=>window.beisiPreview!==undefined)
    const frames=await tab.evaluate(data=>window.beisiPreview(data),{distance,bytes:file.toString('base64')})
    result.frames=[]
    for(const {id,png,...metrics} of frames){
      assert.equal(metrics.calls,1)
      assert.equal(metrics.triangles,tris)
      writeFileSync(folder+'/'+id+'.png',Buffer.from(png,'base64'))
      result.frames.push({id,...metrics})
    }
    result.errors=errors
    writeFileSync(folder+'/report.json',JSON.stringify(result,null,2))
    assert.deepEqual(errors,[])
  }finally{
    await browser?.close()
    await server.close()
  }
}

async function preview({distance,bytes}){
  const data=Uint8Array.from(atob(bytes),x=>x.charCodeAt(0))
  const loaded=await new GLTFLoader().parseAsync(data.buffer,'')
  const scene=new T.Scene()
  scene.add(loaded.scene)
  const tower=loaded.scene.getObjectByName('Beisi')
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  const camera=new T.PerspectiveCamera(5.7,1,100,1550)
  const sun=new T.DirectionalLight(0xffedd4,2.3)
  sun.position.set(3,3.4,1.74)
  scene.add(sun,new T.HemisphereLight(0xfffaf7,0xc0afa3,1.85))
  scene.background=new T.Color(0xc8d6da)
  tower.material=new T.MeshLambertMaterial({vertexColors:true})
  const frames=[]
  function frame(id,width,height,angle,fov,lookAt,fog=0,eye=1.65,scale=1){
    scene.fog=fog?new T.FogExp2(scene.background,fog/scale):null
    loaded.scene.scale.setScalar(scale)
    renderer.setSize(width,height)
    camera.fov=fov
    camera.aspect=width/height
    camera.position.set(Math.cos(angle)*distance*scale,eye*scale,Math.sin(angle)*distance*scale)
    camera.lookAt(0,lookAt*scale,0)
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    const {calls,triangles}=renderer.info.render
    const gl=renderer.getContext()
    if(gl.getError()!==gl.NO_ERROR)throw Error('Invalid pagoda frame')
    frames.push({id,width,height,angle,fov,eye,lookAt,fog,scale,near:camera.near,calls,triangles,
      png:renderer.domElement.toDataURL('image/png').split(',')[1]})
  }
  frame('front',540,940,0,5.25,37.8)
  frame('corner',540,940,Math.PI/8,5.25,37.8)
  frame('gallery',780,620,.247,1.65,46.)
  frame('crown',620,690,.16,1.75,63.7)
  camera.near=.045
  camera.far=240
  frame('scaled',540,940,.25,5.25,37.8,0,1.65,.16)
  frame('lookout',470,850,.22,12,38,.00078,1.65,.16)
  frame('distance',230,850,.22,60,38,.00078,1.65,.16)
  renderer.dispose()
  return frames
}
