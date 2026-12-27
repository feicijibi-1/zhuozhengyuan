// In a fully loaded Vite page, run
// (await import('/tests/estate-eye.mjs')).auditEstateEye(window.garden)
// For an optional flood fill from the entry pass {sweep:true} or a pitch
// in metres, e.g. {sweep:.25}. No draw calls or live visitor movement.
// Tests rigid meshes and glazing. Flexible foliage with cut-out alpha,
// transparent effects, water and moving creatures are not solid obstacles.
import {sites,start,bridgeStart,passages,hills,bridges,extraBridges,eastCourt,
  floorAt,worldBounds,estateBuildings,decks} from '../src/plan.js'
import {Walker} from '../src/movement.js'
import {walkLines} from '../src/trails.js'
import {bankHeight,lawns} from '../src/relief.js'

const round=x=>Math.round(x*10000)/10000
const xyz=(x,y,z)=>[round(x),round(y),round(z)]
const radius=.21,pitch=.54
const cell=x=>Math.floor(x/pitch)
const binKey=(i,j)=>i*4096+j
const size=17,pack=4096
const limit={flat:.027,stair:.11,eye:.095,body:.105,head:1.81,shoulder:.20}
const bark=/^园树 · (.+)_(\d)_Bark$/
const ignore=/^(林下 · |林木 · (bamboo|cypress foliage)|园树 · .*_Leaves$|园路 · 细草|石隙 · |临水菖蒲|斜枝 · 松针|枇杷 · 卷叶|lotus-|荷梗 · |烟雨 · |背风水湾 · |赤蜻 · |灯纱余晕|鲤群|浮叶)/

function stairAt(x,z){
  for(const h of hills){
    const t=(x-h.x)*h.sign
    if(Math.abs(z-h.z)<.84&&t>=h.a-.016&&t<=(h.end-h.x)*h.sign+.016)return h
  }
}

// A local Walker uses the production W-key integrator, including gravity
// and the special downhill step. Do not install another set of listeners.
function footSurvey({world,camera},court,sweep,add,fail){
  const visitor=Object.assign(Object.create(Walker.prototype),{
    _enabled:true,camera:camera.clone(),world,keys:new Set(),stick:{x:0,y:0},pos:{},
    lens:{zoom:1,reset(){},update(){}}
  })
  let walked=0,peakFall=0,eyeError=0,steps=0
  const openings=[]
  // Thin lips or exposed roots can lie between cells even on dense grids.
  // Verify each retained coordinate from a reachable neighbour before use.
  const checks=[
    ['听雨轩北院东岸',40.8,58.14],['芙蓉榭岸石',72.085,38.01],
    ['听雨轩北蕉',29,46.3],['南庭蕉东',31.75,74.3],['南庭蕉西',30.8349,75.9177],
    ['正门东横带',89.3,106.92],['正门西横带',82.7,106.92],
    ['西池桥缝',-70.24,-3.24],['西园竹枝',-47.335,24.955],['南院竹枝',8.655,71.815],
    ['中园树根',39.8316,21.8707],['北岸松根',.3834,-31.4252],['东园松根',100.0412,28.92]
  ].map(([label,x,z])=>({label,x,z,result:world.can(x,z)?'unreached':'blocked'}))
  const walk=(x,z,u,v)=>{
    const p={x,z}
    world.move(p,u-x,v-z)
    return Math.hypot(p.x-u,p.z-v)<1e-6
  }
  function requirePoint(label,x,z){
    if(world.can(x,z))return true
    fail('blocked',label,x,z,0,{contact:world.contact(x,z)})
    return false
  }
  function route(line,label){
    const [x,z]=line[0]
    if(!visitor.place(x,z,0)){requirePoint(label,x,z);return}
    visitor.keys.add('KeyW')
    add('route',label,x,z,visitor.pos.y)
    for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1],[u,v]=line[i],dx=u-x,dz=v-z
      const length=Math.hypot(dx,dz),n=Math.ceil(length/.064)
      visitor.yaw=Math.atan2(-dx,-dz)
      for(let j=1;j<=n;j++){
        visitor.update(length/(2.55*n))
        const p=visitor.pos,eye=visitor.camera.position,y=floorAt(p.x,p.z)
        const drift=Math.hypot(p.x-x-j*dx/n,p.z-z-j*dz/n)
        const deviation=Math.hypot(eye.x-p.x,eye.y-p.y-1.65,eye.z-p.z)
        steps++
        walked+=length/n
        peakFall=Math.max(peakFall,p.y-y)
        eyeError=Math.max(eyeError,deviation)
        if(drift>1e-6||deviation>1e-6||y===null||p.y-y>.121||p.y<y-1e-6){
          fail('walking',label,p.x,p.z,drift,{target:[u,v],floor:y,foot:p.y,eye:deviation})
          return
        }
        add('route',label,p.x,p.z,p.y)
        if(j%4===1)for(const sign of [-1,1]){
          const a=p.x+.54*sign*dz/length,b=p.z-.54*sign*dx/length
          if(world.can(a,b)&&walk(p.x,p.z,a,b))add('lane',label,a,b)
        }
      }
    }
  }
  const lines=walkLines()
  lines.forEach((line,i)=>route(line,'path '+i))
  // The reverse traversal also catches downward transitions hidden on the climb.
  lines.forEach((line,i)=>route([...line].reverse(),'return '+i))
  const slopes=[]
  // Find the steepest walkable 1.4 m descent on each rolling lawn.
  // Sample the actual W-key fall at both speeds rather than testing only
  // the height function, which stays continuous even when feet lose contact.
  for(const bed of lawns){
    let grade=0,anchor
    for(let x=bed.left+.25;x<bed.right;x+=.5)for(let z=bed.top+.25;z<bed.bottom;z+=.5){
      if(bankHeight(x,z)<.15)continue
      const dx=bankHeight(x-.2,z)-bankHeight(x+.2,z),dz=bankHeight(x,z-.2)-bankHeight(x,z+.2)
      const length=Math.hypot(dx,dz)
      if(length<=grade*.4)continue
      const u=dx/length,v=dz/length,a=x-u*.7,b=z-v*.7
      if(!world.can(a,b)||!walk(a,b,x+u*.7,z+v*.7))continue
      grade=length/.4
      anchor=[a,b,u,v]
    }
    if(!anchor)continue
    const [x,z,u,v]=anchor
    for(const speed of [2.55,4.5]){
      const n=Math.ceil(1.4/(speed/60)),label='slope '+bed.left+','+bed.top
      visitor.place(x,z,Math.atan2(-u,-v))
      visitor.keys.add('KeyW')
      if(speed===4.5)visitor.keys.add('ShiftLeft')
      let gap=0
      for(let i=1;i<=n;i++){
        visitor.update(1.4/(speed*n))
        const p=visitor.pos,ground=floorAt(p.x,p.z)
        const deviation=Math.abs(visitor.camera.position.y-p.y-1.65)
        const drift=Math.hypot(p.x-x-1.4*i*u/n,p.z-z-1.4*i*v/n)
        if(ground===null||drift>1e-6||deviation>1e-6||Math.abs(p.y-ground)>1e-6||visitor.vy!==0){
          fail('slope',label,p.x,p.z,drift,{ground,foot:p.y,eye:deviation})
          break
        }
        eyeError=Math.max(eyeError,deviation)
        steps++
        walked+=1.4/n
        gap=Math.max(gap,p.y-ground)
        add('slope',label,p.x,p.z,p.y)
      }
      slopes.push({from:[round(x),round(z)],grade:round(grade),speed,peakGap:round(gap)})
    }
  }
  for(const [i,[line,width]] of [...bridges,...extraBridges].entries()){
    for(const end of [0,1]){
      const [[x,z],[u,v]]=end?[...line].reverse():line
      const length=Math.hypot(x-u,z-v),dx=(x-u)/length,dz=(z-v)/length
      for(let j=-14;j<=32;j++)for(let m=-4;m<=4;m++){
        const cross=(width/2-.38)*m/4
        const a=x+dx*j*.06+cross*dz,b=z+dz*j*.06-cross*dx
        if(world.can(a,b)&&walk(x,z,a,b))add('landing','bridge '+i+'.'+end,a,b)
      }
    }
  }
  // Probe the centreline and every accessible chord of each opening. Unlike
  // a width inferred from colliders alone, these samples also test the arch.
  function opening(label,x,z,dx,dz,extent,required){
    const info={label,center:[x,z],chords:0,low:null,high:null,ceiling:null}
    openings.push(info)
    if(!requirePoint(label,x,z))return
    for(let j=-20;j<=20;j++){
      const off=j*extent/20,u=x+dz*off,v=z-dx*off
      if(!world.can(u,v)||!walk(x,z,u,v)||!walk(u,v,u+dx,v+dz)||!walk(u,v,u-dx,v-dz)){
        if(Math.abs(off)<=required)fail('opening',label,u,v,off,{center:[x,z]})
        continue
      }
      info.chords++
      info.low??=round(off)
      info.high=round(off)
      for(let k=-13;k<=13;k++)add('door',label,u+k*dx/13,v+k*dz/13,undefined,info)
    }
  }
  for(const [i,[x,z,u,v]] of passages.entries()){
    opening('partition '+i,(x+u)/2,(z+v)/2,+(x===u),+(z===v),1.35,.5)
  }
  opening('别有洞天',-39,-6,1,0,1.3,.5)
  for(const s of sites.filter(s=>s.kind==='gate')){
    opening(s.name,s.x,s.z,Math.round(Math.sin(s.yaw)),Math.round(Math.cos(s.yaw)),2.4,.48)
  }
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    opening('梧竹幽居 '+dx+','+dz,eastCourt.x+1.77*dx,eastCourt.z+1.77*dz,dx,dz,.67,.4)
  }
  for(const [label,p] of [['门外',start],['旧曲桥',bridgeStart],
    ...sites.flatMap(s=>[[s.name+' visit',s.visit??[s.x,s.z]],[s.name+' view',s.view]])]){
    if(requirePoint(label,...p))add('site',label,p[0],p[1])
  }
  // Only include points connected to a known landing by real controller
  // movements. An arbitrary coordinate in a sealed wall cavity is irrelevant.
  function flood(label,x,z,halfX,halfZ,step=.215,extended=false){
    if(!world.can(x,z))return
    const rx=Math.ceil(halfX/step),rz=Math.ceil(halfZ/step)
    const seen=new Set([0]),q=[[0,0]]
    for(let i=0;i<q.length;i++){
      const [a,b]=q[i],u=x+a*step,v=z+b*step
      add(extended?'sweep':'court',label,u,v)
      if(extended)for(const p of checks){
        if(p.result!=='unreached'||Math.abs(p.x-u)>step||Math.abs(p.z-v)>step)continue
        if(walk(u,v,p.x,p.z)){
          p.result='tested'
          add('regression',p.label,p.x,p.z)
        }
      }
      for(const [l,m] of [[a+1,b],[a-1,b],[a,b-1],[a,b+1]]){
        const key=l*8192+m
        if(seen.has(key)||Math.abs(l)>rx||Math.abs(m)>rz)continue
        const p=x+l*step,r=z+m*step
        if(extended){
          const stop={x:u,z:v}
          world.move(stop,p-u,r-v)
          if(Math.hypot(stop.x-p,stop.z-r)>1e-6){
            if(Math.hypot(stop.x-u,stop.z-v)>.015)add('slide',label,stop.x,stop.z)
            if(!world.can(p,r))seen.add(key)
            continue
          }
        }else{
          if(!world.can(p,r)){seen.add(key);continue}
          if(!walk(u,v,p,r))continue
        }
        seen.add(key)
        q.push([l,m])
      }
    }
  }
  if(court)for(const s of sites){
    const [x,z]=s.visit??[s.x,s.z]
    const deck=decks.find(([u,v])=>Math.abs(u-s.x)<.1&&Math.abs(v-s.z)<1.01)
    let w=deck?.[2]||s.w||5,d=deck?.[3]||s.d||5
    if(Math.abs(Math.sin(s.yaw||0))>.5)[w,d]=[d,w]
    if(s.kind==='gate'){w=22;d=20}
    if(s.kind==='court'){w=16;d=18}
    if(world.can(x,z))flood(s.name,x,z,w/2+1.45,d/2+1.45)
    if(s.kind==='gate'||s.kind==='rock')flood(s.name+' 外场',s.x+(s.kind==='rock'?-4:0),s.z,7,7)
  }
  if(sweep){
    const [x,z]=start,[l,t,r,b]=worldBounds
    const spacing=sweep===true ? .36 : sweep
    if(!Number.isFinite(spacing)||spacing<.18||spacing>.6)throw Error('Use a grid pitch between .18 and .6 m')
    flood('entrance sweep',x,z,Math.max(x-l,r-x),Math.max(z-t,b-z),spacing,true)
  }
  return {lines:lines.length,steps,walked:round(walked),eyeError,peakFall:round(peakFall),openings,slopes,
    regressions:sweep?checks:[]}
}

// Ask the same CPU selection hooks as a close visitor. The shadow flag
// prevents frustum compaction of the stone bank and of the tree instances.
// Matrix copies survive the next selection. Never submit a WebGL frame.
function selectGeometry({scene,three:T,camera,renderer},add){
  const probe=camera.clone(),matrix=new T.Matrix4(),trunks=new Map()
  const shadow=renderer.shadowMap.needsUpdate,meshes=[]
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{if(o.isInstancedMesh&&bark.test(o.name))meshes.push(o)})
  probe.zoom=32
  probe.updateProjectionMatrix()
  function at(x,z){
    probe.position.set(x,2,z)
    probe.updateMatrixWorld()
    scene.onBeforeRender(renderer,scene,probe)
    scene.onAfterRender(renderer,scene,probe)
  }
  try{
    renderer.shadowMap.needsUpdate=true
    at(25,24)
    scene.traverseVisible(o=>{
      if(!o.isMesh||!o.geometry.attributes.position||bark.test(o.name)||ignore.test(o.name))return
      const material=o.material
      const glazing=/_glass$|_明瓦$/.test(o.name)
      const plaque=/^(题额|上联|下联|楹联|砖额)/.test(o.name)
      if(material.isShaderMaterial||material.transparent&&!glazing||material.isMeshBasicMaterial&&!plaque||material.visible===false)return
      if(o.isInstancedMesh)for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,matrix)
        add(o,matrix.premultiply(o.matrixWorld),i)
      }
      else add(o,o.matrixWorld,null)
    })
    const [l,t,r,b]=worldBounds
    for(let x=l+12;x<=r+12;x+=24)for(let z=t+12;z<=b+12;z+=24){
      at(x,z)
      for(const mesh of meshes){
        if(!mesh.visible)continue
        const [,species,n]=mesh.name.match(bark)
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,matrix)
          matrix.premultiply(mesh.matrixWorld)
          const e=matrix.elements,id=[species,e[12],e[14],e[0],e[8]].join('/')
          if((trunks.get(id)?.lod??3)>+n)trunks.set(id,{mesh,lod:+n,m:matrix.clone()})
        }
      }
    }
    for(const {mesh,m} of trunks.values())add(mesh,m,null)
  }finally{
    renderer.shadowMap.needsUpdate=shadow
    scene.onBeforeRender(renderer,scene,camera)
    scene.onAfterRender(renderer,scene,camera)
  }
  return trunks.size
}

// A sparse XZ grid contains only cells visited by the survey. Extend each
// triangle's bin interval by the probe radius, not the triangle itself.
function makeIndex(T,bins){
  const chunks=[],owners=[],counts={}
  const vertex=new T.Vector3()
  let faces=0
  function add(o,matrix,instance){
    const {geometry:g,material}=o,p=g.attributes.position
    const index=g.index,indices=index?.array,first=g.drawRange.start
    const n=Math.min(index?.count??p.count,first+g.drawRange.count)
    if(n<3)return
    if(!g.boundingBox)g.computeBoundingBox()
    const box=g.boundingBox.clone().applyMatrix4(matrix)
    if(box.min.y>5||box.max.y<-.32)return
    const name=[o.parent?.name,o.name||material.name||g.name||g.type].filter(Boolean).join('/')
    const owner=owners.length
    owners.push({name,instance,mesh:o.id,origin:xyz(...matrix.elements.slice(12,15)),
      soft:material.name==='门庭草木',both:material.side===T.DoubleSide})
    const flip=(matrix.determinant()<0)!==(material.side===T.BackSide)
    const verts=new Float64Array(3*p.count)
    for(let i=0;i<p.count;i++)vertex.fromBufferAttribute(p,i).applyMatrix4(matrix).toArray(verts,3*i)
    let total=0
    for(let i=first;i+2<n;i+=3){
      const a=3*(indices?indices[i]:i)
      let b=3*(indices?indices[i+1]:i+1),c=3*(indices?indices[i+2]:i+2)
      if(flip){const s=b;b=c;c=s}
      const low=Math.min(verts[a+1],verts[b+1],verts[c+1]),high=Math.max(verts[a+1],verts[b+1],verts[c+1])
      if(high<-.32||low>5)continue
      const l=Math.min(verts[a],verts[b],verts[c]),r=Math.max(verts[a],verts[b],verts[c])
      const t=Math.min(verts[a+2],verts[b+2],verts[c+2]),u=Math.max(verts[a+2],verts[b+2],verts[c+2])
      const i0=cell(l-radius),i1=cell(r+radius),j0=cell(t-radius),j1=cell(u+radius)
      let found=false
      for(let x=i0;x<=i1;x++)for(let z=j0;z<=j1;z++){
        const bin=bins.get(binKey(x,z))
        if(!bin||low>bin.upper||high<bin.lower)continue
        found=true
        bin.ids.push(faces)
      }
      if(!found)continue
      if(faces%pack===0)chunks.push(new Float64Array(size*pack))
      const f=chunks[chunks.length-1],v=size*(faces%pack)
      f[v]=verts[a];f[v+1]=verts[a+1];f[v+2]=verts[a+2]
      f[v+3]=verts[b];f[v+4]=verts[b+1];f[v+5]=verts[b+2]
      f[v+6]=verts[c];f[v+7]=verts[c+1];f[v+8]=verts[c+2]
      f[v+9]=l;f[v+10]=r;f[v+11]=t;f[v+12]=u
      f[v+13]=low;f[v+14]=high;f[v+15]=owner;f[v+16]=Math.floor(i/3)
      total++
      faces++
    }
    if(total)counts[name]=(counts[name]||0)+total
  }
  function identify(id){
    if(id<0)return null
    const f=chunks[Math.floor(id/pack)],i=size*(id%pack)
    const {both,...object}=owners[f[i+15]]
    return {...object,face:f[i+16]}
  }
  return {add,chunks,owners,identify,counts,get triangles(){return faces}}
}

// Clip a triangle to a vertical interval and measure horizontal distance
// to the resulting polygon. Vertical posts may have zero projected area.
function clip(a,i,end,b,y,sign){
  let n=0
  for(let j=i,k=end-3;j<end;k=j,j+=3){
    const keep=(a[j+1]-y)*sign>=0
    if(keep!==((a[k+1]-y)*sign>=0)){
      const f=(y-a[k+1])/(a[j+1]-a[k+1])
      b[n++]=a[k]+f*(a[j]-a[k])
      b[n++]=y
      b[n++]=a[k+2]+f*(a[j+2]-a[k+2])
    }
    if(keep){b[n++]=a[j];b[n++]=a[j+1];b[n++]=a[j+2]}
  }
  return n
}
const temp=new Float64Array(24),poly=new Float64Array(24)
function axisGap(f,i,x,z,foot,head){
  const clipped=clip(f,i,i+9,temp,foot,1)
  if(!clipped)return Infinity
  const end=clip(temp,0,clipped,poly,head,-1)
  let odd=false,best=Infinity
  for(let j=0,k=end-3;j<end;k=j,j+=3){
    const u=poly[k]-x,v=poly[k+2]-z,a=poly[j]-x,b=poly[j+2]-z
    const dx=a-u,dz=b-v
    if((v>0)!==(b>0)&&u-v*dx/dz>0)odd=!odd
    const t=Math.max(0,Math.min(1,-(u*dx+v*dz)/(dx*dx+dz*dz||1)))
    best=Math.min(best,(u+t*dx)**2+(v+t*dz)**2)
  }
  return odd?0:Math.sqrt(best)
}

function probeRays(T,index){
  const {chunks,owners}=index
  const triangle=new T.Triangle(),{a,b,c}=triangle
  const down=new T.Ray(new T.Vector3(),new T.Vector3(0,-1,0))
  const up=new T.Ray(new T.Vector3(),new T.Vector3(0,1,0))
  const q=new T.Vector3(),eye=new T.Vector3()
  let tests=0
  function sight(ids,x,z,y,foot,stair,ceiling,joint=false){
    down.origin.set(x,y+.32,z)
    up.origin.set(x,foot+(stair ? .34 : .2),z)
    eye.set(x,foot+1.65,z)
    let high=-Infinity,head=Infinity,gap=Infinity,axis=Infinity
    let floorId=-1,overId=-1,eyeId=-1,bodyId=-1,contact=null,brush=Infinity,herb=-1
    for(const id of ids){
      const f=chunks[Math.floor(id/pack)],i=size*(id%pack),low=f[i+13],top=f[i+14]
      if(top<y-.32||low>ceiling)continue
      const l=f[i+9],r=f[i+10],t=f[i+11],u=f[i+12]
      const vertical=x>=l-1e-8&&x<=r+1e-8&&z>=t-1e-8&&z<=u+1e-8
      const soft=owners[f[i+15]].soft
      if(vertical){
        a.fromArray(f,i)
        b.fromArray(f,i+3)
        c.fromArray(f,i+6)
        if(!soft&&top>high&&low<=down.origin.y){
          tests++
          if(down.intersectTriangle(a,b,c,!owners[f[i+15]].both,q)&&q.y>high){
            high=q.y
            floorId=id
          }
        }
        if(!soft&&!joint&&top>=up.origin.y&&low<=head){
          tests++
          if(up.intersectTriangle(a,b,c,false,q)&&q.y<head){
            head=q.y
            overId=id
          }
        }
      }
      if(joint||top<up.origin.y||low>foot+limit.head||x<l-radius||x>r+radius||z<t-radius||z>u+radius)continue
      if(top>=eye.y-radius&&low<=eye.y+radius){
        if(!vertical){
          a.fromArray(f,i)
          b.fromArray(f,i+3)
          c.fromArray(f,i+6)
        }
        triangle.closestPointToPoint(eye,q)
        const d=eye.distanceTo(q)
        if(d<gap&&d<=radius){
          gap=d
          eyeId=id
          contact=xyz(q.x,q.y,q.z)
        }
      }
      const distance=axisGap(f,i,x,z,up.origin.y,foot+limit.head)
      // The hand-modelled entrance herbs can brush past a leg. They
      // cannot support a foot, but eye contact is still a hard failure.
      if(soft){
        if(distance<brush){brush=distance;herb=id}
        continue
      }
      if(distance<axis&&distance<=radius){
        axis=distance
        bodyId=id
      }
    }
    return {high,floorId,head,overId,gap,eyeId,contact,axis,bodyId,brush,herb}
  }
  return {sight,get tests(){return tests}}
}

export function auditEstateEye(garden=window.garden,{court=true,sweep=false}={}){
  const t0=performance.now(),bins=new Map(),samples=[]
  const issues=new Map(),notes=new Map(),groups={},totals={}
  let discrepancies=0,advisories=0
  function issue(store,kind,label,x,z,d,details){
    const name=details.object?.name||''
    const tag=[kind,name,Math.floor(x/3),Math.floor(z/3)].join('|')
    const value=Number.isFinite(d)?round(d):null
    const other=store.get(tag)
    const worse=['eye','body','shoulder','low ceiling'].includes(kind)?value<other?.value:
      Math.abs(value)>Math.abs(other?.value)
    if(!other||worse)store.set(tag,{kind,label,at:[round(x),round(z)],value,...details,count:(other?.count||0)+1})
    else other.count++
    totals[kind]=(totals[kind]||0)+1
    if(store===issues)discrepancies++
    else advisories++
  }
  const fail=(...args)=>issue(issues,...args)
  const warn=(...args)=>issue(notes,...args)
  function add(type,label,x,z,foot,opening){
    const y=floorAt(x,z)
    if(y===null){fail('water',label,x,z,0,{});return}
    const key=binKey(cell(x),cell(z))
    let bin=bins.get(key)
    if(!bin){
      bin={ids:[],upper:-Infinity,lower:Infinity}
      bins.set(key,bin)
    }
    const ceiling=y+(opening?4.9:2.26)
    bin.upper=Math.max(bin.upper,ceiling)
    bin.lower=Math.min(bin.lower,y-.32)
    samples.push({type,label,x,z,y,foot:foot??y,ceiling,opening,bin})
  }
  const survey=footSurvey(garden,court,sweep,add,fail)
  const t1=performance.now(),index=makeIndex(garden.three,bins)
  const trunks=selectGeometry(garden,index.add)
  const t2=performance.now(),rays=probeRays(garden.three,index)
  for(const {type,label,x,z,y,foot,ceiling,opening,bin} of samples){
    const stair=stairAt(x,z),tol=stair?limit.stair:limit.flat
    const group=groups[stair?'stair':type]??={n:0,joints:0,uneven:0,eye:0,body:0,shoulder:0,
      highest:0,lowest:0,closestEye:null,closestBody:null,lowCeiling:null}
    group.n++
    const detail=rays.sight(bin.ids,x,z,y,foot,stair,ceiling)
    const {high,floorId,head,overId,gap,eyeId,contact,axis,bodyId}=detail
    if(detail.brush<limit.body)warn('herbs',label,x,z,detail.brush,{object:index.identify(detail.herb)})
    const diff=high-y
    if(Math.abs(diff)>tol){
      // At a mathematical step edge only, the Float32 render mesh can
      // end a few microns before the double-precision floor predicate.
      // Check for a true height boundary before probing the high side.
      let atEdge=false
      for(const [a,b] of [[.00003,0],[-.00003,0],[0,.00003],[0,-.00003]]){
        if(floorAt(x-a,z-b)===y||floorAt(x+a,z+b)!==y)continue
        const s=rays.sight(bin.ids,x+a,z+b,y,foot,stair,ceiling,true)
        if(Math.abs(s.high-y)<=tol){atEdge=true;break}
      }
      // Stone joints and shared edges can also fall between two stones.
      // Require support at two offsets at the same design level.
      let adjacent=0
      for(const [a,b] of [[.023,0],[-.023,0],[0,.023],[0,-.023]]){
        const level=floorAt(x+a,z+b)
        if(level===null||Math.abs(level-y)>.022)continue
        const s=rays.sight(bin.ids,x+a,z+b,level,foot,stair,ceiling,true)
        if(Math.abs(s.high-level)<=tol)adjacent++
      }
      if(atEdge)group.numericEdges=(group.numericEdges||0)+1
      else if(adjacent>=2&&diff<.145)group.joints++
      else{
        group.uneven++
        fail(floorId<0?'unsupported':diff>0?'raised surface':'floating',label,x,z,diff,
          {expected:round(y),actual:floorId<0?null:round(high),object:index.identify(floorId)})
      }
    }
    if(Number.isFinite(diff)){
      group.highest=Math.max(group.highest,round(diff))
      group.lowest=Math.min(group.lowest,round(diff))
    }
    if(head<=ceiling){
      const height=round(head-foot)
      group.lowCeiling=Math.min(group.lowCeiling??Infinity,height)
      if(opening)opening.ceiling=Math.min(opening.ceiling??Infinity,height)
      if(height<limit.head)fail('low ceiling',label,x,z,height,{object:index.identify(overId)})
      else if(height<2.02)warn('overhead',label,x,z,height,{object:index.identify(overId)})
    }
    if(eyeId>=0){
      group.closestEye=Math.min(group.closestEye??Infinity,round(gap))
      if(gap<limit.eye){
        group.eye++
        fail('eye',label,x,z,gap,{point:contact,eye:round(foot+1.65),object:index.identify(eyeId)})
      }
    }
    if(bodyId>=0){
      group.closestBody=Math.min(group.closestBody??Infinity,round(axis))
      if(axis<limit.body){
        group.body++
        fail('body',label,x,z,axis,{foot:round(foot),object:index.identify(bodyId)})
      }else if(axis<limit.shoulder){
        group.shoulder++
        warn('shoulder',label,x,z,axis,{foot:round(foot),object:index.identify(bodyId)})
      }
    }
  }
  const t3=performance.now()
  const failures=[...issues.values()].sort((a,b)=>b.count-a.count)
  const warnings=[...notes.values()].sort((a,b)=>b.count-a.count)
  return {ok:failures.length===0,failures,warnings,totals,groups,limit,...survey,
    counts:{samples:samples.length,bins:bins.size,trunks,faces:index.triangles,rayTests:rays.tests,
      discrepancies,advisories,buildings:estateBuildings.length,sites:sites.length,owners:index.owners.length,
      woodyPatches:garden.world.stems?.patches||0,woodyFaces:garden.world.stems?.faces||0},
    elapsedMs:Math.round(t3-t0),timing:{walk:Math.round(t1-t0),index:Math.round(t2-t1),rays:Math.round(t3-t2)}}
}

