import {tingyuPlants} from './plantain.js'
import {partitions,extraSites} from './estate.js'
import {cypressNursery} from './cypress.js'
import {internode,bambooSkin} from './bamboo.js'
import * as T from 'three'
import {plantTrees,windMaterial} from './tree-assets.js'
import { bounds, hills, inPond, onDeck, pathDistance, originalSites as sites } from './plan.js'

const { sin, cos, PI, abs } = Math
const tau = 2 * PI
const vec = (x,y,z) => new T.Vector3(x,y,z)
const up = vec(0,1,0)
const offset = (p, a, r, h) => vec(p.x+cos(a)*r,p.y+h,p.z+sin(a)*r)
const tint = (color, k) => new T.Color(color).multiplyScalar(k)

function generator(seed) {
  return (a=0,b=1) => {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0
    return a + (b-a) * seed / 4294967296
  }
}

// Fine bark fibres on the bamboo's side branches.
function barkTexture() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const c = canvas.getContext('2d')
  const r = generator(6529)
  const color = l => {
    const n = Math.min(255, Math.round(l))
    return 'rgb(' + n + ',' + n + ',' + Math.round(n*.91) + ')'
  }
  function line(x,y,X,Y,w,l) {
    c.lineWidth = w
    c.strokeStyle = color(l)
    c.beginPath()
    c.moveTo(x,y)
    c.lineTo(X,Y)
    c.stroke()
  }
  c.fillStyle = '#bbb9ae'
  c.fillRect(0,0,512,512)
  for (let i=0;i<2400;i++) {
    let x=r(0,512), y=r(-80,512), t=r(.4,5), l=r(100,250)
    for (let j=0;j<5;j++) {
      const X=x+r(-2,2), Y=y+r(3,16)
      line(x,y,X,Y,t,l)
      x=X; y=Y
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.NoColorSpace
  texture.anisotropy = 2
  return texture
}

// The texture stores linear reflectance relative to the vertex tint. Keep
// the reed wind weight on uv.y and use uv1 for the waxy blade and its ribs.
// A constant transverse scale lets the midrib reach both pointed ends.
const bladeGain=.54
export function bambooBladeMap(){
  const width=128,height=256
  const pixels=new Uint8ClampedArray(width*height*4)
  const rand=generator(7328)
  const gauss=x=>Math.exp(-x*x)
  for(let y=0;y<height;y++){
    const v=(y+.5)/height
    const wear=T.MathUtils.smoothstep(v,.88,1)
    for(let x=0;x<width;x++){
      const u=(x+.5)/width*2-1
      const d=abs(u-.004*sin(v*9))
      const vein=gauss(d/.034)
      const lip=gauss((d-.059)/.021)
      // Parallel veins curve slightly towards the tip. Stagger the
      // fine cross-veins in the intervals between the stronger fibres.
      const t=u*(6.3+v*v*1.4)+.091*sin(5*u+v*6)
      const rib=(.5+.5*cos(t*tau))**7
      const net=(.5+.5*sin(141*v+sin(t*3)*2+3*Math.floor(t)))**11
      const wax=sin(128*u+.41*sin(11*v+11*u))*.019
      const silk=sin(v*9+u*5)*sin(v*14-u*7)*.027
      const base=1+.093*rib-.15*lip+.029*net+silk+wax+rand(-.024,.024)
      const i=(y*width+x)*4
      pixels[i]=Math.round(255*bladeGain*(base+.57*vein+.36*wear))
      pixels[i+1]=Math.round(255*bladeGain*(base+.29*vein-.036*wear))
      pixels[i+2]=Math.round(255*bladeGain*(base+.084*vein-.17*wear))
      pixels[i+3]=255
    }
  }
  const tex=new T.DataTexture(new Uint8Array(pixels.buffer),width,height)
  tex.name='竹叶 · 中肋与平行脉'
  tex.channel=1
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.anisotropy=4
  tex.needsUpdate=true
  return tex
}

// Use a separate random stream for the leaf roll. The branch, leaf
// insertions and tips retain their exact planted positions.
export function bambooSprig(close=false){
  const r=generator(4532),turn=generator(9823)
  const xyz=[],color=[],uv=[],veins=[],tri=[],bends=[]
  function add(p,light,t,u=.23,v=.38){
    const i=xyz.length/3
    xyz.push(p.x,p.y,p.z)
    light/=bladeGain
    color.push(light*(.84+.25*t),light,light*(.7+.31*t))
    uv.push(0,.13+.85*t)
    veins.push(u,v)
    return i
  }
  // Close to the visitor the outline follows ten intervals of the arch.
  // The centre rib and two rolled edges run from the culm to a single tip.
  // Width grows quickly from the sheath, then tapers more slowly until the
  // last thin, flexible section. Use the same twists and wind ramp as far.
  function blade(i,root,yaw,length,rise,curl,width,k,at,startRoll,twist,cup,skew){
    const arch=curl*(.89+.075*cos(yaw*3+rise*29))
    const phase=yaw*3+skew*12
    const tip=offset(root,yaw+.159,length,rise)
    let prev
    for(let row=1;row<10;row++){
      const u=row/10
      const angle=yaw+.159*u
      const mid=offset(root,angle,length*u,rise*u+4*arch*u*(1-u))
      const tangent=vec(length*(cos(angle)-.159*u*sin(angle)),
        rise+4*arch*(1-2*u),length*(sin(angle)+.159*u*cos(angle))).normalize()
      const roll=startRoll+twist*(.5+.62*sin((u-.525)*PI))+.045*sin(7*u+phase)
      const axis=tangent.clone().cross(up).normalize().applyAxisAngle(tangent,roll)
      const normal=axis.clone().cross(tangent)
      const ratio=sin(PI*u)**.86*(1.26-.88*u+skew*(.42-u))
      const w=width*ratio
      const growth=T.MathUtils.smoothstep(u,0,.29)
      const light=.43*(1-growth)+growth*k*(.74+.21*u+.17*u*u*u)
      const wind=at+u*.23
      const a=xyz.length/3
      for(const s of [1,0,-1]){
        const side=s*(1+s*skew+.036*sin(11*u+s*phase))
        const p=mid.clone().addScaledVector(axis,w*side)
        if(!s)p.addScaledVector(normal,-w*cup*(.61+.11*sin(5*u)))
        const id=add(p,light*(1+.038*s),wind,.5+.438*side*ratio,u)
        if(s)bends.push([id,axis.clone().multiplyScalar(-s*cup*.37)])
      }
      if(row===1)tri.push(i,a,a+1,i,a+1,a+2)
      else for(let j=0;j<2;j++){
        const b=prev+j,c=a+j
        tri.push(b,c,b+1,b+1,c,c+1)
      }
      prev=a
    }
    const end=add(tip,1.14*k,at+.23,.5,1)
    tri.push(prev,end,prev+1,prev+1,end,prev+2)
  }
  const base=vec(0,-.36,0)
  for(let side=-1;side<2;side++){
    const end=vec(side*.28,.12-.155*abs(side),r(-.18,.23))
    // Triangular branch sections stay visible edge-on. The leaf bases
    // follow their exact centre line and inherit the same linear wind bend.
    const unit=end.clone().sub(base).normalize()
    const first=unit.clone().cross(vec(1,0,.2)).normalize()
    const second=unit.clone().cross(first)
    const start=xyz.length/3
    for(let a=0;a<3;a++){
      const dir=first.clone().multiplyScalar(cos(tau*a/3)).addScaledVector(second,sin(tau*a/3))
      add(base.clone().addScaledVector(dir,.0058),.42,0)
      add(end.clone().addScaledVector(dir,.0023),.69,.76)
    }
    for(let a=0;a<3;a++){
      const i=start+a*2,n=start+((a+1)%3)*2
      tri.push(i,n,i+1,i+1,n,n+1)
    }
    for(let j=0;j<5;j++){
      const t=.23+.188*j
      const root=base.clone().lerp(end,t)
      const yaw=PI*(j%2)+r(-.9,.98)
      const length=r(.134,.243)
      const rise=r(.021,.112)-.18*t+.085*(1-abs(side))
      const curl=r(.032,.076)
      const width=r(.011,.019)
      const k=r(.69,1.42)
      const at=t*.76
      const i=add(root,.43,at,.5,0)
      // Keep the original centreline end points. Roll each shoulder
      // around the tangent of its own arc, rather than around world Y.
      const startRoll=turn(-.88,.89)
      const twist=(turn()>.5?1:-1)*turn(.32,1.04)
      const cup=turn(.18,.36)
      const skew=turn(-.09,.09)
      if(close){
        blade(i,root,yaw,length,rise,curl,width,k,at,startRoll,twist,cup,skew)
        continue
      }
      const folded=width>.0151
      let crease
      for(const u of [.36,.69]){
        const a=yaw+.166*u
        const mid=offset(root,a,length*u,rise*u+sin(u*PI)*curl)
        const tangent=vec(length*(cos(a)-.166*u*sin(a)),
          rise+PI*curl*cos(PI*u),length*(sin(a)+.166*u*cos(a))).normalize()
        const axis=tangent.clone().cross(up).normalize()
          .applyAxisAngle(tangent,startRoll+(u-.36)*twist/.33)
        const normal=axis.clone().cross(tangent)
        const w=width*(u>.5?.69:1)
        for(const s of [1,-1]){
          const factor=s*(1+s*skew)
          const edge=mid.clone().addScaledVector(axis,w*factor)
          const id=add(edge,k*(.815+.076*s+.07*u),at+u*.23,
            .5+.45*factor*w/width,u)
          bends.push([id,axis.clone().multiplyScalar(-s*cup*(folded&&u<.5?.42:1))])
        }
        if(folded&&u<.5)crease=mid.addScaledVector(normal,-w*cup*.74)
      }
      add(offset(root,yaw+.159,length,rise),1.14*k,at+.23,.5,1)
      // A real fold at the broadest part of the wide leaves. On the
      // narrow ones the same curl is carried by the edge normals alone.
      if(folded){
        const c=add(crease,.796*k,at+.36*.23,.5,.36)
        tri.push(i,i+1,c,i,c,i+2,i+1,i+3,c,c,i+3,i+4,c,i+4,i+2)
      }else{
        tri.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4)
      }
      tri.push(i+3,i+5,i+4)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('uv1',new T.Float32BufferAttribute(veins,2))
  geo.setIndex(tri)
  geo.computeVertexNormals()
  const normal=geo.getAttribute('normal')
  const n=new T.Vector3()
  for(const [id,tilt] of bends){
    n.fromBufferAttribute(normal,id).add(tilt).normalize()
    normal.setXYZ(id,n.x,n.y,n.z)
  }
  return geo
}

// Keep the bank batches for long views. Share one additional draw for all
// nearby sprays, moving each whole spray between levels without duplicates.
// The reflection reuses the visitor's selection, as for the larger trees.
export function bambooDetail(scene,banks){
  if(!banks.length)return
  const capacity=banks.reduce((n,b)=>n+b.transforms.length,0)
  const near=new T.InstancedMesh(bambooSprig(true),banks[0].mesh.material,capacity)
  near.name='林木 · bamboo detail'
  near.castShadow=near.receiveShadow=true
  near.setColorAt(0,banks[0].colors[0])
  near.count=0
  near.visible=false
  scene.add(near)
  for(const bank of banks){
    const {mesh,transforms}=bank
    bank.active=new Uint8Array(transforms.length)
    bank.bounds=new T.Box3()
    const p=new T.Vector3()
    for(const m of transforms)bank.bounds.expandByPoint(p.setFromMatrixPosition(m))
    // Keep conservative bounds even if we render a subset on frame one.
    mesh.computeBoundingSphere()
    mesh.boundingSphere.radius+=.26
  }
  for(const mesh of [near,...banks.map(b=>b.mesh)]){
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  }
  function append(mesh,bank,i){
    mesh.setMatrixAt(mesh.count,bank.transforms[i])
    mesh.setColorAt(mesh.count++,bank.colors[i])
  }
  function publish(mesh){
    mesh.visible=mesh.count>0
    if(!mesh.visible)return
    for(const buffer of [mesh.instanceMatrix,mesh.instanceColor]){
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,mesh.count*buffer.itemSize)
      buffer.needsUpdate=true
    }
  }
  const last=vec(Infinity,0,0),point=new T.Vector3()
  let reach=0
  const prior=scene.onBeforeRender
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    prior.call(this,renderer,root,camera,...rest)
    if(!camera.isPerspectiveCamera||camera.position.y<0)return
    const p=camera.position
    const range=Math.min(6,3.65+1.35*(camera.zoom-1))
    if(p.distanceToSquared(last)<.075**2&&abs(reach-range)<.08)return
    last.copy(p)
    reach=range
    let dirty=false
    for(const bank of banks){
      const {mesh,bounds,active,transforms}=bank
      if(mesh.count===active.length&&bounds.distanceToPoint(p)>reach)continue
      let changed=false
      for(let i=0;i<active.length;i++){
        const d2=point.setFromMatrixPosition(transforms[i]).distanceToSquared(p)
        const next=Number(d2<(reach+.42*active[i])**2)
        if(next!==active[i]){
          active[i]=next
          changed=true
        }
      }
      if(!changed)continue
      dirty=true
      mesh.count=0
      for(let i=0;i<active.length;i++)if(!active[i])append(mesh,bank,i)
      publish(mesh)
    }
    if(!dirty)return
    near.count=0
    for(const bank of banks){
      if(bank.mesh.count===bank.active.length)continue
      for(let i=0;i<bank.active.length;i++)if(bank.active[i])append(near,bank,i)
    }
    publish(near)
    if(near.visible){
      near.computeBoundingSphere()
      near.boundingSphere.radius+=.26
    }
  }
}

function nursery(scene) {
  const twigs = new T.CylinderGeometry(.57,1,1,5,1,true)
  const cane = internode()
  const bark=barkTexture()
  const cypress=cypressNursery(scene)
  const batches = new Map()
  const materials={
    twig:new T.MeshLambertMaterial({map:bark}),
    cane:bambooSkin(),
    bamboo:windMaterial(new T.MeshLambertMaterial({
      map:bambooBladeMap(),side:T.DoubleSide,vertexColors:true
    }),'reed')
  }
  const geometries={twig:twigs,cane,bamboo:bambooSprig()}
  function add(kind,p,q,scale,color) {
    // Keep the heavier bamboo batches local to each bank. Three
    // can cull a bank's whole batch in the direct and reflected views.
    const col = p.x < -37 ? 0 : p.x < -4 ? 1 : p.x < 24 ? 2 : 3
    const section = col+(p.z< -16 ? 0 : p.z<15 ? 4 : 8)
    const key = kind + section
    if (!batches.has(key)) batches.set(key, {kind, transforms:[], colors:[]})
    const bucket = batches.get(key)
    bucket.transforms.push(new T.Matrix4().compose(p,q,scale))
    bucket.colors.push(color.isColor ? color : new T.Color(color))
  }
  function stem(a,b,r,color,type='twig') {
    if (Math.min(a.y,b.y)<3.95 && Math.max(a.x,b.x)>-36.1 && Math.min(a.x,b.x)<-31.9 &&
        Math.max(a.z,b.z)>-24.2 && Math.min(a.z,b.z)<14.2) return
    const v = b.clone().sub(a)
    const h = v.length()
    const q = new T.Quaternion().setFromUnitVectors(up,v.normalize())
    add(type,a.clone().lerp(b,.5),q,vec(r,h+r*(type==='cane'?.08:.43),r),color)
  }
  function spray(kind,p,w,h,a,slope,roll,color) {
    if (p.y-Math.max(w,h)*.67<3.98 && abs(p.x+34)<2.12+w*.62 && abs(p.z+5)<19.1+w*.62) return
    const q = new T.Quaternion().setFromEuler(new T.Euler(slope,a,roll,'YXZ'))
    const pivot=vec(0,h*.36,0).applyQuaternion(q)
    add(kind,p.clone().add(pivot),q,vec(w,h,.7),color)
  }
  function finish() {
    cypress.finish()
    const banks=[]
    for (const [key,{kind,transforms,colors}] of batches) {
      const mesh=new T.InstancedMesh(geometries[kind], materials[kind],transforms.length)
      for (let i=0;i<transforms.length;i++) {
        mesh.setMatrixAt(i,transforms[i])
        mesh.setColorAt(i,colors[i])
      }
      mesh.name = '林木 · '+key
      mesh.castShadow = mesh.receiveShadow = true
      scene.add(mesh)
      if(kind==='bamboo')banks.push({mesh,transforms,colors})
    }
    bambooDetail(scene,banks)
  }
  return {stem,spray,finish,cypress}
}

export async function landscape(scene,world,streetTrees=[]) {
  const assets=[]
  const {stem,spray,finish,cypress} = nursery(scene)
  const r = generator(752106)
  const [west,north,east,south] = bounds
  const planted = []
  const cameras = [[5,31.7],[-5.4,23],[-32,20],[-43,9], ...sites.map(s=>s.view)]
  let outerBeds=false
  function open(x,z,gap) {
    if(outerBeds)return !inPond(x,z)&&!onDeck(x,z,1.83)&&pathDistance(x,z)>2.13&&world.can(x,z)&&
      !partitions.some(([a,b,c,d])=>x>a-.78&&x<c+.78&&z>b-.78&&z<d+.78)&&
      !planted.some(([a,b])=>Math.hypot(x-a,z-b)<gap)&&
      !extraSites.some(s=>Math.hypot(s.view[0]-x,s.view[1]-z)<2.3)
    if (x < west+.8 || x > east-.8 || z < north+.8 || z > south-.8 || abs(x+39)<.88) return false
    if (x>=-.5 && x<=16.5 && z>=-12.7 && z<=-6.55) return false
    if (inPond(x,z) || pathDistance(x,z)<1.93 || onDeck(x,z,1.03) || !world.can(x,z)) return false
    if (abs(x+34)<2.85 && z>-26 && z<16) return false
    if (cameras.some(([a,b])=>Math.hypot(x-a,z-b)<2)) return false
    return !planted.some(([a,b])=>Math.hypot(x-a,z-b)<gap)
  }
  function tree(x,z,h,type,heading,spread=1) {
    if (!open(x,z,2.84)) return
    if (type!=='cypress') {
      const kind=type==='willow'?'Willow':type==='pine'?'Pine':'Grove'
      const width=spread*(type==='willow'?r(.86,1.03):r(.81,1.05))
      const tint=type==='willow'?[0xd4ebb4,0xf5efd5,0xdfebb7]:[0xc9ded2,0xf4efce,0xd2e6bf,0xf7f7e7]
      const color=tint[Math.floor(r()*tint.length)]
      const facing=r(0,tau)
      const radius=h*(type==='willow'?.045:type==='pine'?.049:.035)
      world.circle(x,z,radius)
      planted.push([x,z])
      const island=hills.some(h=>Math.hypot(h.x-x,h.z-z)<8.1)
      assets.push({kind,x,z,height:h,width,yaw:heading??facing,color,island})
      return
    }
    const size=h*.017
    world.circle(x,z,size*1.28)
    planted.push([x,z])
    cypress.plant(x,z,h,r)
  }
  function bamboo(x,z,h) {
    if(x>0&&x<19&&z>=-18&&z<1)h*=.71
    const shades=[0x6c8244,0x71824a,0x52713f,0x446636,0x687640]
    for (let i=0;i<15;i++) {
      const a=r(0,tau), d=r(.2,2.15), height=h*r(.68,1.14)
      const base=offset(vec(x,-.04,z),a,d,0)
      if (!open(base.x,base.z,.23)) continue
      if(hills.some(h=>Math.hypot(base.x-h.x,base.z-h.z)<5.7))continue
      const w=r(.04,.072)
      planted.push([base.x,base.z])
      world.circle(base.x,base.z,w)
      const color=shades[(i+Math.round(Math.abs(x+z)))%shades.length]
      let p=base
      for (let j=1;j<=14;j++) {
        const t=j/14+.041*sin(j*.4488*2)+.0058*sin(j*.4488)*sin(j*2.21+a*2)
        const q=offset(base,a,h*(.04*t+.14*t*t),height*t)
        const width=w*(.84-.46*t)
        stem(p,q,width,tint(color,.61+t*.47),'cane')
        if(j>=2&&j<=6&&q.y>1.98&&sin(i*41.4+j*57.7+a)>.2){
          const heading=a+j*2.39
          const spur=offset(q,heading,.36+.16*sin(a*4.1),.18+.21*Math.abs(cos(i*4.7+j)))
          const limit=x=>abs(x+39)>.61&&abs(x+34)>2.19
          if(limit(spur.x)&&!onDeck(spur.x,spur.z,.42)&&pathDistance(spur.x,spur.z)>1.64){
            stem(q,spur,width*.154,0x5d6436,'twig')
            spray('bamboo',spur,.92+sin(a)*.18,.93+.17*cos(j*7.3),heading,.32*cos(a*5.),.24*sin(a*4),tint(0x577638,.66+.13*sin(a)))
          }
        }
        if (j>5) {
          const direction=j*2.4+a
          const end=offset(q,direction,h*r(.07,.17),h*.077)
          if(q.y>1.98)stem(q,end,width*.35,0x446131,'twig')
          for(let k=0;k<2;k++){
            const params=[r(1.3,2.2),r(1.2,2),direction+1.4*k,r(-.48,.48),r(-.88,.88),tint(0x508333,r(.61,1.48))]
            if(q.y>1.98)spray('bamboo',end,...params)
          }
        }
        p=q
      }
    }
  }

  // The west-bank specimen is asymmetric, with the longest arm over the pond.
  world.circle(-31.09,-3.55,.53)
  assets.push({kind:'Shore',x:-31.09,z:-3.55,height:10.3,width:1,yaw:0,color:0xf8ffd1})
  // Island trees have their longest limbs trained parallel to the two roofs.
  for (const [x,z,h,a,w] of [[.04,-4.36,8.65,undefined,.64],[10,-3,9.35],[17.6,-11.7,8.8,2.13,.88],[-7.12,-29.8,11.7],[23,-28,11.2],
    [35,2,10.4],[22,13,10.8],[-30,-14,9.6],[-23,29.7,8.2],[-49,-10,10.1],[-64.7,8.2,8.5],[-52,-19,9.8]]) tree(x,z,h,'willow',a,w)
  for (const [x,z,h,a,w] of [[4,-13.4,9.6,PI,.96],[11,-16,8.8],[13.27,-1.14,6.7],[5,0,5.9],[-6,13,6.5],
    [-29,27,10],[-32.5,-29.7,7.9],[1,-31,9.4],[30,13.3,8.4],[18,23,8.1,-2.58,.92],
    [-47,5,7.8],[-51,-25,10.3],[-61,29.8,8.4],[-67,-27,7.5],[-36.2,24,7.5,undefined,.84]]) tree(x,z,h,'pine',a,w)
  for (const [x,z,h,a,w] of [[4,-16.4,8.2],[10.65,-13.01,9.9,.56,.91],[14,-14,10.8,6.059,.87],[16,-4,8.7],[-30,-36.7,12.8],
    [-25,-36.8,14,undefined,.94],[-18,-35,10,undefined,.94],[-12,-36,11.6],[-4,-30.5,11.1],[5,-29.7,13.4],[14,-28,12.6],
    [29,-25.3,10.2],[35,-14,11.5],[37,-5.7,9.7],[29,9,8.608,undefined,.78],[15,14,8.6],[17,30.3,9.9],[-8.5,31,12.1],
    [-31,17.2,8.8],[-34,23,10.6],[-43,-13,11.3],[-50,-15,10],[-61,-30,13.5],
    [-66,14,9.1],[-46,29.8,11.8],[-53,29,9],[-66.9,25.8,11]]) tree(x,z,h,'broad',a,w)
  for (const [x,z] of [[-36.9,-29],[-37.1,-17],[-37.3,10],[-11,-39],[20,-27],[32,-20],[41,6],[25,27],[12,30],[-3,32],[-9,35],
    [-26,32],[-37,18],[-54,-29],[-46,-25],[-44,-18],[-64,19],[-66,-31],[-60,25]]) tree(x,z,r(8,13),'cypress')
  for (const [x,z] of [[-37.4,-20],[-37.3,-11],[-37.3,3],[-37.5,13],[-42,-10],[-41.1,11],
    [-48,-21],[-66,3],[-64,22],[-46,24],[3,-15],[10,-16.5],[13,-2],[1,-37],[32,-19],[40,0],
    [25,23],[16,31],[-6,26],[-24,33],[-31,20],[-31,-26]]) bamboo(x,z,r(5.7,8.6))
  for (let i=0;i<98;i++) {
    const x=r(west+2,east-2), z=r(north+2,south-2)
    if (open(x,z,4.7) && (z< -31 || z>30 || x>38 || x< -45)) tree(x,z,r(7.8,13.7),'broad')
  }
  // Groups of different ages, separated by open stretches along the pond.
  for (const [x,z,h] of [
    [-11.5,-28.8,3.6],[-4.6,-29.12,2.5],[-1.3,-29.8,5.3],
    [13,-28.5,3.2],[17,-27.1,5.1],[18.6,-27.4,2.2],
    [28.4,-22.4,3.1],[32.1,-19.6,6.1],[35,-11.5,4.5],
    [35.5,-2.5,2.7],[22.3,11,4.1],[26.8,10.8,3.2],
    [-52.3,-11.8,2.9],[-47.5,-9.1,5.2],[-57.2,-28.7,4.1],[-62.8,-27.6,3.4],
  ]){
    if(!open(x,z,1.2))continue
    const width=(x===26.8?.71:1)*Math.min(r(.85,1.4),Math.max(.7,(pathDistance(x,z)-1.43)*2.1/h))
    world.circle(x,z,h*.052)
    planted.push([x,z])
    assets.push({kind:'Grove',x,z,height:h,width,yaw:r(0,tau),color:r()>.5?0xc0dc9f:0xedeea5})
  }
  scene.userData.planting=assets.filter(p=>!p.distant).map(({x,z,height})=>[x,z,height])
  const edge=generator(45983)
  // Lower side leaders share the existing trunks and their collision discs.
  // These are only added in the deep planting beds, well behind the paths.
  for(const [x,z,age] of scene.userData.planting){
    if(age<8||!((z< -34.5&&x> -34&&x<32)||(x>38&&z> -10&&z<31)))continue
    if(onDeck(x,z,3.85)||pathDistance(x,z)<3.12)continue
    const clearance=Math.min(x-west,east-x,z-north,south-z)
    if(clearance<2.3)continue
    const height=edge(4.75,7.78)
    const width=Math.min(edge(.97,1.29),1.67*clearance/height)
    assets.push({kind:'Grove',x,z,height,width,yaw:edge(0,tau),
      color:edge()>.48?0xc4df91:0x91b884,secondary:true})
  }
  // A small bending grove against the eastern wall. Scatter from fixed root
  // clusters kept beyond the paved apron. The side towards the doors stays
  // bare up to head height, with the sprays meeting above the visitor.
  const bambooRand=generator(48573)
  for(const [x,z,count,az] of [[44.21,9.21,8,1.28],[44.18,10.95,5,1.67],[44.1,14.35,6,-1.3]]){
    for(let i=0;i<count;i++){
      const ang=az+sin(i*2.4)*1.77
      const pos=offset(vec(x,-.05,z),ang,.117+.378*Math.sqrt((i+.5)/count),0)
      if(!open(pos.x,pos.z,.173))continue
      const h=bambooRand(4.4,6.98),base=bambooRand(.031,.054)
      const yaw=az+.67*cos(i*3.37+z)
      const length=bambooRand(.36,1.5)
      const color=[0x6f864a,0x668047,0x5b723c,0x87945c][i%4]
      planted.push([pos.x,pos.z])
      world.circle(pos.x,pos.z,base)
      let p=pos
      for(let j=1;j<=16;j++){
        const t=j/16+.023*sin(j*PI/8)
        const q=offset(pos,yaw,t*t*length,h*t)
        const w=base*(.86-.5*t)
        stem(p,q,w,tint(color,.59+.56*t),'cane')
        if(q.y>2.08&&j%4!==0){
          const a=i+j*2.399
          const l=bambooRand(.39,1.05)
          const u=offset(q,a,l,.09+.21*t)
          u.x=Math.min(45.14,Math.max(43.56,u.x))
          stem(q,u,w*.25,0x41562f,'twig')
          for(let k=0;k<2;k++)spray('bamboo',u,bambooRand(.79,1.4),bambooRand(.75,1.57),
              a+k*1.45,bambooRand(-.44,.44),bambooRand(-.71,.71),tint(0x577938,bambooRand(.64,1.22)))
        }
        p=q
      }
    }
  }
  outerBeds=true
  for(const [x,z,h] of [[26.61,76.2,6.76],[8.25,73.22,5.2],[40.1,74.73,6.63],
    [27.34,45.67,5.52],[13.09,46,5.9],[-27.69,52.1,5.81],[62.34,75.86,7.26],
    [108.13,93,7.45],[-88.19,42.93,6.08],[-102.62,42.58,7.5],[-104.28,69.24,5.7],
    [166.21,46.57,6.81],[29.6,104.36,5.53]])bamboo(x,z,h)
  finish()
  tingyuPlants(scene,world)
  extendWoodland(scene,world,assets,planted)
  world.perches=assets.concat(streetTrees).filter(({height,distant,x,z})=>!distant&&height>6.4&&
    (x<west||x>east||z<north||z>south)).map(({x,z})=>[x,z])
  await plantTrees(scene,assets.concat(streetTrees),world)
}

function extendWoodland(scene,world,assets,roots){
  const r=generator(67312)
  const colors=[0xd9e1ab,0xaedfbc,0xe7edcf,0xc8e6bf,0xebeeab,0xc3d4b1]
  const windowToPagoda=(x,z)=>x< -66&&Math.abs(z-11.6+.158*(40.55-x))<8.2
  function add(x,z,h,kind,back=false,ridge=false){
    const width=kind==='Willow'?r(.79,.93):r(.77,1.09)
    if(!back){
      if(x> -72&&x<46&&z> -42&&z<42)return false
      if(x< -78&&x> -115&&z>45&&z<66||x> -4.8&&x<10.5&&z>49&&z<69)return false
      if(z>85&&x>68&&x<104||x>169&&abs(z-43)<7||abs(x-20)<8&&z>98)return false
      if(!ridge&&Math.hypot((x-133)*.87,z-22)<21||windowToPagoda(x,z))return false
      if(partitions.some(([u,v,a,b])=>x>=u-1.78&&x<=a+1.78&&z>=v-1.78&&z<=b+1.78))return false
      if(roots.some(([a,b])=>(x-a)**2+(z-b)**2<(ridge?12.96:25))||extraSites.some(s=>Math.hypot(s.view[0]-x,s.view[1]-z)<4.8))return false
      if(inPond(x,z)||onDeck(x,z,1.72+.18*h)||pathDistance(x,z)<(kind==='Willow'?3.85:2.69)||!world.can(x,z))return false
      if([0,1.57,3.14,4.71].some(a=>inPond(x+.71*cos(a),z+.71*sin(a))))return false
      const radius=h*(kind==='Grove'?.035:.048)
      world.circle(x,z,radius)
      roots.push([x,z])
      scene.userData.planting.push([x,z,h])
    }
    assets.push({kind,x,z,height:h,width,yaw:r(0,tau),secondary:back||h>12.5||r()<.65,
      color:back?0xaed1b1:colors[Math.floor(r()*colors.length)],distant:back})
    return true
  }
  // A few waterside weeping willows with unmown ground at each bend.
  for(const [x,z] of [[95,25],[84,32],[98,-3],[67,-8],[73,15],[123,61],[152,54],[118,64],
    [-91,24],[-81,4],[-96,-18],[-20,56],[-7,51],[49,61]]){
    for(let j=0;j<17;j++)if(add(x+r(-2,2),z+r(-2,2),r(8.7,11.36),'Willow'))break
  }
  // Small, uneven ages facing the yards, taller camphor trees by boundary walls.
  for(const [l,t,b,d,count] of [[48,-58,181,70,100],[48,70,181,105,29],[-36,44,44,105,34],
    [-123,44,-41,105,37],[-123,-57,-72,43,30],[-70,-58,44,-43,18]]){
    let n=0
    for(let i=0;i<count*18&&n<count;i++){
      const x=r(l,b),z=r(t,d)
      const high=z< -42||z>94||x>170||x< -115
      const height=high?r(10.9,17.55):r(6.1,12.8)
      if(add(x,z,height,r()>.77?'Pine':'Grove'))n++
    }
  }
  for(let x=-136;x<187;x+=r(4.2,8))add(x,r(-71,-64),r(12,21),'Grove',true)
  for(let z=-58;z<109;z+=r(4,7.2)){
    const x=r(-137,-130)
    add(x,z,windowToPagoda(x,z)?4.8:r(11.5,19),'Grove',true)
  }
  // Broken skyline of the eastern green. Leave the centre open and gather
  // younger trees at the heels of the pines rather than spacing a uniform grid.
  for(const [u,v,h,spread] of [[113,26,13.6,7],[110,17,10.1,5],[138,10,11.5,5],
    [156,14,12.9,7],[147,34,8.1,5],[125,37,8.3,6],[174,27,14.8,9],
    [54,-7,9.2,6],[55,16,11,8],[53,-41,14,10],[164,-6,12.7,10],[135,-19,13,11],
    [173,95,14,9],[154,94,11,7],[93,-50,11,7],[119,-44,10,7],
    [82,55,5.6,4],[94,62,6.4,4],[73,52,8.3,4],[100,41,8.1,5],
    [30,60,5.1,3],[43,74.5,5.22,3],[28,45,4.72,2],[13,66,5.7,4],[14,49,5.9,5],
    [-48,-41,7.3,6],[-90,-29,11.2,6],[-108,14,7.1,6],[-75,25,9.5,5]]){
    let count=0
    for(let j=0;j<28&&count<Math.max(2,spread*.47);j++){
      const a=r(0,tau),d=r(.35,spread)
      const x=u+d*cos(a),z=v+d*sin(a)
      if(x>181||z< -56||x< -122||z>104)continue
      if(add(x,z,h*(count?r(.54,.84):1),!count&&h>10?'Pine':'Grove',false,true))count++
    }
  }
}
