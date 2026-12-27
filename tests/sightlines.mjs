// Eye-level sightline audit. Run node tests/sightlines.mjs --label=... --strict.
// Use --photos for seven close controls or --compare for the wider photo set.
// Use --quick to omit only the full 25 cm flood. A non-strict run also works
// on versions that predate the shrub and perimeter corrections.
// The camera and the broad walkable flood use real garden transforms. Tests run
// synchronously in one isolated page, without rendering each walking sample.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {session} from './stability.mjs'
import {option,studyInputs} from './pinned.mjs'
import {views} from '../src/lookouts.js'

const targets=[
  ['north-bed',[3,-38.48,4,-42,.275]],
  ['north-east',[26.674,-39.1,26.61,-42,.433]],
  ['west-bamboo',[-49.1917,-22.6999,-49.2135,-22.7569,.71]],
  ['north-clear',[12.21,-38.61,12.32,-42,.444]],
  ['east-wall',[42.87,1,46,1,.447]],
  ['south-wall',[6.28,38.98,6.38,42,.422]],
  ['west-wall',[-68.83,7.26,-72,6.62,.48]]
]
const comparison=[
  ['north-low',[3,-38.48,4,-42,-.79]],
  ['north-east-low',[26.674,-39.1,26.61,-42,-1.07]],
  ['north-flank',[3,-38.48,7,-38.2,-.44]],
  ['north-passage',[12.21,-38.61,26.61,-39,-.041]],
  ['wall-graze',[1.31,-41.492,5,-40.45,-.13]],
  ['wall-end',[21.26,-41.484,18,-41.26,-.21]],
  ['wall-climb',[4.51,-40.13,4.66,-42,-.19]],
  ['wall-leaf',[4.52,-41.31,4.75,-42,.01]],
  ['wall-depth',[4.42,-41.5,5,-41.65,-.21]],
  ['wall-base',[4.64,-41.13,4.45,-42,-1.12]],
  ['west-bamboo-off',[-49.1917,-22.6999,-49.039,-22.57,-.05]],
  ['north-bed-wide',[1,-34,3.6,-38.66,-.08]],
  ['north-east-wide',[26,-31,26.7,-38.8,-.06]],
  ['north-bed-close',[3.07,-36.18,3.86,-38.92,-.29]],
  ['north-east-close',[26.03,-36.5,27.31,-38.45,-.3]],
  ['east-shrubs',[38,6,42.1,6.6,-.08]],
  ['east-path',[40,-8,42,12,-.026]],
  ['south-belt',[-46.3,31.05,-48.9,37.95,-.096]],
  ['west-belt',[-63.54,21.6,-67.11,22.5,-.096]],
  ['north-bank',[10,-31,3,-37,-.037]],
  ...views.filter(([id])=>['bridge','roof','borrowed-view','framed'].includes(id))
]

async function inspect({targets,views,quick}){
  const plan=await import('/src/plan.js')
  const {itinerary}=await import('/tests/route.mjs')
  const {scene,renderer,camera,walker,world,three:T}=garden
  const {bounds,floorAt,pathDistance,onDeck,sites,orientation}=plan
  const {sin,cos,abs,min,max,hypot,PI,floor}=Math
  const round=x=>Math.round(x*10000)/10000
  const point=p=>[round(p.x),round(p.y),round(p.z)]
  const label=(x,z)=>[round(x),round(z)]
  const begin=performance.now()
  const eye=camera.position.y-walker.pos.y
  const near=camera.near,half=Math.tan(camera.fov*PI/360)
  const corner=near*Math.hypot(1,half,half*camera.aspect)
  const bands={eye,near,corner:round(corner),body:.115,range:.28,step:.25}
  const [left,top,right,bottom]=bounds
  const sheets=new Map(),solids=new Map(),textures=new Map()
  const climbers={instances:0,vertices:0,projection:0,unrooted:0,top:0}
  const objectStats={},owners=[]
  const cell=x=>floor(x*2),key=(a,b)=>a*512+b
  const mat=new T.Matrix4(),bounds3=new T.Box3()
  const temp=new T.Vector3()
  const tree=/^园树 · (.+)_([0-2])_(Leaves|Bark)$/
  const hillArea=(a,b,c,d)=>a<17&&b>-.9&&c< -5.9&&d> -13.3
  const high=(a,b,c,d)=>eye+(hillArea(a,b,c,d)?1.69:.12)

  // Read the actual alpha channel once. Transparent parts of a leaf card
  // are air, including the spaces between individual leaves on a spray.
  function alphaMask(material){
    const map=material.map
    if(!map||!material.alphaTest)return null
    if(textures.has(map))return textures.get(map)
    const image=map.image,{width:w,height:h}=image
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    let rgba=image.data
    if(!rgba){
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      ctx.drawImage(image,0,0)
      rgba=ctx.getImageData(0,0,w,h).data
    }
    const alpha=new Uint8Array(w*h)
    for(let j=0;j<alpha.length;j++)alpha[j]=rgba[j*4+3]
    map.updateMatrix()
    const m=map.matrix.elements,cut=material.alphaTest*255
    const mask=(u,v)=>{
      const s=m[0]*u+m[3]*v+m[6],t=m[1]*u+m[4]*v+m[7]
      const x=max(0,min(w-1.001,s*w-.5))
      const y=max(0,min(h-1.001,(map.flipY?1-t:t)*h-.5))
      const i=floor(x),j=floor(y),a=x-i,b=y-j,p=j*w+i
      return ((1-a)*alpha[p]+a*alpha[p+1])*(1-b)+
        ((1-a)*alpha[p+w]+a*alpha[p+w+1])*b>=cut
    }
    textures.set(map,mask)
    return mask
  }

  function register(mesh,index,kind,motion){
    if(index!==null){
      mesh.getMatrixAt(index,mat)
      mat.premultiply(mesh.matrixWorld)
    }else mat.copy(mesh.matrixWorld)
    const geo=mesh.geometry
    if(!geo.boundingBox)geo.computeBoundingBox()
    bounds3.copy(geo.boundingBox).applyMatrix4(mat)
    const {min:l,max:h}=bounds3
    const stats=objectStats[kind]??={instances:0,nearEye:0,triangles:0,modelTriangles:0}
    stats.instances++
    stats.modelTriangles+=(geo.index?.count??geo.attributes.position.count)/3
    const leafy=!!motion,reach=leafy?.64:.18
    if(kind!=='evergreen'&&(l.y>high(l.x,h.x,l.z,h.z)+reach||h.y<eye-reach||
      l.x>right+reach||h.x<left-reach||l.z>bottom+reach||h.z<top-reach))return
    stats.nearEye++
    const m=mat.elements.slice(),name=mesh.name||mesh.material.name
    const owner={id:owners.length,name,kind,index,motion,m,mask:leafy?alphaMask(mesh.material):null,
      root:[round(m[12]),round(m[13]),round(m[14])],
      scale:[0,4,8].map(i=>round(hypot(m[i],m[i+1],m[i+2]))),
      box:[point(l),point(h)]}
    owners.push(owner)
    const {position:p,uv,uv1}=geo.attributes
    const indices=geo.index?.array
    const count=indices?.length??p.count
    const xyz=new Float32Array(p.count*3)
    const vertices=[]
    for(let j=0;j<p.count;j++){
      temp.fromBufferAttribute(p,j).applyMatrix4(mat)
      xyz[j*3]=temp.x;xyz[j*3+1]=temp.y;xyz[j*3+2]=temp.z
    }
    if(kind==='runner'){
      let bottomY=Infinity
      climbers.instances++
      for(let j=0;j<xyz.length;j+=3){
        const x=xyz[j],y=xyz[j+1],z=xyz[j+2]
        const protrudes=min(x-left,right-x,z-top,bottom-z)
        climbers.vertices++
        climbers.projection=max(climbers.projection,protrudes)
        climbers.top=max(climbers.top,y)
        bottomY=min(bottomY,y)
      }
      if(bottomY>0)climbers.unrooted++
    }
    function vertex(i){
      return vertices[i]??={x:xyz[i*3],y:xyz[i*3+1],z:xyz[i*3+2],
        u:uv?.getX(i)??0,v:uv?.getY(i)??0,lift:p.getY(i),
        arm:uv1?.getX(i)??0,tip:uv1?.getY(i)??0}
    }
    const bins=leafy?sheets:solids
    for(let n=0;n<count;n+=3){
      const i=indices?indices[n]:n,j=indices?indices[n+1]:n+1,k=indices?indices[n+2]:n+2
      const u=i*3,v=j*3,w=k*3
      const y0=min(xyz[u+1],xyz[v+1],xyz[w+1]),y1=max(xyz[u+1],xyz[v+1],xyz[w+1])
      if(y1<eye-reach||y0>eye+1.69+reach)continue
      const x0=min(xyz[u],xyz[v],xyz[w]),x1=max(xyz[u],xyz[v],xyz[w])
      const z0=min(xyz[u+2],xyz[v+2],xyz[w+2]),z1=max(xyz[u+2],xyz[v+2],xyz[w+2])
      if(y0>high(x0,x1,z0,z1)+reach)continue
      const t={a:vertex(i),b:vertex(j),c:vertex(k),owner,x0,x1,y0,y1,z0,z1,id:n/3,mark:0}
      stats.triangles++
      for(let x=cell(x0);x<=cell(x1);x++)for(let z=cell(z0);z<=cell(z1);z++){
        const code=key(x,z)
        if(!bins.has(code))bins.set(code,[])
        bins.get(code).push(t)
      }
    }
  }

  // Request all planted instances, then visit each in-garden root at eye
  // height so camera-dependent LODs are the ones used at arm's length.
  const prior=renderer.shadowMap.needsUpdate
  const treeBatches=[],roots=new Map(),probe=camera.clone()
  const ground=[],read=new Set()
  scene.updateMatrixWorld(true)
  renderer.shadowMap.needsUpdate=true
  function visitTrees(fn){
    for(const o of treeBatches)if(o.visible)for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,mat)
      fn(o,i,mat.elements[12],mat.elements[14])
    }
  }
  try{
    scene.onBeforeRender(renderer,scene,camera)
    scene.traverse(o=>{
      if(!o.isMesh)return
      if(tree.test(o.name)){treeBatches.push(o);return}
      if(/^林下 · (azalea|fern|tuft)/.test(o.name)){ground.push(o);return}
      if(!o.visible||o.material.transparent||o.material.isShaderMaterial)return
      let kind,motion
      if(/^林下 · (evergreen|runner)/.test(o.name)){
        kind=o.name.split(' · ')[1].replace(/\d+$/,'')
        motion=o.material.name==='wall climber'?'fixed':'grass'
      }else if(/^林木 · bamboo/.test(o.name)){kind='bamboo';motion='reed'}
      else if(/^林木 · cypress foliage/.test(o.name)){kind='cypress';motion='bamboo'}
      else if(/^林木 · cane/.test(o.name))kind='cane'
      else if(/^林木 · cypress bark/.test(o.name))kind='bark'
      else if(o.parent?.userData.rainShelter)kind='gallery'
      else if(o.parent?.userData.historicBuilding||['xuexiang','daishuang'].includes(o.name))kind='building'
      else if(o.parent!==scene&&['granite','lime','ashlar'].includes(o.material.name))kind='wall'
      else return
      if(o.isInstancedMesh){
        for(let i=0;i<o.count;i++)register(o,i,kind,motion)
      }else register(o,null,kind,motion)
    })
    function plant(o,i){
      if(o.name.endsWith('_Leaves'))register(o,i,'tree','tree')
      else register(o,i,'bark')
    }
    visitTrees((o,i,x,z)=>{
      if(x<left||x>right||z<top||z>bottom)plant(o,i)
      else roots.set(x+','+z,[x,z])
    })
    for(const [x,z] of roots.values()){
      probe.position.set(x,(floorAt(x,z)??0)+eye,z)
      probe.updateMatrixWorld()
      scene.onBeforeRender(renderer,scene,probe)
      visitTrees((o,i,a,b)=>{if(a===x&&b===z)plant(o,i)})
    }
    // The close fern and azalea meshes are only populated near a camera.
    // A 9 m lattice reaches every root inside their 7.2 m LOD radius.
    for(let x=left+4.5;x<right+4.5;x+=9)for(let z=top+4.5;z<bottom+4.5;z+=9){
      probe.position.set(x,eye,z)
      probe.updateMatrixWorld()
      scene.onBeforeRender(renderer,scene,probe)
      for(const o of ground)if(o.visible)for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,mat)
        const k=o.name+':'+mat.elements[12]+','+mat.elements[14]
        if(read.has(k))continue
        read.add(k)
        register(o,i,o.name.split(' · ')[1].replace(/\d+$/,''),'grass')
      }
    }
  }finally{
    renderer.shadowMap.needsUpdate=prior
    scene.onBeforeRender(renderer,scene,camera)
  }
  const indexMs=round(performance.now()-begin)

  function ownerInfo(o){
    const {name,kind,index,root,scale,box}=o
    const result={name,kind,index,root,scale,box}
    if(o.motion){
      const [x,,z]=root
      result.yaw=round(Math.atan2(-o.m[2],o.m[0]))
      result.pathDistance=round(pathDistance(x,z))
      if(kind==='evergreen')result.plantedHeight=round(scale[1]*.5)
    }
    return result
  }
  let query=0
  function visit(bins,p,r,fn){
    query++
    for(let x=cell(p.x-r);x<=cell(p.x+r);x++)for(let z=cell(p.z-r);z<=cell(p.z+r);z++){
      const bucket=bins.get(key(x,z))
      if(!bucket)continue
      for(const t of bucket){
        if(t.mark===query)continue
        t.mark=query
        if(t.y0>p.y+r||t.y1<p.y-r||t.x0>p.x+r||t.x1<p.x-r||t.z0>p.z+r||t.z1<p.z-r)continue
        fn(t)
      }
    }
  }

  // Evaluate wind only for local reprobes. The breeze and response weights
  // match src/wind.js and src/tree-assets.js for an ordinary clear day.
  function bend(p,o,t){
    if(t===null||o.motion==='fixed')return p
    if(p.cached?.time===t)return p.cached
    const {x,y,z}=p,{m,motion}=o
    const tree=motion==='tree'
    const phi=.465*x+.341*z+.17*(y-(tree?.73*p.arm:0))
    const front=sin(phi+1.36*t)+.33*sin(2.15*phi-2.07*t)
    const pulse=.85*(.77+.16*sin(x*.256+t*.44)+.07*cos(z*.31+t*.73))
    const vx=front*pulse,vy=.06*vx*vx,vz=.31*cos(phi-.91*t)*pulse
    let dx,dy,dz
    if(tree){
      const phase=x*1.69+y*2.29-z*1.41+t*2.91
      const turn=sin(phase)*cos(.31*phase-1.43*t)*p.tip**2*.85
      const a=.158*p.arm,fall=p.u<.2||p.u>=.8&&p.v>=.5
      dx=a*vx+.009*turn
      dz=a*vz+.015*turn
      dy=a*vy+.011*turn+(fall?.131*(dx*dx+dz*dz):0)
    }else{
      const a=motion==='grass'?.051*max(0,p.lift)**2:motion==='reed'?
        .034*min(1,max(0,(p.v-.13)/.85)):.038*min(1,max(0,(p.v-.13)*1.15))**2
      const u=vx*m[0]+vy*m[1]+vz*m[2],v=vx*m[4]+vy*m[5]+vz*m[6],w=vx*m[8]+vy*m[9]+vz*m[10]
      dx=a*(u*m[0]+v*m[4]+w*m[8])
      dy=a*(u*m[1]+v*m[5]+w*m[9])
      dz=a*(u*m[2]+v*m[6]+w*m[10])
    }
    return p.cached={time:t,x:x+dx,y:y+dy,z:z+dz,u:p.u,v:p.v}
  }

  // Precompute the camera-dependent part of Möller–Trumbore once for
  // each nearby triangle, then test the radial and perspective samples.
  function localLeaves(p,r,time=null){
    const faces=[]
    visit(sheets,p,r+(time===null?0:.28),t=>{
      const o=t.owner,a=bend(t.a,o,time),b=bend(t.b,o,time),c=bend(t.c,o,time)
      const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z
      const x=p.x-a.x,y=p.y-a.y,z=p.z-a.z
      const qx=y*uz-z*uy,qy=z*ux-x*uz,qz=x*uy-y*ux
      const numer=vx*qx+vy*qy+vz*qz
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
      if(numer*numer>r*r*(nx*nx+ny*ny+nz*nz))return
      const ax=vy*z-vz*y,ay=vz*x-vx*z,az=vx*y-vy*x
      faces.push({nx,ny,nz,qx,qy,qz,ax,ay,az,numer,o,id:t.id,
        u:a.u,v:a.v,du:b.u-a.u,dv:b.v-a.v,eu:c.u-a.u,ev:c.v-a.v})
    })
    return faces
  }
  function depth(t,x,y,z,limit){
    const det=-x*t.nx-y*t.ny-z*t.nz
    if(abs(det)<1e-11)return Infinity
    const d=t.numer/det
    if(d<.00001||d>limit)return Infinity
    const u=(x*t.ax+y*t.ay+z*t.az)/det
    if(u<0||u>1)return Infinity
    const v=(x*t.qx+y*t.qy+z*t.qz)/det
    if(v<0||u+v>1)return Infinity
    if(t.o.mask&&!t.o.mask(t.u+u*t.du+v*t.eu,t.v+u*t.dv+v*t.ev))return Infinity
    return d
  }
  const dirs=[]
  for(let j=-3;j<=3;j++)for(let i=0;i<12;i++){
    const y=j*.23,r=Math.sqrt(1-y*y),a=(i+.5)*PI/12
    dirs.push([cos(a)*r,y,sin(a)*r])
  }
  const pairs=dirs.length
  dirs.push(...dirs.map(d=>d.map(t=>-t)))
  const n=dirs.length
  function radial(p,time=null){
    const faces=localLeaves(p,bands.range,time)
    if(!faces.length)return null
    const votes=new Map()
    let hit=0,pressed=0,clipped=0,visible=0,both=0,closest=Infinity
    const first=new Uint8Array(pairs)
    for(const [i,[x,y,z]] of dirs.entries()){
      let visibleT=Infinity,physical=Infinity,which
      for(const t of faces){
        const d=depth(t,x,y,z,bands.range)
        if(d<physical){physical=d;which=t}
        if(d>=near&&d<visibleT)visibleT=d
      }
      if(!which)continue
      hit++
      if(visibleT<Infinity)visible++
      if(physical<near)clipped++
      if(physical<bands.body)pressed++
      if(i<pairs)first[i]=1
      else if(first[i-pairs])both++
      closest=min(closest,physical)
      votes.set(which.o,(votes.get(which.o)||0)+1)
    }
    if(!hit)return null
    // A one-sided screen or a single passing blade can occupy a large
    // fraction of one frame. Require real near hits on opposing rays too.
    const enclosed=hit/n>=.32&&both/pairs>=.07&&pressed/n>=.08&&visible/n>=.18
    const order=[...votes.entries()].sort((a,b)=>b[1]-a[1])
    return {hit:round(hit/n),paired:round(both/pairs),tight:round(pressed/n),
      clipped:round(clipped/n),visible:round(visible/n),min:round(closest),enclosed,
      owners:order.map(([o,count])=>[o.id,count])}
  }

  // Camera directions are deliberately unnormalised. The parameter along
  // each vector is now camera-space depth, so near clipping is exact.
  function perspective(p,view,time=null){
    const faces=localLeaves(p,.97,time)
    const nearCount=new Map(),sheetsSeen=new Map()
    let total=0,masked=0,screen=0,touching=0
    const d=new T.Vector3(),q=new T.Quaternion()
    const [,,yaw,pitch]=orientation(view)
    q.setFromEuler(new T.Euler(pitch,yaw,0,'YXZ'))
    for(let i=0;i<64;i++)for(let j=0;j<36;j++){
      total++
      if(!faces.length)continue
      d.set(((i+.5)/32-1)*half*camera.aspect,(1-(j+.5)/18)*half,-1).applyQuaternion(q)
      let best=.6,which,cut=false
      for(const t of faces){
        const z=depth(t,d.x,d.y,d.z,best)
        if(z<near){cut=true;continue}
        if(z<best){best=z;which=t}
      }
      if(cut)touching++
      if(!which)continue
      if(best<bands.range)masked++
      screen++
      const o=which.o
      nearCount.set(o,(nearCount.get(o)||0)+1)
      if(o.kind==='evergreen'){
        const piece=which.id<192?'shoot'+floor(which.id/12):'bud'+floor((which.id-192)/4)
        const a=o.id+':'+piece
        sheetsSeen.set(a,(sheetsSeen.get(a)||0)+1)
      }
    }
    return {occluded28:round(masked/total),occluded60:round(screen/total),
      clipped:round(touching/total),plants:[...nearCount].sort((a,b)=>b[1]-a[1]).slice(0,4)
        .map(([o,k])=>({id:o.id,share:round(k/total),...ownerInfo(o)})),
      sprays:[...sheetsSeen].sort((a,b)=>b[1]-a[1]).slice(0,6)}
  }

  const triangle=new T.Triangle(),closest=new T.Vector3()
  const nearest={},hazards=[]
  function hard(p,group){
    visit(solids,p,.42,t=>{
      triangle.set(t.a,t.b,t.c)
      triangle.closestPointToPoint(p,closest)
      const distance=p.distanceTo(closest),o=t.owner
      if(distance>.42||nearest[o.kind]?.distance<=distance)return
      nearest[o.kind]={group,distance,eye:point(p),contact:point(closest),
        triangle:t.id,...ownerInfo(o)}
      if(distance<corner)hazards.push(nearest[o.kind])
    })
  }
  const phases=[.73,2.43,5.47,12.468]
  const at=(x,z)=>new T.Vector3(x,floorAt(x,z)+eye,z)
  const stands=[]
  function stand(group,[name,view]){
    const [x,z]=view
    if(!world.can(x,z)){stands.push({name,group,available:false});return}
    const p=at(x,z)
    hard(p,group)
    const r=radial(p),frame=perspective(p,view)
    const record={name,group,available:true,eye:point(p),r,frame}
    if(group==='study'||r?.enclosed){
      record.wind=phases.map(t=>({time:t,frame:perspective(p,view,t),r:radial(p,t)}))
      record.neighbours=[]
      for(const [dx,dz] of [[-.2,0],[.2,0],[0,-.2],[0,.2]]){
        const q={x,z}
        world.move(q,dx,dz)
        record.neighbours.push({xz:label(q.x,q.z),r:radial(at(q.x,q.z))})
      }
    }
    stands.push(record)
  }
  for(const v of targets)stand('study',v)
  for(const v of views)stand('camera',v)
  for(const s of sites)stand('site',[s.name,s.view])

  const samples={},risks=[],grid=new Map()
  const passing=[]
  function check(group,x,z,id){
    const s=samples[group]??={tested:0,nearby:0,touching:0,oneSided:0,enclosed:0,maxCoverage:0}
    s.tested++
    const p=at(x,z)
    hard(p,group)
    const r=radial(p)
    if(!r)return
    s.nearby++
    if(r.tight)s.touching++
    if(r.hit>s.maxCoverage){
      s.maxCoverage=r.hit
      s.peak={eye:point(p),r}
    }
    if(!r.enclosed){
      if(r.hit>=.32){
        s.oneSided++
        passing.push({group,at:point(p),path:round(pathDistance(x,z)),r})
      }
      return
    }
    s.enclosed++
    const record={group,at:point(p),path:round(pathDistance(x,z)),deck:onDeck(x,z),r}
    risks.push(record)
    if(group==='grid')grid.set(id,record)
  }
  // Sample in both lateral directions as well as the exact itinerary.
  // Directional visibility for all 19 views and the eight site cameras
  // is checked separately above.
  const route=itinerary(plan)
  for(let i=1;i<route.length;i++){
    const [x,z]=route[i-1],[u,v]=route[i],a=u-x,b=v-z,len=hypot(a,b)
    const count=Math.ceil(len/.11)
    for(let j=0;j<count;j++)for(const side of [0,-.65,.65]){
      const cx=x+a*j/count+b*side/len,cz=z+b*j/count-a*side/len
      if(world.can(cx,cz))check(side?'shoulders':'route',cx,cz)
    }
  }
  const obstacles=new Set([...world.cells.values()].flat())
  for(const o of obstacles)if(o.r2){
    const r=Math.sqrt(o.r2)+.004
    const sides=Math.ceil(2*PI*r/.113)
    for(let i=0;i<sides;i++){
      const theta=2*PI*i/sides
      const x=o.x+r*cos(theta),z=o.z+r*sin(theta)
      if(world.can(x,z))check('columnsAndStems',x,z)
    }
  }
  // Sample immediately inside the outer walls at 10 cm intervals. A grid
  // aligned with the visitor entrance can miss this thin strip of land.
  for(const gap of [.495,.705]){
    for(let x=left+gap;x<=right-gap;x+=.1)for(const z of [top+gap,bottom-gap]){
      if(world.can(x,z))check('perimeter',x,z)
    }
    for(let z=top+gap;z<=bottom-gap;z+=.1)for(const x of [left+gap,right-gap]){
      if(world.can(x,z))check('perimeter',x,z)
    }
  }
  const step=bands.step,nx=Math.ceil((right-left)/step)+3,nz=Math.ceil((bottom-top)/step)+3
  const ix=1+floor((plan.start[0]-left)/step),iz=1+floor((plan.start[1]-top)/step)
  const x0=plan.start[0]-ix*step,z0=plan.start[1]-iz*step
  const deltas=[1,-1,nx,-nx]
  if(!quick){
    // A legal point must also be reachable. Match the ordinary clearance
    // test's 25 cm grid and use the real movement code on every new edge.
    const state=new Uint8Array(nx*nz),order=new Uint32Array(nx*nz)
    const start=ix+iz*nx
    state[start]=1;order[0]=start
    let count=1
    const p={x:0,z:0}
    for(let i=0;i<count;i++){
      const id=order[i],x=x0+(id%nx)*step,z=z0+floor(id/nx)*step
      check('grid',x,z,id)
      for(const d of deltas){
        const index=id+d
        if(state[index])continue
        const dx=abs(d)===1?d*step:0,dz=dx===0?Math.sign(d)*step:0
        if(!world.can(x+dx,z+dz)){state[index]=2;continue}
        p.x=x;p.z=z
        world.move(p,dx,dz)
        if(hypot(p.x-x-dx,p.z-z-dz)>1e-6)continue
        order[count++]=index
        state[index]=1
      }
    }
  }

  // Keep isolated contacts distinct from a bed that brackets the eye over
  // several steps. Recheck each peak with the same four wind phases.
  const patches=[],seen=new Set()
  for(const [start] of grid)if(!seen.has(start)){
    const queue=[start],agents=new Map()
    let peak=grid.get(start),closestPath=Infinity
    seen.add(start)
    for(let k=0;k<queue.length;k++){
      const id=queue[k],p=grid.get(id)
      for(const [o,weight] of p.r.owners)agents.set(o,(agents.get(o)||0)+weight)
      if(p.r.hit+p.r.paired>peak.r.hit+peak.r.paired)peak=p
      closestPath=min(closestPath,p.path)
      for(const d of deltas)if(grid.has(id+d)&&!seen.has(id+d)){
        seen.add(id+d);queue.push(id+d)
      }
    }
    const [x,,z]=peak.at
    const wind=phases.map(time=>radial(at(x,z),time))
    patches.push({cells:queue.length,area:queue.length*step*step,peak,closestPath,wind,
      sustained:queue.length>=2&&wind.filter(r=>r?.enclosed).length>=2,
      instances:[...agents].sort((a,b)=>b[1]-a[1]).slice(0,5)
        .map(([id,hits])=>({id,hits,...ownerInfo(owners[id])}))})
  }
  patches.sort((a,b)=>b.cells-a.cells)
  const bySource={}
  for(const [id,p] of grid){
    const name=owners[p.r.owners[0][0]].kind
    bySource[name]=(bySource[name]||0)+1
  }
  const persistent=patches.filter(p=>p.sustained)
  for(const x of Object.values(nearest))x.distance=round(x.distance)
  const cells=persistent.reduce((s,p)=>s+p.cells,0)
  const relevant=new Set(risks.flatMap(p=>p.r.owners.map(a=>a[0])))
  for(const p of passing)for(const [id] of p.r.owners)relevant.add(id)
  for(const g of Object.values(samples))for(const [id] of g.peak?.r.owners??[])relevant.add(id)
  // These upright shrubs rotate about Y only. From wind.js, pulse and
  // windStrength are at most 1, front at most 1.33. The grass vertex
  // shader scales displacement along Y twice, cancelling the local height
  // conversion. This bounds every vertex even between wind samples.
  const beds=owners.filter(o=>o.kind==='evergreen')
  for(const o of beds)relevant.add(o.id)
  const runners=owners.filter(o=>o.kind==='runner')
  for(const o of runners)relevant.add(o.id)
  const staticTop=max(...beds.map(o=>o.box[1][1]))
  const windTop=max(...beds.map(o=>{
    const h=o.box[1][1]+.0001
    return h+.051*.06*1.33**2*(h-o.root[1]+.0001)**2
  }))
  const shrubs={instances:beds.length,staticTop,windTop:round(windTop),
    eyeGap:round(eye-windTop),cornerGap:round(eye-windTop-corner)}
  // Use the narrowest legal approach on the same outer walls as the
  // actual visitor. Scan their extents in 1 mm increments off the axis.
  if(climbers.instances){
    let inside=Infinity
    for(const o of runners){
      const [x,,z]=o.root
      for(let j=0;j<=750;j++){
        const gap=.001*j
        const cx=x-left<1?left+gap:right-x<1?right-gap:x
        const cz=z-top<1?top+gap:bottom-z<1?bottom-gap:z
        if(world.can(cx,cz)){inside=min(inside,gap);break}
      }
    }
    climbers.eyeGap=round(inside-climbers.projection-.001)
    climbers.cornerGap=round(climbers.eyeGap-corner)
    climbers.projection=round(climbers.projection)
    climbers.top=round(climbers.top)
  }
  for(const s of stands)for(const pair of s.r?.owners??[])relevant.add(pair[0])
  return {samples,stands,bands,shrubs,climbers,indexMs,elapsedMs:round(performance.now()-begin),
    objectStats,roots:roots.size,masks:textures.size,nearest,hazards,patches:patches.length,
    sustained:persistent.length,cells,area:cells*step*step,bySource,
    summary:persistent.slice(0,8),detail:{patches,risks,passing,
      owners:[...relevant].map(id=>({id,...ownerInfo(owners[id])}))}}
}

const quick=process.argv.includes('--quick'),compare=process.argv.includes('--compare')
const photos=process.argv.includes('--photos')||compare
const label=option('label')||'sightlines'
const {plugins,versions,configure}=studyInputs('day',true)
let report
await session(label,async(page,files)=>{
  const {detail,...r}=await page.evaluate(inspect,{targets,views,quick})
  writeFileSync(files+'/contacts.json',JSON.stringify(detail,null,2))
  const screens=[]
  if(photos)for(const [name,v] of compare?[...targets,...comparison]:targets){
    const camera=await page.evaluate(async v=>{
      const {walker,orientation,camera}=garden
      if(!walker.place(...orientation(v)))return null
      for(let j=0;j<4;j++)await new Promise(requestAnimationFrame)
      return {eye:camera.position.toArray(),shot:inspectGarden.sample()}
    },v)
    if(!camera)continue
    await page.screenshot({path:files+'/'+name+'.jpg',quality:94})
    screens.push({name,...camera})
  }
  report={...r,quick,versions,screens}
  return report
},{width:compare?1280:960,height:compare?720:540,plugins,configure})

console.table(report.samples)
console.table(report.stands.filter(s=>s.group==='study').map(s=>({
  name:s.name,available:s.available,coverage:s.r?.hit,paired:s.r?.paired,
  near:s.frame?.occluded28,screen:s.frame?.occluded60,plant:s.frame?.plants[0]?.name
})))
console.log('Risk cells by dominant source',report.bySource,'persistent patches',report.sustained,
  'estimated area',report.area,'m², tested in',report.elapsedMs,'ms')
console.log('Crown bound in high wind',report.shrubs,'Wall climbers',report.climbers)
assert.equal(report.bands.eye,1.65)
assert(report.objectStats.evergreen?.triangles&&report.objectStats.tree?.instances)
assert(report.objectStats.gallery?.triangles&&report.objectStats.building?.triangles)
assert(report.masks>0)
assert(!report.hazards.length,'Inspect near-plane contacts')
assert(report.stands.filter(s=>s.group!=='study').every(s=>s.available&&!s.r?.enclosed),'Camera in canopy')
assert.equal(report.samples.route.enclosed,0,'Canopy inside the walking itinerary')
if(!quick)assert(report.samples.grid.tested>90000)
if(process.argv.includes('--strict')){
  assert.equal(report.sustained,0,'Review persistent leaf clusters')
  assert(Object.values(report.samples).every(s=>!s.enclosed),'Check local foliage at the eye')
  assert(report.shrubs.cornerGap>0,'Shrub crosses the near plane in wind')
  assert(report.stands.every(s=>s.available&&!s.r?.enclosed),'Unavailable or enclosed control')
  if(report.climbers.instances){
    assert.equal(report.climbers.unrooted,0)
    assert(Number.isFinite(report.climbers.cornerGap)&&report.climbers.cornerGap>0,
      'Wall climber inside the camera')
  }
}
