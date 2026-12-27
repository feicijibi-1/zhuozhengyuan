// node tests/timber-age.mjs (Node 24). Pure CPU regression using the actual
// Blender packets. Match Vite's local paths without booting a server.
// Images need only their map metadata, so no DOM, GPU or image decode.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
globalThis.self=globalThis
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.ProgressEvent=class {constructor(t,opt){Object.assign(this,opt)}}
globalThis.matchMedia=()=>({matches:false})
globalThis.innerWidth=1280
globalThis.location={search:''}
const src=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  load(url,ctx,next){
    const mod=next(url,ctx)
    if(url.startsWith(src.href)&&url.endsWith('.js')){
      return {...mod,source:"import.meta.env={BASE_URL:'public/',DEV:false};\n"+mod.source.toString()}
    }
    return mod
  }
})
const {loadArchitecture,architecture}=await import('../src/architecture.js')
const {walls}=await import('../src/walls.js')
const {wuzhu}=await import('../src/wuzhu.js')
const {hills,floorAt,orientation}=await import('../src/plan.js')
const {WalkWorld}=await import('../src/movement.js')
const {lanterns}=await import('../src/lanterns.js')
const {addAccents}=await import('../src/accents.js')
const {ageBuildings,windowReflections}=await import('../src/patina.js')
const {ambientVisibility}=await import('../src/skylight.js')
const {timberAge}=await import('../src/timber-age.js')
hooks.deregister()
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const b=readFileSync(url)
  return this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
}
const scene=new T.Scene(),world=new WalkWorld()
const lamps=architecture(scene,world,await loadArchitecture())
walls(scene,world)
await addAccents(scene,world)
await wuzhu(scene,world,39.55,11.6)
const pair=await new GLTFLoader().loadAsync('public/models/hill_pavilions.glb')
for(const h of hills){
  const building=pair.scene.getObjectByName(h.id)
  building.position.set(h.x,h.high,h.z)
  building.castShadow=building.receiveShadow=true
  building.material.side=T.DoubleSide
  scene.add(building)
}
lanterns(scene,lamps)
const wet={value:0},night={value:0}
windowReflections(scene,null,night,wet)
ageBuildings(scene,[new T.Texture(),new T.Texture(),new T.Texture()])

const originals=new Map()
scene.traverse(o=>{if(o.isMesh)originals.set(o,{m:o.material,g:o.geometry,n:o.count})})
const start=performance.now()
const report=timberAge(scene)
const preparationMs=Math.round(performance.now()-start)
assert.equal(timberAge(scene),report)
assert.deepEqual(report.level.value.toArray(),[1,1,1])
for(const [k,n] of Object.entries({column:7,pavilion:2,east:1,beam:5,sash:13,gallery:1,soffit:5,summit:2})){
  assert(report.counts[k]>=n,k+' missing')
}
scene.add(Object.assign(new T.DirectionalLight(),{castShadow:true}))
ambientVisibility(scene,new T.Data3DTexture(),wet,[new T.Data3DTexture(),new T.Data3DTexture()],night,null,wet)

const variants=new Set(),maps=new Set(),protectedParts=[]
let maxSamplers=0,total=0,brass=0,stone=0,wood=0,bridge=0,fillets=0,rails=0
let panels=0,splats=0
const families={}
const selected=m=>m.customProgramCacheKey().match(/-timber-([a-z]+)/)?.[1]
for(const [o,{m,g,n}] of originals){
  assert.equal(o.geometry,g)
  assert.equal(o.count,n)
  const key=selected(o.material),name=o.name
  const pendant=o.isInstancedMesh&&m.map?.repeat.x===16&&g.boundingBox?.max.y<.4
  if(pendant||m.transparent||m.map?.isCanvasTexture||m.emissive?.getHex()||
      /题额|上联|下联|楹联|宫灯|GongDeng|BaoZhuLian|ShiZhuo|玻璃|_glass/.test(name)){
    assert.equal(key,undefined,name)
    assert.equal(o.material,m)
    protectedParts.push(name||'Pendant')
  }
  if(!key)continue
  total++
  const label=o.parent.name||'gallery'
  families[label]??=new Set()
  families[label].add(key)
  assert.equal(g.attributes.position.count,g.attributes.normal.count)
  if(key!=='soffit'&&key!=='summit')assert(o.instanceColor||o.material.vertexColors)
  if(key!=='beam')assert(g.attributes.uv)
  if(key==='sash'){
    const {color:c,normal:axis,position:p}=g.attributes
    let centre=0,angled=0
    for(let i=0;i<c.count;i++){
      const r=c.getX(i),v=c.getY(i)
      const member=r<.303&&v<.138&&r>1.32*v
      if(r>.47&&v<.7){assert(!member);brass++}
      if(v>.22&&r<.39){assert(!member);stone++}
      if(member)wood++
      const x=Math.abs(p.getX(i)),y=p.getY(i),z=Math.abs(p.getZ(i)),nz=Math.abs(axis.getZ(i))
      if(x<1.22&&y>=.117&&y<.699&&z>.042&&z<.063&&r>.108&&r<.29){
        if(Math.abs(nz-.501)<.003||Math.abs(nz-.968)<.003)angled++
        if(nz>.999&&Math.abs(z-.043)<.0005)centre++
      }
    }
    // Four leaves with two faces, each face has one quadrilateral and
    // two bevels along four edges. Extra vertices would include carving.
    const screen=name.endsWith('_screen_wood')
    assert.equal(angled,screen?4*2*2*4*4:0,name)
    assert.equal(centre,screen?4*2*4:0,name)
    panels+=centre/8
  }
  if(key==='beam'){
    // The inlaid 14 mm bands, beam undersides and handrails share a
    // BoxGeometry and material; an object-level check is insufficient.
    const tint=new T.Color(),m=new T.Matrix4(),d=new T.Vector3()
    const sections=new Map()
    for(let i=0;i<o.count;i++){
      o.getColorAt(i,tint)
      o.getMatrixAt(i,m)
      d.setFromMatrixScale(m)
      const pigment=tint.r<=.334&&tint.g<=.119&&tint.r>=1.28*tint.g
      const member=pigment&&Math.min(d.x,d.y,d.z)>=.017
      if([0x946338,0x92633b].includes(tint.getHex())){assert(!member);fillets++}
      if(tint.getHex()===0x963622&&Math.abs(d.z-.117)<.0001&&Math.abs(m.elements[13]-.79)<.0001){
        assert(member)
        rails++
      }
      if(Math.abs(d.x-.041)+Math.abs(d.z-.041)<.0001){
        const a=m.elements
        assert(d.y>.096&&d.y<.122&&a[13]>.49&&a[13]<.89)
        const alongX=Math.abs(a[6])>Math.abs(a[4])
        const side=alongX?a[14]:a[12]
        const board=(alongX?'x':'z')+Math.sign(side)+'/'+(alongX?a[12]:a[14]).toFixed(3)
        if(!sections.has(board))sections.set(board,new Set())
        sections.get(board).add(Math.round((a[13]-.505)/.09))
      }
    }
    for(const indices of sections.values())assert.deepEqual(indices,new Set([0,1,2,3,4]))
    splats+=sections.size
  }
  if(key==='column'){
    const {position:p,uv,color:c}=g.attributes
    for(let i=0;i<p.count;i++){
      const r=c.getX(i),v=c.getY(i),band=1-uv.getY(i)
      const red=band>.74&&band<.825&&r>3.2*v
      const solid=band>.555&&band<.647
      if(p.getY(i)<.185&&p.getY(i)>.13)assert(!red&&!solid)
      if(red&&p.getY(i)>.22&&p.getY(i)<2.93)bridge++
    }
  }
  if(variants.has(o.material))continue
  const mat=o.material
  variants.add(mat)
  const shader={...T.ShaderLib.standard,uniforms:{}}
  mat.onBeforeCompile(shader)
  assert.equal(shader.uniforms.timberLevel,report.level)
  assert(shader.uniforms.timberFilmMap?.value?.isDataTexture,key)
  maps.add(shader.uniforms.timberFilmMap.value)
  const fp=shader.fragmentShader
  assert.equal(fp.split('uniform sampler2D timberFilmMap;').length,2)
  for(const chunk of ['normal_fragment_maps','clearcoat_normal_fragment_begin','lights_fragment_begin']){
    assert.equal(fp.split('#include <'+chunk+'>').length,2)
  }
  const code=key==='soffit'?'vec4 film=textureGrad':'vec4 coatA='
  assert(fp.indexOf('#include <normal_fragment_maps>')<fp.indexOf(code))
  assert(fp.indexOf(code)<fp.indexOf('#include <clearcoat_normal_fragment_begin>'))
  if(key==='summit'){
    assert(shader.vertexShader.includes('vHillWood=vec4(position,'))
    assert(fp.includes('varying vec4 vHillWood;'))
  }
  if(key==='sash'){
    assert.equal(shader.vertexShader.split('uniform vec3 timberLevel;').length,2)
    assert(shader.vertexShader.includes('vMapUv=vec2(board.x,1.-board.y)'))
  }
  if(key==='beam'){
    const vs=shader.vertexShader
    assert(vs.indexOf('vSpan=vec3(length')<vs.indexOf('vSpan.y=.45;'))
    assert(vs.includes('vCarpentry.y=(bay.y-.685)/vSpan.y;'))
  }
  assert.equal(shader.uniforms.wetness,wet)
  if(key!=='gallery'&&key!=='summit'){
    assert(shader.uniforms.uLampField)
    assert.equal(shader.uniforms.archRain,wet)
  }
  assert(!/undefined|NaN/.test(fp))
  // Standalone material maps, the HDR probe and one shadow map in
  // addition to all sampler uniforms inherited from the scene hooks.
  const local=Object.values(shader.uniforms).filter(u=>u.value?.isTexture).length
  const base=Object.values(mat).filter(u=>u?.isTexture).length
  maxSamplers=Math.max(maxSamplers,local+base+2)
}
assert(maxSamplers<=16)
assert.equal(maps.size,1)
// Three lower stone sill templates, each with 24 hard-edge vertices.
assert(brass>3000&&stone>=72&&bridge>=99&&wood>35000)
assert(fillets>=160&&rails>=6)
// Jianshan has four bays of eleven. Xiangzhou has two bays of eleven,
// two short runs of eight, and twenty across the bow.
assert.equal(splats,4*11+2*11+2*8+20)
assert.equal(panels,16)
assert(protectedParts.includes('GongDeng')&&protectedParts.includes('Pendant'))
assert(protectedParts.includes('BaoZhuLian')&&protectedParts.length>30)
for(const k of ['column','beam','sash','soffit'])assert(families['卅六鸳鸯馆'].has(k))
assert.equal(variants.size,Object.keys(report.counts).length)

// A real 1.65 m centre ray should meet the named member and the correct
// atlas band. Furniture footprints are part of the CPU fixture too.
const rays=[
  ['pavilion',[-11.68,-2,-12.04,-.82,-.29],.513,.552],
  ['pavilion',[-9.65,-1.27,-8.86,-.046,-.435],.56,.64],
  ['beam',[-16,23.37,-16.95,24.36,-.54]],
  ['column',[-16,23,-18,21.654,-.233],.74,.822],
  ['gallery',[-34.65,-4.7,-35.38,-4,-.45]],
  ['beam',[-24.68,8.7,-24.2,7.2,-.41]],
  ['beam',[-18.66,-22.22,-18.66,-20.98,-.612]],
  ['sash',[2.45,18.48,2.45,17.75,-.898]],
  ['sash',[-57.12,13.55,-56.77,12.18,-.28]],
  ['sash',[-57.12,13.55,-56.55,12.18,-.665]],
  ['soffit',[-53,16.44,-51.2,12.18,.36],.413,.488],
  ['soffit',[-53,16.44,-51.2,12.18,.953],.56,.645],
  ['east',[42.18,11.6,41.48,9.67,-.15],.74,.822],
  ['summit',[2.32,-9.4,3.79,-8.17,-.2],.56,.642],
  ['summit',[13.85,-9.4,13.85,-7.81,-.29],.56,.642],
  ['summit',[13.85,-9.4,13.842,-10.99,-.29],.56,.642],
  [undefined,[-54,17,-57.5,12.2,.045],'ducks_screen_glass'],
  [undefined,[-11.68,-2,-10,-2,.837],'GongDeng']
]
const camera=new T.PerspectiveCamera(),ray=new T.Raycaster()
const visible=[...originals.keys()].filter(o=>o.visible)
ray.far=8
for(const [expected,v,low,high] of rays){
  const [x,z,yaw,pitch]=orientation(v)
  assert(world.can(x,z)&&floorAt(x,z)!==null)
  camera.position.set(x,floorAt(x,z)+1.65,z)
  camera.rotation.set(pitch,yaw,0,'YXZ')
  camera.updateMatrixWorld(true)
  ray.setFromCamera(new T.Vector2(),camera)
  const first=ray.intersectObjects(visible,false)[0]
  assert(first&&first.distance>.2,expected+' geometry')
  assert.equal(selected(first.object.material),expected,expected+' '+v)
  if(!expected){
    assert.equal(first.object.name,low)
  }else if(low){
    const t=1-first.uv.y
    assert(t>low&&t<high,expected+' reached a different atlas section')
  }
}
const texture=[...maps][0]
assert(texture.generateMipmaps&&texture.wrapS===T.RepeatWrapping&&texture.wrapT===T.RepeatWrapping)
const {data,width,height}=texture.image
assert(data.byteLength<=1024*1024)
const summary=[]
for(let channel=0;channel<4;channel++){
  let sx=0,sy=0,mean=0,high=0
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4+channel,q=data[i]
    mean+=q
    if(q>76)high++
    sx+=Math.abs(q-data[x===0?i+4*(width-1):i-4])
    sy+=Math.abs(q-data[y===0?i+4*(height-1)*width:i-4*width])
  }
  const coverage=high/(width*height)
  if(channel===0)assert(sx/sy>2,'fibres lost their direction')
  if(channel>1)assert(coverage>.002&&coverage<.038,'splits or flakes no longer sparse')
  summary.push({name:['fibre','film','checks','flecks'][channel],
    mean:Math.round(mean/(width*height)),gradientRatio:+(sx/sy).toFixed(2),high:+coverage.toFixed(4)})
}
console.table(summary)
console.log({groups:report.counts,total,variants:variants.size,maxSamplers,
  protected:protectedParts.length,brass,stone,wood,bridge,fillets,rails,panels,splats,rays:rays.length,
  textureBytes:data.byteLength,preparationMs})
