import {bankHeight} from './relief.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { rng } from './textures.js'
import { windOnLotus } from './wind.js'
import { stoneFinish } from './rock-detail.js'
import { central, west, island, islets, sites, pathDistance, onDeck, inPond, waterY,extraPonds,partitions } from './plan.js'

const {sin,cos,max,min,abs} = Math
const clamp = x=>max(0,min(1,x))

function limestone(scan){
  const material=new T.MeshStandardMaterial({roughness:.86,vertexColors:true})
  return stoneFinish(material,scan)
}

function tint(geo,seed){
  const {position:p,normal:n}=geo.attributes
  const rgb=[]
  const v=new T.Vector3()
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    v.fromBufferAttribute(n,i).normalize()
    const seam=sin(y*23+x*3.24+3.1*z+1.25*sin(8*x+z*5)+seed)
    const moss=clamp(v.y*.58+seam*.39+.45*cos(9*x+z*7)-.28)
    const a=(.117+y*.027+v.y*.017+seam*.009)*.93
    rgb.push(a*(1.012-.32*moss),a*(1.044-.14*moss),a*(1.015-.41*moss))
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  return geo
}

// The independent Blender display locations are intentionally ignored.
export async function loadLimestone(){
  const asset=await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/limestone.glb')
  function shapes(name,n){
    return Array.from({length:n},(_,i)=>{
      const mesh=asset.scene.getObjectByName(name+i)
      if(!mesh?.geometry?.hasAttribute('color'))throw Error('湖石模型缺失 '+name+i)
      mesh.geometry.name=name+i
      return mesh.geometry
    })
  }
  return {forms:shapes('Peak',4),rocks:shapes('Ledge',8),ledges:[]}
}

// Smaller pieces, below the level of the main ledges. Shared contours
// simplify the silhouette of the partly submerged toe of the bank.
function boulder(seed,detail){
  const layers=detail===0?[[-.83,.66],[.26,.98],[.71,.57]]:[
    [-.96,.64],[-.33,.91],[.15,.78],[.49,1],[.64,.72]
  ]
  const n=[6,9][detail],rand=rng(10460+seed*217)
  const position=[],indices=[],start=rand()*6.28
  const rake=.23*cos(seed*1.15),dip=.19*sin(seed+.4),slope=.20*sin(seed*3.3)
  const rim=Array.from({length:n},(_,j)=>{
    const a=start+2*Math.PI*(j+.54*(rand()-.5))/n
    const x=cos(a),z=sin(a)
    const r=1/(abs(x)**4.8+abs(z)**4.8)**(1/4.8)
    const cleft=j===2||j===8?.28:0
    const k=(.81+.21*rand()-cleft)*r
    return [x*k,z*k,rand()-.5,rand()-.5]
  })
  for(const [i,[h,r]] of layers.entries()){
    for(const [j,[x,z,split,d]] of rim.entries()){
      const k=r*(.936+.146*rand()+.16*split*sin(h*5+seed))
      let a=x*k+h*(rake+split*.18),b=z*k+h*(dip+.17*d)
      const clip=min(1,.997/Math.hypot(a,b))
      a*=clip;b*=clip
      const y=h+slope*a+.12*b+.17*d+.103*sin(3*x+4*z+seed)
        +.136*split*h+.083*(rand()-.5)
      position.push(a,y,b)
      if(i>0){
        const u=i*n+j,v=i*n+(j+1)%n
        indices.push(u-n,u,v-n,v-n,u,v)
      }
    }
  }
  // Keep the shape of broken beds but erode the exposed corners. Work from
  // the original contours so each face gets the same amount of weathering.
  const uncut=position.slice()
  for(let i=1;i<layers.length-1;i++)for(let j=0;j<n;j++){
    const v=3*(n*i+j),left=3*(n*i+(j+n-1)%n),right=3*(n*i+(j+1)%n)
    const erosion=.034+.081*(.5+.5*sin(j*1.64+i*2.72+seed))
    for(let k=0;k<3;k++){
      const offset=uncut[v-3*n+k]+uncut[v+3*n+k]+uncut[left+k]+uncut[right+k]-4*uncut[v+k]
      position[v+k]+=erosion*offset
    }
  }
  for(const side of [0,1]){
    const p=position.length/3,edge=side?(layers.length-1)*n:0
    position.push(side?rake:0,side?layers.at(-1)[0]+.054:-1,side?dip:0)
    for(let i=0;i<n;i++){
      const u=edge+i,v=edge+(i+1)%n
      indices.push(p,side?v:u,side?u:v)
    }
  }
  const source=new T.BufferGeometry()
  source.setAttribute('position',new T.Float32BufferAttribute(position,3))
  source.setIndex(indices)
  source.computeVertexNormals()
  return tint(source,seed)
}

// Narrow, arching fans of sweet flag. The bottom of each fan is embedded in
// the submerged stones, with the darkest blades sitting inside the crown.
function flagFan(){
  const random=rng(6481),p=[],colors=[],index=[]
  // A folded blade is darker inside its crease. A few dry ochre tips
  // stay on the outside of the clump. The base remains under water.
  for(let j=0;j<9;j++){
    const angle=j*2.39996+random()*.4,c=cos(angle),s=sin(angle)
    const outer=random(),curve=random()-.5
    const h=.54+.29*random()-.14*outer,reach=.082+.19*outer
    const w=.008+.011*random(),offset=.022+.076*random()
    const rgb=new T.Color([0x758a3b,0x728739,0x899541,0x687b35,0x516c2b][j%5])
    const root=p.length/3
    for(let k=0;k<=5;k++){
      const t=k/5,d=offset+reach*t*t
      const y=h*t+.157*outer*sin(Math.PI*t)-.095*outer*t**5
      const width=w*(.43+.73*sin(t*2.83))*(1.-.54*t**4)
      const blade=(q,fold,shine)=>{
        const side=.081*curve*t*t+q*width
        const rib=d+fold*width
        p.push(rib*c-side*s,y,rib*s+side*c)
        const faded=j===7?Math.max(0,t-.66)*1.6:0
        const gain=(.21+.94*t+.19*sin(t*3))*shine
        colors.push(gain*(rgb.r+.161*faded),gain*(rgb.g-.078*faded),gain*rgb.b)
      }
      const i=root+k*3
      if(k<5){
        const twist=.22*sin(4.79*t+angle)
        blade(-1,.34+twist,.78)
        blade(0,-.16,1.17)
        blade(1,.34-twist,.98)
        if(k)index.push(i-3,i-2,i,i-2,i+1,i,i-2,i-1,i+1,i-1,i+2,i+1)
      }else{
        blade(0,.11,1)
        index.push(i-3,i-2,i,i-2,i-1,i)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// Accumulate the low rubble separately from the collision-bearing rocks.
// Keep the two small creek banks visible through the gaps in the vegetation.
function softenShore(scene,batches){
  const random=rng(88713),chips=boulder(11,0),stones=boulder(17,1)
  chips.userData.lowShore=stones.userData.lowShore=true
  const fans=[],item=new T.Object3D()
  batches.set(chips,[])
  batches.set(stones,[])
  const at=(x,y,z,w,h,d,angle)=>{
    item.position.set(x,y,z)
    item.rotation.y=angle
    item.scale.set(w,h,d)
    item.updateMatrix()
    return item.matrix.clone()
  }
  // Spalls at the foot of the dry garden peaks fit inside the existing
  // footprint, leaving both the paths and the collision field unchanged.
  const flake=rng(9225)
  for(const [geo,list] of batches){
    if(geo.userData.lowShore)continue
    for(const [matrix,gain] of list){
      const e=matrix.elements
      if(e[13]<=0||e[13]>.32)continue
      const r=Math.hypot(e[0],e[2])
      if(r<.49)continue
      const a=Math.atan2(-e[2],e[0])
      for(const sign of [-1,1]){
        const angle=a+sign*Math.PI/2+.49*(flake()-.5)
        const w=r*(.23+.109*flake()),off=r-w
        const x=e[12]+off*cos(angle),z=e[14]-off*sin(angle)
        if(inPond(x,z))continue
        const h=(.55+.82*flake())*w
        const m=at(x,.057*h+bankHeight(x,z),z,w,h,.85*w,angle+.96)
        batches.get(stones).push([m,gain*(.88+.24*flake())])
      }
    }
  }
  for(const line of [central,west,...islets,...extraPonds]){
    for(let j=0;j<line.length;j++){
      const [x,z]=line[j],[u,v]=line[(j+1)%line.length]
      const len=Math.hypot(x-u,z-v),dx=(u-x)/len,dz=(v-z)/len
      const angle=Math.atan2(-dz,dx)
      const side=inPond((x+u)/2-dz*.12,(z+v)/2+dx*.12)?1:-1
      const creek=(x+u)*.5>8&&(x+u)*.5<10.7&&(z+v)*.5<2&&(z+v)*.5>-19
      for(let l=.13;l<len;l+=(creek?.28:.52)+random()*1.07){
        const cx=x+dx*l,cz=z+dz*l
        if(onDeck(cx,cz,.83)||pathDistance(cx,cz)<1.46)continue
        if(cx>6&&cx<13&&abs(cz+9.4)<1.36)continue
        if(!creek&&random()<.33)continue
        const count=2+Math.floor(random()*3)
        for(let i=0;i<count;i++){
          const out=side*(creek?.19+random()*.097:.29+random()*.51)
          const along=(random()-.5)*.76
          const a=cx-dz*out+dx*along,b=cz+dx*out+dz*along
          if(!inPond(a,b)||onDeck(a,b,.48))continue
          const w=(i===0?.27:.082)+random()*.18
          const h=w*(.48+random()*.63),d=Math.max(.11,w*(creek?.39:.69))
          const m=at(a,waterY-.042,b,w,h,d,angle+.64*random()-.32)
          batches.get(i===0?stones:chips).push([m,.79+.51*random()])
        }
        if(random()>(creek?.57:.37))continue
        const size=.62+random()*.55
        const sizeOfFan=3+Math.floor(random()*3)
        for(let i=0;i<sizeOfFan;i++){
          const along=(random()-.5)*.71,out=side*(.236+random()*(creek?.089:.21))
          const a=cx-dz*out+dx*along,b=cz+dx*out+dz*along
          if(!inPond(a,b)||onDeck(a,b,.59)||pathDistance(a,b)<1.6)continue
          const height=size*(.66+random()*.54),spread=height*(creek?.61:1)
          fans.push(at(a,waterY-.185,b,spread,height,spread,random()*6.283))
        }
      }
    }
  }
  // A broad rock shelf lies below the south face of Xuexiang. Small
  // half-submerged slabs step out from its ends and stop at the creek.
  for(const [x,z,w,h,d,angle] of [
    [.69,1.60,.44,.56,.33,-.71],[1.03,1.92,.31,.28,.26,-.32],
    [1.44,2.12,.33,.45,.22,.16],[2.31,2.89,.38,.23,.27,.53],
    [2.87,2.42,.46,.37,.28,.42],[3.66,2.03,.24,.17,.21,1.44],
    [4.47,1.98,.47,.37,.34,.51],[5.04,1.81,.42,.31,.31,-.28],
    [6.12,1.82,.32,.21,.24,.22],[6.55,2.09,.39,.32,.31,.78],
    [7.92,2.56,.41,.34,.37,-.18],[8.48,2.15,.32,.42,.27,.19],
    [9.32,2.12,.38,.43,.28,.58],[9.55,2.24,.32,.24,.24,-.19]
  ]){
    if(inPond(x,z)&&!onDeck(x,z,w))batches.get(stones).push([at(x,-.311,z,w,h,d,angle),.96])
  }
  // Thin, uneven stands emerge between the outcrops by the two islets.
  const reed=rng(28154)
  for(const [x,z,size,count] of [
    [.71,1.79,.86,7],[1.32,2.13,.62,2],[3.45,2.03,.58,2],
    [6.27,2.05,.82,3],[6.49,2.12,1.02,4],[8.98,2.24,.59,2]
  ]){
    for(let i=0;i<count;i++){
      const u=x+.47*(reed()-.5),v=z+.25*(reed()-.5)
      const h=size*(.89+.46*reed())
      if(inPond(u,v))fans.push(at(u,waterY-.146,v,h*.86,h,h*.72,reed()*6.28))
    }
  }
  // Leave room for the 34–49 cm coping slabs. The lowest part of the
  // blade should emerge in water; a blade higher than the coping may arch
  // back over it. Shrink or relocate inside the inlet, never over dry land.
  const edges=[central,west,...islets,...extraPonds].flatMap(loop=>loop.map(([x,z],i)=>{
    const [a,b]=loop[(i+1)%loop.length],u=a-x,v=b-z
    return {x,z,u,v,inv:1/(u*u+v*v)}
  }))
  function closest(x,z){
    let nearest=Infinity,dx=0,dz=0
    for(const edge of edges){
      const a=x-edge.x,b=z-edge.z
      const t=clamp((a*edge.u+b*edge.v)*edge.inv)
      const u=a-t*edge.u,v=b-t*edge.v
      const d=u*u+v*v
      if(d<nearest){nearest=d;dx=u;dz=v}
    }
    return {d:Math.sqrt(nearest),dx,dz}
  }
  const crown=flagFan()
  const blades=crown.attributes.position
  const clearFans=fans.filter(({elements:e})=>{
    const {d,dx,dz}=closest(e[12],e[14])
    if(d<.002)return false
    const advance=Math.max(0,.409+.034*sin(e[12]*2.9+e[14]*6.7)-d)/d
    e[12]+=advance*dx;e[14]+=advance*dz
    if(!inPond(e[12],e[14])||onDeck(e[12],e[14],.42))return false
    const gap=closest(e[12],e[14]).d-.284
    if(gap<=.051)return false
    let reach=0
    for(let i=0;i<blades.count;i++){
      if(e[13]+e[5]*blades.getY(i)>.2)continue
      const a=blades.getX(i),b=blades.getZ(i)
      reach=Math.max(reach,Math.hypot(a*e[0]+b*e[8],a*e[2]+b*e[10]))
    }
    const squash=Math.min(1,gap/reach)
    e[0]*=squash;e[2]*=squash;e[8]*=squash;e[10]*=squash
    const radius=.32*Math.hypot(e[0],e[2])
    return coves.every(([x,z,r])=>(e[12]-x)**2+(e[14]-z)**2>(r+radius)**2)
  })
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  windOnLotus(mat)
  const mesh=new T.InstancedMesh(crown,mat,clearFans.length)
  mesh.name='临水菖蒲'
  clearFans.forEach((m,i)=>{
    mesh.setMatrixAt(i,m)
    mesh.setColorAt(i,new T.Color().setScalar(.71+random()*.59))
  })
  mesh.receiveShadow=true
  scene.add(mesh)
  return mesh
}

// Leave open water for the outermost leaves and stems at the pond edges.
// These small coves are in plan coordinates, in metres. Withdraw the bank
// on the water side, keeping its landward lip and collision limit fixed.
const coves=[
  [-26.61,-14.73,.31],[-26.53,-16.62,.37],
  [12.04,-27.01,.46],[13.44,-26.07,.28],[12.78,-26.53,.44],
  [32.15,.75,.35],[32.28,-.01,.055],[19.35,-8.81,.23],
  [-65.12,-22.2,.29],[-60.09,9.12,.17],[-60.33,8.82,.24],
  [-8.99,2.04,.44],[-9.88,2.24,.29],[-12.44,-4.9,.42],
  [-8.35,1.41,.45],[-13.32,-4.08,.074]
]
function reserveWater(matrix){
  const e=matrix.elements
  if(e[13]>=0)return
  let radius=max(Math.hypot(e[0],e[2]),Math.hypot(e[8],e[10]))
  for(const [x,z,r] of coves){
    const dx=e[12]-x,dz=e[14]-z
    if(abs(dx)>r+radius||abs(dz)>r+radius)continue
    const distance=Math.hypot(dx,dz)
    const shift=.5*(r+radius-distance)
    if(shift<=0)continue
    const factor=1-shift/radius
    if(factor<.24||distance<.001){
      e[13]=waterY-1.2*e[5]-.031
      return
    }
    e[12]+=dx*shift/distance
    e[14]+=dz*shift/distance
    e[0]*=factor;e[2]*=factor;e[8]*=factor;e[10]*=factor
    e[5]*=.56+.44*factor
    radius-=shift
  }
}

export function rocks(scene,world,scan,{forms,rocks,ledges}){
  const rand=rng(1781),material=limestone(scan)
  const batches=new Map(),yAxis=new T.Vector3(0,1,0)
  function place(geo,x,y,z,w,h,d,yaw,r){
    if(!batches.has(geo))batches.set(geo,[])
    const matrix=new T.Matrix4().compose(new T.Vector3(x,y+bankHeight(x,z),z),new T.Quaternion().setFromAxisAngle(yAxis,yaw),new T.Vector3(w,h,d))
    batches.get(geo).push([matrix,.79+.46*rand()])
    world.circle(x,z,r)
  }
  const clear=(x,z,r)=>!(x>0&&x<17&&abs(z+9.4)<2.5+r)&&pathDistance(x,z)>1.42+r&&!onDeck(x,z,r+.04)&&
    abs(x+39)>r+.31&&sites.every(s=>Math.hypot(x-s.view[0],z-s.view[1])>r+.74)&&
    !partitions.some(([a,b,u,v])=>x>=a-r&&z>=b-r&&x<=u+r&&z<=v+r)
  function lump(x,z,w,h,yaw,bank=false){
    if(!clear(x,z,w*1.1))return
    const type=~~(rand()*4),d=w*(.59+.39*rand())
    // Vary the crest over groups of stones while keeping the same footprint.
    const rise=.26*sin(1.57*x+.96*z)+.13*cos(3.47*z+1.21*x)
    const base=bank?-.178+.123*rise:.104*h
    const turn=sin(x*1.82+z*2.4)
    const a=yaw+.23*turn+(bank&&turn<-.49&&type!==0?Math.PI:0)
    place(rocks[type],x,base,z,w,h*(bank?1.03+rise:1.04),d,a,w*1.01)
  }
  // Taller isolated stones have several low, partly buried stones at their
  // foot. Broader bases on the island merge the peaks with the shoreline.
  const groups=[
    [11.63,-13.89,2.69,.9,1.21],
    [1.56,-13.15,2.21,.8,.87],[12.41,-5.1,2.22,.81,.32],
    [-36.91,-2.37,2.46,.75,1.24],[-36.74,-9.26,1.83,.62,.82],
    [1.04,31.58,3.02,.96,1.44,-.62],
    [33.64,6.18,2.2,.83,1.9],[23.1,-27.32,2.26,.8,.47],
    [-49.88,-11.25,2.82,.97,.76],[-62.4,10.54,2.27,.71,-.51],
    [86,60,5.42,1.52,.19],[89,58,3.11,1.37,1.62],[84,58.8,2.2,.94,1.39],
    [103,33,3.8,1.15,1.34],[144,-4,2.48,.99,.11],[115,-29,3.8,1.76,.62],
    [15,60,2.14,.71,1.12],[30.32,50.46,1.53,.69,1.42],[-104,-20,3.8,1.25,2.1],
    [-72,20,3.6,1.22,1.03],[-25,58,2.45,.96,1.89],[-89,69,3.05,1.07,1.66]
  ]
  groups.forEach(([x,z,h,r,angle,peakYaw=angle],j)=>{
    if(!clear(x,z,r))return
    place(forms[j%4],x,h*.44,z,r*1.42,h*.686,r*1.47,peakYaw,r)
    for(let i=0;i<(j<3?22:9);i++){
      const a=i*2.4+angle,d=r*(.36+rand()*(j<3?2.26:1.49))
      const w=r*(.52+.58*rand())
      lump(x+d*cos(a),z+d*sin(a),w,w*(.61+.56*rand())*(1.45-d/r*.27),a+.78)
    }
  })
  for(const line of [island,central,west,...extraPonds]){
    for(let i=0;i<line.length;i++){
      const [x,z]=line[i],[u,v]=line[(i+1)%line.length]
      const dx=u-x,dz=v-z,angle=Math.atan2(-dz,dx),l=Math.hypot(dx,dz)
      for(let t=0;t<l;t+=.44+rand()*.59){
        if(line!==island&&rand()<.27)continue
        const w=.32+rand()*.62,off=.63*(rand()-.5)
        lump(x+(dx*t-dz*off)/l,z+(dz*t+dx*off)/l,w,.35+w*rand()*.57,angle+rand()-.5,true)
      }
    }
  }
  // Slabs of the hexagonal plinth project slightly beyond the rock footing.
  // Leave both bridge openings clear and keep the projecting tops below deck.
  for(const a of [0,1,3,4]){
    const angle=Math.PI*a/3+Math.PI/6
    for(let j=0;j<7;j++){
      const u=(j-3)*.535+.11*(rand()-.5),out=3.31+rand()*.25
      const x=-10+out*sin(angle)+u*cos(angle),z=-2+out*cos(angle)-u*sin(angle)
      if(Math.abs(z+2)<1.58)continue
      place(rocks[j%4],x,-.44,z,.41+.28*rand(),.29+.20*rand(),.37+.19*rand(),angle,.17)
    }
  }
  const bankMeshes=[softenShore(scene,batches)]
  // Place alternative fractured faces within the original footprint.
  // The placement seed and the physical barriers must remain identical.
  for(let i=0;i<4;i++){
    const shared=batches.get(rocks[i])||[],sets=[[],[]]
    for(const entry of shared){
      const v=entry[0].elements
      const variation=cos(v[12]*13.391+v[14]*23.27+i)
      sets[Number(variation>.029)].push(entry)
    }
    batches.set(rocks[i],sets[0])
    batches.set(rocks[i+4],sets[1])
  }
  for(const {geo,mat,tone,settle} of ledges)batches.get(geo).push([mat,tone,{settle}])
  for(const [geo,list] of batches){
    const mesh=new T.InstancedMesh(geo,material,list.length)
    mesh.userData.hills={}
    mesh.name=forms.includes(geo)?'太湖石':geo.userData.lowShore?'岸脚碎石':'叠石与驳岸'
    list.forEach(([matrix,tint,hill],i)=>{
      if(hill)mesh.userData.hills[i]=hill
      else reserveWater(matrix)
      mesh.setMatrixAt(i,matrix)
      const m=matrix.elements
      const warmth=.052*sin(m[12]*.73+m[14]*1.4)+.029*cos(m[14]*2.9)
      mesh.setColorAt(i,new T.Color(tint*(1+warmth),tint,tint*(1-1.32*warmth)))
    })
    mesh.castShadow=!geo.userData.lowShore
    mesh.receiveShadow=true
    scene.add(mesh)
    bankMeshes.push(mesh)
  }
  bankViews(scene,bankMeshes)
}

// The entire bank remains available for geometry checks and offline light.
// During a render, compact just the instances visible either directly or
// through the water, then restore the originals. The virtual pond camera
// below the surface reuses exactly this selection during the nested pass.
function bankViews(scene,meshes){
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('bake'))return
  const frustum=new T.Frustum(),m=new T.Matrix4()
  const batches=meshes.map(mesh=>{
    mesh.geometry.computeBoundingSphere()
    mesh.computeBoundingSphere()
    const count=mesh.count,matrices=mesh.instanceMatrix,colors=mesh.instanceColor
    const visible=new T.InstancedBufferAttribute(new Float32Array(count*16),16)
    const tint=new T.InstancedBufferAttribute(new Float32Array(count*3),3)
    // Shadow submission and the direct view can share Three's object upload
    // counter. Give the compact list its own VAO and geometry upload key.
    // Vertex, normal, colour and index buffers remain shared with the bank.
    const staticGeometry=mesh.geometry,viewGeometry=new T.BufferGeometry()
    viewGeometry.setIndex(staticGeometry.index)
    for(const [name,attribute] of Object.entries(staticGeometry.attributes))
      viewGeometry.setAttribute(name,attribute)
    viewGeometry.setAttribute('instanceMatrix',visible)
    viewGeometry.setAttribute('instanceColor',tint)
    viewGeometry.boundingSphere=staticGeometry.boundingSphere
    viewGeometry.boundingBox=staticGeometry.boundingBox
    viewGeometry.name=staticGeometry.name
    viewGeometry.userData=staticGeometry.userData
    visible.setUsage(T.DynamicDrawUsage)
    tint.setUsage(T.DynamicDrawUsage)
    const spheres=[]
    for(let i=0;i<count;i++){
      mesh.getMatrixAt(i,m)
      const bounds=mesh.geometry.boundingSphere.clone().applyMatrix4(m)
      bounds.radius+=.12
      const reflected=bounds.clone()
      reflected.center.y=2*waterY-bounds.center.y
      spheres.push({bounds,reflected})
    }
    return {mesh,count,matrices,colors,visible,tint,spheres,staticGeometry,viewGeometry}
  })
  const onBefore=scene.onBeforeRender,onAfter=scene.onAfterRender
  let active=null
  function update(attribute,n){
    attribute.clearUpdateRanges()
    attribute.addUpdateRange(0,n*attribute.itemSize)
    attribute.needsUpdate=true
  }
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    onBefore.call(this,renderer,root,camera,...rest)
    if(active||!camera.isPerspectiveCamera||camera.position.y<0||renderer.shadowMap.needsUpdate)return
    active=camera
    frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const {mesh,count,matrices,colors,visible,tint,spheres,viewGeometry} of batches){
      let n=0
      for(let i=0;i<count;i++){
        const {bounds,reflected}=spheres[i]
        if(!frustum.intersectsSphere(bounds)&&!frustum.intersectsSphere(reflected))continue
        visible.copyAt(n,matrices,i)
        tint.copyAt(n,colors,i)
        n++
      }
      mesh.count=n
      if(!n)continue
      mesh.geometry=viewGeometry
      mesh.instanceMatrix=visible
      mesh.instanceColor=tint
      update(visible,n)
      update(tint,n)
    }
  }
  scene.onAfterRender=function(renderer,root,camera,...rest){
    if(camera===active){
      for(const {mesh,count,matrices,colors,staticGeometry} of batches){
        mesh.count=count
        mesh.geometry=staticGeometry
        mesh.instanceMatrix=matrices
        mesh.instanceColor=colors
      }
      active=null
    }
    onAfter.call(this,renderer,root,camera,...rest)
  }
}
