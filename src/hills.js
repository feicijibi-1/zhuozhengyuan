import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {hills} from './plan.js'
import {rng} from './textures.js'
import {surface} from './surfaces.js'
import {retainingSoil,rockPlants} from './embankment.js'

const {sin,cos,PI,abs}=Math
const tau=2*PI
export function loadHillTops(){
  return new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/hill_pavilions.glb')
}

export function raiseHills(scene,world,{rocks:forms,ledges}){
  const soil=retainingSoil()
  const granite=surface('granite'), turf=surface('meadow',0x8fa564,T.DoubleSide)
  const bank=surface('ashlar',0xa7a594)
  const rand=rng(7524),groups=new Map()
  const flora=rng(4155),fronds=[[],[]]
  function stone(model,material,col=0xffffff){
    const g=model.index?model.toNonIndexed():model
    const {position:p,normal:n,uv}=g.attributes
    const tint=new T.Color(col),rgb=[]
    const du=rand()*3,dv=rand()*3
    let plane=0
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),z=p.getZ(j),y=p.getY(j)
      // Project the whole triangle onto one plane, including softened corners.
      if(j%3===0){
        const nx=abs(n.getX(j)+n.getX(j+1)+n.getX(j+2))
        const ny=abs(n.getY(j)+n.getY(j+1)+n.getY(j+2))
        const nz=abs(n.getZ(j)+n.getZ(j+1)+n.getZ(j+2))
        plane=material===turf||ny>=Math.max(nx,nz)?1:nx>nz?0:2
      }
      uv.setXY(j,(plane===0?z:x)+du,(plane===1?z:y)+dv)
      rgb.push(tint.r,tint.g,tint.b)
    }
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    if(!groups.has(material))groups.set(material,[])
    groups.get(material).push(g)
  }
  function slab(x,y,z,w,d,h,tone,mat=granite){
    stone(new RoundedBoxGeometry(w,h,d,2,Math.min(.024,h*.185))
      .translate(x,y-h*.5,z),mat,tone)
  }
  function rubble(x,y,z,w,h,d,angle){
    const seed=rand(),idx=Math.floor(seed*forms.length)
    const geo=forms[idx]
    const tone=.77+.46*rand()
    const tilt=.66*flora()-.33
    // Two independent jitters preserve the surrounding granite's layout.
    angle+=rand()<.5?Math.PI:0
    const scale=1+.092*rand()
    const mat=new T.Matrix4().makeRotationY(angle)
    mat.scale(new T.Vector3(w*scale,h*1.087,d))
    mat.setPosition(x,y,z)
    const p=geo.attributes.position.clone().applyMatrix4(mat)
    const normal=geo.attributes.normal
    let best=-Infinity,anchor=0,sink=Infinity
    for(let j=0;j<p.count;j++){
      const a=p.getX(j),b=p.getY(j),c=p.getZ(j)
      // Find an upward-facing ledge near the crest instead of simply
      // placing a fern at the centre of a bounding sphere.
      const score=b+tilt*(a-x)+.19*(c-z)+.083*normal.getY(j)
      if(score>best&&normal.getY(j)>.48){best=score;anchor=j}
      if(sink>-.038&&b<y)sink=Math.min(sink,b-soil.level(a,c))
    }
    const settle=Math.max(0,sink+.032)
    if(!Number.isFinite(settle))throw Error('山石无承托 '+[x,z])
    if(settle>0){
      mat.elements[13]-=settle
      for(let j=0;j<p.count;j++)p.setY(j,p.getY(j)-settle)
    }
    ledges.push({geo,mat,tone,settle})
    const base=new T.Vector3().fromBufferAttribute(p,anchor)
    if(base.y>.12&&abs(base.z-hills[0].z)>1.06&&flora()>.21){
      const m=new T.Object3D()
      m.position.copy(base)
      m.position.y-=.014
      m.rotation.y=flora()*tau
      m.scale.setScalar(.42+.51*flora())
      m.updateMatrix()
      fronds[flora()<.61?0:1].push(m.matrix)
    }
    return p
  }
  function mount(h){
    const {x,z,a,b,high,sign:s,end,low,steps}=h
    const enter=h.sign>0?.782:.706
    const length=(end-x)*s-a,run=length/steps,rise=(high-low)/steps
    // Each embankment closes beneath its landing. The cut through the side
    // leaves a slot the width of the flight, independent of the stair height.
    const hill=new T.PlaneGeometry(1,1,96,25)
    const {position:p,uv}=hill.attributes
    for(let j=0;j<p.count;j++){
      const t=uv.getX(j)*tau,r=uv.getY(j)
      const k=1+.09*cos(5*t+2.7)+.041*sin(11*t+6*r)
      const u=(2.97*k*(1-r)+1.37*r)*cos(t)
      const v=(3.22*k*(1-r)+1.32*r)*sin(t)
      const erosion=.21*sin(4*t+5*r)+.12*cos(11*t+r)
      let level=-.31+high*(1-Math.pow(1-r,1.68))+erosion*(1-r)
      if(u*s>a-.23&&abs(v)<enter+.12)level=Math.min(level,low+rise*((end-x-u)*s/run)-.29)
      p.setXYZ(j,x+u,level,z+v)
    }
    hill.computeVertexNormals()
    soil.include(hill)
    stone(hill,turf)
    if(s>0){
      slab(x,high-.12,z,3.29,2.93,high+.2,0xb0b09c,bank)
      slab(x,high,z,3.4,3,.16,0xdeddd3)
    }else{
      const pier=new T.CylinderGeometry(1.89,1.96,high+.33,6)
      stone(pier.translate(x,(high-.33)/2-.13,z),bank)
      stone(new T.CylinderGeometry(1.95,1.95,.148,6).translate(x,high-.074,z),granite,0xe1e1da)
    }
    for(let j=0;j<steps;j++){
      const u=end-s*(j+.5)*run,y=low+rise*(j+.5)
      const width=2*enter+.015+.021*rand()
      // The load-bearing cores descend into the hillside below the treads.
      slab(u,y-.079,z,run+.002,width-.08,y+.3,0x99968a,bank)
      slab(u,y,z,run+.022,width,.124,new T.Color(0xd6d6cf).multiplyScalar(.8+.24*rand()))
      for(const side of [-1,1]){
        const zz=z+side*(enter+.33+rand()*.092)
        const k=.35+rand()*.26
        // Taper the first two cheek stones where the cross path passes the
        // foot of the western steps. Keep their height and embed the toes.
        const toe=s>0 && j===0 ? u-run*.4 : u
        const across=s>0 && j<2 ? Math.min(k,run*(.86+.69*j)) : k
        rubble(toe,y-.26+rand()*.19,zz,across,k*(.86+.22*cos(9*j+side)),.32+rand()*.09,rand()*.26)
        // Keep the buried foundation row below the pavement at the foot.
        const toeBase=s>0&&j<3
        const setBack=toeBase?Math.min(u,5.549):u
        rubble(setBack,toeBase?-.65:y-.68,zz+side*.26,.44,.58,.38,rand()*.25)
      }
    }
    for(let j=0;j<38;j++){
      const angle=tau*(j+rand()*.33)/38
      if(s*cos(angle)>.35&&abs(sin(angle))<.5)continue
      const r=2.42+rand()*.44
      const w=.41+rand()*.56
      const dx=r*cos(angle),dz=(r+.13)*sin(angle)
      const outer=rubble(x+dx,.17+rand()*.23,z+dz,w,.62+rand()*.41,w*.81,angle)
      if(j%2===0){
        rubble(x+dx*.81,high-.69,z+dz*.79,w*.87,.56+rand()*.24,w*.78,angle)
      }
      // The exposed southern flank of the western mound borders a walkable
      // lawn. Fit each existing contact disc to its above-ground stone lip.
      let radius=w*.7
      // Include the shoulder of the bend where the two adjacent blocks
      // project south of their centres by different amounts.
      if(s>0 && dz>2.3){
        for(let i=0;i<outer.count;i++){
          const forward=outer.getZ(i)-z-dz
          if(forward>0 && outer.getY(i)>.08){
            radius=Math.max(radius,Math.hypot(outer.getX(i)-x-dx,forward))
          }
        }
      }
      world.circle(x+dx,z+dz,radius)
    }
    // Side stones retain the stairs. The two ends remain open.
    for(const side of [-1,1]){
      world.box((end+x+s*a)/2,z+side*(enter+.47),length,.94)
    }
    if(s>0){
      for(const side of [-1,1]){
        world.box(x,z+side*1.195,2.86,.38)
        for(const k of [-1,1])world.circle(x+k*1.47,z+side*1.23,.16)
      }
      world.box(x-1.435,z,.38,2.46)
      for(const side of [-1,1])world.box(x+1.565,z+side*1.171,.31,.77)
    }else{
      for(let i=0;i<6;i++){
        const u=i*PI/3,normal=u+PI/6,d=1.59*cos(PI/6)-.035
        world.circle(x+1.59*sin(u),z+1.59*cos(u),.16)
        if(i!==4)world.box(x+d*sin(normal),z+d*cos(normal),1.46,.38,normal)
      }
    }
  }
  function install(h,buildings,inscription){
    const {x,z,high,sign:s}=h
    const building=buildings.scene.getObjectByName(h.id)
    if(!building)throw Error('山亭网格缺失 '+h.id)
    building.position.set(x,high,z)
    building.material.side=T.DoubleSide
    building.castShadow=building.receiveShadow=true
    if(building.material.map)building.material.map.anisotropy=8
    scene.add(building)
    const sign=new T.Mesh(new T.PlaneGeometry(s>0?1.40:1.075,.345),
      inscription(s>0?'雪香雲蔚':'待霜亭'))
    sign.position.set(x+(s>0?0:-1.573),high+(s>0?2.54:2.49),z+(s>0?1.426:0))
    if(s<0)sign.rotation.y=-PI/2
    scene.add(sign)
  }
  const z=hills[0].z
  for(let i=0;i<3;i++)slab(8.615,.12,z+(i-1)*.555,1.999,.552,.244,0xdfded3)
  for(const side of [-1,1]){
    slab(8.615,.235,z+side*.79,2,.12,.152,0xb7bab0)
    world.box(8.615,z+side*.79,2,.12)
    slab(8.615+side*.858,-.117,z,.28,1.59,.55,0x9b9c8d,bank)
  }
  for(const hill of hills)mount(hill)
  const leaves=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  fronds.forEach((matrices,i)=>{
    const patch=new T.InstancedMesh(rockPlants(i===0),leaves,matrices.length)
    matrices.forEach((matrix,j)=>patch.setMatrixAt(j,matrix))
    patch.name='石隙 · '+(i?'沿阶草':'蕨丛')
    patch.receiveShadow=true
    scene.add(patch)
  })
  for(const [material,shapes] of groups){
    const mesh=new T.Mesh(mergeGeometries(shapes),material)
    mesh.name='双山 · 溪桥与石磴'
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
  }
  return (buildings,inscription)=>hills.forEach(h=>install(h,buildings,inscription))
}
