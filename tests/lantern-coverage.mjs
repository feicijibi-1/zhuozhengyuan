// node tests/lantern-coverage.mjs [--json] [--pitch=.25] (Node 24).
// CPU only. Report dimensionless RGBA lamp-field weights, not photometric lux.
// Extra material-specific light, glass emission and atmosphere are separate.
// The open-sky and diffuse probes below are sampled from the built volumes.
// Area statistics use the first structural surface above eye level inside
// the column grid, ignoring pendants and furniture as ceiling candidates.
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const pitch=Number(process.argv.find(a=>a.startsWith('--pitch='))?.split('=')[1]||.25)
assert(pitch>=.08&&pitch<=.75)
globalThis.self=globalThis
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.ProgressEvent=class {constructor(_,options){Object.assign(this,options)}}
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
const {architecture,loadArchitecture}=await import('../src/architecture.js')
const {lanterns}=await import('../src/lanterns.js')
const {walls}=await import('../src/walls.js')
const {wuzhu}=await import('../src/wuzhu.js')
const {addAccents}=await import('../src/accents.js')
const {WalkWorld}=await import('../src/movement.js')
const {hills,floorAt,orientation,eastCourt}=await import('../src/plan.js')
hooks.deregister()
GLTFLoader.prototype.loadAsync=function(url){
  assert.match(url,/^public\/models\/[\w-]+\.glb$/)
  const bytes=readFileSync(url)
  return this.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
}
const scene=new T.Scene(),world=new WalkWorld()
const sources=architecture(scene,world,await loadArchitecture())
walls(scene,world)
await addAccents(scene,world)
await wuzhu(scene,world,eastCourt.x,eastCourt.z)
const tops=await new GLTFLoader().loadAsync('public/models/hill_pavilions.glb')
for(const h of hills){
  const p=tops.scene.getObjectByName(h.id)
  p.position.set(h.x,h.high,h.z)
  p.material.side=T.DoubleSide
  scene.add(p)
}
const {field,update}=lanterns(scene,sources)
update(1)
const pendants=[]
scene.traverse(o=>{
  if(!o.isInstancedMesh||!sources.includes(o.material))return
  for(let i=0;i<o.count;i++){
    const matrix=new T.Matrix4()
    o.getMatrixAt(i,matrix)
    const pos=new T.Vector3().setFromMatrixPosition(matrix.premultiply(o.matrixWorld))
    pendants.push({name:o.parent.name,pos,matrix})
  }
})
assert.equal(pendants.length,scene.getObjectByName('灯纱余晕').count)
assert(pendants.length>0)
// Reuse the actual stamp code, including quantisation to unsigned bytes.
function isolated(filter){
  const selected=pendants.filter(filter)
  const root=new T.Scene(),shell=new T.MeshStandardMaterial()
  const mesh=new T.InstancedMesh(new T.SphereGeometry(.1,4,3),shell,selected.length)
  selected.forEach(({matrix},i)=>mesh.setMatrixAt(i,matrix))
  root.add(mesh)
  return lanterns(root,[shell]).field
}
const upper=isolated(p=>p.pos.y>4),lower=isolated(p=>p.pos.y<=4)
const sky=gunzipSync(readFileSync('public/light/sky.volume'))
const indirect=gunzipSync(readFileSync('public/light/bounce.volume'))
const skySize=512*360*48,probeSize=256*180*24
assert([skySize,skySize+2*probeSize].includes(sky.length))
assert.equal(indirect.length,6*probeSize)

// WebGL linear filtering with ClampToEdge, for both the planar RGBA field
// and the x,z,y layout of the compressed probes.
const {min,max,abs}=Math
const {clamp,lerp:mix,smoothstep}=T.MathUtils
const round=(v,d=5)=>Number(v.toFixed(d))
const xyz=v=>v.toArray().map(x=>round(x,4))
function sample(data,width,height,depth,u,v,w,channels,first=0){
  const x=clamp(u*width-.5,0,width-1),y=clamp(v*height-.5,0,height-1),z=clamp(w*depth-.5,0,depth-1)
  const out=Array(channels).fill(0)
  for(let k=z|0;k<=Math.ceil(z);k++)for(let j=y|0;j<=Math.ceil(y);j++)for(let i=x|0;i<=Math.ceil(x);i++){
    const weight=(1-abs(x-i))*(1-abs(y-j))*(1-abs(z-k))/255
    const index=first+((k*height+j)*width+i)*channels
    for(let n=0;n<channels;n++)out[n]+=data[index+n]*weight
  }
  return out
}
function channelsAt(p,light=field){
  const b=light.scale,t=light.map.image
  return sample(t.data,t.width,t.height,1,(p.x-b.x)/b.z,(p.z-b.y)/b.w,0,4)
}
function extract(p,[r,g,blue,a]){
  let q=mix(r,g,smoothstep(p.y,0,2.55))
  q=mix(q,blue,smoothstep(p.y,2.55,4.2))
  q=mix(q,a,smoothstep(p.y,4.2,6.5))
  return q*smoothstep(p.y,-.36,.11)*(1-smoothstep(p.y,6.6,7.6))
}
const lampWeight=(p,light=field)=>extract(p,channelsAt(p,light))
const luma=c=>.2126*c[0]+.7152*c[1]+.0722*c[2]
const ground=new T.Color(0x6e7183).toArray(),above=new T.Color(0x7691b6).toArray()
const stormHemi=(1.08+.58)*(1-.31)
function probes(p,n){
  const u=(p.x+77+n.x*.151)/128,v=(p.z+45+n.z*.151)/90,w=(p.y+.75+n.y*.151)/12
  const [open]=sample(sky,512,360,48,u,v,w,1)
  const exposure=clamp(1.19*open,0,1)
  const pos=[256,180,24,u+n.x*.215/128,v+n.z*.215/90,w+n.y*.215/12]
  const energy=sample(indirect,...pos,3).map(q=>q*q*.5)
  const m=sample(indirect,...pos,3,probeSize*3).map(q=>(q-.5)*.1875)
  const intensity=luma(energy)
  const directional=clamp(1+2*(m[0]*n.x+m[1]*n.z+m[2]*n.y)/(.003+intensity),.08,2.56)
  const fade=1-smoothstep(p.y,9.1,11.4)
  const side=i=>sky.length>skySize?sample(sky,...pos,1,skySize+i*probeSize)[0]-.5:0
  const lateral=(side(0)*n.x+side(1)*n.z)*fade
  const strength=(1-.67)*(1-.94)*fade
  // Diffuse coefficients per unit albedo. Exclude the HDR environment,
  // direct moon, AO, camera response, reflections and fog on purpose.
  const hemi=ground.map((c,i)=>mix(c,above[i],n.y*.5+.5)*stormHemi/Math.PI
    *mix([1.07,1,.92][i],1,exposure)*(.49+.57*exposure**.63)
    *clamp(1+1.56*lateral,.49,1.61)*(1-strength*(.137+.197*(1-exposure))))
  return {open,hemi:luma(hemi),dayProbe:intensity*directional,
    stormProbe:intensity*directional*strength*(1.39+.53*(1-exposure))}
}

// Dimensions in metres between the actual column axes, from architecture.js.
// Upper levels are structural diagnostics and never visitor positions.
const rooms=[
  ['远香堂','远香堂',13.98,8.5],
  ['西馆','卅六鸳鸯馆',13.91,9.64],
  ['见山楼下','见山楼',11.72,7.77],
  ['见山楼上','见山楼',10.61,6.66,0,4.125],
  ['香洲下','香洲',4.24,8.65,.225],
  ['香洲上','香洲',4.24,2.94,3.19,3.1745],
  ['小飞虹','小飞虹',12,2.692],
  ['荷风四面亭','荷风四面亭',4.10496,4.74,0,0,true],
  ['梧竹幽居','梧竹幽居',3.86,3.86],
  ['雪香云蔚亭','xuexiang',2.94,2.46],
  ['待霜亭','daishuang',1.59*Math.sqrt(3),3.18,0,0,true],
  ['西廊','',2.76,38,-5]
].map(([name,id,w,d,offset=0,upperFloor=0,hex=false])=>{
  const group=id?scene.getObjectByName(id):scene.children.find(o=>!o.name&&o.userData.rainShelter)
  assert(group,name)
  const x=group.position.x,z=group.position.z+offset
  const floor=upperFloor||floorAt(x,z)
  const parts=[]
  group.traverse(o=>{
    if(!o.isMesh||sources.includes(o.material)||o.material.transparent||o.name==='GongDeng')return
    if(o.material.isMeshStandardMaterial)parts.push(o)
  })
  assert(parts.length,name+' no geometry')
  const local=pendants.filter(p=>p.name===id&&(id!=='见山楼'||(p.pos.y>4)===!!upperFloor)
    &&(id!=='香洲'||!upperFloor))
  return {name,id,w,d,x,z,floor,upperFloor,parts,hex,local}
})
const mean=a=>a.reduce((a,b)=>a+b,0)/a.length
const percentile=(a,q)=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)*q)]
const pct=(a,predicate)=>round(100*a.filter(predicate).length/a.length,1)
const receives=new Map()
function receivesField(m){
  if(!receives.has(m)){
    const shader={...T.ShaderLib.standard,uniforms:{}}
    m.onBeforeCompile(shader)
    receives.set(m,shader.uniforms.uLampField?.value===field.map)
  }
  return receives.get(m)
}

// A CPU counterfactual for evaluating a fixture change. It does not
// modify the runtime. Keep a small return from the clerestory on the
// underside of sheltered timber and fade it before reaching a lit bay.
function trialReturn(room,p,n,weight){
  if(room.id!=='卅六鸳鸯馆'&&room.id!=='远香堂')return 0
  const edge=min(room.w/2-abs(p.x-room.x),room.d/2-abs(p.z-room.z))
  const under=smoothstep(p.y,2.82,3.18)*(1-smoothstep(p.y,3.7,3.81))
  const turned=(.69+.31*smoothstep(-n.y,0,.72))*(1-smoothstep(n.y,.12,.62))
  const proximity=abs(p.z-room.z)/(room.d*.5)
  return (.045+.016*proximity)*under*turned*smoothstep(edge,.02,.46)
    *(1-smoothstep(weight,.008,.135))
}

// Rasterise the ceiling once into an XZ lookup. Each value is the exact
// vertical triangle intersection rather than a roof bounding box.
function ceilings(room){
  const {name,w,d,x,z,floor,upperFloor,parts,hex}=room
  const nx=Math.ceil(w/pitch),nz=Math.ceil(d/pitch),dx=w/nx,dz=d/nz
  const ox=x-(nx-1)*dx/2,oz=z-(nz-1)*dz/2
  const grid=Array(nx*nz)
  // A straight 25 cm lattice can pass between every narrow yuanxiang
  // joist. Stratify both axes without touching the garden random stream.
  const noise=i=>{
    let h=Math.imul(i^0x58a53d7b,0x45d9f3b)
    h=Math.imul(h^(h>>>16),0x45d9f3b)
    return ((h^(h>>>16))>>>0)/4294967296-.5
  }
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=2*(j*nx+i)
    const X=ox+(i+noise(k))*dx,Z=oz+(j+noise(k+1))*dz
    if(hex&&abs(X-x)*.5+abs(Z-z)*.8660254>w/2)continue
    if(!upperFloor&&!world.can(X,Z))continue
    grid[j*nx+i]={point:new T.Vector3(X,Infinity,Z)}
  }
  const matrix=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  for(const o of parts){
    const {index,attributes}=o.geometry,coord=attributes.position
    const count=index?index.count:coord.count
    for(let k=0;k<(o.isInstancedMesh?o.count:1);k++){
      if(o.isInstancedMesh){
        o.getMatrixAt(k,matrix)
        matrix.premultiply(o.matrixWorld)
      }else matrix.copy(o.matrixWorld)
      const vertex=(dst,idx)=>dst.fromBufferAttribute(coord,index?index.getX(idx):idx).applyMatrix4(matrix)
      for(let j=0;j<count;j+=3){
        vertex(a,j);vertex(b,j+1);vertex(c,j+2)
        if(max(a.y,b.y,c.y)<floor+1.65)continue
        const u0=max(0,Math.ceil((min(a.x,b.x,c.x)-ox)/dx-.5))
        const u1=min(nx-1,Math.floor((max(a.x,b.x,c.x)-ox)/dx+.5))
        if(u0>u1)continue
        const v0=max(0,Math.ceil((min(a.z,b.z,c.z)-oz)/dz-.5))
        const v1=min(nz-1,Math.floor((max(a.z,b.z,c.z)-oz)/dz+.5))
        if(v0>v1)continue
        b.sub(a);c.sub(a)
        const det=b.x*c.z-b.z*c.x
        if(abs(det)<1e-10)continue
        if(o.material.side===T.FrontSide&&det<0||o.material.side===T.BackSide&&det>0)continue
        for(let iz=v0;iz<=v1;iz++)for(let ix=u0;ix<=u1;ix++){
          const g=grid[iz*nx+ix]
          if(!g)continue
          const p=g.point,X=p.x-a.x,Z=p.z-a.z
          const u=(X*c.z-Z*c.x)/det,v=(Z*b.x-X*b.z)/det
          if(u< -1e-7||v< -1e-7||u+v>1.0000001)continue
          const y=a.y+u*b.y+v*c.y
          if(y<floor+1.65||y>=p.y)continue
          p.y=y
          g.o=o
          g.normal=new T.Vector3().crossVectors(b,c).normalize().multiplyScalar(Math.sign(det))
        }
      }
    }
  }
  const valid=grid.filter(g=>g?.o)
  assert(valid.length>0,name)
  // Cross-check the accelerator against Three on a stable subset.
  const ray=new T.Raycaster()
  for(const q of [.147,.397,.791]){
    const {point:p}=valid[Math.floor(q*valid.length)]
    ray.set(new T.Vector3(p.x,floor+1.65,p.z),new T.Vector3(0,1,0))
    const hit=ray.intersectObjects(parts,false)[0]
    assert(hit&&abs(hit.point.y-p.y)<.0005,name+' ceiling mismatch')
  }
  const samples=valid.map(({point:p,normal:n,o})=>{
    const weight=lampWeight(p)
    const coverage=receivesField(o.material)?weight:0
    const proposed=coverage+trialReturn(room,p,n,coverage)
    return {coverage,proposed,y:p.y,...probes(p,n),
      floor:lampWeight(new T.Vector3(p.x,floor,p.z)),
      face:lampWeight(new T.Vector3(p.x,floor+1.65,p.z))}
  })
  const at=key=>samples.map(s=>s[key])
  const lit=at('coverage'),ys=at('y'),hypothesis=at('proposed')
  return {name,lights:room.local.length,points:samples.length,missing:grid.filter(g=>g&&!g.o).length,
    lower:round(min(...ys),2),upper:round(max(...ys),2),
    zero:pct(lit,v=>v<1e-8),atLeast02:pct(lit,v=>v>=.02),
    avg:round(mean(lit),4),p50:round(percentile(lit,.5),4),p90:round(percentile(lit,.9),4),
    trial02:pct(hypothesis,v=>v>=.02),trialPeak:round(max(...hypothesis),4),
    peak:round(max(...lit),4),floor02:pct(at('floor'),v=>v>=.02),eye02:pct(at('face'),v=>v>=.02),
    sky:round(mean(at('open')),3),stormHemi:round(mean(at('hemi'))),
    stormProbe:round(mean(at('stormProbe')),7)}
}

function hitNormal(hit,direction){
  const m=new T.Matrix4(),o=hit.object
  if(o.isInstancedMesh){
    o.getMatrixAt(hit.instanceId,m)
    m.premultiply(o.matrixWorld)
  }else m.copy(o.matrixWorld)
  const n=hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(m))
  return n.dot(direction)>0?n.negate():n
}

// Project the exact portrait camera from tools/timber-age.mjs into the
// western hall. Pillars and opaque joinery are included in obstruction
// tests. Glass can transmit, so it is not treated as a solid surface.
function westView(){
  const hall=rooms.find(r=>r.name==='西馆'),aspect=390/844
  const camera=new T.PerspectiveCamera(min(82,60+(1-aspect)*40),aspect,.045,240)
  const [x,z,yaw,tilt]=orientation([-53,16.44,-51.2,12.18,.953])
  assert(world.can(x,z))
  camera.position.set(x,floorAt(x,z)+1.65,z)
  camera.zoom=1.83
  camera.rotation.set(tilt,yaw,0,'YXZ')
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  const ray=new T.Raycaster(),rays=[],objects={}
  let central
  for(let j=-8;j<=8;j++)for(let i=-4;i<=4;i++){
    ray.setFromCamera(new T.Vector2(i/4.5,j/8.5),camera)
    const hit=ray.intersectObjects(hall.parts,false)[0]
    assert(hit)
    const p=hit.point,n=hitNormal(hit,ray.ray.direction)
    const label=hit.object.name||hit.object.geometry.type
    objects[label]=(objects[label]||0)+1
    const near=min(...hall.local.map(l=>Math.hypot(l.pos.x-p.x,l.pos.z-p.z)))
    const weight=lampWeight(p)
    const q={p,normal:n,near,light:weight,proposed:weight+trialReturn(hall,p,n,weight),...probes(p,n)}
    rays.push(q)
    if(i===0&&j===0)central=q
  }
  const visibility=[]
  for(const {pos} of hall.local){
    const direction=pos.clone().sub(central.p)
    const distance=direction.length()
    ray.near=.012
    ray.far=distance-.38
    ray.set(central.p,direction.normalize())
    const block=ray.intersectObjects(hall.parts,false)[0]
    visibility.push({source:xyz(pos),horizontal:round(Math.hypot(pos.x-central.p.x,pos.z-central.p.z),3),
      distance:round(distance,3),faceDot:round(direction.dot(central.normal),3),
      firstOpaque:block?.object.name||block?.object.geometry.type||null,
      blockedAt:block?round(block.distance,3):null})
  }
  const {p,normal,near,light,open,hemi,dayProbe,stormProbe}=central
  const fixture='screens/timber20-Ephone/report.json'
  const observed=existsSync(fixture)?JSON.parse(readFileSync(fixture,'utf8')).report
    .filter(r=>r.id.startsWith('vault')).map(r=>({id:r.id,luma:round(r.frame.mean,2),sigma:round(r.frame.sigma,2)})):[]
  return {camera:xyz(camera.position),objects,points:rays.length,
    zeroPct:pct(rays,s=>s.light<1e-8),below02:pct(rays,s=>s.light<.02),
    medianLight:round(percentile(rays.map(s=>s.light),.5)),maxLight:round(max(...rays.map(s=>s.light))),
    trial:{below02:pct(rays,s=>s.proposed<.02),center:round(central.proposed),
      median:round(percentile(rays.map(s=>s.proposed),.5)),peak:round(max(...rays.map(s=>s.proposed)))},
    center:{xyz:xyz(p),normal:xyz(normal),nearestPlanar:round(near,3),light:round(light),open:round(open),
      stormHemi:round(hemi),dayProbe:round(dayProbe),stormProbe:round(stormProbe,7)},
    observed,visibility}
}

// Split the actual four-channel atlas into contributions from the two
// storeys. Saturation and quantisation mean the sum need not be exact.
function storeyAudit(){
  const tower=rooms.find(r=>r.name==='见山楼上')
  const lamp=tower.local[0].pos
  const checks=[]
  for(const z of [lamp.z,-21.97]){
    const wall=new T.Raycaster(new T.Vector3(lamp.x,1.77,z),new T.Vector3(0,1,0),0,lamp.y-1.77)
    const stop=wall.intersectObjects(tower.parts,false)[0]
    wall.set(new T.Vector3(lamp.x,tower.floor+.72,z),new T.Vector3(0,-1,0))
    const slab=wall.intersectObjects(tower.parts,false)[0]
    const levels=[1.77,2.55,3.03,4.15,4.62,5.75,6.43].map(y=>{
      const p=new T.Vector3(lamp.x,y,z)
      const all=lampWeight(p),low=lampWeight(p,lower),high=lampWeight(p,upper)
      // The upper lamps alone populate alpha. Test whether this fourth
      // channel is sufficient to remove cross-storey spill in the hall.
      const alpha=channelsAt(p)[3]
      const estimated=extract(p,[0,.015/.74*alpha,.17/.74*alpha,alpha])
      return {height:y,combined:round(all),lower:round(low),upper:round(high),
        oppositePct:round(100*(y<4?high:low)/max(1e-9,all),1),alphaError:round(abs(estimated-high))}
    })
    checks.push({plan:[round(lamp.x,4),round(z,4)],solidAt:stop?round(stop.point.y,4):null,
      upperFloor:slab?round(slab.point.y,4):null,levels})
  }
  return checks
}

// A sensitivity estimate only. The starting colour is a neutral 10/255;
// the reference film is the western vault's oak atlas (98,59,42 sRGB)
// multiplied by the vertex tint and stain. No changes to the scene.
function referenceCurve(){
  const albedo=new T.Color(0x623b2a).multiplyScalar(.75*.84).toArray()
  const response=albedo.map((a,i)=>(1.23*a+.057)*[1,.375,.097][i])
  const grey=new T.Color(0x0a0a0a).r
  return [0,.02,.035,.05,.065,.08,.11].map(amount=>{
    const c=new T.Color().fromArray(response.map(q=>q*amount+grey))
    return {extraWeight:amount,extraLinearY:round(luma(response)*amount,6),
      greyReference:round(255*luma(c.convertLinearToSRGB().toArray()),2)}
  })
}

const areas=rooms.map(ceilings)
const coverage={
  pitch,sources:pendants.map(l=>[l.name,...xyz(l.pos)]),field:[field.map.image.width,field.map.image.height],
  areas,west:westView(),levels:storeyAudit(),curve:referenceCurve()
}
assert.equal(areas.reduce((a,r)=>a+r.lights,0),pendants.length)
assert(areas.every(a=>Number.isFinite(a.stormProbe)&&a.peak<=1.00001&&a.lower>1.65))
if(process.argv.includes('--json'))console.log(JSON.stringify(coverage,null,2))
else{
  console.log('Lamp positions (metres)',coverage.sources)
  console.log('Ceiling grid',pitch,'m. zero, atLeast02, floor02, eye02 are percentages.')
  console.table(areas)
  console.log('Western hall, mobile night and rain',coverage.west)
  for(const check of coverage.levels){
    console.log('Tower lamp, XZ',check.plan,'first solid Y',check.solidAt,'upper slab Y',check.upperFloor)
    console.table(check.levels)
  }
  console.log('Approximate pre-camera sensitivity of a dark oak sample')
  console.table(coverage.curve)
}
