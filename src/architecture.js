import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { loadJoinery } from './joinery.js'
import { pavilion } from './pavilion.js'
import { inscription, tabletFace } from './inscriptions.js'
import { bracketCarving } from './carving.js'
export { inscription }

const { sin, cos, PI, abs } = Math
const both = [-1, 1]
const vec = (x,y,z) => new T.Vector3(x,y,z)
const up = vec(0,1,0)
const ink=0x30221e, wood=0x543226, red=0x692f22, vermilion=0x963622, gold=0xb38b54
const walnut=0x493029
const block=new T.BoxGeometry()
const round=new T.CylinderGeometry(1,1,1,12)
const rod=new T.CylinderGeometry(1,1,1,5,1,true)
const bead=new T.SphereGeometry(1,10,6)
const lightShell=new T.SphereGeometry(1,18,10)
const panelShell=new T.CylinderGeometry(1,1,2,8)
const lacquer=new T.MeshStandardMaterial({roughness:.77})
const identity=new T.Quaternion()

export async function loadArchitecture(){
  const loader=new GLTFLoader()
  // Three includes the decoder in its ES module. No separately hosted WASM.
  const roofLoader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const asset=name=>loader.loadAsync(import.meta.env.BASE_URL+'models/'+name+'.glb')
  const [trim,roof,summerhouse,posts]=await Promise.all([
    loadJoinery(),roofLoader.loadAsync(import.meta.env.BASE_URL+'models/garden_roofs.glb'),asset('hefeng'),asset('columns')
  ])
  const roofs=new Map(roof.scene.children.map(part=>[part.name,part]))
  const columns=new Map(posts.scene.children.map(part=>[part.name,part]))
  for(const glb of [roof,summerhouse,posts])glb.scene.traverse(part=>{
    if(!part.isMesh)return
    if(part.material.map)part.material.map.anisotropy=8
    part.material.side=T.DoubleSide
    part.castShadow=part.receiveShadow=true
  })
  return {trim,roofs,columns,summerhouse:summerhouse.scene}
}

// The Blender packet points to adjacent samples of the same tile or end
// grain. Far views keep the continuous roof field and each load-bearing
// member. Only the index buffers differ, including in reflection passes.
function roofDetail(scene,roofs) {
  const levels=[]
  for(const mesh of roofs.values()){
    const weld=mesh.userData.eaveWeld
    if(!weld)continue
    delete mesh.userData.eaveWeld
    if(import.meta.env.DEV&&new URLSearchParams(location.search).has('bake'))continue
    const near=mesh.geometry,far=new T.BufferGeometry()
    const codes=atob(weld),bytes=new Int8Array(codes.length)
    for(let i=0;i<bytes.length;i++)bytes[i]=codes.charCodeAt(i)
    if(bytes.length!==near.attributes.position.count)throw Error('屋面索引版本不匹配 '+mesh.name)
    const base=near.index.array
    const reduced=new base.constructor(base.length)
    let count=0
    for(let i=0;i<base.length;i+=3){
      const a=base[i]+bytes[base[i]]
      const b=base[i+1]+bytes[base[i+1]]
      const c=base[i+2]+bytes[base[i+2]]
      if(a===b||b===c||c===a)continue
      reduced[count++]=a
      reduced[count++]=b
      reduced[count++]=c
    }
    far.setIndex(new T.BufferAttribute(reduced.slice(0,count),1))
    for(const [key,value] of Object.entries(near.attributes))far.setAttribute(key,value)
    if(!near.boundingBox)near.computeBoundingBox()
    if(!near.boundingSphere)near.computeBoundingSphere()
    far.boundingBox=near.boundingBox
    far.boundingSphere=near.boundingSphere
    far.name=near.name
    const box=near.boundingBox.clone().translate(mesh.parent.position)
    levels.push({mesh,near,far,box})
  }
  if(!levels.length)return
  const previous=scene.onBeforeRender
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    previous.call(this,renderer,root,camera,...rest)
    if(!camera.isPerspectiveCamera||camera.position.y<0)return
    const zoom=Math.max(1,.57735*camera.projectionMatrix.elements[5])
    for(const {mesh,near,far,box} of levels){
      // Measure to the nearest eave, with a three metre hysteresis band.
      const limit=(mesh.geometry===near?21:18)*zoom
      mesh.geometry=box.distanceToPoint(camera.position)<limit?near:far
    }
  }
}

export function architecture(scene,world,{trim,roofs,columns,summerhouse}) {
  // Deeper silk crimson (avoid plastic orange-red glow in daylight).
  const silk=new T.MeshStandardMaterial({color:0xa82a1a,emissive:0xd93814,emissiveIntensity:.075,roughness:.76})
  const silkScreen=new T.MeshStandardMaterial({color:0xe2b270,emissive:0xf28732,roughness:.85})
  const materials=new Map([[lightShell,silk],[panelShell,silkScreen]])
  const relief=bracketCarving()
  materials.set(relief,new T.MeshStandardMaterial({vertexColors:true,roughness:.69}))
  for(const part of columns.values())materials.set(part.geometry,part.material)
  let ox,oz,group,batches
  function start(name,x,z){
    group=new T.Group()
    group.name=name
    group.userData.historicBuilding=true
    ox=x; oz=z
    group.position.set(x,.12,z)
    scene.add(group)
    batches=new Map()
  }
  function add(mesh){
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  function finish(roof){
    for(const [geo,parts] of batches){
      const mat=materials.get(geo)||lacquer
      const mesh=new T.InstancedMesh(geo,mat,parts.length)
      if(geo===relief)mesh.name='卷草雀替 · 梅花钉'
      parts.forEach(([matrix,color],i)=>{
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,new T.Color(color))
      })
      add(mesh)
    }
    if(!roofs.has(roof))throw Error('缺少屋面模型 '+roof)
    add(roofs.get(roof))
  }
  function item(geo,color,p,w,h,d,q=identity){
    if(!batches.has(geo)) batches.set(geo,[])
    batches.get(geo).push([new T.Matrix4().compose(p,q,vec(w,h,d)),color])
  }
  function line(a,b,r,col,geo=rod){
    const v=b.clone().sub(a), len=v.length()
    if(len<.0001) return
    item(geo,col,a.clone().lerp(b,.5),r,len+.008,r,new T.Quaternion().setFromUnitVectors(up,v.normalize()))
  }
  function curve(fn,n,r,col,geo=rod){
    let a=fn(0)
    for(let i=1;i<=n;i++){
      const b=fn(i/n)
      line(a,b,r,col,geo)
      a=b
    }
  }
  // Each bay is specified with local X along the facade and local Z pointing outside.
  function frame(x,y,z,angle=0){
    const c=cos(angle), s=sin(angle), q=new T.Quaternion().setFromAxisAngle(up,angle)
    const at=(u,v,d=0)=>vec(x+c*u+s*d,y+v,z-s*u+c*d)
    const box=(u,v,d,w,h,t,col,shape=block)=>item(shape,col,at(u,v,d),w,h,t,q)
    const stop=(u,d,w,t)=>{
      if(y>.2)return
      const p=at(u,0,d)
      world.box(p.x+ox,p.z+oz,w,t,angle)
    }
    function plaque(title,h,w){
      const height=w/title.length*1.12
      const mesh=new T.Mesh(tabletFace(w,height),inscription(title))
      mesh.name='题额 · '+title
      mesh.receiveShadow=true
      mesh.position.copy(at(0,h,.214))
      mesh.quaternion.copy(q)
      group.add(mesh)
      box(0,h,.155,w+.09,height+.09,.11,ink)
      for(const side of both)box(side*w*.41,h,.056,.05,height,.18,wood)
    }
    return {at,box,stop,plaque}
  }

  function column(x,z,h,base=0,r=.125,color=wood){
    if(base===0) world.circle(x+ox,z+oz,r*1.46)
    const kind=base?'Balcony':color===ink?'Rosewood':color===vermilion?'BridgePost':'Chestnut'
    item(columns.get(kind).geometry,0xffffff,vec(x,base,z),r/.135,h/3.35,r/.135)
  }
  function lantern(top,s=1,extra=0,ball=false){
    const core=top.clone()
    const o=(geo,col,dy,r,h)=>item(geo,col,vec(core.x,core.y+dy*s,core.z),r*s,h*s,r*s)
    o(round,ink,.02+extra/(2*s),.014,.61+extra/s)
    if(!ball){
      o(columns.get('Pendant').geometry,0xffffff,-.54,1,1)
      o(panelShell,0xffffff,-.54,.178,.28)
      return
    }
    o(round,gold,-.286,.113,.07)
    o(lightShell,0xffffff,-.54,.225,.28)
    for(let i=0;i<10;i++){
      const a=i*PI/5
      curve(t=>{
        const theta=(t-.5)*2.4,R=.227*s*cos(theta)
        return vec(core.x+R*cos(a),core.y+s*(.28*sin(theta)-.54),core.z+R*sin(a))
      },5,s*.005,vermilion)
    }
    o(round,gold,-.796,.115,.06)
    o(bead,red,-.86,.04,.055)
    o(round,vermilion,-1.01,.032,.24)
    o(round,gold,-.93,.035,.04)
  }
  function lintel(f,w,h,color=wood,band=walnut,bridge=false){
    const {box,at}=f
    box(0,h-.095,0,w+.09,.23,.21,color)
    box(0,h-.103,.114,w-.1,.105,.027,band)
    for(const y of [.032,.171])box(0,h-y,.117,w-.1,.014,.024,0x946338)
    if(!bridge)return
    box(0,h-.298,0,w,.043,.082,color)
    const n=Math.ceil(w/.23)
    for(let j=0;j<n;j++)box((j+.5-n/2)*w/n,h-.244,0,.032,.085,.06,color)
    for(const sign of both){
      const l=Math.min(w*.3,.67)
      const p=(dx,dy,d=0)=>at(sign*(w/2-dx),h-dy,d)
      curve(t=>p(.07+l*t,.3+.48*(1-t)**2),6,.073,color)
      line(p(.13,.52),p(.51,.28),.03,color)
      box(sign*(w/2-.25),h-.39,0,.055,.18,.055,color)
      for(const side of both){
        curve(t=>p(.07+l*t,.3+.48*(1-t)**2,side*.063),6,.017,0x98452b)
      }
    }
  }
  function openwork(f,w,h){
    f.box(0,0,0,w/2.7,(h-.207)/3,1,0xffffff,relief)
  }
  function bench(f,w,col=red){
    const {box,stop,at}=f
    stop(0,-.012,w,.5)
    box(0,.425,-.07,w,.095,.46,col)
    box(0,.325,-.085,w,.117,.234,ink)
    for(const s of both)box(s*w*.33,.16,-.065,.115,.32,.32,col)
    box(0,.94,.19,w,.075,.101,col)
    box(0,.873,.176,w,.035,.075,ink)
    const n=Math.max(5,Math.round(w/.22))
    for(let i=0;i<n;i++){
      const x=(i+.5-n/2)*w/n
      curve(t=>at(x,.46+t*.45,.028+.174*(t+.19*sin(PI*2*t))),5,.041,col,block)
    }
  }
  function hall(name,x,z,w,d,h,kind){
    start(name,x,z)
    const tower=kind==='tower', blue=kind==='ducks'
    const wall=blue?.9:.65
    function floor(y,w,d,h,upper){
      const a=w/2,b=d/2
      for(const face of [0,PI,PI/2,-PI/2]){
        const side=abs(sin(face))>.5
        const length=side?d:w, offset=side?a:b
        const segments=side?3:5
        const f=frame(offset*sin(face),y,offset*cos(face),face)
        for(let i=0;i<segments;i++){
          const span=length/segments
          const u=-length*.5+i*span
          const c=f.at(u,0)
          column(c.x,c.z,h,y,upper?.103:.138,blue?ink:wood)
          const m=f.at(u+span*.5,0)
          const bay=frame(m.x,y,m.z,face)
          lintel(bay,span,h,blue?ink:wood,tower?0x805139:walnut)
          const middle=i===Math.floor(segments/2)
          const gallery=tower&&!side&&face===0
          const corner=(i===0||i===segments-1)&&(blue||tower||side)
          const style=upper?'upper':middle||gallery?'open':corner?'wall':'screen'
          trim.bay(group,bay,span,h,kind,style)
          if(style==='open')openwork(bay,span,h)
          if(middle&&(!side||blue)&&(!tower||face===0)){
            const title=tower?(upper?'見山樓':'藕香榭'):blue?
              (side?(face>0?'迎旭':'延爽'):face===0?'十八曼陀羅花館':'卅六鴛鴦館'):'遠香堂'
            bay.plaque(title,h-.274,Math.min(span-.15,title.length*.465))
          }
          if(!upper&&!middle&&gallery)bench(bay,span)
        }
        if(!side){
        for(const s of both)lantern(f.at(s*length*.255,h-.1,.44),upper?.76:1,upper?.085:0)
        }
      }
      const inside=frame(0,y,0)
      inside.box(0,h+.03,0,w+.14,.17,d+.14,wood)
      if(!blue)for(let j=-3;j<=3;j++)inside.box(w*j/8,h-.085,0,.11,.16,d,ink)
      if(!upper && !tower){
        for(const s of both){
          const f=frame(s*(w*.5-wall),0,0,PI/2)
          for(const q of both){
            const u=q*(b-.91)
            f.box(u,.39,0,1.35,.122,.47,wood)
            f.box(u,.215,0,1.17,.43,.27,ink)
            f.stop(u,0,1.35,.47)
          }
        }
      }
    }
    floor(0,w,d,h,false)
    if(tower){
      const y=h+.94, band=frame(0,0,0)
      band.box(0,h+.42,0,w-1.16,.87,d-1.16,wood)
      band.box(0,y-.11,0,w-.55,.27,d-.55,ink)
      band.box(0,y-.069,0,w-.48,.037,d-.48,0x92633b)
      floor(y,w-1.11,d-1.11,2.84,true)
    }
    finish(tower?'jianshan':blue?'ducks':'yuanxiang')
  }
  // The railing is a continuous red fret. Each lower panel sits between
  // the three existing rails and turns back into the next one at mid-height.
  function bridgeFret(f){
    const pitch=.471,t=.033,mid=.3575
    for(let j=-4;j<=4;j++){
      const x=j*pitch
      f.box(x,mid,0,.039,.332,.065,red)
      f.box(x,.68,0,.039,.127,.065,red)
      if(j===4)continue
      const c=x+pitch/2
      f.box(c,.68,0,.039,.127,.065,red)
      f.box(c,mid,0,pitch-.038,t,.057,0x8e3523)
      for(const s of both){
        f.box(c,mid+s*.064,0,t,.097,.055,0x84301f)
        f.box(c+s*pitch*.25,mid+s*.09,0,t,.15,.055,0x84301f)
        f.box(c+s*pitch*.125,mid+s*.096,0,pitch*.25-t+.001,t,.053,0x8e3523)
      }
    }
  }
  function rainbow(){
    start('小飞虹',-16,23)
    const h=2.82
    for(const s of both){
      for(let j=0;j<4;j++)column(-6+4*j,s*1.346,h,0,.097,vermilion)
      for(const x of [-4,0,4]){
        const f=frame(x,0,s*1.346,s>0?0:PI)
        lintel(f,4,h,vermilion,wood,true)
        f.stop(0,0,4,.128)
        for(const y of [.145,.57,.79])f.box(0,y,0,4,.095,.117,vermilion)
        bridgeFret(f)
        if(x===0)f.plaque('小飛虹',h-.291,1.57)
      }
      const f=frame(s*6,0,0,s*PI/2)
      lintel(f,2.693,h,red,wood,true)
      f.plaque('小飛虹',h-.25,1.44)
      for(const side of both)lantern(f.at(side*1.08,h-.148,.264),.71,0,true)
    }
    for(const x of [-2,2])frame(x,0,0).box(0,h-.1,0,.17,.22,2.7,ink)
    finish('rainbow')
  }
  function boat(){
    start('香洲',-25,13)
    const h=2.94
    for(const s of both){
      for(const z of [-4.1,-1.75,1.83,4.55])column(s*2.12,z,h,0,.108)
      for(const [z,w] of [[-2.925,2.35],[.04,3.58],[3.19,2.72]]){
        const bay=frame(2.12*s,0,z,s*PI/2)
        lintel(bay,w,h)
        if(z<0)bench(bay,w)
        trim.bay(group,bay,w,h,'boat',z>1?'screen':'open')
        if(z<=1)openwork(bay,w,h)
      }
      const bow=frame(s*2.12,0,-4.944,s*PI/2)
      bench(bow,1.688)
      lantern(vec(s*1.91,h,-4.55),.86)
      const cross=frame(0,0,s<0?-4.1:4.55,s<0?PI:0)
      lintel(cross,4.24,h)
      trim.bay(group,cross,4.24,h,'boat','open')
      openwork(cross,4.24,h)
      cross.plaque('香洲',h-.277,1.15)
      const end=frame(0,h,3.19+s*1.47,s<0?PI:0)
      trim.bay(group,end,4.23,2.63,'boat','upper')
      const side=frame(s*2.12,h,3.19,s*PI/2)
      trim.bay(group,side,2.8,2.63,'boat','upper')
      for(const z of [1.734,4.66])column(s*2.12,z,2.63,h,.108)
    }
    bench(frame(0,0,-5.775,PI),4.3)
    frame(0,0,0).box(0,h+.02,.21,4.32,.189,8.87,wood)
    finish('boat')
  }
  start('荷风四面亭',-10,-2)
  const paper=pavilion(group,summerhouse,world)
  hall('远香堂',5,22,13.98,8.5,3.57,'main')
  hall('见山楼',-21,-25,11.72,7.77,3.04,'tower')
  hall('卅六鸳鸯馆',-54,17,13.91,9.64,3.62,'ducks')
  rainbow()
  boat()
  roofDetail(scene,roofs)
  trim.finish()
  return [silk,paper,silkScreen]
}
