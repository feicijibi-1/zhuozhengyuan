import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {loadJoinery} from './joinery.js'
import {inscription,tabletFace} from './inscriptions.js'
import {bracketCarving} from './carving.js'
import {loadPanels,fitPanels} from './estate-panels.js'
import {joineryAtDistance} from './estate-distance.js'
import {eaveGrid} from './eave-grid.js'

// Coordinates in the Blender schedule are local metres from the column feet.
// Each edge runs left to right when seen from outside, +Z faces the visitor.
const axis=new T.Vector3(0,1,0)
const vec=(...xyz)=>new T.Vector3(...xyz)
const sides=[-1,1]
const {sin,cos,PI}=Math
const title={
  lanxue:'蘭雪堂',furong:'芙蓉榭',tingyu:'聽雨軒',haitang:'海棠春塢',
  linglong:'玲瓏館',canglang:'小滄浪',yiliang:'宜兩亭',taying:'塔影亭',
  liuting:'留聽閣',fucui:'浮翠閣',fan:'與誰同坐軒',daoying:'倒影樓',
  shuxiang:'秫香館',tianquan:'天泉亭'
}

export async function loadEstateKit(){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const model=name=>loader.loadAsync(import.meta.env.BASE_URL+'models/'+name+'.glb')
  const [library,posts,trim]=await Promise.all([model('estate'),model('columns'),loadJoinery()])
  const parts=new Map()
  for(const file of [library,posts])for(const part of file.scene.children){
    const {name,material,geometry,userData}=part
    if(material.map)material.map.anisotropy=8
    material.side=T.DoubleSide
    const schedule=userData.schedule&&JSON.parse(userData.schedule)
    parts.set(name,{material,geometry,schedule})
  }
  const panels=parts.has('lanxue')?await loadPanels():null
  return {parts,trim,panels}
}

// A short projecting lip follows the arc of the board. Keep the calligraphy
// on the front and run the black lacquered border around the end grain.
function fanTablet(w,h){
  const geo=new T.BoxGeometry(w,h,.068,38,4,1)
  const {position:p,uv}=geo.attributes
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    p.setXYZ(i,x*(1+.163*y/h),y+.077-.171*(2*x/w)**2,z)
    if(geo.attributes.normal.getZ(i)<.95)uv.setXY(i,.01,.015)
  }
  geo.computeVertexNormals()
  return geo
}

// Once the rounded skirts and lotus petals project to a few pixels, the
// silhouette still needs the stone drum, tapered post and a stepped capital.
function distantPost(upper,dark,carmine){
  const verts=[],colours=[],uv=[],index=[],n=12
  const ink=[.57,.68,.74],stone=[.417,.43,.44]
  const shaft=carmine?[.422,.038,.016]:dark?ink:upper?[.93,.86,.82]:[1,1,1]
  // Preserve the native atlas strip and RGBA layout of tools/columns.py.
  // In particular the red paint uses the pale ground, not a brown scan.
  const bands=upper?[[0,.163,.114,.136,ink,.565,.639]]:[
    [0,.194,.049,.175,stone,.752,.814],
    [.049,.175,.19,.157,stone,.752,.814],
    [.19,.157,.228,.136,ink,.565,.639]
  ]
  bands.push([upper?.114:.228,.136,3.35,.125,shaft,carmine?.752:.565,carmine?.814:.639],
    [2.93,.133,3.026,.147,ink,.565,.639])
  for(const [low,r0,high,r1,colour,t,b] of bands){
    const start=verts.length/3
    for(let i=0;i<=n;i++){
      const a=2*PI*i/n
      verts.push(sin(a)*r0,low,cos(a)*r0,sin(a)*r1,high,cos(a)*r1)
      colours.push(...colour,1,...colour,1)
      uv.push(i/(16*n),1-t,i/(16*n),1-b)
      if(i){
        const j=start+2*i
        index.push(j-2,j,j+1,j-2,j+1,j-1)
      }
    }
    // The lower sections now share a ring. Only the reveal beneath the
    // separate top collar needs an exposed end face.
    if(low>2.9)for(let i=1;i<n-1;i++){
      const k=start+2*i
      index.push(start,k+2,k)
    }
  }
  const box=new T.BoxGeometry(),p=box.attributes.position
  for(const [y,d,h,colour] of [[3.022,.269,.06,ink],[3.077,.314,.061,shaft],
    [3.147,.406,.085,ink],[3.206,.466,.04,shaft],[3.28,.525,.124,ink]]){
    const first=verts.length/3
    for(let j=0;j<p.count;j++){
      verts.push(p.getX(j)*d,p.getY(j)*h+y,p.getZ(j)*d)
      colours.push(...colour,1)
      const start=carmine&&colour===shaft?.752:.418
      uv.push(box.attributes.uv.getX(j)/16,1-start-.051*box.attributes.uv.getY(j))
    }
    for(const k of box.index.array)index.push(first+k)
  }
  const geo=new T.BufferGeometry()
  for(const [name,values,n] of [['position',verts,3],['color',colours,4],['uv',uv,2]])
    geo.setAttribute(name,new T.Float32BufferAttribute(values,n))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

function distanceSwitch(scene,levels){
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('bake'))return
  for(const state of levels){
    state.middle=joineryAtDistance(state)
    // The broken-ice window has open cells in every bay. Two diagonal
    // bars cannot reproduce its silhouette even on the opposite shore.
    if(state.group.userData.estateId==='linglong')state.pairs[0][2]=state.middle
  }
  const previous=scene.onBeforeRender
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    previous.call(this,renderer,root,camera,...rest)
    // Reflection passes follow the main view. Keep all meshes visible to
    // baking tools, no wall, screen or handrail vanishes at any distance.
    if(!camera.isPerspectiveCamera||camera.position.y<0)return
    const zoom=Math.max(1,.57735*camera.projectionMatrix.elements[5])
    for(const state of levels){
      const distance=state.box.distanceToPoint(camera.position)/zoom
      // Separate the eaves, turned posts and openwork. A single cut made
      // an entire elevation change between two consecutive steps.
      const far=distance>(state.far?26:31)
      const posts=distance>(state.posts?33:38)
      const tiny=distance>(state.tiny?48:55)
      if(far===state.far&&posts===state.posts&&tiny===state.tiny)continue
      state.far=far
      state.posts=posts
      state.tiny=tiny
      const [top,near,coarse]=state.pairs[0]
      top.geometry=tiny?coarse:far?state.middle:near
      for(let i=1;i<state.pairs.length;i++){
        const [mesh,fine,simple]=state.pairs[i]
        mesh.geometry=posts?simple:fine
      }
      for(const detail of state.relief)detail.visible=!tiny
    }
  }
}

// The same boundary function drives placement and ground collisions. Local
// Y on a gallery is deliberately independent of the walkable ground storey.
function erect(scene,world,site,kit,stock){
  const {x,z,id,w,kind,name,yaw=0}=site
  const key=kit.parts.has(id)?id:kind==='hall'?'hall'+w:kind
  const roof=kit.parts.get(key)
  if(!roof?.schedule)throw Error('缺少建筑柱网 '+name+' ('+key+')')
  const group=new T.Group()
  group.position.set(x,.12,z)
  group.rotation.y=yaw
  group.name=name
  group.userData={historicBuilding:true,rainShelter:true,estateId:id}
  group.userData.eaveGrid=eaveGrid(roof.schedule.levels)
  scene.add(group)
  const state={group,pairs:[],relief:[],far:false}
  const batches=new Map()
  const cw=cos(yaw),sw=sin(yaw)
  const worldXZ=p=>[x+p.x*cw+p.z*sw,z-p.x*sw+p.z*cw]
  const dark=['linglong','tingyu','fan','liuting','daoying'].includes(id)
  const vermilion=id==='taying'||id==='daoying'
  const wood=vermilion?0x883d29:dark?0x47281d:0x603325
  const ink=dark?0x2f1e17:0x40261e
  const rim=dark?0x815330:0x996638
  function add(mesh,label){
    mesh.name=label
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
    return mesh
  }
  function place(part,p,q,s,colour=0xffffff){
    if(!batches.has(part))batches.set(part,[])
    batches.get(part).push([new T.Matrix4().compose(p,q,s),colour])
  }
  function bay(a,b,base){
    const dx=b[0]-a[0],dz=b[1]-a[1],span=Math.hypot(dx,dz)
    const angle=Math.atan2(-dz,dx)
    const q=new T.Quaternion().setFromAxisAngle(axis,angle)
    const at=(u,h,out=0)=>vec((a[0]+b[0])/2+(u*dx-out*dz)/span,
      base+h,(a[1]+b[1])/2+(u*dz+out*dx)/span)
    const box=(u,h,out,width,rise,depth,col=wood)=>
      place('木枋与坐槛',at(u,h,out),q,vec(width,rise,depth),col)
    function stop(u,out,width,depth){
      if(base>.1)return
      // Include the moulded exterior stop of a sash, which projects past
      // the pane. Seat clearances use their actual, wider footprint below.
      const sash=depth===.15||depth===.17
      const d=sash?.263:depth
      world.box(...worldXZ(at(u,0,out+(sash?.012:0))),width,d,yaw+angle)
    }
    return {span,at,q,box,stop}
  }
  function plaque(f,h){
    const letters=title[id]||name
    const fan=kind==='fan'
    const width=Math.min(f.span-(fan?.104:.29),letters.length*(kind==='hall'?.47:.416))
    const height=width/letters.length*1.095
    const center=h-.275
    const face=fan?fanTablet(width,height):tabletFace(width,height)
    const mat=inscription(letters,['yiliang','tingyu'].includes(id)?'jade':'gilt')
    const sign=add(new T.Mesh(face,mat),'题额 · '+letters)
    sign.position.copy(f.at(0,center,fan?.192:.223))
    sign.quaternion.copy(f.q)
    if(!fan)f.box(0,center,.162,width+.083,height+.08,.111,ink)
    for(const s of sides)f.box(s*width*.365,center+.021,.064,.061,height*.83,.207,wood)
  }
  function bench(f,offset,width){
    const beam=(at,y,d,w,h,t,c)=>f.box(offset+at,y,d,w,h,t,c)
    f.stop(offset,-.044,width,.537)
    beam(0,.424,-.085,width,.084,.442,wood)
    beam(0,.378,-.093,width,.034,.417,ink)
    beam(0,.304,-.085,width,.132,.195,wood)
    beam(0,.939,.161,width,.078,.102,wood)
    beam(0,.88,.135,width,.043,.087,ink)
    for(const s of sides){
      beam(s*width*.337,.161,-.081,.115,.322,.323,wood)
      beam(s*width*.337,.045,-.081,.164,.09,.356,ink)
    }
    const slats=Math.max(5,Math.round(width/.204))
    for(let j=0;j<slats;j++){
      const u=offset+width*((j+.5)/slats-.5)
      let a=f.at(u,.453,.009)
      for(let i=1;i<=5;i++){
        const t=i/5
        const b=f.at(u,.453+.438*t,.009+.137*(t+.179*sin(2*PI*t)))
        const dir=b.clone().sub(a)
        const length=dir.length()
        const q=new T.Quaternion().setFromUnitVectors(axis,dir.normalize()).multiply(f.q)
        place('木枋与坐槛',a.lerp(b,.5),q,vec(.055,length+.01,.047),wood)
        a=b
      }
    }
  }
  function furniture(f,h,style){
    const carved=style.startsWith('made:')
    if(carved)style=style.slice(5)
    const {box,span,at,q}=f
    box(0,h-.093,0,span+.061,.228,.212)
    box(0,h-.111,.111,span-.192,.121,.038,ink)
    for(const dy of [.044,.176])box(0,h-dy,.116,span-.19,.013,.034,rim)
    if(style==='fanwall'){
      // 97 mm infill, projecting 42 mm seat and 24 mm lip on each face.
      f.stop(0,0,span,.328)
      return
    }
    if(style==='front')plaque(f,h)
    if(carved){
      if(style==='bench'&&id!=='tingyu'&&id!=='daoying'&&id!=='canglang')bench(f,0,span-.087)
      if(style==='short')for(const side of sides)bench(f,side*(span/2-.457),.772)
      return
    }
    const flat=style==='screen'||style==='wall'||style==='upper'
    let trim=flat?style:'open'
    let family=kind==='loft'?'tower':'main'
    if(kind==='terrace'&&style==='side'){
      if(id==='tingyu')trim='wall'
      else if(id==='furong')trim='screen'
      else trim='open'
    }
    if(id==='liuting'&&trim==='screen')family='boat'
    if(id==='shuxiang'&&trim==='screen')family='tower'
    kit.trim.bay(group,f,span,h,family,trim)
    if(trim!=='open')return
    place('卷草雀替 · 梅花钉',at(0,0),q,vec(span/2.7,(h-.207)/3,1))
    if(style==='bench')bench(f,0,span-.087)
    if(style==='short'){
      const width=.772
      for(const side of sides)bench(f,side*(span/2-width/2-.071),width)
    }
  }
  const top=add(new T.Mesh(roof.geometry,roof.material),'屋架 · '+name)
  top.userData.detailedRoof=true
  state.pairs.push([top,roof.geometry,kit.parts.get(key+'_far').geometry])
  for(const [u,v,width,depth,angle] of roof.schedule.stops||[]){
    world.box(...worldXZ(vec(u,0,v)),width,depth,yaw+angle)
  }
  if(kit.panels)fitPanels(group,roof.schedule,kit.panels)
  for(const {points,bays,base,height,radius} of roof.schedule.levels){
    const material=base?'Balcony':vermilion?'BridgePost':dark?'Rosewood':'Chestnut'
    const s=radius/.135
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length]
      const f=bay(a,b,base)
      const p=vec(a[0],base,a[1])
      place(material,p,f.q,vec(s,height/3.35,s))
      if(!base)world.circle(...worldXZ(p),.197*s)
      furniture(f,height,bays[i])
    }
  }
  for(const [u,y,v,s] of roof.schedule.hooks){
    const p=vec(u,y,v),q=new T.Quaternion()
    place('Pendant',p,q,vec(s,s,s))
    place('八棱宫灯',p,q,vec(.178*s,.28*s,.178*s))
  }
  for(const [part,instances] of batches){
    const {material,geometry,coarse}=stock.get(part)
    const mesh=add(new T.InstancedMesh(geometry,material,instances.length),part)
    instances.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix)
      if(part!=='八棱宫灯')mesh.setColorAt(i,new T.Color(color))
    })
    if(coarse)state.pairs.push([mesh,geometry,coarse])
    if(part==='卷草雀替 · 梅花钉')state.relief.push(mesh)
  }
  group.updateMatrixWorld(true)
  if(!top.geometry.boundingBox)top.geometry.computeBoundingBox()
  state.box=top.geometry.boundingBox.clone().applyMatrix4(top.matrixWorld)
  return state
}

export function buildEstate(scene,world,kit,sites,lamps){
  const stock=new Map([
    ['木枋与坐槛',{geometry:new T.BoxGeometry(),material:new T.MeshStandardMaterial({roughness:.74})}],
    ['卷草雀替 · 梅花钉',{geometry:bracketCarving(),
      material:new T.MeshStandardMaterial({vertexColors:true,roughness:.69})}],
    ['八棱宫灯',{geometry:new T.CylinderGeometry(1,1,2,8),material:lamps[2]}],
    ['Pendant',kit.parts.get('Pendant')]
  ])
  for(const family of ['Chestnut','Rosewood','BridgePost','Balcony']){
    stock.set(family,{...kit.parts.get(family),
      coarse:distantPost(family==='Balcony',family==='Rosewood',family==='BridgePost')})
  }
  const levels=sites.map(site=>erect(scene,world,site,kit,stock))
  kit.trim.finish()
  // The four legacy reflection probes only cover the old garden. Outside
  // their 18 m projection spheres these clear panes use the scene lighting.
  for(const {group} of levels)for(const child of group.children){
    if(child.name.endsWith('_glass'))child.name=child.name.slice(0,-6)+'_明瓦'
  }
  distanceSwitch(scene,levels)
}
