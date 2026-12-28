import * as T from 'three'
import { surface } from './surfaces.js'
import { rng } from './textures.js'
import { floorAt,pathDistance } from './plan.js'

const {sin,cos,PI,abs,min,max,sign}=Math
const tau=2*PI
const vec=(...p)=>new T.Vector3(...p)
const raised=vec(0,1,0)
const polar=(a,r,y=0)=>vec(cos(a)*r,y,sin(a)*r)
const offset=(p,a,r,y)=>p.clone().add(polar(a,r,y))

// Rings describe turned pots, cut stone, fluted rock, root flares and
// tapering live wood. Shared indices preserve a curved glaze highlight.
function batch(name,mat){
  const position=[],uv=[],color=[],index=[]
  const tint=new T.Color()
  function vertex(p,paint,k=1){
    const n=position.length/3
    position.push(p.x,p.y,p.z)
    uv.push(p.x+.49*p.z,p.y+.57*p.z)
    tint.set(paint).multiplyScalar(k)
    color.push(tint.r,tint.g,tint.b)
    return n
  }
  function strip(previous,n){
    for(let i=0;i<n;i++){
      const a=previous+i,b=previous+(i+1)%n
      index.push(a,a+n,b,b,a+n,b+n)
    }
  }
  function sweep(points,radii,paint,n=6){
    let u=vec(1,0,0),row
    for(let i=0;i<points.length;i++){
      const t=points[min(points.length-1,i+1)].clone().sub(points[max(i-1,0)]).normalize()
      if(abs(u.dot(t))>.984)u=abs(t.z)<.94?vec(0,0,1):vec(0,1,0)
      u.addScaledVector(t,-u.dot(t)).normalize()
      const v=u.clone().cross(t)
      const base=position.length/3
      for(let j=0;j<n;j++){
        const a=tau*j/n,r=radii[i]*(1+.077*sin(3*a+i*.69))
        const p=points[i].clone().addScaledVector(u,r*cos(a)).addScaledVector(v,r*sin(a))
        vertex(p,paint,.805+.213*sin(4.53*j+.59*i)+.196*i/points.length)
      }
      if(i)strip(row,n)
      row=base
    }
  }
  function body(centre,heading,a,b,power,profile,paint,n=16,flutes=0){
    const x=polar(heading,a),z=polar(heading+PI*.5,b)
    const shape=t=>sign(t)*abs(t)**power
    let row
    for(const [i,[y,r,light=1,shift=0]] of profile.entries()){
      const base=position.length/3
      for(let j=0;j<n;j++){
        const q=tau*j/n,fold=flutes*(.22*sin(q*4+i*.39)+.16*cos(q*7+i*.61))
        const p=centre.clone()
        p.y+=y
        p.addScaledVector(x,r*(1+fold)*shape(cos(q))+shift)
        p.addScaledVector(z,r*(1+fold)*shape(sin(q)))
        vertex(p,paint,light*(.979+.053*cos(3*q)+fold*.74))
      }
      if(i)strip(row,n)
      row=base
    }
    const [y,,,shift=0]=profile.at(-1)
    const p=centre.clone().addScaledVector(x,shift)
    p.y+=y
    const k=vertex(p,paint)
    for(let i=0;i<n;i++)index.push(k,row+(i+1)%n,row+i)
  }
  function needle(a,b,c,paint,shade){
    const i=vertex(a,paint,shade*.59)
    vertex(b,paint,shade*.804)
    vertex(c,paint,shade*1.343)
    index.push(i,i+1,i+2)
  }
  function finish(group){
    if(!position.length)return
    const g=new T.BufferGeometry()
    g.setIndex(index)
    for(const [key,list,size] of [['position',position,3],['color',color,3],['uv',uv,2]])
      g.setAttribute(key,new T.Float32BufferAttribute(list,size))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const o=new T.Mesh(g,mat)
    o.name=name
    o.castShadow=o.receiveShadow=true
    group.add(o)
  }
  let first=0
  function reach(x,z){
    let r2=0
    for(let i=first;i<position.length;i+=3){
      r2=max(r2,(position[i]-x)**2+(position[i+2]-z)**2)
    }
    first=position.length
    return Math.sqrt(r2)
  }
  return {body,sweep,needle,finish,reach}
}

const glaze=[0x576e66,0x725144,0x47545e,0x8c7457,0x536b70,0x604437,0x847d65]
const tips=[0x57773f,0x668449,0x365c42,0x567546,0x4a673e,0x53784c]

export function penjing(scene,world){
  const random=rng(872315)
  const g=new T.Group()
  g.name='盆景园 · 咫尺山林'
  const ceramic=new T.MeshStandardMaterial({name:'窑变釉',vertexColors:true,roughness:.339,side:T.DoubleSide})
  // Subtle kiln-glaze mottling, weathered rim patina, and damp pot-foot shading.
  ceramic.customProgramCacheKey=()=>'garden:penjing-glaze-v1'
  ceramic.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vPotWorld;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvPotWorld=(modelMatrix*vec4(transformed,1.)).xyz;'
    )
    shader.fragmentShader='varying vec3 vPotWorld;\n'+shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      {
        float kiln=sin(vPotWorld.x*19.+.7*cos(vPotWorld.z*23.+vPotWorld.y*14.))*.5+.5;
        float fleck=sin(vPotWorld.x*53.+vPotWorld.y*67.-vPotWorld.z*49.)*.5+.5;
        float rimPatina=smoothstep(.92,1.18,vPotWorld.y);
        float footAO=smoothstep(.68,.84,vPotWorld.y);
        diffuseColor.rgb*=mix(vec3(.80,.82,.79),vec3(1.),footAO);
        diffuseColor.rgb*=vec3(.92+.16*kiln,.93+.14*kiln,.95+.12*kiln);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.08,1.03,.92),fleck*.18+rimPatina*.12);
        roughnessFactor=clamp(.28+.24*kiln+.10*fleck-.06*rimPatina,.22,.64);
      }
      `
    )
  }
  const grey=surface('granite',0xffffff,T.DoubleSide)
  grey.name='盆景园 · 座石'
  const plain=new T.MeshStandardMaterial({name:'老干与植土',vertexColors:true,roughness:.956,side:T.DoubleSide})
  const green=new T.MeshLambertMaterial({name:'松针与青苔',vertexColors:true,side:T.DoubleSide})
  const stone=batch('石台 · 皱石',grey),pot=batch('浅釉盆 · 圈足',ceramic)
  const wood=batch('根爪与曲干',plain),leaf=batch('斜枝 · 松针',green)
  function table(p,heading,s,h,n){
    const square=n%3!==0
    const tone=n%2?0xb0ad9f:0x969a92
    const top=s*.548,w=s*.373
    function slab(a,b,rows,paint=tone){
      stone.body(p,heading,a,b,square?.209:.957,rows,paint,square?12:16)
    }
    slab(.336*s,.273*s,[[0,1,.64],[.08,1],[.105,.91],[.118,.85,.75]],tone)
    if(n%4===2){
      for(const side of [-1,1]){
        const at=offset(p,heading,.183*s*side,0)
        stone.body(at,heading,.083*s,.207*s,.22,[[.112,1,.6],[.141,1],[.17,.86],[h-.156,.86],[h-.12,1,.67]],tone,12)
      }
    }else{
      slab(.226*s,.174*s,[[.11,1.23,.7],[.152,1.23],[.187,.899],[.223,.831,.83],
        [h-.245,.796],[h-.214,.847],[h-.178,1.074],[h-.125,1.247,.84]],tone)
    }
    slab(top,w,[[h-.149,.666,.601],[h-.103,.902,.87],[h-.088,.914],[h-.076,.887,.69],
      [h-.065,1],[h-.01,1],[h,.974]],tone)
  }
  function bowl(p,heading,size,n){
    const a=.433*size,b=(n%4?.282:.323)*size,k=n%3===1?.259:1
    const h=(n%5===0?.169:.133)*size
    const tone=glaze[n%glaze.length]
    pot.body(p,heading,a,b,k,[[0,.698,.56],[.025,.707],[.029,.678,.64],[.036,.777],
      [h*.635,.906],[h*.85,.947],[h-.022,1],[h-.006,1],[h,.989],[h,.935],
      [h-.011,.922,.77],[h-.04,.897,.42]],tone,k<.5?16:24)
    const base=p.clone()
    base.y+=h-.029
    wood.body(base,heading,a,b,k,[[-.008,.917],[.004,.909],[.015,.635]],0x4b392b,24)
    for(let j=0;j<9;j++){
      const t=tau*random(),r=.2+.47*random()
      const mound=offset(base,heading,r*a*cos(t),.006)
        .add(polar(heading+PI/2,r*b*sin(t)))
      leaf.body(mound,t,a*.223,b*.181,1,[[-.012,.808],[.011,1],[.016+random()*.014,.534]],
        j%2?0x505c2d:0x798044,6,.48)
    }
    return base
  }
  function rock(p,height,r,dir,paint){
    const lean=.126+.88*random(),tilt=.227*random()
    stone.body(p,dir,r,r*.81,.72,[[-.009,.827,.643],[height*.14,1],[height*.34,.729,.779,.27],
      [height*.536,.84,.878,-tilt],[height*.693,.451,.781,.38],[height*.81,.58,.83,lean],
      [height*.944,.643,.962,lean+.166],[height,.209,1.13,lean+.186]],paint,11,1.166)
    if(height>.286){
      const toe=offset(p,dir-1.342,r*.691,0)
      stone.body(toe,dir,r*.498,r*.405,.784,[[-.007,.913,.79],[height*.28,1],[height*.516,.578,.782,-.48],
        [height*.647,.187,1.08,-.524]],paint,7,.91)
    }
  }
  // Individual terminals spread outwards from the actual branch tip.
  // Each terminal lifts its needles at a different angle. A lateral view
  // therefore keeps the fine silhouette of a trimmed fan of young growth.
  function pad(p,azimuth,r,paint){
    const count=9,wings=.85+.341*random()
    for(let j=0;j<count;j++){
      const angle=azimuth+j*2.39996,rise=j/(count-1)
      const twig=offset(p,angle,r*(.833-.652*rise)*(.73+.42*random()),r*(.094+.233*rise))
      twig.add(polar(azimuth,(wings-.65)*r*cos(angle-azimuth)))
      wood.sweep([p,twig],[.036*r,.013*r],0x593c2a,3)
      const phase=random()*tau
      for(let i=0;i<22;i++){
        const a=phase+i*2.39996
        const t=(i+random())/22
        const root=p.clone().lerp(twig,.335+.665*t)
        const end=offset(root,a,r*(.439-.138*t)*(.791+.579*random()),r*(.022+.274*t+.155*random()))
        end.add(polar(angle,.158*r))
        const shoulder=offset(root,a+PI*.5,r*(.041+.057*random()),r*(random()-.5)*.064)
        leaf.needle(root,shoulder,end,paint,.61+.37*random()+.32*rise+.157*t)
      }
    }
  }
  function pine(base,dir,height,form,paint){
    const phase=random()*tau
    const wind=form===2,cascade=form===4
    const trunk=[],bark=[],n=14
    const grain=height*(form===1?.048:.061)
    for(let i=0;i<=n;i++){
      const t=i/n
      const y=cascade?.419*sin(t*4.134)+.041*t:t
      const x=(wind?.434*t:cascade?.824*t:.131*t)+.137*sin(t*7.269+phase)*sin(PI*t)
      const q=offset(base,dir,x*height,y*height)
      q.add(polar(dir+PI/2,.07*sin(t*10.1)*height))
      trunk.push(q)
      bark.push((1-t*.914)*grain*(i===0?1.53:1))
    }
    wood.sweep(trunk,bark,form%2?0x594330:0x543e2d,8)
    for(let i=0;i<7;i++){
      const a=i*tau/7+phase,k=height*(.074+.063*random())
      wood.sweep([trunk[1],offset(base,a,k*.62,.036*height),offset(base,a,k,.006)],
        [grain*.604,grain*.347,grain*.113],0x644833,5)
    }
    for(let j=0;j<6;j++){
      const i=3+j*2,p=trunk[i],scale=height*(1-j*.083)
      const a=dir+(j%2===0?PI:0)+(random()-.5)*1.654
      const q=offset(p,a,scale*.146,-scale*(.008+.073*random()))
      const bend=wind?dir+.22*(j%2===0?-1:1):a+.25
      const end=offset(q,bend,scale*(.115+.097*random()),scale*(.038+.082*random()))
      const rise=offset(end,bend,scale*.036,scale*.061)
      wood.sweep([p,q,end,rise],[.028*height,.021*height,.013*height,.008*height],0x55402d,5)
      pad(rise,bend,scale*(.212+.063*random()),paint)
    }
    pad(trunk[n],dir,height*.191,paint)
  }

  function display(x,z,heading,id){
    const at=vec(x,floorAt(x,z),z)
    const size=.831+random()*.291,h=.554+random()*.356
    table(at,heading,size,h,id)
    const base=bowl(at.clone().add(vec(0,h,0)),heading,size,id)
    const form=id%6,tone=tips[(id*5+Math.floor(3*random()))%tips.length]
    const dir=heading+(id%4<2?0:PI)
    if(form===0){
      for(const [a,b,r,t] of [[-.141,.646,.139,0x757771],[.003,.421,.099,0x8b8880],[.182,.247,.076,0x91938c]]){
        rock(offset(base,dir,a*size,0),b*size,r*size,dir,t)
      }
      pine(offset(base,dir+1.064,.13*size,0),dir,.337*size,2,tone)
    }else{
      const height=(form===1?1.097:form===2?.856:form===4?.871:.783)*size
      const root=offset(base,dir,(form===4?.127:-.124)*size,0)
      pine(root,dir,height,form,tone)
      if(form===3){
        pine(offset(root,dir,.088*size,0),dir+PI,.587*size,2,tone)
      }
      rock(offset(base,dir,(form===4?-.166:.151)*size,0),
        (.135+random()*.156)*size,.089*size,dir,0x737976)
    }
    const radius=max(.586*size,stone.reach(x,z),wood.reach(x,z))
    world.circle(x,z,radius)
    return {x,z,radius}
  }

  // Two open-sided runs. The front edge remains clear for the oblique
  // crossing to the south-west and the featured rock in the south court.
  const placements=[]
  const positions=[
    [2.87,51.19,1.52],[2.837,54.216,1.649],[5.811,54.086,.012],
    [8.88,54.301,-.165],[11.745,54.07,.149],[6.741,60.034,.083],
    [9.693,59.93,-.173],[12.833,60.11,.152],[10.167,50.916,1.221],
    [3.858,47.957,.124],[6.926,48.009,-.111],[10.174,47.85,.133],[13.311,48.087,-.111],
    [13.246,51.306,1.428],[7.326,51.107,1.643],[15.925,48.286,.16]
  ]
  for(const sign of [-1,1])for(const [index,[dx,z,angle]] of positions.entries()){
    const x=-96+sign*dx
    if(placements.length>=28||sign===-1&&placements.length>=14)break
    if(pathDistance(x,z)<2.13||Math.hypot(x+96,z-61.4)<4.042||floorAt(x,z)!==0)continue
    if(placements.some(p=>Math.hypot(p.x-x,p.z-z)<2.36))continue
    // Allow a pre-existing tree, wall or rock to claim a spot first.
    if(world.contact?.(x,z))continue
    let blocked=false
    for(let j=0;j<10;j++){
      const a=j*tau/10
      if(world.contact?.(x+.724*cos(a),z+.724*sin(a)))blocked=true
    }
    if(blocked)continue
    placements.push(display(x,z,angle*sign,index+(sign>0?3:0)))
  }
  for(const b of [stone,pot,wood,leaf])b.finish(g)
  scene.add(g)
  return placements
}
