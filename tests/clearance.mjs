// Run with "node tests/clearance.mjs". The isolated page builds one static
// XZ index of the actual world triangles, then walks without rendering frames.
// --sweep adds a 25 cm flood fill from the real start, with every connecting
// edge verified by world.move. --strict also fails on off-route warnings
// from roots or angled branches within 10.5 cm of the axis or 9.5 cm of
// the eye. Measurements in report.json and contacts.json are in metres.
import {session} from './stability.mjs'
import {option,studyInputs} from './pinned.mjs'
import {views} from '../src/lookouts.js'
import {sites} from '../src/plan.js'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

async function inspect({views,sweep}){
  const {auditRoutes,itinerary}=await import('/tests/route.mjs')
  const plan=await import('/src/plan.js')
  const {scene,renderer,world,walker,camera,three:T}=garden
  const base=Object.assign(Object.create(Object.getPrototypeOf(world)),world,{stems:null})
  const {sites,hills,floorAt,onDeck,orientation,bounds}=plan
  const tolerances={flat:.027,riser:.113,axis:.105,eye:.095,body:.20,shoulder:.259,footHeight:.22}
  const round=n=>Math.round(n*10000)/10000
  const xyz=(x,y,z)=>[round(x),round(y),round(z)]
  const clock=performance.now()
  const size=.8
  const cell=t=>Math.floor(t/size)
  const key=(i,j)=>i*2048+j
  const bins=new Map(),owners=[],counts={},chunks=[]
  const stride=13
  let faces=0
  const point=new T.Vector3(),transform=new T.Matrix4()
  const trunks=new Map()
  const bark=[]
  const tree=/^园树 · (.+)_\d_Bark$/
  const ground=['paving','slab','hall','granite','meadow','ashlar']
  function identify(o){
    const m=o.material
    if(!m || m.transparent || m.isShaderMaterial || m.isMeshBasicMaterial)return
    if(o.parent?.userData.historicBuilding || ['xuexiang','daishuang'].includes(o.name))return 'building'
    if(o.parent?.userData.rainShelter)return 'corridor'
    if(tree.test(o.name)||/^林木 · (?:cypress )?bark/.test(o.name))return 'trunk'
    if(/^林木 · cane/.test(o.name))return 'bamboo'
    if(/^(翘头案|茶具)/.test(o.name))return 'furniture'
    if(/^(太湖石|叠石与驳岸|岸脚碎石|湖石_|青石须弥座)/.test(o.name))return 'rock'
    if(o.name==='双山 · 溪桥与石磴')return 'hill'
    if(o.parent===scene && !o.name && ground.includes(m.name))return 'terrain'
    if(o.parent!==scene && ['ashlar','granite','lime','chestnut'].includes(m.name))return 'wall'
  }
  // Ask only the instance-selection hook (no GPU draw) for a full shadow
  // pass. At each root, capture the bark LOD actually selected up close.
  // A smaller side leader can have a different LOD at the same origin.
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{
    if(o.isInstancedMesh && tree.test(o.name))bark.push(o)
  })
  function add(o,geometry,index,type){
    if(o.isInstancedMesh){
      o.getMatrixAt(index,transform)
      transform.premultiply(o.matrixWorld)
    }else transform.copy(o.matrixWorld)
    const x=transform.elements[12],z=transform.elements[14]
    const floor=type==='terrain'||type==='hill'
    const owner=owners.length
    const name=[o.parent.name,o.name||o.material.name||geometry.type].filter(Boolean).join('/')
    owners.push({type,name,instance:o.isInstancedMesh?index:null,origin:[round(x),round(z)]})
    const positions=geometry.attributes.position,indices=geometry.index?.array
    const p=new Float32Array(positions.count*3)
    const n=indices?indices.length:positions.count
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i).applyMatrix4(transform).toArray(p,i*3)
    }
    for(let i=0;i<n;i+=3){
      const a=indices?3*indices[i]:3*i,b=indices?3*indices[i+1]:a+3,c=indices?3*indices[i+2]:a+6
      const ax=p[a],ay=p[a+1],az=p[a+2],bx=p[b],by=p[b+1],bz=p[b+2],cx=p[c],cy=p[c+1],cz=p[c+2]
      const min=Math.min(ay,by,cy),max=Math.max(ay,by,cy)
      if(max<-.19 || min>10.5 || (type==='trunk'&&min>5.7))continue
      const x0=cell(Math.min(ax,bx,cx)),x1=cell(Math.max(ax,bx,cx))
      const z0=cell(Math.min(az,bz,cz)),z1=cell(Math.max(az,bz,cz))
      const id=faces++
      if(!(id&8191))chunks.push(new Float32Array(8192*stride))
      const data=chunks[id>>13],at=stride*(id&8191)
      data[at]=ax;data[at+1]=ay;data[at+2]=az
      data[at+3]=bx;data[at+4]=by;data[at+5]=bz
      data[at+6]=cx;data[at+7]=cy;data[at+8]=cz
      data[at+9]=owner;data[at+10]=i/3;data[at+11]=min;data[at+12]=max
      counts[type]=(counts[type]||0)+1
      const up=(bz-az)*(cx-ax)-(bx-ax)*(cz-az)
      const support=floor && up>1e-9 && min<2.21
      const body=min<4.03 && max>.065
      for(let u=x0;u<=x1;u++)for(let v=z0;v<=z1;v++){
        const k=key(u,v)
        if(!bins.has(k))bins.set(k,{floor:[],body:[],sight:[]})
        const bin=bins.get(k)
        if(support)bin.floor.push(id)
        if(body)bin.body.push(id)
        bin.sight.push(id)
      }
    }
  }
  scene.traverseVisible(o=>{
    if(!o.isMesh||tree.test(o.name))return
    const kind=identify(o)
    if(!kind)return
    for(let i=0;i<(o.isInstancedMesh?o.count:1);i++)add(o,o.geometry,i,kind)
  })
  function stems(visit){
    for(const o of bark)if(o.visible)for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,transform)
      transform.premultiply(o.matrixWorld)
      const x=transform.elements[12],z=transform.elements[14]
      visit(x,z,o,i)
    }
  }
  const shadow=renderer.shadowMap.needsUpdate,localView=camera.clone()
  const variants={}
  let barkInstances=0
  renderer.shadowMap.needsUpdate=true
  try{
    scene.onBeforeRender(renderer,scene,camera)
    stems((x,z)=>{
      if(x>=bounds[0]-2&&x<=bounds[2]+2&&z>=bounds[1]-2&&z<=bounds[3]+2)
        trunks.set(x+','+z,[x,z])
    })
    for(const [x,z] of trunks.values()){
      localView.position.set(x,(floorAt(x,z)??0)+1.65,z)
      localView.updateMatrixWorld()
      scene.onBeforeRender(renderer,scene,localView)
      stems((a,b,o,i)=>{
        if(a!==x||b!==z)return
        add(o,o.geometry,i,'trunk')
        variants[o.name]=(variants[o.name]||0)+1
        barkInstances++
      })
    }
  }finally{
    renderer.shadowMap.needsUpdate=shadow
    scene.onBeforeRender(renderer,scene,camera)
  }
  const buildMs=round(performance.now()-clock)
  const mark=new Uint32Array(faces)
  let serial=0
  function witness(id){
    const data=chunks[id>>13],i=(id&8191)*stride
    return {...owners[data[i+9]],triangle:data[i+10]}
  }
  // Barycentric height of the top supporting plane beneath the sole. A
  // centre ray may fall in the narrow joint between two bevelled slabs.
  function groundAt(x,z,y){
    const bin=bins.get(key(cell(x),cell(z)))
    let top=-Infinity,hit=-1
    if(bin)for(const id of bin.floor){
      const d=chunks[id>>13],i=(id&8191)*stride
      if(d[i+11]>y+.20 || d[i+12]<top)continue
      const ax=d[i],az=d[i+2],bx=d[i+3]-ax,bz=d[i+5]-az,cx=d[i+6]-ax,cz=d[i+8]-az
      const det=bx*cz-bz*cx
      const u=((x-ax)*cz-(z-az)*cx)/det,v=((z-az)*bx-(x-ax)*bz)/det
      if(u<-.000001||v<-.000001||u+v>1.000001)continue
      const h=d[i+1]+u*(d[i+4]-d[i+1])+v*(d[i+7]-d[i+1])
      if(h>top && h<=y+.20){top=h;hit=id}
    }
    return {top,hit}
  }
  function support(x,z,y,stairs){
    const center=groundAt(x,z,y)
    const tolerance=stairs ? tolerances.riser:tolerances.flat
    if(Math.abs(center.top-y)<=tolerance)return {...center,joint:false}
    const ring=[]
    for(const [dx,dz] of [[.045,0],[-.045,0],[0,.045],[0,-.045]]){
      const p=groundAt(x+dx,z+dz,y)
      if(Math.abs(p.top-y)<=tolerance)ring.push(p)
    }
    if(ring.length>=2)return {...ring.sort((a,b)=>Math.abs(a.top-y)-Math.abs(b.top-y))[0],joint:true}
    return {...center,joint:false}
  }
  // Clip every candidate face to a vertical body interval, then find the
  // exact closest point of the resulting polygon in XZ. A shoulder, a low
  // railing and a thin mullion can all be missed by eye-level rays alone.
  const first=new Float64Array(24),second=new Float64Array(24)
  function clip(src,start,n,dst,limit,sign){
    let at=0
    let prev=start+n-3
    for(let j=start;j<start+n;j+=3){
      const inside=sign*(src[j+1]-limit)>=0
      if(inside!==(sign*(src[prev+1]-limit)>=0)){
        const t=(limit-src[prev+1])/(src[j+1]-src[prev+1])
        dst[at++]=src[prev]+t*(src[j]-src[prev])
        dst[at++]=limit
        dst[at++]=src[prev+2]+t*(src[j+2]-src[prev+2])
      }
      if(inside){
        dst[at++]=src[j]
        dst[at++]=src[j+1]
        dst[at++]=src[j+2]
      }
      prev=j
    }
    return at
  }
  function clearance(x,z,y,stairs,range=.38,low=.065,high=1.81){
    const limit=y+low,head=y+high
    const tag=++serial
    let best=range*range,hit=-1,px=0,py=0,pz=0
    for(let u=cell(x-range);u<=cell(x+range);u++)for(let v=cell(z-range);v<=cell(z+range);v++){
      const bin=bins.get(key(u,v))
      if(!bin)continue
      for(const id of bin.body){
        if(mark[id]===tag)continue
        mark[id]=tag
        const d=chunks[id>>13],i=(id&8191)*stride
        if(d[i+12]<limit||d[i+11]>head)continue
        if(Math.min(d[i],d[i+3],d[i+6])>x+range || Math.max(d[i],d[i+3],d[i+6])<x-range ||
          Math.min(d[i+2],d[i+5],d[i+8])>z+range || Math.max(d[i+2],d[i+5],d[i+8])<z-range)continue
        const type=owners[d[i+9]].type
        // A sloping collision plane intentionally smooths each 17-18 cm
        // stone riser. A foot can also span the next tread uphill.
        if(stairs && type==='hill' && d[i+12]<=y+.34){
          const upperEdge=stairs.sign>0 ? Math.max(d[i],d[i+3],d[i+6]) : Math.min(d[i],d[i+3],d[i+6])
          const extent=Math.max(Math.abs(d[i+2]-stairs.z),Math.abs(d[i+5]-stairs.z),Math.abs(d[i+8]-stairs.z))
          if((upperEdge-stairs.end)*stairs.sign<.025 && extent<=(stairs.sign>0?.782:.706)+.025)continue
        }
        const a=clip(d,i,9,first,limit,1)
        const n=clip(first,0,a,second,head,-1)
        if(n===0)continue
        let inside=false
        for(let j=0,k=n-3;j<n;k=j,j+=3){
          const ax=second[k]-x,az=second[k+2]-z
          const bx=second[j]-x,bz=second[j+2]-z
          if((bz>0)!==(az>0) && ax-(bx-ax)*az/(bz-az)>0)inside=!inside
          const dx=bx-ax,dz=bz-az
          const t=Math.max(0,Math.min(1,-(ax*dx+az*dz)/(dx*dx+dz*dz||1)))
          const qx=ax+dx*t,qz=az+dz*t
          const dist=qx*qx+qz*qz
          if(dist>=best)continue
          best=dist
          hit=id
          px=x+qx
          pz=z+qz
          py=second[k+1]+t*(second[j+1]-second[k+1])
        }
        if(inside){
          best=0
          hit=id
          px=x
          pz=z
          const ax=d[i],az=d[i+2],bx=d[i+3]-ax,bz=d[i+5]-az,cx=d[i+6]-ax,cz=d[i+8]-az
          const det=bx*cz-bz*cx
          py=det===0 ? second[1] : d[i+1]+(((x-ax)*cz-(z-az)*cx)*(d[i+4]-d[i+1])+
            ((z-az)*bx-(x-ax)*bz)*(d[i+7]-d[i+1]))/det
        }
      }
    }
    if(hit<0)return null
    return {distance:round(Math.sqrt(best)),at:xyz(px,py,pz),...witness(hit)}
  }

  const ray=new T.Ray(),A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),Q=new T.Vector3()
  const triangle=new T.Triangle(A,B,C)
  // Confirm small projected gaps against the camera point in 3D. Only these
  // local candidates need a closest-point calculation, independent of yaw.
  function eyeGap(x,y,z,r=.16){
    const eye=new T.Vector3(x,y+1.65,z)
    let closest=null,best=r*r
    const tag=++serial
    for(let i=cell(x-r);i<=cell(x+r);i++)for(let j=cell(z-r);j<=cell(z+r);j++){
      const bin=bins.get(key(i,j))
      if(!bin)continue
      for(const id of bin.body){
        if(mark[id]===tag)continue
        mark[id]=tag
        const d=chunks[id>>13],k=(id&8191)*stride
        if(d[k+12]<eye.y-r||d[k+11]>eye.y+r)continue
        A.fromArray(d,k)
        B.fromArray(d,k+3)
        C.fromArray(d,k+6)
        triangle.closestPointToPoint(eye,Q)
        const sq=Q.distanceToSquared(eye)
        if(sq>=best)continue
        best=sq
        closest={distance:round(Math.sqrt(sq)),at:xyz(Q.x,Q.y,Q.z),
          withinNearPlane:sq<camera.near**2,...witness(id)}
      }
    }
    return closest
  }
  function sight(x,y,z,yaw,pitch,range){
    const tag=++serial
    ray.origin.set(x,y,z)
    ray.direction.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
    let best=range,idHit=-1
    // Visit a narrow band along the ray. Duplicate references are suppressed
    // per query and all triangles are treated as two-sided for safety.
    for(let t=0;t<=best+.4;t+=.36){
      const i=cell(x+t*ray.direction.x),k=cell(z+t*ray.direction.z)
      for(let u=i-1;u<=i+1;u++)for(let v=k-1;v<=k+1;v++){
        const bin=bins.get(key(u,v))
        if(!bin)continue
        for(const id of bin.sight){
          if(mark[id]===tag)continue
          mark[id]=tag
          const d=chunks[id>>13],j=(id&8191)*stride
          const dy=ray.direction.y*best
          if(d[j+12]<y+Math.min(0,dy) || d[j+11]>y+Math.max(0,dy))continue
          if(ray.intersectTriangle(A.fromArray(d,j),B.fromArray(d,j+3),C.fromArray(d,j+6),false,Q)){
            const dist=ray.origin.distanceTo(Q)
            if(dist<best){best=dist;idHit=id}
          }
        }
      }
    }
    return idHit<0?null:{distance:round(best),...witness(idHit)}
  }
  function outlook(name,view){
    const [x,z,yaw,pitch]=orientation(view)
    const y=floorAt(x,z),range=Math.max(3,Math.hypot(x-view[2],z-view[3])/Math.cos(pitch)+2)
    const lines=[[0,0],[.11,0],[-.11,0],[0,.09],[0,-.09]].map(([dx,dy])=>sight(x,y+1.65,z,yaw+dx,pitch+dy,range))
    const near=Math.min(...lines.map(h=>h?.distance??Infinity))
    const can=world.can(x,z)
    return {name,position:xyz(x,y,z),can,first:lines[0],nearestRay:Number.isFinite(near)?near:null,
      rayDistances:lines.map(h=>h?.distance??null),targetDepth:round(range-2),
      clipped:!can||near<.085||lines.every(h=>h && h.distance<.38)}
  }
  const records=[],summary={},probes=[],issues=[]
  function statsFor(name){
    return summary[name]??=( {samples:0,stairs:0,joints:0,unsupported:0,body:0,axis:0,eyes:0,fringe:0,foot:0,
      lips:0,maxLip:0,maxFlat:0,maxStairs:0,maxAirGap:0,minBody:null} )
  }
  function check(group,label,x,z,extended=false){
    const s=statsFor(group)
    const y=floorAt(x,z)
    if(y===null || !world.can(x,z)){
      issues.push({group,label,reason:'unavailable',point:[x,z]})
      return
    }
    const stairs=hills.find(h=>{
      const t=(x-h.x)*h.sign
      return Math.abs(z-h.z)<=(h.sign>0?.782:.706) && t>=h.a-.07 && t<=(h.end-h.x)*h.sign+.28
    })
    const at=xyz(x,y,z)
    s.samples++
    if(stairs)s.stairs++
    const under=support(x,z,y,stairs)
    const error=under.hit<0?null:round(under.top-y)
    if(under.joint)s.joints++
    // A thin stone cap overhangs the deck's plan by up to 2 cm, at the
    // bottom of the 12 cm step. Record this separately from unsupported feet.
    const lip=error>tolerances.flat && error<=.06 && !onDeck(x,z) && onDeck(x,z,.025)
      && witness(under.hit).name==='granite'
    if(lip)s.lips++
    const errorKey=stairs?'maxStairs':lip?'maxLip':'maxFlat'
    if(!stairs && error!==null)s.maxAirGap=Math.max(s.maxAirGap,-error)
    if(error!==null && Math.abs(error)>s[errorKey]){
      s[errorKey]=Math.abs(error)
      s[errorKey+'At']=at
    }
    const mismatch=error===null || (!lip && Math.abs(error)>(stairs ? tolerances.riser:tolerances.flat))
    if(mismatch)s.unsupported++
    const range=extended ? .68 : .35
    const lower=clearance(x,z,y,stairs,range)
    const foot=lower && lower.at[1]<y+tolerances.footHeight ? lower:null
    const near=foot ? clearance(x,z,y,stairs,range,tolerances.footHeight) : lower
    const eye=near && near.distance<.16 ? eyeGap(x,y,z):null
    if(near && (!s.minBody||near.distance<s.minBody.distance))s.minBody={label,point:at,...near}
    let severity
    if(eye && eye.distance<tolerances.eye){s.eyes++;severity='eye'}
    else if(near && near.distance<tolerances.axis){s.axis++;severity='axis'}
    else if(near && near.distance<tolerances.body){s.body++;severity='body'}
    else if(near && near.distance<tolerances.shoulder){s.fringe++;severity='fringe'}
    else if(foot && foot.distance<tolerances.body){s.foot++;severity='foot'}
    if((severity && (group!=='grid'||severity==='eye'||severity==='axis')) || mismatch){
      records.push({group,label,point:at,severity:severity??'support',near,foot,eye,error,
        mismatch,support:under.hit>=0?witness(under.hit):null})
    }
    return {at,near,foot,eye,error,mismatch,
      support:extended && under.hit>=0 ? {top:round(under.top),...witness(under.hit)}:null}
  }

  // Hook a private copy of the controller into the existing eight-site walk.
  // Collect every actual step first, so a render or a dropped frame cannot
  // affect the trajectory. No camera or input state in the app is changed.
  const local=Object.assign(Object.create(Object.getPrototypeOf(walker)),walker,{
    camera:camera.clone(),pos:{...walker.pos},keys:new Set(),stick:{x:0,y:0}
  })
  const trace=[]
  local.update=function(dt){
    walker.update.call(this,dt)
    trace.push({x:this.pos.x,z:this.pos.z,yaw:this.yaw,dt,fall:this.pos.y-floorAt(this.pos.x,this.pos.z)})
  }
  const physics=auditRoutes({...garden,walker:local,camera:local.camera},plan)
  if(!physics.ok)issues.push({reason:'route',errors:physics.failures})
  const turnBack=trace.findIndex(({x,z},i)=>i>trace.length*.4&&Math.hypot(x-plan.start[0],z-plan.start[1])<1e-5)
  if(turnBack<0)issues.push({reason:'no return to start'})
  const angles=new Set()
  let airborne=0,maxFall=0,flight=0,longestDrop=0
  for(let i=0;i<trace.length;i++){
    const {x,z,yaw,fall,dt}=trace[i]
    const forward=i<=turnBack
    if(fall>.001)airborne++
    flight=fall>.001 ? flight+dt : 0
    longestDrop=Math.max(longestDrop,flight)
    maxFall=Math.max(maxFall,fall)
    const turn=i===0 || i===trace.length-1 || trace[i+1].yaw!==yaw || trace[i-1].yaw!==yaw
    if(turn || i%2===0)check(forward?'forward':'reverse',i,x,z)
    if(!forward || i%8)continue
    // Lateral samples remain on the walkable side of real collision tests.
    for(const side of [-1,1])for(const offset of [.42,.81,1.17]){
      const u=x+side*offset*Math.cos(yaw),v=z-side*offset*Math.sin(yaw)
      const k=Math.round(u*10)+','+Math.round(v*10)
      if(angles.has(k) || !world.can(u,v))continue
      angles.add(k)
      check('shoulders',i,u,v)
    }
  }
  const sights=[],centers=[]
  for(const [name,view] of [...views,...sites.map(s=>[s.name,s.view])]){
    const clearance=check('camera',name,view[0],view[1],true)
    sights.push({...outlook(name,view),clearance})
  }
  for(const {name,x,z,visit=[x,z]} of sites){
    centers.push({name,...check('center',name,...visit,true)})
  }
  for(const shot of sights)if(shot.clipped)issues.push({reason:'confined view',shot})

  function approach(group,label,x,z,dx,dz){
    if(!world.can(x,z))return
    const p={x,z}
    world.move(p,dx,dz)
    const residual=Math.hypot(p.x-x-dx,p.z-z-dz)
    const stopped=residual>.035
    const end=check(group,label,p.x,p.z,true)
    const obstacle=end?.foot??end?.near
    probes.push({group,label,from:[round(x),round(z)],toward:[round(dx),round(dz)],
      stopped,at:end?.at,obstacle,near:end?.near,eye:end?.eye,error:end?.error})
    if(!stopped)issues.push({reason:'passed target',label,from:[round(x),round(z)],at:end?.at})
    if(!obstacle && group!=='trees')issues.push({reason:'invisible barrier',label,at:end?.at})
  }
  for(const side of [-1,1]){
    for(const z of [-32,-24,-18,-12,-8,-7.32,-4.68,-4,0,6,12,18,25,32]){
      approach('walls','分园墙或券侧',-39+side*1.25,z,-side*2.45,0)
    }
    for(const z of [-23,-19,-15,-11,-8,-4,-2,2,5.5,8.5,11.65]){
      approach('walls','西廊柱',-34,z,side*2.2,0)
    }
    for(const x of [-29,-27,-21,-19,-15,-7,-5,-3,-1]){
      const z=x<-25?0:x<-17?4:-2
      if(x!==-7)approach('rails','曲桥',x,z,0,side*1.92)
    }
    for(const z of [-.7,.4,1.6,2.65])approach('rails','曲桥转弯',-17,z,side*1.83,0)
    for(const z of [-18.6,-19.8,-20.8,-23.5,-25,-27.7])approach('rails','北桥',z<-22?10:7,z,side*1.88,0)
    for(const x of [-21.5,-19,-17,-15,-13,-10.5])approach('rails','小飞虹',x,23,0,side*1.86)
    for(const h of hills)approach('rails',h.name,h.x,h.z,0,side*2)
    approach('rails','山涧桥',8.65,-9.4,0,side*1.12)
    const west=hills[0]
    for(const offset of [.94,1.04,1.14,1.24,1.34,1.44,1.54]){
      approach('stones','雪香坡脚护阶石',west.end+.52,west.z+side*offset,-.94,0)
    }
    approach('fittings','亭中石桌',-10+side*1.4,-2,-side*2.22,0)
    for(const x of [1.55,8.45])approach('fittings','厅堂家具',x+side*1.12,21.4,0,-2.1)
    for(const x of [-57.35,-50.65])approach('fittings','西园家具',x+side*1.12,17.8,0,2.22)
    for(const u of [2.04,2.82,4.12,5.41]){
      approach('walls','远香堂隔扇',5+u*side,16.33,0,2.3)
      approach('walls','鸳鸯馆隔扇',-54+u*side,23.12,0,-2.1)
    }
  }
  for(let i=-10;i<=12;i++){
    approach('stones','雪香南坡湖石',hills[0].x+.1*i,hills[0].z+4.5,0,-2.15)
  }
  const former=[]
  function oldContact(group,x,z){
    const height=floorAt(x,z)
    const near=clearance(x,z,height,null,.115,tolerances.footHeight)
    if(!near||near.distance>=tolerances.axis||!['trunk','bamboo'].includes(near.type))return
    const kind=near.type==='bamboo'?'bamboo':near.at[1]-height<.3?'root':'limb'
    former.push({group,kind,position:xyz(x,height,z),near,excluded:!world.can(x,z)})
  }
  let adjustedStarts=0,treeRays=0
  for(const [x,z] of trunks.values()){
    for(let n=0;n<12;n++){
      const a=Math.cos(n*Math.PI/6),b=Math.sin(n*Math.PI/6)
      let distance=1.02
      if(!base.can(x+distance*a,z+distance*b))continue
      treeRays++
      if(sweep){
        const old={x:x+distance*a,z:z+distance*b}
        base.move(old,-a*1.12,-b*1.12)
        oldContact('trees',old.x,old.z)
      }
      // If a spreading root occupies the old launch point, start farther
      // out on the same line. Never silently drop a pre-existing trial.
      while(distance<1.72 && !world.can(x+distance*a,z+distance*b))distance+=.05
      if(distance>1.02)adjustedStarts++
      approach('trees','实木树干',x+distance*a,z+distance*b,-a*(distance+.1),-b*(distance+.1))
    }
  }
  if(summary.trees.samples!==treeRays)issues.push({reason:'lost radial approaches',treeRays,actual:summary.trees.samples})

  // Never count stranded islands, walled service spaces, or an apparent
  // opening across two elevations unless real controller steps can reach it.
  // Preserve a short reproducible final approach for each grid warning.
  let flood,wood
  if(sweep){
    const [left,top,right,bottom]=bounds
    const step=.25,nx=Math.ceil((right-left)/step)+3,nz=Math.ceil((bottom-top)/step)+3
    const ix=1+Math.floor((plan.start[0]-left)/step),iz=1+Math.floor((plan.start[1]-top)/step)
    const x0=plan.start[0]-ix*step,z0=plan.start[1]-iz*step
    const t=performance.now()
    function fill(environment,inspect){
      const admitted=new Uint8Array(nx*nz),queue=new Uint32Array(nx*nz)
      const start=ix+iz*nx
      queue[0]=start
      admitted[start]=1
      let used=1,attempts=0
      const p={x:0,z:0}
      for(let cursor=0;cursor<used;cursor++){
        const id=queue[cursor],x=x0+(id%nx)*step,z=z0+Math.floor(id/nx)*step
        for(const delta of [1,-1,nx,-nx]){
          const next=id+delta
          if(admitted[next])continue
          const dx=Math.abs(delta)===1?delta*step:0,dz=dx===0?Math.sign(delta)*step:0
          if(!environment.can(x+dx,z+dz)){
            admitted[next]=2
            continue
          }
          p.x=x
          p.z=z
          attempts++
          environment.move(p,dx,dz)
          if(Math.hypot(p.x-x-dx,p.z-z-dz)>1e-6)continue
          queue[used++]=next
          admitted[next]=1
          if(inspect){
            const before=records.length
            check('grid',next,p.x,p.z)
            if(records.length>before)records.at(-1).from=[round(x),round(z)]
          }
        }
      }
      return {used,attempts,admitted}
    }
    const current=fill(world,true)
    flood={step,used:current.used,attempts:current.attempts,ms:round(performance.now()-t)}
    if(world.stems){
      const before=fill(base,false)
      flood.before=before.used
      flood.isolated=[]
      for(let id=0;id<nx*nz;id++)if(before.admitted[id]===1&&current.admitted[id]!==1){
        const x=x0+(id%nx)*step,z=z0+Math.floor(id/nx)*step
        if(world.can(x,z))flood.isolated.push([round(x),round(z)])
        oldContact('grid',x,z)
      }
      // Re-sample the extended outlines independently against the original
      // 3D triangles. Count only centres newly blocked by these outlines.
      const patches=new Set(),cells=new Set()
      let references=0
      for(const polygons of world.stems.cells.values()){
        references+=polygons.length
        for(const points of polygons)patches.add(points)
      }
      for(const points of patches){
        for(let i=0;i<points.length;i+=2){
          const a=Math.floor(points[i]*2),b=Math.floor(points[i+1]*2)
          for(let x=a-1;x<=a+1;x++)for(let z=b-1;z<=b+1;z++)cells.add(key(x,z))
        }
      }
      const route=itinerary(plan)
      const measure=.025
      wood={polygons:patches.size,references,bins:world.stems.cells.size,treeRays,adjustedStarts,
        measure,changed:0,unsupported:0,trunks:0,bamboo:0,other:0,decks:0,paving:0,
        nearestPath:Infinity,nearestRoute:Infinity,nearestView:Infinity,maxGap:0}
      wood.former={root:0,limb:0,bamboo:0,excluded:0}
      for(const contact of former){
        wood.former[contact.kind]++
        if(contact.excluded)wood.former.excluded++
      }
      for(const k of cells){
        const u=Math.round(k/2048),v=k-u*2048
        for(let a=0;a<20;a++)for(let b=0;b<20;b++){
          const x=.5*u+(a+.5)*measure,z=.5*v+(b+.5)*measure
          if(!world.stems.contact(x,z)||!base.can(x,z))continue
          wood.changed++
          if(onDeck(x,z)||floorAt(x,z)!==0)wood.decks++
          const {hit}=groundAt(x,z,0)
          if(hit>=0 && witness(hit).name!=='meadow')wood.paving++
          const near=clearance(x,z,0,null,.12,tolerances.footHeight)
          if(!near)wood.unsupported++
          else{
            wood.maxGap=Math.max(wood.maxGap,near.distance)
            if(near.type==='trunk')wood.trunks++
            else if(near.type==='bamboo')wood.bamboo++
            else wood.other++
          }
          const gap=plan.pathDistance(x,z)
          if(gap<wood.nearestPath){
            wood.nearestPath=round(gap)
            wood.closestPathPoint=[round(x),round(z)]
          }
          for(const {position:[a,,b]} of sights){
            wood.nearestView=Math.min(wood.nearestView,round(Math.hypot(a-x,b-z)))
          }
          for(let i=1;i<route.length;i++){
            const [a,b]=route[i-1],dx=route[i][0]-a,dz=route[i][1]-b
            const f=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)))
            wood.nearestRoute=Math.min(wood.nearestRoute,round(Math.hypot(x-a-f*dx,z-b-f*dz)))
          }
        }
      }
      wood.area=round(wood.changed*measure**2)
    }
  }
  const main=['camera','center','forward','reverse','shoulders','walls','rails','stones','fittings']
  const critical=[],review=[]
  for(const record of records){
    const {group,severity,mismatch,near,eye}=record
    if(mismatch || eye?.withinNearPlane || (main.includes(group)&&['eye','axis','body','fringe'].includes(severity))){
      critical.push(record)
    }else if(['eye','axis'].includes(severity)){
      if(['trunk','bamboo'].includes(near?.type))review.push(record)
      else critical.push(record)
    }
  }
  const close=records.filter(r=>r.eye?.withinNearPlane)
  const risks={}
  for(const r of close){
    const k=r.eye.name+' @ '+r.eye.origin
    const item=risks[k]??={count:0,distance:Infinity}
    item.count++
    if(r.eye.distance<item.distance)Object.assign(item,{distance:r.eye.distance,point:r.point,triangle:r.eye.triangle})
  }
  const reviewTypes={}
  for(const r of review)reviewTypes[r.near.type]=(reviewTypes[r.near.type]??0)+1
  return {physics,summary,sights,centers,probes,records,issues,critical,review,reviewTypes,flood,wood,former,tolerances,
    risks:{near:camera.near,hits:close.length,objects:risks},
    index:{faces,owners:owners.length,cells:bins.size,trunks:trunks.size,barkInstances,variants,counts,buildMs},
    timingMs:round(performance.now()-clock),airborne,maxFall:round(maxFall),longestDrop:round(longestDrop)}
}

let report
const {plugins,configure}=studyInputs('day')
await session(option('label')||'clearance12',async(page,files)=>{
  const data=await page.evaluate(inspect,{views,sweep:process.argv.includes('--sweep')})
  const {records,probes,critical,review,issues,former,...summary}=data
  writeFileSync(files+'/contacts.json',JSON.stringify({records,probes,critical,review,issues,former},null,2))
  report={...summary,probes:probes.length,issues:issues.length,critical:critical.length,review:review.length,
    contactFile:'contacts.json'}
  console.log('Indexed',report.index.faces,'triangles in',report.index.buildMs+'ms')
  console.log(report.physics,report.timingMs+'ms')
  console.table(Object.fromEntries(Object.entries(report.summary).map(([group,s])=>{
    const {maxFlatAt,maxStairsAt,maxLipAt,minBody,...counts}=s
    return [group,counts]
  })))
  console.log('issues',issues.length,'critical',critical.length,'review',review.length,report.reviewTypes)
  console.log('eye contacts closer than near plane:',report.risks.hits)
  if(report.flood)console.log('flood fill',report.flood)
  if(report.wood)console.log('stem coverage',report.wood)
  if(issues.length)console.log(issues.slice(0,2))
  if(critical.length)console.log(critical.slice(0,2))
  return report
},{width:600,height:350,plugins,configure})
assert(report.physics.ok && report.sights.length===views.length+sites.length)
assert(views.length>=19 && sites.length>=9 && report.summary.center.samples===sites.length)
for(const label of ['trunk','terrain','hill','furniture','building','wall','corridor','rock','bamboo']){
  assert(report.index.counts[label]>0,'Empty geometry category: '+label)
}
assert(report.index.trunks>=50 && report.index.barkInstances>=report.index.trunks)
assert(report.summary.forward.samples>6000 && report.summary.reverse.samples>6000)
assert(report.summary.shoulders.samples>6000 && report.summary.walls.samples>=55 && report.summary.rails.samples>=50)
assert(report.summary.stones.samples>=30 && report.summary.trees.samples>=500)
if(process.argv.includes('--sweep')){
  const {flood,wood}=report
  assert(flood.used>90000,'Flood fill did not reach most of the garden')
  assert.deepEqual(flood.isolated,[],'An accessible pocket became isolated')
  assert(wood && wood.polygons>0 && wood.treeRays===report.summary.trees.samples)
  assert.equal(wood.former.excluded,wood.former.root+wood.former.limb+wood.former.bamboo)
  assert.equal(wood.unsupported+wood.other+wood.decks+wood.paving,0,'Stem contacts extend beyond the unpaved planting area')
  assert(wood.nearestPath>1.5 && wood.nearestRoute>1.5,'A stem contact narrows a paved path')
}
assert.equal(report.issues,0,'A tested view or solid collider failed')
assert.equal(report.risks.hits,0,'A solid surface is closer to the eye than the near clip distance')
assert.equal(report.critical,0,'Insufficient clearance or missing support. See contacts.json')
if(process.argv.includes('--strict'))assert.equal(report.review+report.issues,0,'Inspect contacts.json')
