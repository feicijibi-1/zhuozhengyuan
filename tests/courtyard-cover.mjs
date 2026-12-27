// Run node tests/courtyard-cover.mjs --label=court-check [--photos].
// A single dev-server session reads the actual meshes. The optional query
// below loads a separate seed oracle and never replaces a production module.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {session} from './stability.mjs'
import {option,studyInputs} from './pinned.mjs'

const reference={
  name:'measure-verge-before-batching',enforce:'pre',
  load(id){
    if(!id.endsWith('/src/groundcover.js?seed-audit'))return
    const text=readFileSync(new URL('../src/groundcover.js',import.meta.url),'utf8')
    const call=text.indexOf('  forestFloor(scene,trees,field,shadows.filter')
    assert(call>0,'Find the grass seeding call before running a fresh audit')
    const end=text.indexOf('\n',call)
    return text.slice(0,call)+'  const rawStart=field.length\n'+text.slice(call,end)+
      '\n  return field.slice(rawStart).filter(p=>!onTerrace(p.x,p.z,.32))\n}\n'
  }
}

async function measure(){
  const {scene,walker,world,renderer,camera,three:T}=garden
  const {eastCourt,eastBase,bounds,floorAt,onTerrace,orientation}=await import('/src/plan.js')
  const oracle=await import('/src/groundcover.js?seed-audit')
  const {x:X,z:Z}=eastCourt
  const {PI,sin,cos,hypot,min,max,abs}=Math
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
  const round=x=>Math.round(x*1e5)/1e5
  const coord=v=>v.toArray().map(round)
  const begin=performance.now()
  const court=scene.getObjectByName('梧竹幽居')
  const model=court.getObjectByName('wuzhu')
  const deck=court.position.y
  const eye=camera.position.y-walker.pos.y
  const profile=bounding(X,Z,6.01,5.75,-.085,3.18)
  const courtCore=bounding(X,Z,2.11,2.11,deck,2.94)
  function bounding(x,z,w,d,y,b){return new T.Box3(V(x-w,y,z-d),V(x+w,b,z+d))}
  const treads=eastBase.map(([x,z,w,d])=>bounding(x,z,w/2,d/2,.001,deck+.005))
  const doors=[]
  const corners=[]
  const names=['east','south','west','north']
  for(let j=0;j<4;j++){
    const a=j*PI/2,u=cos(a),v=sin(a)
    const at=(r,s)=>[X+r*u-s*v,Z+r*v+s*u]
    const [x,z]=at(1.77,0)
    const w=j%2?.82:.64,d=j%2?.64:.82
    const extent=bounding(x,z,w,d,deck,deck+2.03)
    const heads=bounding(x,z,w+.1,d+.1,deck+eye-.32,deck+eye+.32)
    doors.push({name:names[j],u,v,at,extent,heads,clear:Infinity,walk:0,
      maxError:0,maxDeflection:0})
    const [a1,b1]=at(1.93,1.93)
    corners.push(bounding(a1,b1,.182,.182,.105,3.11))
  }
  const ray=new T.Raycaster(),down=V(0,-1,0),up=V(0,1,0)
  const cast=(x,y,z,d,objects,limit)=>{
    ray.set(V(x,y,z),d)
    ray.far=limit
    return ray.intersectObjects(objects,false)[0]
  }
  scene.updateMatrixWorld(true)
  const floors=scene.children.filter(o=>o.isMesh&&!o.isInstancedMesh&&
    /^(meadow|hall|granite|slab|paving|ashlar)$/.test(o.material?.name))
  const landing=[],steps=[]
  const joints=[]
  for(let i=0;i<2;i++){
    const [x,z,w,d]=eastBase[i]
    const rows=i?3:1
    for(let r=0;r<rows;r++){
      const q={n:0,mismatch:0,low:Infinity,high:-Infinity,mean:0,worst:0,materials:{}}
      for(let c=0;c<9;c++)for(let j=0;j<13;j++){
        const a=x-w/2+w*(r+(c+.5)/9)/rows,b=z-d/2+d*(j+.5)/13
        const hit=cast(a,.25,b,down,floors,.4)
        const y=hit?.point.y??-1,m=hit?.object.material.name??'missing'
        q.materials[m]=(q.materials[m]||0)+1
        q.low=min(q.low,y);q.high=max(q.high,y)
        q.worst=max(q.worst,abs(y-floorAt(a,b)))
        if(abs(y-floorAt(a,b))>.003)q.mismatch++
        q.n++;q.mean+=y
      }
      q.mean=round(q.mean/q.n);q.low=round(q.low);q.high=round(q.high);q.worst=round(q.worst)
      if(i)steps.push(q)
      else landing.push(q)
    }
  }
  const [sx,sz,sw]=eastBase[1]
  for(const side of [-1,1]){
    const x=sx+side*sw/6
    const heights=[-.012,0,.012].map(d=>round(cast(x+d,.25,sz,down,floors,.4)?.point.y??-1))
    joints.push({x:round(x),heights})
  }
  walker.clear()
  for(const d of doors){
    for(const off of [-.516,-.27,0,.27,.516]){
      const [a,b]=d.at(1.77,off)
      d.clear=min(d.clear,cast(a,deck,b,up,[model],4)?.distance??0)
      for(const reverse of [0,1]){
        const near=d.at(.12,off),far=d.at(2.45,off)
        const start=reverse?far:near,end=reverse?near:far
        if(!walker.place(...orientation([...start,...end])))throw Error('Bad door start '+d.name)
        walker.keys.add('KeyW')
        for(let j=1;j<=60;j++){
          walker.update(2.33/(60*2.55))
          const {x,z}=walker.pos
          const h=camera.position.y
          d.maxDeflection=max(d.maxDeflection,hypot(x-start[0]-(end[0]-start[0])*j/60,
            z-start[1]-(end[1]-start[1])*j/60))
          d.maxError=max(d.maxError,abs(h-deck-1.65),abs(h-floorAt(x,z)-1.65))
          d.walk++
        }
        walker.clear()
      }
    }
    d.clear=round(d.clear);d.maxError=round(d.maxError);d.maxDeflection=round(d.maxDeflection)
  }
  walker.place(...orientation(eastCourt.view))

  // Regenerate the raw random grass stream with the same tree and cane
  // placements. Clone the lawn material so the fixture owns its uniform hook.
  const clone={children:scene.children.map(o=>o.material?.name==='meadow'?
    {material:o.material.clone()}:o),userData:scene.userData}
  const expected=oracle.groundcover(clone)
  const key=(variant,x,z)=>variant+'@'+Math.fround(x)+':'+Math.fround(z)
  const want=expected.map(p=>key(p.variant,p.x,p.z))
  const seen=new Map(),patches=scene.children.filter(o=>/^林下 · herb\d/.test(o.name))
  const saved=renderer.shadowMap.needsUpdate
  const probe=camera.clone(),matrix=new T.Matrix4()
  probe.fov=158;probe.aspect=1;probe.rotation.set(-PI/2,0,0,'YXZ');probe.updateProjectionMatrix()
  const [l,t,r,b]=bounds
  const herbSlots={overflows:0,duplicates:0,probes:0}
  const refresh=(x,z)=>{
    probe.position.set(x,eye+(floorAt(x,z)??0),z)
    probe.updateMatrixWorld()
    scene.onBeforeRender(renderer,scene,probe)
  }
  try{
    renderer.shadowMap.needsUpdate=true
    for(let x=l+4;x<=r+4;x+=8)for(let z=t+4;z<=b+4;z+=8){
      refresh(x,z)
      herbSlots.probes++
      const active=new Set()
      for(const o of patches)if(o.visible){
        if(o.count>o.instanceMatrix.count)herbSlots.overflows++
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,matrix)
          const a=matrix.elements,id=key(o.name.at(-1),a[12],a[14])
          if(active.has(id))herbSlots.duplicates++
          active.add(id)
          if(!seen.has(id))seen.set(id,{o,i,m:matrix.clone()})
        }
      }
    }
    refresh(X,Z)
  }finally{
    renderer.shadowMap.needsUpdate=saved
  }
  const target=new Set(want),missing=want.filter(k=>!seen.has(k))
  const extra=[...seen.keys()].filter(k=>!target.has(k))
  const mismatched=want.filter((k,i)=>{
    const actual=seen.get(k)?.m.elements
    return actual&&expected[i].matrix.elements.some((v,j)=>Math.fround(v)!==actual[j])
  })
  Object.assign(herbSlots,{expected:want.length,seen:seen.size,missing:missing.length,
    extra:extra.length,matrices:mismatched.length,first16:want.slice(0,16).filter(k=>seen.has(k)).length,
    missingExamples:missing.slice(0,12),extraExamples:extra.slice(0,12)})

  // Inspect only pieces at courtyard scale. A broad box rejects distant
  // instances. Surviving triangles are tested against the real sill,
  // threshold and head volumes, not just the root of the plant.
  const counts={},hits={},contacts=[],floating=[],lowRoots=[],phases=[null,0,1.18,2.53,4.04,6.87,10.03]
  const drawList=[]
  const eyeGaps=[Infinity,Infinity,Infinity,Infinity]
  const facing=doors.map(d=>{const [x,z]=d.at(1.77,0);return V(x,eye+deck,z)})
  const verge={blades:0,clover:0,fallen:0,high:0,cloverSeparation:0}
  const eastLimit=eastBase[0][0]+eastBase[0][2]/2
  // The grid between the east wall and the landing includes the separate
  // bamboo planting. Its own eye height, 12 cm lower, matters here.
  const offsetX=eastLimit+.04,offsetZ=Z-4.3,gap=.08
  const rainGrid=new Map()
  for(let i=0;i<=44;i++)for(let j=0;j<=108;j++){
    const x=offsetX+gap*i,z=offsetZ+gap*j
    if(world.can(x,z))rainGrid.set(i*256+j,V(x,eye+floorAt(x,z),z))
  }
  const reed={samples:rainGrid.size,trianglesAtPhases:0,minY:Infinity,minX:Infinity,
    allWindMinX:Infinity,allWindMinY:Infinity,
    minDoor:Infinity,eyeRadius:.36,closest:null,nearEye:0,edgeRoots:0}
  const side=new T.Line3()
  let degenerate=0
  function distance(p){
    tri.closestPointToPoint(p,mid)
    const dist=mid.distanceTo(p)
    if(Number.isFinite(dist))return dist
    // The polar end caps of a stem can have coincident vertices.
    // Test their segments directly instead of dividing by zero area.
    degenerate++
    const edge=(a,b)=>{
      if(a.distanceToSquared(b)<1e-18)return a.distanceTo(p)
      side.set(a,b).closestPointToPoint(p,true,mid)
      return mid.distanceTo(p)
    }
    return min(edge(tri.a,tri.b),edge(tri.b,tri.c),edge(tri.c,tri.a))
  }
  const risks=new Set()
  const clipRadius=camera.near*hypot(1,Math.tan(camera.fov*PI/360)*hypot(1,camera.aspect))
  function wetBamboo(t,owner){
    reed.trianglesAtPhases++
    const {a,b,c}=tri
    reed.minY=min(reed.minY,a.y,b.y,c.y)
    reed.minX=min(reed.minX,a.x,b.x,c.x)
    reed.minDoor=min(reed.minDoor,distance(facing[0]))
    const r=reed.eyeRadius
    if(min(a.y,b.y,c.y)>eye+r||max(a.y,b.y,c.y)<eye-r)return
    const loX=max(0,Math.ceil((min(a.x,b.x,c.x)-r-offsetX)/gap))
    const hiX=min(44,Math.floor((max(a.x,b.x,c.x)+r-offsetX)/gap))
    const loZ=max(0,Math.ceil((min(a.z,b.z,c.z)-r-offsetZ)/gap))
    const hiZ=min(108,Math.floor((max(a.z,b.z,c.z)+r-offsetZ)/gap))
    for(let i=loX;i<=hiX;i++)for(let j=loZ;j<=hiZ;j++){
      const k=i*256+j,p=rainGrid.get(k)
      if(!p)continue
      tri.closestPointToPoint(p,mid)
      const d=mid.distanceTo(p)
      if(d<clipRadius)risks.add(k)
      if(d<r&&d<(reed.closest?.metres??Infinity))
        reed.closest={metres:d,eye:coord(p),leaf:coord(mid),time:t,owner}
    }
  }
  const note=(name,owner,tri,time,v)=>{
    if(!hits[name])hits[name]={triangles:0,examples:[]}
    const target=hits[name]
    target.triangles++
    if(target.examples.length<5)target.examples.push({...owner,tri,time,position:coord(v)})
  }
  const tri=new T.Triangle(),mid=V(),mat=new T.Matrix4(),limits=new T.Box3()
  const inspect=(mesh,index,matrix)=>{
    const g=mesh.geometry
    const name=mesh.name
    if(!g.boundingBox)g.computeBoundingBox()
    limits.copy(g.boundingBox).applyMatrix4(matrix)
    if(!limits.intersectsBox(profile))return
    const stem=/^林木 · (cane|twig|cypress bark)|_Bark$/.test(name)
    const merged=name==='园路 · 细草与落叶'
    const near=/^林下 · (azalea|fern|tuft|evergreen|herb|runner)/.test(name)
    const fixed=merged||stem||mesh.material.name==='wall climber'
    const type=merged?'edging':stem?'wood':near?name.split(' · ')[1].replace(/\d+$/,''):
      name.includes('bamboo')?'bamboo':name.includes('cypress')?'cypress':'tree'
    const row=counts[type]??={instances:0,triangles:0,dynamic:0,rooted:0}
    row.instances++
    const m=matrix.elements
    const owner={name,index,root:[round(m[12]),round(m[14])]}
    if(name.startsWith('林木 · cane')&&m[12]>eastLimit&&limits.min.y<.01)reed.edgeRoots++
    if(near){
      row.rooted++
      const y=floorAt(m[12],m[14])
      if(limits.min.y>(y??0)+.001)floating.push({...owner,low:round(limits.min.y)})
      if(onTerrace(m[12],m[14]))lowRoots.push(owner)
    }
    const {position:p,uv,uv1}=g.attributes,indices=g.index?.array
    // For grass and bamboo the shader applies the world basis twice.
    // Maxima follow directly from gustAt for windStrength <= 1. Include
    // full reed arm for every vertex even where the UV weight is smaller.
    if(type==='bamboo'){
      const limit=i=>{
        const term=j=>abs(m[i]*m[j]+m[i+4]*m[j+4]+m[i+8]*m[j+8])
        return .034*(term(0)*1.33+term(1)*.06*1.33**2+term(2)*.31)
      }
      reed.allWindMinX=min(reed.allWindMinX,limits.min.x-limit(0))
      reed.allWindMinY=min(reed.allWindMinY,limits.min.y-limit(1))
    }
    const vertices=[],data=new Float32Array(p.count*3)
    for(let j=0;j<p.count;j++){
      mid.fromBufferAttribute(p,j).applyMatrix4(matrix)
      data[j*3]=mid.x;data[j*3+1]=mid.y;data[j*3+2]=mid.z
    }
    function bend(j,t){
      const base=j*3,x=data[base],y=data[base+1],z=data[base+2]
      if(t===null)return V(x,y,z)
      const tree=type==='tree'
      const arm=tree?uv1?.getX(j)??0:0
      const phi=.465*x+.341*z+.17*(y-(tree?.73*arm:0))
      const front=sin(phi+1.36*t)+.33*sin(2.15*phi-2.07*t)
      // Use the maximum windStrength=1 reached in rain.
      const pulse=.77+.16*sin(.256*x+t*.44)+.07*cos(.31*z+t*.73)
      const vx=front*pulse,vy=.06*vx*vx,vz=.31*cos(phi-.91*t)*pulse
      if(tree){
        const phase=x*1.69+y*2.29-z*1.41+t*2.91
        const turn=sin(phase)*cos(.31*phase-1.43*t)*(uv1?.getY(j)??0)**2
        const a=.158*arm,f=uv.getX(j)<.2||uv.getX(j)>=.8&&uv.getY(j)>=.5
        const dx=a*vx+.009*turn,dz=a*vz+.015*turn
        return V(x+dx,y+a*vy+.011*turn+(f?.131*(dx*dx+dz*dz):0),z+dz)
      }
      const a=near?.051*max(0,p.getY(j))**2:type==='bamboo'?
        .034*min(1,max(0,(uv.getY(j)-.13)/.85)):.038*min(1,max(0,(uv.getY(j)-.13)*1.15))**2
      const u=vx*m[0]+vy*m[1]+vz*m[2],v=vx*m[4]+vy*m[5]+vz*m[6],w=vx*m[8]+vy*m[9]+vz*m[10]
      return V(x+a*(u*m[0]+v*m[4]+w*m[8]),y+a*(u*m[1]+v*m[5]+w*m[9]),z+a*(u*m[2]+v*m[6]+w*m[10]))
    }
    const point=(id,phase)=>(vertices[id]??=[])[phase]??=bend(id,phases[phase])
    const count=indices?.length??p.count
    const parts=merged||type==='herb'&&!name.endsWith('1')?new Map():null
    if(type==='herb'&&name.endsWith('1')){
      // Each clover has one four-vertex petiole carrying three six-vertex
      // blades. Check their attachment to the centre of its top edge.
      if(p.count%22)throw Error('Inspect updated clover blade layout')
      for(let j=0;j<p.count;j+=22){
        const base=point(j,0)
        verge.clover++
        if(base.y>0)verge.high++
        const tip=point(j+2,0).clone().lerp(point(j+3,0),.5)
        for(const k of [4,10,16])verge.cloverSeparation=max(verge.cloverSeparation,
          tip.distanceTo(point(j+k,0)))
      }
    }
    const parent=j=>{
      const i=parts.get(j)
      if(i===undefined||i===j)return j
      const root=parent(i)
      parts.set(j,root)
      return root
    }
    for(let f=0;f<count;f+=3){
      const u=indices?indices[f]:f,v=indices?indices[f+1]:f+1,w=indices?indices[f+2]:f+2
      const a=u*3,b=v*3,c=w*3
      const x0=min(data[a],data[b],data[c]),x1=max(data[a],data[b],data[c])
      if(type!=='herb'&&(x0>X+5.9||x1<X-6))continue
      const y0=min(data[a+1],data[b+1],data[c+1]),y1=max(data[a+1],data[b+1],data[c+1])
      if(y0>3.17||y1<-.02)continue
      const z0=min(data[a+2],data[b+2],data[c+2]),z1=max(data[a+2],data[b+2],data[c+2])
      if(type!=='herb'&&(z0>Z+5.7||z1<Z-5.7))continue
      row.triangles++
      if(parts){
        for(const i of [u,v,w])if(!parts.has(i))parts.set(i,i)
        parts.set(parent(v),parent(u))
        parts.set(parent(w),parent(u))
      }
      const local=x0<=X+3.07&&x1>=X-4.87&&z0<=Z+3.07&&z1>=Z-3.07
      for(let q=0;q<(fixed?1:phases.length);q++){
        if(q)row.dynamic++
        tri.set(point(u,q),point(v,q),point(w,q))
        const t=phases[q]
        if(type==='bamboo')wetBamboo(t,owner)
        for(let j=0;j<4;j++)eyeGaps[j]=min(eyeGaps[j],distance(facing[j]))
        if(!local)continue
        if(courtCore.intersectsTriangle(tri))note('interior',owner,f/3,t,tri.a)
        for(let j=0;j<2;j++){
          if(treads[j].intersectsTriangle(tri))note(j?'tread':'terrace',owner,f/3,t,tri.a)
        }
        for(let j=0;j<4;j++){
          const d=doors[j]
          if(corners[j].intersectsTriangle(tri))note('post',owner,f/3,t,tri.a)
          if(d.extent.intersectsTriangle(tri))note('door-'+names[j],owner,f/3,t,tri.a)
          if(d.heads.intersectsTriangle(tri))note('head-'+names[j],owner,f/3,t,tri.a)
        }
      }
    }
    if(parts){
      const bottoms=new Map()
      for(const i of parts.keys()){
        const root=parent(i),v=point(i,0)
        if(!bottoms.has(root)||bottoms.get(root).y>v.y)bottoms.set(root,v)
      }
      if(merged)row.rooted=bottoms.size
      for(const v of bottoms.values()){
        if(type==='herb'){
          if(name.endsWith('0'))verge.blades++
          else verge.fallen++
          if(v.y>.0001)verge.high++
          continue
        }
        if(v.y<=.0001)continue
        const h=cast(v.x,.25,v.z,down,floors,.4)
        const gap=v.y-(h?.point.y??0)
        if(gap>.003)floating.push({name,at:coord(v),gap:round(gap)})
        contacts.push(gap)
      }
    }
  }
  for(const m of scene.children){
    if(!m.isMesh||!m.visible||/^林下 · herb/.test(m.name))continue
    if(!/^(林下 · |林木 · |园树 · |园路 · 细草与落叶)/.test(m.name))continue
    drawList.push(m.name)
    if(m.isInstancedMesh)for(let j=0;j<m.count;j++){
      m.getMatrixAt(j,mat)
      inspect(m,j,mat.premultiply(m.matrixWorld))
    }
    else inspect(m,null,m.matrixWorld)
  }
  for(const {o,i,m} of seen.values()){
    const a=m.elements
    if(abs(a[12]-X)>6.5||abs(a[14]-Z)>6)continue
    inspect(o,i,m.premultiply(o.matrixWorld))
  }
  scene.onBeforeRender(renderer,scene,camera)
  reed.nearEye=risks.size
  reed.clipRadius=round(clipRadius)
  for(const k of ['minDoor','minY','minX','allWindMinX','allWindMinY'])reed[k]=round(reed[k])
  return {duration:round(performance.now()-begin),eye,deck,landing,steps,joints,herbSlots,phases,reed,verge,degenerate,
    doors:doors.map(({name,clear,walk,maxError,maxDeflection},i)=>({name,clear,walk,maxError,maxDeflection,
      nearest:eyeGaps[i]===Infinity?null:round(eyeGaps[i])})),lowRoots,counts,hits,floating,
    leafSupport:{tested:contacts.length,maxGap:round(max(0,...contacts))},drawList}
}

const label=option('label')||'court-cover'
const {plugins,configure}=studyInputs('day',true)
plugins.unshift(reference)
let result
await session(label,async(page,files)=>{
  result=await page.evaluate(measure)
  const shots=[]
  if(process.argv.includes('--photos')){
    for(const [name,v] of [
      ['entry',[34.02,11.6,39.55,11.6,-.34]],['threshold',[35.62,11.6,37.38,11.6,-.77]],
      ['east',[39.55,11.6,44,11.6,-.18]],['west',[39.55,11.6,34,11.6,-.18]],
      ['north',[39.55,11.6,39.55,5,-.18]],['south',[39.55,11.6,39.55,17,-.18]],
      ['bamboo',[42.18,11.6,44.08,11.6,-.63]],
      ['edge',[43.03,13.94,41.94,13.22,-.66]],
    ]){
      const shot=await page.evaluate(async v=>{
        const {orientation}=await import('/src/plan.js')
        if(!garden.walker.place(...orientation(v)))return
        for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)
        return inspectGarden.sample()
      },v)
      if(!shot)continue
      await page.screenshot({path:files+'/'+name+'.jpg',quality:93})
      shots.push({name,shot})
    }
  }
  result.shots=shots
  return result
},{plugins,configure,width:1024,height:576})
console.log('Duration',result.duration,'ms, eye',result.eye,'m, base',result.deck,'m')
console.table([...result.landing,...result.steps])
console.table(result.doors)
console.table(result.counts)
console.log('Herbs',result.herbSlots,'Leaf support',result.leafSupport)
console.log('Joints',result.joints,'Collapsed edges',result.degenerate)
console.log('Bamboo',result.reed,'Low grass',result.verge)
console.log('Intrusions',Object.keys(result.hits),'High roots',result.floating.length,
  'Inside',result.lowRoots.length,'Photos',result.shots.length)
assert.equal(result.eye,1.65)
assert(result.steps.every(q=>q.mismatch===0)&&result.landing[0].mismatch===0)
assert(result.doors.every(d=>d.clear>2&&d.maxError<.0001&&d.maxDeflection<.0001))
assert(result.herbSlots.expected>100&&result.herbSlots.first16===16)
for(const k of ['overflows','duplicates','missing','extra','matrices'])assert.equal(result.herbSlots[k],0,k)
assert(result.counts.herb?.instances>0&&result.counts.bamboo?.triangles>0)
assert.equal(result.floating.length,0)
assert.equal(result.lowRoots.length,0)
assert(result.verge.cloverSeparation<.00001&&result.verge.high===0)
assert(result.doors.every(d=>Number.isFinite(d.nearest)&&d.nearest>.34))
assert(result.reed.minDoor>1&&result.reed.trianglesAtPhases>0)
assert.equal(result.reed.nearEye,0)
assert(result.joints.every(j=>j.heights[0]===.12&&j.heights[1]>=.11&&j.heights[2]===.12))
assert.deepEqual(Object.keys(result.hits),[])
