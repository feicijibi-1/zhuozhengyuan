import {bankHeight,lawns} from './relief.js'
import {gardenBounds,partitions,extraPaths,extraPonds,estateBuildings} from './estate.js'
import {onFrontStone} from './estate-forecourt.js'
import * as T from 'three'
import { inPond,onDeck,onTerrace,pathDistance,bounds,decks,stoneSites,sites,central,islets,west,waterY,paths } from './plan.js'
import { texture,rng } from './textures.js'
import { windMaterial } from './tree-assets.js'

const tau=Math.PI*2
const v=(x,y,z)=>new T.Vector3(x,y,z)
const up=v(0,1,0)
const tip=(base,a,d,h)=>v(base.x+d*Math.cos(a),base.y+h,base.z+d*Math.sin(a))

// A clump is a collection of individually creased leaves growing from a
// common crown. The same footprint is used by both distance representations.
export function clump(kind,variant,textured=false,stems=null){
  const r=rng(31977+variant*4923)
  const detail=rng(81171+variant*9323)
  const xyz=[],tri=[],rgb=[],uv=[]
  const joints=[]
  let petiole
  function add(p,col,k=1,u=.009,w=.991,joint=petiole){
    const i=xyz.length/3
    xyz.push(p.x,p.y,p.z)
    rgb.push(col.r*k,col.g*k,col.b*k)
    if(kind==='azalea'||textured)uv.push(u,w)
    if(stems)joints.push(joint.x,joint.y,joint.z)
    return i
  }
  function stem(a,b,radius,tipRadius=radius*.6){
    const right=up.clone().cross(b.clone().sub(a)).normalize().multiplyScalar(radius)
    // A vertical leader has no horizontal cross product. Keep its section.
    if(!right.lengthSq())right.set(radius,0,0)
    const col=new T.Color(kind==='fern'?0x667843:0x58482f)
    // The fern rachis bends almost horizontally near the tip. Keep the
    // second section normal to its local axis, including on that last arc.
    const tangent=b.clone().sub(a).cross(right).normalize().multiplyScalar(radius)
    if(kind==='azalea'&&radius>.008){
      const start=xyz.length/3
      for(const offset of [right,tangent,right.clone().negate(),tangent.clone().negate()]){
        add(a.clone().add(offset),col,.64+.22*offset.y/radius,.009,.991,a)
        add(b.clone().addScaledVector(offset,.6),col,.93+.24*offset.y/radius,.009,.991,b)
      }
      for(let j=0;j<4;j++){
        const i=start+2*j,k=start+2*((j+1)%4)
        tri.push(i,k,k+1,i,k+1,i+1)
      }
      if(radius<.01)tri.push(start+1,start+3,start+5,start+1,start+5,start+7)
      return
    }
    for(const dir of [right,tangent]){
      const i=add(a.clone().sub(dir),col,.52,.009,.991,a)
      add(a.clone().add(dir),col,.52,.009,.991,a)
      add(b.clone().addScaledVector(dir,tipRadius/radius),col,1,.009,.991,b)
      add(b.clone().addScaledVector(dir,-tipRadius/radius),col,1,.009,.991,b)
      tri.push(i,i+1,i+2,i,i+2,i+3)
    }
  }
  function blade(p,a,len,rise,width,curve,color){
    petiole=p
    const fold=width*(.14+r()*.39)
    if(kind==='azalea'){
      // The edges of the atlas follow the folded leaf in space. Twist is
      // strongest at the shoulder and the thin tip may turn back down.
      len*=.68+.38*detail()
      width*=.56+.55*detail()
      const id=Math.floor(detail()*6),turn=(detail()-.5)*.65
      const tilt=width*(detail()*1.67-.835)
      const sag=.005+detail()*.031
      const anchor=(q,t,s,k)=>add(q,color,k,(id%3+.5+s*.365)/3,
        1-(Math.floor(id/3)+.946-.892*t)/2)
      const start=anchor(p,0,0,.54)
      let previous
      for(const t of [.149,.494,.857]){
        const yaw=a+turn*t
        const middle=tip(p,yaw,len*t,rise*t+curve*Math.sin(t*Math.PI)-sag*t*t)
        const part=t>.35&&t<.68?1.181:.925
        const roll=tilt*(1.1-.58*t)+width*.16*Math.sin(8*t+id),span=width*part
        const i=anchor(tip(middle,yaw+Math.PI/2,span,(roll-fold)*part),t,-part,.67+.5*t)
        anchor(middle,t,0,.97+.43*t)
        anchor(tip(middle,yaw-Math.PI/2,span,(-roll-fold)*part),t,part,.69+.37*t)
        if(previous===undefined)tri.push(start,i,i+1,start,i+1,i+2)
        else for(let j=0;j<2;j++)tri.push(i-3+j,i+j,i+1+j,i-3+j,i+1+j,i-2+j)
        previous=i
      }
      const end=anchor(tip(p,a+turn,len,rise-sag),1,0,1.22)
      tri.push(previous,end,previous+1,previous+1,end,previous+2)
      return
    }
    if(textured){
      const fern=kind==='fern'
      const cell=Math.floor(3*detail()),row=fern?0:1
      const arc=detail()*.46-.23,torsion=(detail()-.5)*1.55
      const uplift=fern?.012+.02*detail():.02+.147*detail()
      const droop=fern?.026*detail():Math.min(.81*rise,.11*detail())
      width*=fern?1.046+.51*detail():.64+.46*detail()
      const anchor=(point,t,k,s=0)=>add(point,color,k,(cell+.5+s*.375)/3,1-(row+.941-.875*t)/2)
      let previous
      for(const t of fern?[0,.328,.756]:[0,.296,.699]){
        const yaw=a+arc*t
        const angle=yaw+Math.PI/2
        const h=t*rise-t*t*droop+(curve+uplift)*Math.sin(t*Math.PI)
        const middle=tip(p,yaw,t*len*(fern?1:.67+.33*t),h)
        const span=fern?(t===0?.36:1.17):1.14-.255*t
        const tilt=width*span*(torsion*(.31+.67*t)+.163*Math.cos(t*5+cell))
        const i=anchor(tip(middle,angle,span*width,tilt),t,.64+.68*t,span)
        anchor(tip(middle,angle,-span*width,-tilt),t,.51+.56*t,-span)
        if(previous!==undefined)tri.push(previous,i,i+1,previous,i+1,previous+1)
        previous=i
      }
      const end=anchor(tip(p,a+arc,len,rise-droop),1,1.28)
      tri.push(previous,end,previous+1)
      return
    }
    const q=tip(p,a,len*.47,rise*.65+curve)
    const t=tip(p,a,len,rise)
    const root=add(p,color,.51)
    add(tip(q,a+Math.PI/2,width,fold),color,.84)
    add(q,color,.99)
    add(tip(q,a-Math.PI/2,width,fold*.64),color,.65)
    add(t,color,1.24)
    tri.push(root,root+1,root+2,root+1,root+4,root+2,
      root,root+2,root+3,root+2,root+4,root+3)
  }
  if(kind==='azalea'){
    const palette=[0x628844,0x557d44,0x4b7543,0x6d8843,0x799d52,0x90a454]
    for(let i=0;i<10;i++){
      const angle=i*2.39996+r()*.77,spread=Math.pow(i/10,.6)
      const root=v((r()-.5)*.14,-.06,(r()-.5)*.14)
      const a=tip(root,angle,spread*.38,.29+r()*.13)
      const b=tip(root,angle,spread*(.51+r()*.18),(.83+r()*.27)*(1-.39*spread))
      stem(root,a,.0155)
      stem(a,b,.009)
      for(let j=0;j<4;j++){
        const origin=a.clone().lerp(b,.31+j*.22)
        const yaw=angle+(j%2?1:-1)*(.48+r()*1.51)
        const end=tip(origin,yaw,.097+r()*.092,.092+r()*.118)
        if(stems&&j===3)stems.push({root,a,b,tip:end,yaw:angle})
        stem(origin,end,.0041)
        for(let k=0;k<7;k++){
          const base=origin.clone().lerp(end,.19+.132*k)
          const direction=yaw+(k%2?1:-1)*(.41+r()*.98)
          const tint=new T.Color(palette[Math.floor(r()*palette.length)])
          tint.multiplyScalar((.4+base.y*.53)*(.82+.46*r()))
          blade(base,direction,.087+.074*r(),r()*.09-.024,.024+.018*r(),.022,tint)
        }
      }
    }
  }else if(kind==='fern'){
    for(let j=0;j<8;j++){
      const yaw=j*2.39996+r()*.25
      const p=v(0,-.05,0)
      const m=tip(p,yaw,.24+r()*.07,.59+r()*.18)
      const q=tip(p,yaw,.57+r()*.32,.3+r()*.35)
      const color=new T.Color(r()>.45?0x78943d:0x577736)
      if(textured)color.set([0x82a653,0x77a85e,0x628d49,0x96aa62][Math.floor(4*detail())])
      if(stems)stems.push({root:p,m,q,yaw})
      let previous=p
      for(let k=1;k<=10;k++){
        const t=k*.1
        const point=p.clone().multiplyScalar((1-t)**2).addScaledVector(m,2*t*(1-t)).addScaledVector(q,t*t)
        const radius=.0052-.0031*t
        stem(previous,point,radius+.00031,radius)
        if(k>=3){
          const size=(1.28-t)*(.117+.087*r())
          for(const s of [-1,1]){
            const start=textured&&s===-1?point.clone().lerp(previous,detail()*.37):point
            const roll=textured?.976+.365*detail():1.08
            blade(start,yaw+s*roll,size,.01+.031*r(),size*.17,.008,color)
          }
        }
        previous=point
      }
    }
  }else{
    const count=variant===0?19:13
    for(let i=0;i<count;i++){
      const a=i*2.39996+r()*.93, lean=r()
      const p=tip(v(0,-.082,0),a,r()*.127,.0)
      const col=new T.Color([0x6f892d,0x98a948,0x78963e,0x5b7726][i%4]).multiplyScalar(.76+r()*.55)
      if(textured)col.set([0x809e54,0x98b969,0x84ad52,0x668845][i%4]).multiplyScalar(.86+detail()*.49)
      blade(p,a,.18+.63*lean,.21+r()*.94-.23*lean,.019+.026*r(),.158*lean,col)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(tri)
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  if(uv.length)geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  if(stems)geo.setAttribute('shootJoint',new T.Float32BufferAttribute(joints,3))
  geo.computeVertexNormals()
  return geo
}

// A distant crown follows each individual basal stem in the close mesh.
// The first and last rows are single points. Only the two shoulders open
// across the rib. Their rolled edges keep a visible third dimension.
export function crownPair(kind,variant){
  const stems=[],near=clump(kind,variant,true,stems)
  const fern=kind==='fern',xyz=[],anchor=[],uv=[],rgb=[],tri=[]
  const seed=rng(fern?4772+variant:49861+variant)
  for(const [index,stem] of stems.entries()){
    const {root,yaw}=stem
    const tile=(index+variant)%2
    const i=xyz.length/3
    const tint=.94+.17*seed()
    function add(p,axis,t,s,k){
      xyz.push(p.x,p.y,p.z)
      anchor.push(axis.x,axis.y,axis.z)
      uv.push(fern?.5+s*.491:(tile+.5+s*.491)*.5,
        fern?.006+.988*t:.004+.491*t)
      k*=tint*(fern?.638:.408)
      rgb.push(k*(.79+.26*t),k,k*(1.07-.21*t))
    }
    const turn=(seed()-.5)*(fern?1.25:2.08)
    const slope=(seed()-.5)*(fern?.43:.77)
    const width=fern?.085+.012*seed():.283+.064*seed()
    function shoulder(p,t,w,upper=false){
      const a=yaw+Math.PI/2+turn*(t-.44)
      const lean=slope+.332*Math.sin(index*5.12+4.81*t)
      for(const s of upper?[-1,0,1]:[-1,1]){
        const dist=width*w*s
        const side=tip(p,a,dist,dist*lean)
        const cup=Math.abs(dist)*(upper?1:.24)
        const q=fern?side:tip(side,a+Math.PI/2,cup*(.52+.178*Math.cos(3*t+index)),0)
        q.y-=cup*(fern?.263:.217)
        add(q,p,t,s,(.61+.57*t)*(!upper?1.04:s===0?1.17:s<0?.87:.97))
      }
    }
    add(root,root,0,0,.46)
    let apex
    if(fern){
      const sample=t=>root.clone().multiplyScalar((1-t)**2)
        .addScaledVector(stem.m,2*t*(1-t)).addScaledVector(stem.q,t*t)
      shoulder(sample(.292).addScaledVector(up,.026),.254,1.115)
      shoulder(sample(.695).addScaledVector(up,.043),.692,.947,true)
      apex=stem.q.clone().addScaledVector(up,.036)
    }else{
      const {a,b,tip:twig}=stem
      shoulder(a.clone().lerp(b,.113),.287,.98)
      shoulder(a.clone().lerp(b,.829).addScaledVector(up,.029),.658,1.1,true)
      apex=b.clone().lerp(twig,.74).addScaledVector(up,.066)
    }
    add(apex,apex,1,0,1.27)
    // The narrow base needs one transverse pair. Retain an extra vertex
    // on the upper midrib where the face turns sharply into the light.
    tri.push(i,i+1,i+2, i+1,i+3,i+4, i+1,i+4,i+2, i+2,i+4,i+5,
      i+3,i+6,i+4, i+4,i+6,i+5)
  }
  const far=new T.BufferGeometry()
  far.setIndex(tri)
  for(const [name,data,n] of [['position',xyz,3],['shootJoint',anchor,3],['uv',uv,2],['color',rgb,3]]){
    far.setAttribute(name,new T.Float32BufferAttribute(data,n))
  }
  far.computeVertexNormals()
  return {near,far}
}

// The lower-detail geometry carries a whole branching frond on each curved
// surface. Branches originate at the bottom edge of the texture.
function thicket(){
  // Two dense evergreen shoots on the upper row and two open azalea
  // sprays below. Their stems share a centreline with the geometry, so a
  // second tier can join its supporting branch without a gap.
  const map=texture(768,(ctx,n,r)=>{
    ctx.scale(n/1024,n/1024)
    ctx.lineCap='round'
    function segment(a,b,w,color){
      ctx.strokeStyle=color
      ctx.lineWidth=w
      ctx.beginPath()
      ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y)
      ctx.stroke()
    }
    function leaflet(p,yaw,length,width,kind){
      const age=Math.floor(r()*5),young=p.y<179&&r()<.21
      const cells=kind?['#68904d','#809e53','#527844','#64904e','#79974f']:
        ['#7e9f53','#658848','#5c8043','#8eab58','#70954f']
      ctx.save()
      ctx.translate(p.x,p.y);ctx.rotate(yaw)
      const roll=length*(.087*r()-.043)
      ctx.fillStyle=young?'#9cae5b':cells[age]
      ctx.beginPath()
      ctx.moveTo(0,1)
      ctx.bezierCurveTo(-width,-.229*length,-width*.98,-.732*length,roll,-length)
      ctx.bezierCurveTo(width*.83,-.847*length,width*1.12,-.273*length,0,1)
      ctx.fill()
      ctx.fillStyle=age<3?'#17381e45':'#efffa42e'
      ctx.beginPath()
      ctx.moveTo(0,1)
      ctx.bezierCurveTo(-width,-.229*length,-width*.98,-.732*length,roll,-length)
      ctx.closePath();ctx.fill()
      segment({x:0,y:0},{x:roll*.83,y:-length*.847},.79,'#dee4aa80')
      ctx.restore()
    }
    for(let id=0;id<4;id++){
      const high=id<2
      ctx.save()
      ctx.translate(id%2*512,Math.floor(id/2)*512)
      // Keep a slim strip of the same atlas for the curls at the shoots.
      if(high)ctx.scale(.75,1)
      ctx.beginPath();ctx.rect(2,4,508,508);ctx.clip()
      const count=high?21:8
      const stem=high?'#6b5639':'#684932'
      let p={x:256,y:513}
      for(let i=1;i<=count;i++){
        const t=i/count
        const y=512-(high?457:403)*t
        const q={x:256,y}
        segment(p,q,(high?10:13)*(1-.79*t),stem)
        segment({x:253+2*t,y:p.y},{x:253+2*t,y},1.58,'#b19c5782')
        p=q
        if(i<(high?4:3))continue
        for(const sign of [-1,1]){
          const offset=sign*(high?188*(.69+.4*r())*(1-.84*t*t):(121+61*r())*(1-.45*t*t))
          const rise=high?92*(.57+.62*r())*(1-.78*t*t):(36+59*r())*(1-.71*t*t)
          const base={x:q.x,y:y+(high?15:28)*r()}
          const bend=r()*28
          const trunk=(s)=>({x:base.x+offset*s,y:base.y-rise*s-bend*Math.sin(Math.PI*s)})
          let a=base
          const pairs=high?7:3
          for(let j=1;j<=pairs;j++){
            const f=j/pairs
            const b=trunk(f)
            segment(a,b,(high?4.12:3.4)*(1-.56*f),stem)
            if(j>1||t>.67)for(const s of [-1,1]){
              const angle=sign*(.33+.73*f)+s*(.45+.849*r())+(high?0:(r()-.5)*.82)
              const size=(high?19:49)*(.72+.63*r())
              leaflet(s<0?a:b,angle,size,size*(.212+.159*r()),high)
            }
            if(high&&j===3){
              const branch={x:a.x+offset*.18,y:a.y-(44+33*r())*(1-.68*t*t)}
              segment(a,branch,2.59,stem)
              for(let k=1;k<=4;k++){
                const u=k/4
                const base={x:a.x+(branch.x-a.x)*u,y:a.y+(branch.y-a.y)*u}
                for(const s of [-1,1])leaflet(base,s*(.57+.51*r()),15+9*r(),5.35+3.4*r(),true)
              }
            }
            a=b
          }
          leaflet(a,sign*.58,high?21:50,high?8.4:17,high)
        }
      }
      const color=ctx.createLinearGradient(0,0,0,512)
      color.addColorStop(0,'#a7b7550d')
      color.addColorStop(.5,'#36552313')
      color.addColorStop(1,'#2c321a89')
      ctx.globalCompositeOperation='source-atop'
      ctx.fillStyle=color
      ctx.fillRect(0,0,512,512)
      ctx.restore()
      if(!high)continue
      // Three different pairs of opposite leaves, each attached to its
      // own tapering twig. These unfold on little arcs at the crown.
      for(let j=0;j<3;j++){
        const x=id*512+448,y=153+164*j
        segment({x,y},{x,y:y-96},3.6,'#88743c')
        for(let b=0;b<5;b++){
          const terminal=b===4
          const sign=b%2?1:-1
          const angle=terminal?(j-1)*.18:sign*((b<2?1.091:.782)+.19*Math.cos(9*b+j+id))
          const size=terminal?54:(b<2?51:59)+3*Math.sin(8*b+j)
          ctx.save()
          ctx.translate(x,y-(terminal?92:(b<2?17:58)+sign*4))
          ctx.rotate(angle)
          ctx.scale(size/127,size/127)
          const shade=ctx.createLinearGradient(0,0,0,-128)
          shade.addColorStop(0,'#3a5327')
          shade.addColorStop(.48,['#698548','#81a24f','#5d8a4e'][(j+b+id)%3])
          shade.addColorStop(1,terminal?'#a3bb60':'#84a259')
          ctx.fillStyle=shade
          ctx.beginPath()
          ctx.moveTo(0,2)
          ctx.bezierCurveTo(-32,-27,-34,-92,3*sign,-127)
          ctx.bezierCurveTo(36,-96,32,-31,0,2)
          ctx.closePath()
          ctx.fill()
          ctx.clip()
          for(let k=1;k<6;k++){
            for(const side of [-1,1]){
              segment({x:0,y:-16*k},{x:side*26,y:-16*k-19},1.7,'#d7d79155')
            }
          }
          segment({x:0,y:0},{x:3*sign,y:-112},2.6,'#cdd0849c')
          ctx.restore()
        }
      }
    }
  })
  map.anisotropy=3
  return map
}

// Compound evergreen shrubs trained against the wall.
function sprays(){
  const xyz=[],uv=[],tri=[],rgb=[]
  const r=rng(4603)
  const buds=[],young=rng(5144)
  function branch(root,a,length,rise,width,arch,light,variant=0){
    const count=3,columns=2,stride=columns+1
    const bend=r()*.66-.33
    let split,shoulder
    for(let i=0;i<=count;i++){
      const t=i/count
      const yaw=a+bend*t
      const extension=t+.116*Math.sin(Math.PI*t)
      const p=tip(root,yaw,length*extension,rise*t+arch*4*t*(1-t))
      if(i===1)split=p
      if(i===2)shoulder=p
      if(i===3){
        for(let j=0;j<(root.y<0?4:2);j++){
          const foot=shoulder.clone().lerp(p,.091+.169*j)
          buds.push({foot,angle:yaw+j*2.4+.96*young(),variant,light})
        }
      }
      for(let j=0;j<=columns;j++){
        const u=j/columns,s=(2*u-1)*width*(.63+.42*Math.sin(t*2.42))
        const q=tip(p,yaw+Math.PI/2,s,s*bend*.55-Math.abs(s)*.19*t)
        if(s!==0){
          const cup=Math.abs(s)*(.27+.22*Math.sin(a*2+4*t))
          q.x-=Math.cos(yaw)*cup
          q.z-=Math.sin(yaw)*cup
        }
        xyz.push(q.x,q.y,q.z)
        uv.push((variant+.75*u)*.5,.504+.496*t)
        const k=light*(.46+.65*t)*(1-.14*Math.abs(2*u-1))
        rgb.push(k*(.74+.36*t),k,k*(.96-.24*t))
        const n=xyz.length/3-1
        if(i&&j)tri.push(n-stride-1,n-stride,n,n-stride-1,n,n-1)
      }
    }
    return split
  }
  for(let i=0;i<8;i++){
    const a=i*2.39996+r()*.75
    const p=v(0,-.02,0)
    const k=Math.sqrt(i/8)
    const rise=(.458+.059*r())*(1-.32*k*k)
    const length=.082+.265*k
    const split=branch(p,a,length,rise,.142+.037*r(),.026,.82+r()*.56,i%2)
    branch(split,a+(i%2?-.83:.72),.161+.075*k,rise*(.49+.12*r()),.129,.038,.9+r()*.48,1-i%2)
  }
  // Let the new shoots break the silhouette when viewed from
  // directly above. Their bases follow the bent centreline of each stem.
  for(const {foot,angle,variant,light} of buds){
    const size=.056+.041*young(),rise=size*(.76*young()-.089)
    const width=size*(.389+.084*young()),roll=1.2*young()-.6
    const row=Math.floor(3*young())
    for(let i=0;i<=2;i++){
      const t=i*.5
      const p=tip(foot,angle,size*t,rise*t+size*.168*4*t*(1-t))
      for(const side of [-1,1]){
        const q=tip(p,angle+Math.PI/2,width*side,width*side*roll)
        xyz.push(q.x,q.y,q.z)
        uv.push((variant*512+448+60*side)/1024,1-(153+164*row-152*t)/1024)
        const k=light*(.84+.29*t)
        rgb.push(k,k,k*.89)
      }
      const n=xyz.length/3-4
      if(i)tri.push(n,n+1,n+2,n+1,n+3,n+2)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(tri)
  for(const [name,array,size] of [['position',xyz,3],['color',rgb,3],['uv',uv,2]]){
    geo.setAttribute(name,new T.Float32BufferAttribute(array,size))
  }
  geo.computeVertexNormals()
  return geo
}

// The close-up shoots grow out of the same sixteen curved stems as the
// evergreen atlas. Alternate across its two faces so that the twigs still
// describe a crown when the viewer is looking along a spray's edge.
export function evergreenShoots(){
  const shrub=sprays(),source=shrub.attributes.position
  const r=rng(6027),xyz=[],tri=[],rgb=[],uv=[],root=[]
  const at=i=>v().fromBufferAttribute(source,i)
  const light=shrub.attributes.color
  // At arm's length retain the woody centre, its branch junctions and
  // the little terminal buds. Pull the broad atlas wings in as individual
  // leaves open out on both sides. They regain their full width at 6.4 m.
  const core=source.clone()
  for(let i=0;i<16*12;i+=3){
    const row=(i/3)%4
    for(const j of [i,i+2]){
      const fraction=[.054,.035,.017,.004][row]*(1+.16*Math.sin(j*5.97))
      const p=at(i+1).lerp(at(j),fraction)
      core.setXYZ(j,p.x,p.y,p.z)
    }
  }
  shrub.setAttribute('shootJoint',core)
  const woody=new Float32Array(source.count)
  woody.fill(1,0,16*12)
  shrub.setAttribute('woody',new T.BufferAttribute(woody,1))
  const rim=Array.from({length:48},(_,i)=>{
    const axis=v(Math.cos(i*tau/48),0,Math.sin(i*tau/48))
    let reach=0
    for(let j=0;j<source.count;j++)reach=Math.max(reach,axis.dot(at(j)))
    return {axis,reach:reach*.98}
  })
  shrub.computeBoundingBox()
  const top=shrub.boundingBox.max.y-.002
  let joint
  function point(p,tint,k,u=.009,w=.991){
    const i=xyz.length/3
    xyz.push(p.x,p.y,p.z)
    root.push(joint.x,joint.y,joint.z)
    uv.push(u,w)
    rgb.push(tint.r*k,tint.g*k,tint.b*k)
    return i
  }
  // Shorten a whole shoot about its junction, never individual leaves:
  // a cropped tip must not disconnect a petiole from its parent. Keep
  // the old crown's support in every direction, including under scaling.
  function train(from){
    let scale=1
    for(let i=from;i<xyz.length;i+=3){
      if(xyz[i+1]>top)scale=Math.min(scale,(top-joint.y)/(xyz[i+1]-joint.y))
      for(const {axis,reach} of rim){
        const d=axis.x*xyz[i]+axis.z*xyz[i+2]
        if(d>reach){
          const a=axis.dot(joint)
          scale=Math.min(scale,(reach-a)/(d-a))
        }
      }
    }
    if(scale<1)for(let i=from;i<xyz.length;i++)xyz[i]=root[i]+scale*(xyz[i]-root[i])
  }
  const wood=new T.Color(0x796140)
  const greens=[0x679441,0x8ba64b,0x82994c,0x789946,0x5e8744,0x7d9d55].map(c=>new T.Color(c))
  function leaf(p,yaw,len,rise,value){
    const cell=Math.floor(6*r()),tint=greens[Math.floor(r()*greens.length)]
    const half=len*(.172+.102*r()),twist=r()*1.55-.775
    const chord=r()*.59-.295,cup=len*(.066+.162*r())
    const anchor=(q,t,x,k)=>point(q,tint,value*k,(cell%3+.5+.365*x)/3,
      1-(Math.floor(cell/3)+.946-.892*t)/2)
    const base=anchor(p,0,0,.62)
    for(const t of [.276,.693]){
      const a=yaw+chord*t
      const m=tip(p,a,len*t,rise*t+cup*Math.sin(Math.PI*t))
      const roll=twist*(.19+t),fold=.34+.16*t
      const i=anchor(tip(m,a+Math.PI/2,half*1.09,half*(roll-fold)),t,-1.09,.79+.25*t)
      anchor(m,t,0,.98+.26*t)
      anchor(tip(m,a-Math.PI/2,half*1.09,half*(-roll-fold)),t,1.09,.7+.23*t)
      if(t<.5)tri.push(base,i,i+1,base,i+1,i+2)
      else for(let j=0;j<2;j++)tri.push(i-3+j,i+j,i+1+j,i-3+j,i+1+j,i-2+j)
    }
    const end=anchor(tip(p,yaw+chord,len,rise),1,0,1.17)
    tri.push(end-3,end,end-2,end-2,end,end-1)
  }
  // Each primary stem in sprays() has four rows of three vertices.
  // Interpolate the actual centre line instead of approximating a new stem.
  for(let n=0;n<16;n++){
    for(let j=0;j<6;j++){
      const first=xyz.length
      const f=1.02+.307*j+.11*r(),i=12*n+3*Math.floor(f)
      const side=at(i+2).sub(at(i))
      joint=at(i+1).lerp(at(i+4),f%1)
      const face=Math.atan2(side.z,side.x)+(j%2?1:-1)*Math.PI/2
      const yaw=face+r()*.96-.48
      const length=.063+.061*r(),rise=(.17+.58*r())*length
      const value=light.getY(i+4)*(.81+.34*r())
      const curve=(r()-.5)*.48
      const stem=t=>tip(joint,yaw+curve*t,length*t,rise*t+.013*Math.sin(Math.PI*t))
      const p=stem(.49),q=stem(1)
      for(const axis of [v(Math.sin(yaw),0,-Math.cos(yaw)),up]){
        let last
        for(const [center,rad] of [[joint,.00182],[p,.00121],[q,.00062]]){
          const a=point(center.clone().addScaledVector(axis,rad),wood,value)
          point(center.clone().addScaledVector(axis,-rad),wood,value*.76)
          if(last!==undefined)tri.push(last,last+1,a,a,last+1,a+1)
          last=a
        }
      }
      for(let k=0;k<5;k++){
        const t=[.266,.372,.643,.766,1][k]
        const base=t<.49?joint.clone().lerp(p,t/.49):p.clone().lerp(q,(t-.49)/.51)
        const a=yaw+curve*t+(k===4?0:(k%2?1:-1)*(.67+.67*r()))
        const size=(.029+.028*r())*(1.07-.23*t)
        leaf(base,a,size,size*(.81*r()-.38),value*(.81+.29*t))
      }
      train(first)
    }
  }
  const tips=new T.BufferGeometry()
  tips.setIndex(tri)
  for(const [name,data,size] of [['position',xyz,3],['color',rgb,3],['uv',uv,2],['shootJoint',root,3]]){
    tips.setAttribute(name,new T.Float32BufferAttribute(data,size))
  }
  tips.computeVertexNormals()
  return {shrub,tips}
}

// Fade the relief into the original stems without dithering or transparency.
// Both the direct view and its reflection use the same horizontal distance.
function shootFinish(mat,opening){
  const wind=mat.onBeforeCompile
  mat.customProgramCacheKey=()=> 'evergreen-shoot-'+opening
  mat.onBeforeCompile=(shader,renderer)=>{
    wind(shader,renderer)
    shader.vertexShader='attribute vec3 shootJoint;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float shrubDistance=length(cameraPosition.xz-instanceMatrix[3].xz);
        float leafDetail=1.-smoothstep(3.2,6.4,shrubDistance);
        transformed=mix(shootJoint,transformed,${opening?'leafDetail':'1.-leafDetail'});
      `)
      .replace('vec4(position,1.)','vec4(transformed,1.)')
      .replaceAll('max(.0,position.y)','max(.0,transformed.y)')
    if(!opening){
      // Stop sampling the whole spray across the width of a twig. The
      // separate bud vertices keep using the original terminal texture.
      shader.vertexShader='attribute float woody; varying float vBark;\n'+shader.vertexShader
        .replace('transformed=mix(shootJoint','vBark=woody*smoothstep(.18,.94,leafDetail); transformed=mix(shootJoint')
      shader.fragmentShader='varying float vBark;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        vec4 sampledDiffuseColor=texture2D(map,vMapUv);
        float centre=1.-abs(fract(2.*vMapUv.x)/.375-1.);
        vec4 wood=vec4(vec3(.138,.089,.037)*(.61+.42*centre),1.-smoothstep(.949,.97,vMapUv.y));
        diffuseColor*=mix(sampledDiffuseColor,wood,vBark);
      `)
    }
  }
  return mat
}

// Transfer coverage between detailed leaves and the folded branch texture.
// Close leaves contract about their own petioles. The other mesh expands
// sideways from the corresponding axes. No screen-space dither or blending.
function bedFinish(mat,band,far){
  const wind=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-bed-'+far
  mat.onBeforeCompile=(shader,renderer)=>{
    wind(shader,renderer)
    shader.uniforms.bedRange=band
    shader.vertexShader='attribute vec3 shootJoint;\nuniform vec2 bedRange;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float bedDist=length(cameraPosition.xz-instanceMatrix[3].xz);
        float bedPhase=smoothstep(bedRange.x,bedRange.y,bedDist);
        transformed=mix(shootJoint,transformed,${far?'bedPhase':'sqrt(1.-bedPhase)'});
      `)
      .replace('vec4(position,1.)','vec4(transformed,1.)')
      .replaceAll('max(.0,position.y)','max(.0,transformed.y)')
  }
  return mat
}

// The upper row holds paired fern pinnae and the lower row the ribbed
// blades of dwarf lilyturf. A white UV swatch is reserved for the rachis.
function pinnaMap(){
  const map=texture(384,(ctx,size,r)=>{
    const n=512
    ctx.scale(size/n,size/n)
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,16,16)
    ctx.lineCap='round'
    for(let j=0;j<6;j++){
      const fern=j<3,sign=(j%2)*2-1
      ctx.save()
      ctx.translate((j%3+.5)*n/3,(Math.floor(j/3)+.941)*n/2)
      const shape=new Path2D()
      const y=t=>-224*t
      const f=t=>fern?Math.pow(Math.sin(Math.PI*t),.536+.085*(j%3))*(1.14-.28*t):
          Math.pow(1-t,.46)*(1+.19*Math.sin(Math.PI*t))
      const x=(s,t)=>64*s*f(t)*(1+.063*s*Math.cos(2*t+j))
      shape.moveTo(0,0)
      for(const s of [1,-1])for(let i=0;i<=84;i++){
        const t=s===1?i/84:1-i/84
        const lobe=fern?(i%6===1?.73:i%6===2?.88:.992):.994
        shape.lineTo(x(s,t)*lobe*(.967+.052*r()),y(t))
      }
      shape.closePath()
      ctx.save()
      ctx.clip(shape)
      const slab=ctx.createLinearGradient(-64,0,64,0)
      for(const [i,c] of [[0,'#aeb785'],[.28,'#eeeeae'],[.45,'#d0ddbe'],[.48,'#b2c995'],[.513,'#fdfdc7'],[.555,'#e5eca0'],[1,'#bed4bb']])slab.addColorStop(i,c)
      ctx.fillStyle=slab
      ctx.fillRect(-84,-224,168,225)
      function line(color,width){
        ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()
      }
      for(const s of [-1,1]){
        for(let k=0;k<14;k++){
          const u=.021+k*.067
          ctx.beginPath()
          if(fern){
            const t=u+.031*s
            ctx.moveTo(0,y(t))
            ctx.bezierCurveTo(x(.21*s,t),y(t+.031),x(.76*s,t),y(t+.034),x(.93*s,t),y(t+.112))
          }else{
            ctx.moveTo(x(u*s,0),0)
            for(let k=1;k<=24;k++)ctx.lineTo(x(u*s,k/24),y(k/24))
          }
          line(k%2?'#89993e58':'#ffffd85c',fern?1.8:2.27)
          line('#ffffeb72',.87)
        }
      }
      const yellow=ctx.createLinearGradient(0,-90,0,-224)
      yellow.addColorStop(0,'#b59e2900')
      yellow.addColorStop(j===5?.8:.929,'#d8ba4021')
      yellow.addColorStop(1,j===5?'#a77531e7':'#e0cc7774')
      ctx.fillStyle=yellow
      ctx.fillRect(-84,-224,168,224)
      for(let i=0;i<61;i++){
        const t=r()
        ctx.fillStyle=i%3===0?'#e7c86e4b':'#52703438'
        ctx.beginPath()
        ctx.ellipse(x((r()*2-1)*sign,t),y(t),1+2*r(),.38+1.8*r(),r()*.59,0,tau)
        ctx.fill()
      }
      ctx.restore()
      ctx.strokeStyle='#faffcf93'
      ctx.lineWidth=1.7
      ctx.stroke(shape)
      ctx.restore()
    }
  })
  map.anisotropy=3
  return map
}

function fernMap(){
  // Eight pairs, at the same branch fractions as the modelled pinnae.
  // Narrow slits between leaves remain visible through the first mip levels.
  return texture(256,(ctx,n,r)=>{
    const x=n/2
    ctx.fillStyle='#7b9154'
    ctx.beginPath()
    ctx.moveTo(x-2.2,n);ctx.lineTo(x-1,18);ctx.lineTo(x+1,18)
    ctx.lineTo(x+2.2,n);ctx.closePath();ctx.fill()
    const palette=['#779e52','#709750','#7d9a49','#7a9c52','#90ab5c']
    function pinna(x,y,w,h,slim){
      const d=slim*(.093*Math.abs(w)+3.1)
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.bezierCurveTo(x+w*.23,y-h*.36-d,x+w*.66,y-h*.82-d,x+w,y-h)
      ctx.bezierCurveTo(x+w*.6,y-h*.33+d,x+w*.39,y-h*.16+d,x,y)
      ctx.fillStyle=palette[Math.floor(r()*palette.length)]
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.bezierCurveTo(x+w*.33,y-h*.16,x+w*.61,y-h*.47,x+w*.92,y-h*.922)
      ctx.strokeStyle='#d7e7918e';ctx.lineWidth=1.18;ctx.stroke()
    }
    for(let i=0;i<8;i++){
      const f=i/7
      for(const s of [-1,1]){
        const y=196-171*f+s*3.7
        const w=(.79+.2*r())*(119-84*f)
        pinna(x,y,s*w,18+13*r()-8*f,1.02+r()*.26)
      }
    }
  })
}

// One instance contains a loose patch, not one blade. The crowns and the
// curled margins of the fallen leaves meet the soil at local y=0.
function herbPatch(variant){
  const r=rng(784331+variant*371)
  const positions=[],rgb=[],index=[]
  const tone=palette=>new T.Color(palette[Math.floor(r()*palette.length)])
  function point(p,c,k){
    positions.push(p.x,p.y,p.z);rgb.push(c.r*k,c.g*k,c.b*k)
    return positions.length/3-1
  }
  function center(){
    const a=tau*r(),reach=Math.sqrt(r())
    return v(.226*reach*Math.cos(a),-.0034,.137*reach*Math.sin(a))
  }
  if(variant===0){
    for(let j=0;j<12;j++){
      const p=center(),yaw=tau*r(),vigor=.52+.66*r()
      const col=tone([0x81a344,0x729143,0x648338,0x879846,0x648b43,0x708742])
      for(let k=0;k<4;k++){
        const a=yaw+k*2.399+.62*r(),lean=.021+r()*.062
        const h=(.029+.072*r())*vigor,w=.0026+r()*.0036
        const base=tip(p,a,.009*r(),0)
        const knee=tip(base,a+.19*r(),.41*lean,h*.77)
        const end=tip(base,a,lean,h)
        const i=point(tip(base,a+1.57,w,0),col,.54)
        point(tip(base,a-1.57,.88*w,0),col,.74)
        const light=1.42+r()*.32
        if(h<.048){
          point(end,col,light)
          index.push(i,i+1,i+2)
        }else{
          point(tip(knee,a+1.57,.67*w,-.0021),col,1.19)
          point(end,col,light)
          index.push(i,i+1,i+2,i+1,i+3,i+2)
        }
      }
    }
  }else if(variant===1){
    for(let j=0;j<6;j++){
      const base=center(),a=tau*r()
      const p=tip(base,a,.019+r()*.043,.043+.042*r())
      const c=tone([0x588535,0x557937,0x689747,0x698b32,0x7b9d4f])
      const i=point(tip(base,a+1.57,.0016,0),c,.27)
      point(tip(base,a-1.57,.0016,0),c,.43)
      point(tip(p,a+1.57,.0011,0),c,.62)
      point(tip(p,a-1.57,.0011,0),c,.72)
      index.push(i,i+1,i+2,i+1,i+3,i+2)
      for(let k=0;k<3;k++){
        const angle=a+k*2.094+.18*r()
        const len=.024+.022*r(),w=len*(.45+.13*r()),tilt=.013*r()-.006
        const start=point(p,c,.44)
        const q=(t,d,y,light)=>point(tip(tip(p,angle,len*t,.009*t+tilt*d),angle+1.57,d*w,y),c,light)
        q(.55,-1,0,.94);q(.96,-.49,.001,1.13);q(.79,0,-.003,.91)
        q(1,.58,.002,1.23);q(.61,1,.001,.87)
        index.push(start,start+1,start+3,start+1,start+2,start+3,
          start,start+3,start+5,start+3,start+4,start+5)
      }
    }
  }else{
    // Fold each leaf across one grounded edge. Unequal tips keep even the
    // smallest curled leaves in contact with the ground when seen edge-on.
    for(let j=0;j<5;j++){
      const p=center(),a=tau*r(),len=.027+.046*r(),w=len*(.19+r()*.26)
      const c=tone([0x845d39,0x88763e,0x926d41,0x808945,0xa97f45,0xa29059])
      const twist=.007*r()
      const q=(t,d,h,k)=>point(tip(tip(p,a,t*len,h+.0034),a+1.57,d*w,0),c,k)
      const i=q(-1,0,.0006,.61)
      q(-.48,-.87,.001,.64);q(-.48,0,.0036,1.02);q(-.48,.93,.002,.8)
      q(.23,-1,-.00065,.58);q(.23,0,.0049,1.18);q(.23,.84,twist,.89)
      q(1,0,.005+twist,.96)
      index.push(i,i+1,i+2,i,i+2,i+3,i+1,i+4,i+2,i+2,i+4,i+5,
        i+2,i+5,i+3,i+3,i+5,i+6,i+4,i+7,i+5,i+5,i+7,i+6)
    }
  }
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  mesh.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  mesh.setIndex(index)
  mesh.computeVertexNormals()
  return mesh
}

// Resolve all the roots of one instanced patch individually. Tilting the
// whole patch leaves the outermost blades floating above the crest. The
// extra single-channel sampler is vertex-only, with no mipmaps or filters.
export function vergeHeights(){
  const scale=lawns[0].grid
  const x=Math.min(...lawns.map(b=>b.left))-1,z=Math.min(...lawns.map(b=>b.top))-1
  const w=(Math.max(...lawns.map(b=>b.right))+1-x)*scale+1
  const h=(Math.max(...lawns.map(b=>b.bottom))+1-z)*scale+1
  const y=new Float32Array(w*h)
  for(const b of lawns){
    if(scale!==b.grid)throw Error('Unknown slope spacing')
    const start=((b.top-z)*w+b.left-x)*scale
    for(let j=0;j<b.rows;j++)y.set(b.y.subarray(j*b.cols,(j+1)*b.cols),start+j*w)
  }
  const tex=new T.DataTexture(y,w,h,T.RedFormat,T.FloatType)
  tex.needsUpdate=true
  return {tex,base:new T.Vector3(x,z,scale)}
}

function herbMaterial(){
  const {tex,base}=vergeHeights()
  const m=windMaterial(new T.MeshLambertMaterial({
    name:'herbs',vertexColors:true,side:T.DoubleSide
  }),'grass')
  const prior=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>key+'-low-crowns'
  m.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    shader.uniforms.vergeHeight={value:tex}
    shader.uniforms.vergeBase={value:base}
    shader.vertexShader='uniform highp sampler2D vergeHeight; uniform vec3 vergeBase;\n'+
      shader.vertexShader.replace('#include <project_vertex>',`
      float patchRange=distance(instanceMatrix[3].xz,cameraPosition.xz);
      transformed.y=mix(transformed.y,-.005,smoothstep(4.7,6.98,patchRange));
      vec2 rootCell=(plant.xz-vergeBase.xy)*vergeBase.z;
      ivec2 corner=ivec2(floor(rootCell));
      if(all(greaterThanEqual(corner,ivec2(0)))&&all(lessThan(corner,textureSize(vergeHeight,0)-ivec2(1)))){
        vec2 uvRoot=fract(rootCell);
        float a=texelFetch(vergeHeight,corner+ivec2(1,0),0).r;
        float b=texelFetch(vergeHeight,corner+ivec2(0,1),0).r;
        float f=1.-uvRoot.x-uvRoot.y;
        float c=texelFetch(vergeHeight,corner+ivec2(f<0.?1:0),0).r;
        float ground=abs(f)*c+dot(f>=0.?uvRoot:vec2(1.)-uvRoot.yx,vec2(a,b));
        transformed.y+=(ground-instanceMatrix[3].y)/instanceMatrix[1].y;
      }
      #include <project_vertex>
    `)
  }
  return m
}

function seedVerge(field,read,contact,hillClear,shoreLimit){
  const r=rng(263408),item=new T.Object3D()
  const [left,top,right,bottom]=bounds
  // The path edges are mitred rather than round. Keep each patch behind
  // the outer corner of a turn as well as the two straight courses.
  const corners=[]
  for(const run of [[...paths[1].slice(0,3),...paths[0].slice(1)],...paths.slice(2),...extraPaths.slice(2)]){
    for(let i=1;i<run.length-1;i++){
      const [x,z]=run[i]
      const to=([a,b])=>new T.Vector2(a-x,b-z).normalize()
      const a=to(run[i-1]),b=to(run[i+1])
      const bisector=a.add(b)
      if(bisector.lengthSq()<.01)continue
      const radius=1.5/Math.sqrt(1-.25*bisector.lengthSq())
      bisector.normalize().multiplyScalar(-radius)
      corners.push([x+bisector.x,z+bisector.y,Math.sqrt(radius*radius-2.25)])
    }
  }
  function land(x,z,reach){
    if(onFrontStone(x,z,reach)||!hillClear(x,z,reach)||Math.abs(x+39)<.29+reach||onDeck(x,z,reach))return false
    if(inPond(x,z)||shoreLimit(x,z)<.34+reach)return false
    for(const [a,b,r] of corners)if((x-a)**2+(z-b)**2<(r+reach)**2)return false
    return stoneSites.every(([a,b])=>(x-a)**2+(z-b)**2>(1.16+reach)**2)
  }
  function sow(x,z,scale,variant,a=r()*tau,depth=.87+.17*r(),along=false){
    const reach=.33*scale
    const edge=read(x,z,1)
    // The contact map already excludes runs farther than 2.27 m away.
    // The widest crown reaches less than 2 m including the paved course.
    if(!land(x,z,reach)||edge>0&&pathDistance(x,z)<1.529+(along?.287*scale*depth:reach))return
    if(along){
      const dx=.275*scale*Math.cos(a),dz=-.275*scale*Math.sin(a)
      if(pathDistance(x+dx,z+dz)<1.54||pathDistance(x-dx,z-dz)<1.54)return
    }
    const shade=read(x,z,0)
    const h=scale*(.66+.69*r())
    item.position.set(x,bankHeight(x,z),z)
    item.rotation.set(0,a,0)
    item.scale.set(scale,h,scale*depth)
    item.updateMatrix()
    const color=new T.Color(.72+.32*r()-.13*shade,.77+.28*r(),.65+.26*r()+.16*shade)
    color.multiplyScalar((.87+.59*r())*(1-.17*shade-.071*edge))
    if(variant>0)color.multiplyScalar(variant===1?.816:.754)
    if(Math.min(x-gardenBounds[0],gardenBounds[2]-x,z-gardenBounds[1],gardenBounds[3]-z)<.263+reach)return
    if(partitions.some(([a,b,c,d])=>x>a-.22-reach&&x<c+.22+reach&&z>b-.22-reach&&z<d+.22+reach))return
    if(onTerrace(x,z,reach))return
    field.push({matrix:item.matrix.clone(),color,x,z,h:.13*h,kind:'herb',variant})
    contact(x,z,(variant===2?.248:.219)*scale,0,0,variant===2?84:89)
  }
  for(let x=left+.48;x<right-.54;x+=.347)for(let z=top+.48;z<bottom-.54;z+=.347){
    const u=x+.326*r(),v=z+.326*r()
    const shade=read(u,v,0),edge=read(u,v,1)
    const band=.46+.235*Math.sin(2.1*u-.54*v)+.19*Math.sin(.69*v+.57*u)+.121*Math.cos(3.3*v+1.34*u)
    const chance=.15+band*.71+shade*.31+edge*.28
    if(r()<chance){
      const size=.6+.47*r()+.31*band
      const type=r()<.119+.211*shade+.18*edge?1:0
      sow(u,v,size,type)
      if(band>.65&&r()<.33)sow(u+r()*.28-.14,v+r()*.27-.135,size*.82,type)
    }
    if(r()<.022+.15*shade+.063*edge)sow(u+r()*.24-.12,v+r()*.24-.12,.57+.66*r(),2)
  }
  const [a0,b0,a1,b1]=gardenBounds
  // Extend the close layer only where its vertical blades catch the light.
  // Interior lawns remain closely cut; damp margins have more clusters.
  for(let x=a0+.5;x<a1-.5;x+=.73)for(let z=b0+.5;z<b1-.5;z+=.73){
    if(x>=left&&x<=right&&z>=top&&z<=bottom)continue
    const u=x+(r()-.5)*.68,v=z+(r()-.5)*.68
    const patch=read(u,v,0)+read(u,v,1)
    if(r()>.22+patch*.83)continue
    const size=.64+r()*.52
    sow(u,v,size,r()>.75?1:0)
    if(patch>.45)sow(u+.15,v+.24,size*.83,2)
  }
  for(const line of [...paths,...extraPaths.slice(2)])for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1],[a,b]=line[i]
    const length=Math.hypot(a-x,b-z),dx=(a-x)/length,dz=(b-z)/length
    const orientation=Math.atan2(-dz,dx)
    for(const side of [-1,1])for(let t=.33+r()*.17;t<length-.27;t+=.19+.28*r()){
      const band=.55+.37*Math.sin(t*1.36+x*.97+z*.32)+.1*Math.cos(t*6.2-x*.41)
      if(r()>band+.21)continue
      const size=.59+r()*.48,depth=.48+r()*.53
      const offset=(1.53+.292*size*depth+r()*.051)*side
      const yaw=orientation+(r()>.5?Math.PI:0)+r()*.18-.09
      sow(x+t*dx-dz*offset,z+t*dz+dx*offset,size,r()<.19?1:0,yaw,depth,true)
    }
  }
}

// One local field stores canopy influence, damp margins, exposed soil and
// root contact. It is read by the grass itself, never by a second surface
// over the paths or the water. One texel is 12.5 cm in the garden.
function forestFloor(scene,trees,field,shadows,hillClear){
  const lawn=scene.children.find(m=>m.material?.name==='meadow')?.material
  if(!lawn)return
  const sx=2560,sz=1408,pixels=new Uint8Array(sx*sz*4)
  const banks=new Uint8Array(sx*sz).fill(255)
  const {min,max,floor,ceil}=Math
  const X=x=>(x+130)*8,Z=z=>(z+64)*8
  const soften=t=>t*t*(3-2*t)
  function pool(x,z,r,shade,mud,contact){
    const u=X(x),v=Z(z),w=max(1.28,r*8)
    const ex=min(sx-1,ceil(u+w)),ez=min(sz-1,ceil(v+w))
    for(let j=max(0,floor(v-w));j<=ez;j++){
      const k=(j+.5-v)**2
      for(let i=max(0,floor(u-w));i<=ex;i++){
        const t=1-((i+.5-u)**2+k)/(w*w)
        if(t<=0)continue
        const b=4*(i+j*sx),a=t*t
        pixels[b]=max(pixels[b],shade*soften(t))
        pixels[b+2]=max(pixels[b+2],mud*a)
        pixels[b+3]=max(pixels[b+3],contact*a)
      }
    }
  }
  function edge([x,z],[u,v],radius,reach,amount,bank=false){
    x=X(x);z=Z(z);u=X(u);v=Z(v)
    const span=8*(radius+reach)
    const dx=u-x,dz=v-z,d2=dx*dx+dz*dz
    const ex=min(sx-1,ceil(max(x,u)+span)),ez=min(sz-1,ceil(max(z,v)+span))
    for(let j=max(0,floor(min(z,v)-span));j<=ez;j++)
      for(let i=max(0,floor(min(x,u)-span));i<=ex;i++){
        const a=i+.5-x,b=j+.5-z
        const f=max(0,min(1,(a*dx+b*dz)/d2))
        const r=max(0,Math.sqrt((a-f*dx)**2+(b-f*dz)**2)/8-radius)
        if(r>=reach)continue
        const k=4*(i+j*sx)
        if(bank)banks[k>>2]=min(banks[k>>2],floor((r+radius)*255))
        pixels[k+1]=max(pixels[k+1],amount*soften(1-r/reach))
        if(r<.18)pixels[k+3]=max(pixels[k+3],200*soften(1-r/.18))
      }
  }
  // A sheltered north-east patch persists beyond the root ball. Break up
  // each profile with adjacent smaller, irregular regions of exposed soil.
  for(const [x,z,h] of trees){
    pool(x+.109*h,z-.081*h,1.32+.238*h,207,0,0)
    pool(x,z,.56+.127*h,181,245,71)
    for(let j=0;j<5;j++){
      const a=j*2.398+x+z,r=h*(.053+.08*(.5+.5*Math.sin(x+j*6.32-z)))
      pool(x+r*Math.cos(a),z+r*Math.sin(a),.37+r*.35,101,178,62)
    }
  }
  for(const [x,z,d] of shadows)pool(x,z,.49*d,99,92,234)
  for(const {x,z,h,kind} of field){
    if(kind==='tuft')pool(x,z,.146+h*.23,0,36,133)
    else pool(x,z,.21+h*.89,155,176,72)
  }
  // A damp narrow margin at plinths. Carry the same 12.5 cm field around
  // the corners rather than layering transparent polygons over the grass.
  const courts=estateBuildings.map(({x,z,w,d,yaw})=>Math.abs(Math.sin(yaw))>.5?[x,z,d,w]:[x,z,w,d])
  for(const [x,z,w,d] of [...decks.slice(0,-1),...courts]){
    const corners=[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]]
    for(let i=0;i<4;i++)edge(corners.at(i-1),corners[i],0,.68,234)
  }
  for(const [x,z,a,b] of partitions)edge([x,z],[a,b],.22,1.38,232)
  edge([-39,-42],[-39,-7.64],.25,1.45,228)
  edge([-39,-4.36],[-39,42],.25,1.45,228)
  for(const line of [...paths,...extraPaths])for(let i=1;i<line.length;i++)edge(line[i-1],line[i],1.49,.78,178)
  for(const line of [central,west,...islets,...extraPonds])for(let i=0;i<line.length;i++)edge(line.at(i-1),line[i],.19,1.24,244,true)
  const pixel=(x,z)=>floor(X(x))+sx*floor(Z(z))
  seedVerge(field,(x,z,i)=>pixels[4*pixel(x,z)+i]/255,pool,hillClear,(x,z)=>banks[pixel(x,z)]/255)
  // The planting list omits bamboo. Register the lower end of the first
  // internode of each cane on the soil, without moving any of the plants.
  for(const cane of scene.children){
    if(!cane.isInstancedMesh||!cane.name.startsWith('林木 · cane'))continue
    const m=cane.instanceMatrix.array
    for(let i=0;i<cane.count*16;i+=16){
      if(m[i+13]-.5*m[i+5]>0)continue
      const x=m[i+12]-.5*m[i+4],z=m[i+14]-.5*m[i+6]
      pool(x,z,.59,111,92,0)
      pool(x,z,.228,0,168,198)
    }
  }
  const mask=new T.DataTexture(pixels,sx,sz,T.RGBAFormat)
  mask.name='林下 · 土壤与苔痕'
  mask.magFilter=T.LinearFilter
  mask.minFilter=T.LinearMipmapLinearFilter
  mask.generateMipmaps=mask.needsUpdate=true
  const old=lawn.onBeforeCompile,key=lawn.customProgramCacheKey()
  lawn.customProgramCacheKey=()=>key+'-ground-patches'
  lawn.onBeforeCompile=function(shader,renderer){
    old.call(this,shader,renderer)
    shader.uniforms.groundPatches={value:mask}
    const varying='varying vec2 vMeadowXZ;\n'
    shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vMeadowXZ=transformed.xz;')
    shader.fragmentShader=varying+'uniform sampler2D groundPatches;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        #ifdef USE_MAP
        {
          vec4 exposure=texture2D(groundPatches,(vMeadowXZ+vec2(130.,64.))/vec2(320.,176.));
          vec3 micro=texture2D(map,mat2(1.86,.73,-.73,1.86)*vMapUv).rgb;
          vec3 drift=texture2D(map,mat2(.41,-.16,.16,.41)*vMapUv+vec2(.086,.17)).rgb;
          vec3 original=sampledDiffuseColor.rgb;
          float scatter=clamp(.46+2.38*(original.g-.237)+1.52*(micro.g-.237),0.,1.);
          float moisture=exposure.r*.47+exposure.g*.68+.09+1.6*(drift.g-.255);
          float velvet=smoothstep(.19,.82,moisture+.24*(scatter-.54));
          float dry=smoothstep(.16,.79,exposure.b+.94*(.23-drift.g)+.5*(.45-scatter));
          vec3 moss=vec3(.076,.178,.043)*(.46+1.16*scatter)+vec3(.13,.076,.012)*drift.g;
          vec3 grit=vec3(.138,.088,.046)*(.4+.98*scatter+.76*micro.r);
          diffuseColor.rgb=mix(diffuseColor.rgb,moss,.86*velvet);
          diffuseColor.rgb=mix(diffuseColor.rgb,grit,.94*dry);
          diffuseColor.rgb*=vec3(.95,1.,1.045)*(.875+.39*drift.g);
          diffuseColor.rgb*=1.-.56*exposure.a-.13*exposure.r;
        }
        #endif
      `)
  }
}

// Six self-contained leaf surfaces. The central ridge, lateral veins and
// a few weathered lobes occupy the same UVs in the albedo and normal maps.
function shrubFinish(){
  // Paint in system memory. The same set of strokes supplies the normals,
  // avoiding a synchronous GPU readback while the garden is loading.
  const sheet=document.createElement('canvas')
  const n=768
  sheet.width=sheet.height=n
  const ctx=sheet.getContext('2d',{willReadFrequently:true})
  {
    const rand=rng(537124)
    ctx.fillStyle='#fffef9'
    ctx.fillRect(0,0,17,17)
    ctx.lineCap='round'
    for(let j=0;j<6;j++){
      ctx.save()
      ctx.translate((j%3+.5)*256,(Math.floor(j/3)+.946)*384)
      const x=s=>s*93.44,y=t=>-342.528*t
      const lean=.22*rand()-.11,tip=.17-.33*rand(),lobe=rand()*.29+.49
      const width=(t,sign)=>Math.sin(t*Math.PI)**lobe*(.946+.096*(t-.5)+
        sign*(lean+.036*Math.cos(t*11+j)+tip*t))
      const contour=new Path2D()
      contour.moveTo(0,0)
      for(const sign of [1,-1])for(let i=1;i<=68;i++){
        const t=sign>0?i/68:1-i/68
        const tooth=(i%2?1.006:.993)*(.976+rand()*.049)
        contour.lineTo(x(width(t,sign)*sign*tooth),y(t))
      }
      contour.closePath()
      ctx.save()
      ctx.clip(contour)
      const glow=ctx.createLinearGradient(-88,-21,83,-297)
      glow.addColorStop(0,'#a7b894')
      glow.addColorStop(.35,'#d7e2cb')
      glow.addColorStop(.75,'#eaf1dc')
      glow.addColorStop(1,j===4?'#fce3a6':'#eee9c6')
      ctx.fillStyle=glow
      ctx.fillRect(-112,-348,224,351)
      const panel=ctx.createLinearGradient(-85,0,85,0)
      for(const [t,p] of [[0,'#423c255f'],[.12,'#e6dfbc13'],[.44,'#fffbe623'],
        [.49,'#7183474a'],[.53,'#fffbd358'],[.82,'#b5be7002'],[1,'#37461553']])panel.addColorStop(t,p)
      ctx.fillStyle=panel
      ctx.fillRect(-112,-348,224,351)
      function stroke(w,color){
        ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke()
      }
      for(const sign of [-1,1]){
        const count=5+Math.floor(5*rand())
        for(let k=0;k<count;k++){
          const a=.035+(.85*k+.087*rand()-.044)/count+.017*(sign+1)
          const b=a+(.166+.143*rand())*(1-.68*a)
          const u=width(b,sign)*sign
          ctx.beginPath()
          ctx.moveTo(0,y(a))
          ctx.bezierCurveTo(x(u*.22),y(a+.026),x(u*.84),y(a*.46+b*.54),x(u),y(b+.016))
          stroke(4.7,'#66692c18')
          stroke(2.3,'#7f984242')
          stroke(1.07,'#f0f5b9ac')
          for(let q=0;q<6;q++){
            const f=.21+q*.116,off=(q%2?1:-1)
            const c=a+(b-a)*(.5*f+.5*f*f)
            ctx.beginPath()
            ctx.moveTo(x(u*f),y(c))
            ctx.quadraticCurveTo(x(u*(f+.157)),y(c+.063*off),x(u*(f+.233)),y(c+.076*off))
            stroke(1.31,'#87994d55')
            stroke(.61,'#f6ffcfa1')
          }
        }
      }
      ctx.beginPath()
      ctx.moveTo(0,2)
      ctx.lineTo(0,y(.967))
      stroke(7,'#45632526')
      stroke(3.3,'#5a773945')
      ctx.beginPath()
      ctx.moveTo(-1.52,1)
      ctx.lineTo(0,y(.986))
      ctx.lineTo(1.52,1)
      ctx.fillStyle='#fafbd3'
      ctx.fill()
      for(let k=0;k<108;k++){
        const t=rand(),s=rand()<.5?1:-1
        const a=s*width(t,s)*rand()
        const u=x(a),v=y(t),r=6+17*rand()
        const g=ctx.createRadialGradient(u,v,0,u,v,r)
        g.addColorStop(0,k%7===0?'#cbc56749':k%3===0?'#54712836':'#fffdd44d')
        g.addColorStop(1,'#63866700')
        ctx.fillStyle=g
        ctx.fillRect(u-r,v-r,2*r,2*r)
      }
      for(let k=0;k<135;k++){
        const t=rand(),s=rand()<.5?1:-1
        const a=s*width(t,s)*(1-rand()**3)
        const r=.42+rand()**5*3.25
        ctx.fillStyle=k%5===0?'#eec3565f':k%6===0?'#7c603660':'#5b853341'
        ctx.beginPath()
        ctx.ellipse(x(a),y(t),r*.67,r,rand()*.58,0,tau)
        ctx.fill()
      }
      ctx.restore()
      ctx.lineWidth=2.3;ctx.strokeStyle='#bbc765b1';ctx.stroke(contour)
      if(j===1||j===4){
        ctx.globalCompositeOperation='destination-out'
        for(let k=0;k<2;k++){
          const t=(j===1?.6:.28)+.031*k,s=j===4?1:-1
          ctx.beginPath()
          ctx.arc(x(width(t,s)*s),y(t),3+4*rand(),0,tau)
          ctx.fill()
        }
      }
      ctx.restore()
    }
  }
  const map=new T.CanvasTexture(sheet)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const image=ctx.getImageData(0,0,n,n)
  const relief=texture(n,destination=>{
    const out=image.data,values=out.slice()
    for(let i=0;i<values.length;i+=4){
      let a=0,b=0
      if(values[i+3]>220&&values[i-1]>220&&values[i+7]>220&&
         values[i+3-4*n]>220&&values[i+3+4*n]>220){
        a=(values[i-3]-values[i+5])*1.02
        b=(values[i+1+4*n]-values[i+1-4*n])*1.02
      }
      const d=127/Math.sqrt(127*127+a*a+b*b)
      out[i]=128+a*d;out[i+1]=128+b*d;out[i+2]=128+127*d;out[i+3]=255
    }
    destination.putImageData(image,0,0)
  })
  relief.colorSpace=T.NoColorSpace
  relief.anisotropy=2
  return windMaterial(new T.MeshStandardMaterial({
    name:'azalea',map,normalMap:relief,normalScale:new T.Vector2(.69,.69),
    side:T.DoubleSide,vertexColors:true,alphaTest:.41,roughness:.56
  }),'grass')
}

// A few paired leaves follow the masonry behind the beds. The lowest
// stem clears the projecting coping before bending back onto the plaster.
function wallClimber(){
  const xyz=[],tri=[],rgb=[],uv=[],r=rng(9053)
  const wood=new T.Color(0x60472f)
  const leaves=[0x4d793a,0x5f863a,0x628238,0x407347,0x799644].map(c=>new T.Color(c))
  function add(q,color,k=1,u=.009,w=.991){
    const i=xyz.length/3
    xyz.push(q.x,q.y,q.z-.25)
    rgb.push(color.r*k,color.g*k,color.b*k)
    uv.push(u,w)
    return i
  }
  function blade(base,angle,scale){
    const id=Math.floor(6*r()),col=leaves[Math.floor(leaves.length*r())]
    const anchor=(p,t,s,k)=>add(p,col,k,(id%3+.5+s*.365)/3,1-(Math.floor(id/3)+.946-.892*t)/2)
    const along=v(Math.sin(angle),Math.cos(angle),.138+.38*r()).multiplyScalar(scale)
    const across=v(Math.cos(angle),-Math.sin(angle),.422*r()-.211).multiplyScalar(scale*(.236+.112*r()))
    const start=anchor(base,0,0,.63),bend=.42*r()-.21
    for(const t of [.14,.484,.86]){
      const p=base.clone().addScaledVector(along,t)
      const arch=4*t*(1-t)
      p.z+=.142*scale*arch
      p.y+=.057*scale*arch
      p.addScaledVector(across,bend*arch)
      const spread=t>.3&&t<.7?1.144:.935
      const i=anchor(p.clone().addScaledVector(across,-spread),t,-spread,.71+.34*t)
      anchor(p.clone().addScaledVector(across,spread),t,spread,.86+.41*t)
      if(t<.2)tri.push(start,i,i+1)
      else tri.push(i-2,i,i+1,i-2,i+1,i-1)
    }
    const end=anchor(base.clone().add(along),1,0,1.18)
    tri.push(end-2,end,end-1)
  }
  function vine(root,dx,dy,n,depth){
    const phase=r()*tau,bend=.054+.112*r()
    let p=root
    for(let j=1;j<=n;j++){
      const t=j/n,curve=Math.sin(Math.PI*t)*Math.sin(8.22*t+phase)
      const y=root.y+dy*t-.117*dx*curve
      const gap=.253-.062*T.MathUtils.smoothstep(y,.704,.829)+.013*(1+Math.sin(15*y+phase))
      const q=v(root.x+dx*t+bend*curve,y,gap)
      const a=Math.atan2(q.x-p.x,q.y-p.y)
      const half=(depth?.0024:.0064)*(1-.69*t)
      for(const offset of [v(Math.cos(a)*half,-Math.sin(a)*half,0),v(0,0,half)]){
        const i=add(p.clone().sub(offset),wood,.72)
        add(p.clone().add(offset),wood)
        add(q.clone().sub(offset),wood,.85)
        add(q.clone().add(offset),wood,1.21)
        tri.push(i,i+1,i+2,i+2,i+1,i+3)
      }
      // Short aerial roots pin the shoot against the brick and plaster.
      if(j%3===1&&(y>.84||y<.27)){
        const end=v(q.x+.013*Math.sin(11*y),y-.021,y<.27?.216:.179)
        const i=add(q,wood,.81)
        add(end,wood,.42)
        add(v(q.x+.0036,y-.005,q.z),wood,.86)
        add(v(end.x+.003,end.y-.003,end.z),wood,.56)
        tri.push(i,i+1,i+3,i,i+3,i+2)
      }
      if(j>1||depth){
        const span=(.065+.047*r())*(.98-.27*t**6)
        for(const sign of [-1,1])blade(q,a+sign*(.62+1.53*r()),span*(.76+.32*r()))
      }
      if(!depth&&j%4===2&&j<n-4){
        const delta=(j%8===2?1:-1)*(.24+.56*r())*(1-.42*t)
        vine(q,delta,.212+.418*r(),8+Math.floor(6*r()),1)
      }
      p=q
    }
  }
  vine(v(0,-.029,.269),.341,2.24,32,0)
  const geo=new T.BufferGeometry()
  geo.setIndex(tri)
  for(const [name,array,size] of [['position',xyz,3],['color',rgb,3],['uv',uv,2]]){
    geo.setAttribute(name,new T.Float32BufferAttribute(array,size))
  }
  geo.computeVertexNormals()
  return geo
}

export function groundcover(scene,auditVerge){
  const r=rng(5266),item=new T.Object3D()
  const [l,t,b,d]=gardenBounds
  const field=[],shadows=[]
  const trees=scene.userData.planting||[]
  function hillClear(x,z,gap){
    return x<-.5-gap||x>16.5+gap||z< -12.7-gap||z> -6.55+gap
  }
  function clear(x,z,gap){
    return x>l+.4&&z>t+.3&&x<b-.3&&z<d-.4&&!inPond(x,z)&&!onDeck(x,z,gap)&&!onFrontStone(x,z,gap)&&
      !(x> -4.8&&x<10.5&&z>49&&z<69&&gap>.13)&&
      hillClear(x,z,gap)&&!partitions.some(([a,b,c,d])=>x>a-.22-gap&&x<c+.22+gap&&z>b-.22-gap&&z<d+.22+gap)&&
      Math.abs(x+39)>.5+gap&&pathDistance(x,z)>1.41+gap&&
      stoneSites.every(([a,b])=>Math.hypot(x-a,z-b)>1.25+gap)&&
      sites.every(s=>Math.hypot(x-s.view[0],z-s.view[1])>1.3+gap)
  }
  function plant(x,z,h,kind){
    const small=kind==='tuft'
    if(!small) {
      for(const {view} of sites){
        const distance=Math.hypot(x-view[0],z-view[1])
        h=Math.min(h,.41+.49*Math.max(0,distance-2.3))
      }
    }
    if(!clear(x,z,small?.083:h*.55))return
    const w=h*(.82+r()*.56)
    item.position.set(x,bankHeight(x,z),z)
    item.rotation.set(0,r()*tau,0)
    item.scale.set(w,h,w*(.67+.48*r()))
    item.updateMatrix()
    const color=new T.Color([0xa3c0a5,0xffefa8,0xe5eecc,0xc6d9b7,0xbadbaf,0xf0dda8][Math.floor(r()*6)])
    color.multiplyScalar(.68+r()*.56)
    const variant=Math.floor(r()*2)
    if(!hillClear(x,z,1.1*Math.max(item.scale.x,item.scale.z)))return
    if(small&&pathDistance(x,z)<1.541)return
    field.push({matrix:item.matrix.clone(),color,kind,variant,x,z,h})
    if(!small && clear(x,z,w*.81))shadows.push([x,z,w*1.52])
  }
  function cluster(x,z,h,radius,count){
    for(let j=0;j<count;j++){
      const a=r()*tau,k=Math.sqrt(r()),spread=k*radius
      const cx=x+Math.cos(a)*spread,cz=z+Math.sin(a)*spread
      const size=h*(.65+r()*.58)*(1-.36*k)
      plant(cx,cz,size,r()>.26?'azalea':'fern')
      for(let n=0;n<3;n++)plant(cx+r()*1.3-.65,cz+r()*1.3-.65,.18+r()*.26,'tuft')
    }
  }
  for(const [x,z,h] of trees){
    if(clear(x,z,h*.097))shadows.push([x,z,h*.19])
    if(r()<.78)cluster(x,z,.62+.61*r(),1.42+.8*r(),5)
  }
  for(let i=0;i<185;i++)cluster(l+r()*(b-l),t+r()*(d-t),r()*.87+.48,r()*2.31+.55,4+Math.floor(6*r()))
  for(const loop of [...islets,central,west]){
    loop.forEach(([x,z],i)=>{
      const [a,b]=loop[(i+1)%loop.length]
      for(let t=0;t<1;t+=.28){
        const u=x+(a-x)*t,v=z+(b-z)*t
        if(r()<.59)cluster(u,v,.78+r()*.72,2.13,7)
      }
    })
  }
  for(let j=0;j<2700;j++){
    const x=l+r()*(b-l),z=t+r()*(d-t)
    const density=.52+.21*Math.sin(x*2.15+z*.67)+.27*Math.sin(z*.97-x*.81)
    const k=1+Math.floor(r()*6*density)
    for(let i=0;i<k;i++)plant(x+r()*.73,z+r()*.68,.102+r()*.193,'tuft')
  }
  // Low grass runs in groups along the foot of the walls and in the dappled
  // soil around tree roots. Keep the same open corridors as the larger shrubs.
  for(const [x,z,h] of trees){
    const a=r()*tau
    for(let i=0;i<34;i++){
      const angle=a+r()*2.71
      const span=h*(.055+.193*r())
      plant(x+Math.cos(angle)*span,z+Math.sin(angle)*span,.075+r()*.145,'tuft')
    }
  }
  for(let j=0;j<45;j++){
    const z=t+r()*(d-t)
    const x=[l+1,-40,-38,b-1][j%4]
    cluster(x,z,.41+.56*r(),1.61,5)
  }

  // The white garden wall shows through the lower gaps. Leave the moon gate,
  // the axial view between the hill pavilions and the bridge approaches open.
  const beds=rng(49732)
  const belts=[
    [-31.2,-38.4,4.15],[-27.8,-38.7,3.36],[-18.2,-38.1,3.72],[-11,-39,2.97],
    [-4.8,-38.7,4.62],[-1.7,-38.3,3.01],[4.7,-38.9,4.51],
    [8.8,-37.1,2.5],[16.4,-38.7,3.26],[20.2,-37.8,4.84],
    [24.2,-36.8,4.25],[28.3,-38.8,3.85],[34.7,-38.7,2.92],
    [42.6,-21.3,3.36],[43.2,-4.2,3.83],[42.6,.8,4.68],[42.2,6.7,3.62],
    [41.2,11.6,3.22],[42.1,19.8,3.65],[40.6,22.7,4.97],[42.5,28.8,3.35],
    [-68.1,-12.7,3.3],[-67.1,22.5,3.5],[-61.6,37.4,3.83],[-48.9,38.2,4.01],
  ]
  for(const [a,bz,peak] of belts){
    const alongX=bz< -32||bz>32
    for(let i=0;i<7;i++){
      const off=i===0?0:(beds()-.5)*6.4
      const side=beds()*1.61-.76
      const x=a+(alongX?off:side),z=bz+(alongX?side:off)
      const h=peak*(i===0?1:.53+beds()*.48)*(1-.092*Math.abs(off))
      const w=Math.min(3.56,h*(.73+beds()*.64))
      const radius=.63*w+.19
      if(!clear(x,z,radius)||Math.min(x-l,b-x,z-t,d-z)<radius+.21)continue
      const tint=new T.Color([0xbce6b1,0x8db89c,0x91c58f,0xd9db8c,0xa7c786][i%5])
      tint.multiplyScalar(.94+beds()*.31)
      item.position.set(x,bankHeight(x,z),z)
      item.rotation.set(0,beds()*tau,0)
      // Preserve each root and its planting bed. A broad, clipped crown
      // stays below eye level even where the visitor can walk off the path.
      // h still describes the original bed for soil shading and culling.
      const trained=.631+.758*T.MathUtils.smoothstep(h,.96,4.36)+.086*Math.sin(1.82*x+.67*z)
      item.scale.set(w,2*trained,w*(.71+.27*beds()))
      item.updateMatrix()
      field.push({matrix:item.matrix.clone(),color:tint,kind:'evergreen',variant:0,x,z,h})
      shadows.push([x,z,w*1.2])
      for(let j=0;j<3;j++)plant(x+beds()*2-1,z+beds()*2-1,.56+beds()*.72,'fern')
    }
  }

  // The shaded side of each trunk supports a staggered bed of fern crowns.
  // Their young tips are pale, with longer, darker fronds facing the pond.
  for(const [x,z,h] of trees){
    if(h<4.5)continue
    const yaw=beds()*tau
    for(let i=0;i<12;i++){
      const a=yaw+beds()*2.65,k=.072*h+beds()*1.48
      const u=x+Math.cos(a)*k,v=z+Math.sin(a)*k
      const size=.49+.65*beds()
      if(clear(u,v,size*1.16))plant(u,v,size,'fern')
    }
  }
  // Use the dry side of the actual shoreline for irregular runs of low
  // azaleas. Beds fade to grasses at their ends and never cross a bridge.
  for(const loop of [central,west,...islets,...extraPonds]){
    loop.forEach(([x,z],i)=>{
      const [X,Z]=loop[(i+1)%loop.length],len=Math.hypot(X-x,Z-z)
      const nx=(Z-z)/len,nz=(x-X)/len
      const sign=inPond((x+X)/2+.19*nx,(z+Z)/2+.19*nz)?-1:1
      for(let j=.16;j<len;j+=.46+.56*beds()){
        const t=j/len,u=x+(X-x)*t,v=z+(Z-z)*t
        const vigor=.46+.27*Math.sin(.77*u+.33*v)+.26*Math.sin(.64*v-.16*u)
        if(vigor<.23)continue
        for(let n=0;n<3;n++){
          const offset=sign*(.36+n*.46+beds()*.47)
          const a=u+nx*offset,bz=v+nz*offset
          const size=(.24+.93*vigor)*(.6+beds()*.55)
          if(!clear(a,bz,size*1.15))continue
          plant(a,bz,size,n===2&&vigor>.47?'azalea':'fern')
        }
      }
    })
  }
  // Woodland fringes, groups of shrubs around the scholar rock, and low
  // drifts at the ends of the walk. Keep the meadow itself as open space.
  const belt=rng(155881)
  for(const [x,z,dx,dz,h] of [
    [75,54,12,-1,.94],[81,57,7,4,.92],[82,62,5,3,.74],
    [59,49,11,1,1.22],[50,-15,3,27,1.29],[54,35,9,5,.98],
    [108,23,6,9,1.17],[119,36,11,2,1.1],[145,40,8,-4,.71],
    [153,7,9,16,1.32],[133,12,11,-1,.81],[123,-34,14,5,1.09],
    [128,-14,9,-8,1.04],[153,-3,13,-4,1.09],[141,-45,32,-5,1.2],
    [173,13,3,24,1.25],[94,76,10,4,.94],[114,96,16,4,.87],
    [41,47,1,15,.96],[26,61,5,6,.64],[30,66,6,1,.67],[12,60,3,7,.81],
    [13,46,8,-1,.68],[-26,54,8,3,1.1],[-36,66,1,12,1.2],
    [-80,25,18,-3,.97],[-110,18,5,-27,1.01],[-89,-34,7,3,.86],
    [-67,-40,24,-1,1.2],[-95,34,8,1,.75],[-47,52,12,3,1.05]
  ]){
    const n=Math.ceil(Math.hypot(dx,dz)*.81)
    for(let i=0;i<n;i++){
      const k=i/n
      const u=x+k*dx+(belt()-.5)*2.65,v=z+k*dz+(belt()-.5)*2.85
      cluster(u,v,h*(.6+.56*belt()),1.2+belt(),4)
    }
  }
  // Filter after planting so that moving a wall never re-seeds distant beds.
  const herbsStart=field.length
  const crowns=field.filter(p=>!onTerrace(p.x,p.z,.22+p.h*.88))
  forestFloor(scene,trees,field,shadows.filter(([x,z,d])=>!onTerrace(x,z,d*.45)),hillClear)
  if(auditVerge)auditVerge(field.slice(herbsStart))

  // Keep the original planting point. A clump beside a mature trunk
  // develops a shorter crown, so stems cannot pass through the trunk
  // and reappear as disconnected leaves on its opposite side.
  const reduction=new T.Vector3()
  for(const p of crowns){
    if(p.kind!=='azalea'&&p.kind!=='fern')continue
    const m=p.matrix.elements
    const reach=(p.kind==='fern'?.865:.717)*Math.sqrt(Math.max(
      m[0]*m[0]+m[2]*m[2],m[8]*m[8]+m[10]*m[10]))
    let room=reach
    for(const [x,z,h] of trees){
      if(h<4.5)continue
      const trunk=.12+.034*h
      const dx=p.x-x,dz=p.z-z,d2=dx*dx+dz*dz
      if(d2<(trunk+room)**2)room=Math.sqrt(d2)-trunk
    }
    if(room<reach){
      const fraction=Math.max(.018,room/reach)
      const height=fraction*(1+.48*(1-fraction))
      p.matrix.scale(reduction.set(fraction,height,fraction))
    }
  }

  // Retain blank stretches of limewash between isolated climbing shoots.
  // The roots and foliage stay within the existing edge of the wall walk.
  const walls=[
    [[-18.21,.88,.19],[-17.87,1.05,-.1],[4.27,.82,.24],[4.41,1.01,.074],[4.76,.86,-.21],
      [21.7,1.04,-.16],[26.8,.97,.15],[27.08,.84,-.27],[34.42,.83,-.23]],
    [[-21.4,.81,.21],[6.88,.98,-.17],[7.16,.873,.29],[23.81,1.034,.24]],
    [[-49.43,.94,.17],[-49.73,.82,-.18]],[[22.1,.92,-.16]]
  ]
  const rootX=[0,b-.25,0,l+.25],rootZ=[t+.25,0,d-.25,0]
  for(const [i,list] of walls.entries())for(const [u,scale,lean] of list){
    const x=i%2?rootX[i]:u,z=i%2?u:rootZ[i]
    item.position.set(x,bankHeight(x,z),z)
    item.rotation.set(0,-i*Math.PI*.5,lean)
    item.scale.set(.957+.214*Math.cos(u*32),scale,1)
    item.updateMatrix()
    const color=new T.Color(0xd3e2c4).multiplyScalar(1.02+.18*Math.sin(8*u))
    crowns.push({matrix:item.matrix.clone(),color,kind:'runner',variant:0,x,z,h:scale*2.42})
  }

  // The lowest plants are fully below the turf before a patch exits its
  // 8 m neighbourhood. Their three meshes share one shader and one cull.
  const cells=new Map()
  const chunk=(x,z)=>Math.floor(x/8)*256+Math.floor(z/8)
  const capacity=[0,0,0]
  for(let i=herbsStart;i<field.length;i++){
    const p=field[i],key=chunk(p.x,p.z)
    if(onTerrace(p.x,p.z,.32))continue
    if(!cells.has(key))cells.set(key,{items:[],counts:[0,0,0]})
    const cell=cells.get(key)
    cell.items.push(p)
    capacity[p.variant]=Math.max(capacity[p.variant],9*++cell.counts[p.variant])
  }

  const groups=new Map()
  const pinna=pinnaMap(),map=thicket()
  const sprayMat=(map,alphaTest=.33)=>windMaterial(new T.MeshLambertMaterial({
    map,alphaTest,vertexColors:true,side:T.DoubleSide
  }),'grass')
  function group(name,g,m,shadow,limit){
    const capacity=limit??crowns.filter(p=>name===p.kind+p.variant).length
    const mesh=new T.InstancedMesh(g,m,capacity)
    mesh.name='林下 · '+name
    mesh.visible=false
    mesh.receiveShadow=true
    mesh.castShadow=shadow
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    groups.set(name,{mesh,count:0})
    return capacity
  }
  const band={azalea:{value:new T.Vector2()},fern:{value:new T.Vector2()}}
  const azaleaMat=shrubFinish(),tuft=sprayMat(pinna)
  for(const kind of ['azalea','fern']){
    const fern=kind==='fern'
    const close=bedFinish(fern?sprayMat(pinna):azaleaMat,band[kind],false)
    const remote=bedFinish(fern?sprayMat(fernMap()):sprayMat(map,.36),band[kind],true)
    for(let variant=0;variant<2;variant++){
      const {near,far}=crownPair(kind,variant)
      // Shadows are cached across walks. Cast one complete crown at every
      // root, even when the direct view uses both layers during a morph.
      const n=group(kind+variant,near,close,false)
      group((fern?'frond':'far')+variant,far,remote,true,n)
    }
  }
  for(let i=0;i<2;i++)group('tuft'+i,clump('tuft',i,true),tuft,false)
  const {shrub,tips}=evergreenShoots()
  group('evergreen0',shrub,shootFinish(sprayMat(map),false),true)
  const twigMat=sprayMat(azaleaMat.map)
  twigMat.alphaTest=.39
  group('shoot',tips,shootFinish(twigMat,true),false,crowns.filter(p=>p.kind==='evergreen').length)
  // A clone shares both maps without the free-standing shrub's wind
  // deformation. The climbing stems are anchored to the masonry.
  const runnerMat=azaleaMat.clone()
  runnerMat.name='wall climber'
  group('runner0',wallClimber(),runnerMat,true)
  const herbs=herbMaterial()
  for(let j=0;j<3;j++)group('herb'+j,herbPatch(j),herbs,false,capacity[j])
  const previous=scene.onBeforeRender
  const cameraRotation=new T.Quaternion(),frustum=new T.Frustum()
  const matrix=new T.Matrix4(),sphere=new T.Sphere()
  let lastX=Infinity,lastY=Infinity,lastZ=Infinity
  let refresh=false,aspect=0,projection=0
  function submit(entry,p){
    entry.mesh.setMatrixAt(entry.count,p.matrix)
    entry.mesh.setColorAt(entry.count++,p.color)
  }
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    previous.call(this,renderer,root,camera,...rest)
    const {x,y,z}=camera.position
    if(y<0||!camera.isPerspectiveCamera)return
    const all=renderer.shadowMap.needsUpdate
    const vertical=camera.projectionMatrix.elements[5]
    if(!all&&!refresh&&camera.aspect===aspect&&vertical===projection&&Math.hypot(x-lastX,z-lastZ)<.55&&
        Math.abs(lastY-y)<.14&&camera.quaternion.angleTo(cameraRotation)<.104)return
    lastX=x;lastY=y;lastZ=z
    aspect=camera.aspect
    projection=vertical
    refresh=all
    // Keep the actual projection in the cache key, including inspection
    // zoom. The short history pad covers a step between camera updates.
    const scale=1+Math.min(.824,.372*Math.log2(Math.max(1,camera.zoom)))
    band.azalea.value.set(7.75*scale,10.04*scale)
    band.fern.value.set(4.97*scale,6.85*scale)
    cameraRotation.copy(camera.quaternion)
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const entry of groups.values())entry.count=0
    for(const plant of crowns){
      const d2=(plant.x-x)**2+(plant.z-z)**2
      // A sun pass spans the whole orthographic light camera. An off-axis
      // clump must still shade the path after the walker turns around.
      if(plant.kind==='tuft'&&d2>295)continue
      if(!all){
        if(d2>8100||plant.kind==='fern'&&d2>2704)continue
        sphere.center.set(plant.x,plant.matrix.elements[13]+plant.h*.5,plant.z)
        sphere.radius=1.23+plant.h*1.45+Math.sqrt(d2)*.119
        if(!frustum.intersectsSphere(sphere)){
          sphere.center.y=2*waterY-sphere.center.y
          if(!frustum.intersectsSphere(sphere))continue
        }
      }
      const transition=band[plant.kind]
      if(transition){
        const {x:begin,y:end}=transition.value
        if(d2<(end+.56)**2)submit(groups.get(plant.kind+plant.variant),plant)
        if(all||d2>(begin-.56)**2)submit(groups.get((plant.kind==='fern'?'frond':'far')+plant.variant),plant)
      }else{
        if(plant.kind==='evergreen'&&d2<49)submit(groups.get('shoot'),plant)
        submit(groups.get(plant.kind+plant.variant),plant)
      }
    }
    const origin=chunk(x,z)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const block=cells.get(origin+256*i+j)
      if(!block)continue
      for(const p of block.items){
        const d2=(p.x-x)**2+(p.z-z)**2
        // By 6.98 m the patch is buried. Allow another 55 cm of camera
        // movement before a refresh and the whole width of a patch at the sides.
        if(d2>57)continue
        sphere.center.set(p.x,p.matrix.elements[13]+.045,p.z)
        sphere.radius=1.033+Math.sqrt(d2)*.12
        if(!frustum.intersectsSphere(sphere))continue
        const entry=groups.get('herb'+p.variant)
        entry.mesh.setMatrixAt(entry.count,p.matrix)
        entry.mesh.setColorAt(entry.count++,p.color)
      }
    }
    for(const {mesh,count} of groups.values()){
      mesh.visible=count>0
      mesh.count=count
      if(!count)continue
      for(const attribute of [mesh.instanceMatrix,mesh.instanceColor]){
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0,count*attribute.itemSize)
      }
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
      mesh.boundingSphere=null
    }
  }
}
