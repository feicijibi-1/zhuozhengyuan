import * as T from 'three'
import { rng } from './textures.js'
import { surface } from './surfaces.js'
import { bindWind } from './wind.js'

const tau=Math.PI*2
const {sin,cos,abs,min,max}=Math
const v=(...xyz)=>new T.Vector3(...xyz)
const around=(a,r,h=0)=>v(cos(a)*r,h,sin(a)*r)
const to=(p,a,r,h)=>p.clone().add(around(a,r,h))
const smooth=T.MathUtils.smoothstep

// The veins follow the long axis of each blade, from petiole to tip.
// Secondary veins corrugate the lamina. The teeth start above the narrow
// entire base, avoiding fine transparency through the middle of a leaf.
function leafSkin(){
  const w=128,h=256,n=w*h,random=rng(6807)
  const rgb=new Uint8Array(n*4),relief=new Uint8Array(n*4),z=new Float32Array(n)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,t=y/h,u=2*x/(w-1)-1,a=abs(u)
    const fold=t*14.5-a*(.956-.578*t)-.274*a*a+(u>0?.17:0)
    const edge=1-(1-(fold-Math.floor(fold)))*.068*smooth(t,.17,.46)
    const rib=1-smooth(a,0,.048-.018*t)
    const raised=1-smooth(abs(fold-Math.round(fold)),.016,.087)
    const pocket=sin(fold*Math.PI)**2
    const fibre=(random()-.5)*.67+.26*sin(23*u+2*sin(15*t))
    const base=191+53*rib+14*raised-13*pocket+16*fibre+19*a
    rgb.set([min(255,base+18*raised+47*rib),min(255,base+9),base-4,a>edge?0:255],i*4)
    z[i]=.77*rib+.18*raised-.41*pocket+.042*fibre
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    const x1=z[i-(x>0?1:0)]-z[i+(x<w-1?1:0)]
    const y1=z[i-(y>0?w:0)]-z[i+(y<h-1?w:0)]
    const s=126/Math.hypot(1,x1,y1)
    relief.set([128+s*x1,128+s*y1,128+s,255],4*i)
  }
  function texture(pixels){
    const map=new T.DataTexture(pixels,w,h)
    map.magFilter=T.LinearFilter
    map.minFilter=T.LinearMipmapLinearFilter
    map.generateMipmaps=map.needsUpdate=true
    map.anisotropy=4
    return map
  }
  const map=texture(rgb)
  map.name='枇杷 · 羽状叶脉'
  map.colorSpace=T.SRGBColorSpace
  return new T.MeshStandardMaterial({name:'枇杷革质叶',map,normalMap:texture(relief),
    normalScale:new T.Vector2(.648,.684),vertexColors:true,side:T.DoubleSide,roughness:.522,alphaTest:.46})
}

function sway(m,blade=false){
  const prior=m.onBeforeCompile
  const key=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>key+(blade?' loquat leaf':' loquat stem')
  m.onBeforeCompile=(shader,renderer)=>{
    prior?.call(m,shader,renderer)
    bindWind(shader)
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n transformed+=gustAt(position)*(.035*smoothstep(1.28,4.45,position.y)'+
      (blade?'+.017*uv.y*uv.y':'')+');')
    if(blade)shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n if(!gl_FrontFacing)diffuseColor.rgb=diffuseColor.rgb*vec3(1.28,1.08,1.04)+vec3(.034,.024,.014);')
  }
  return m
}

function meshBatch(name,material){
  const p=[],uv=[],c=[],indices=[],color=new T.Color()
  function push(q,tint,u,w,shade=1){
    color.set(tint).multiplyScalar(shade)
    p.push(q.x,q.y,q.z)
    c.push(color.r,color.g,color.b)
    uv.push(u,w)
    return p.length/3-1
  }
  function join(a,n){
    for(let i=0;i<n;i++){
      const j=a+i,k=a+(i+1)%n
      indices.push(j,j+n,k,k,j+n,k+n)
    }
  }
  function tube(points,radii,tone,n){
    let x=v(1,0,0),prev
    for(let i=0;i<points.length;i++){
      const centre=points[i],r=radii[i]
      const y=points[min(points.length-1,i+1)].clone().sub(points[max(i-1,0)]).normalize()
      if(abs(x.dot(y))>.97)x=abs(y.z)<.9?v(0,0,1):v(0,1,0)
      x.addScaledVector(y,-x.dot(y)).normalize()
      const z=x.clone().cross(y)
      const base=p.length/3
      for(let j=0;j<n;j++){
        const a=j*tau/n
        const flute=sin(a*5+i*.19)+.48*cos(2*a-i*.75)
        const w=r*(1+.069*flute)
        const q=centre.clone().addScaledVector(x,cos(a)*w).addScaledVector(z,sin(a)*w)
        push(q,tone,q.x*2.3+q.z*.681,q.y*.657+q.z*.185,
          (.939+.166*flute)*(.56+.458*smooth(q.y,-.024,.47)))
      }
      if(i)join(prev,n)
      prev=base
    }
  }
  // A turned profile is used for each face of the stools and for the
  // slightly pear-shaped fruits, including the spent calyx below them.
  function turn(centre,n,rows,tone){
    let prev
    for(const [i,[h,r,light=1]] of rows.entries()){
      const base=p.length/3
      for(let j=0;j<n;j++){
        const a=j*tau/n
        const q=to(centre,a,r,h)
        push(q,tone,q.x+q.y*.421,q.z+q.y,light*(.986+.024*cos(5*a)))
      }
      if(i)join(prev,n)
      prev=base
    }
    for(const end of [0,1]){
      const q=centre.clone()
      q.y+=rows[end?rows.length-1:0][0]
      const k=push(q,tone,q.x+q.y*.421,q.z+q.y,end?1:.612)
      const start=end?prev:prev-(rows.length-1)*n
      for(let i=0;i<n;i++){
        const a=start+i,b=start+(i+1)%n
        indices.push(k,end?b:a,end?a:b)
      }
    }
  }
  function build(group){
    const geometry=new T.BufferGeometry()
    geometry.setIndex(indices)
    geometry.setAttribute('position',new T.Float32BufferAttribute(p,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(c,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const mesh=new T.Mesh(geometry,material)
    mesh.castShadow=mesh.receiveShadow=true
    mesh.name=name
    group.add(mesh)
  }
  return {turn,tube,push,indices,build}
}

function stoneSeats(batch,world){
  const x=2.267,z=59.692
  const top=.798
  const base=v(x,0,z)
  batch.turn(base,36,[[0,.369,.576],[.061,.369],[.08,.334],[.092,.335,.774],[.112,.312],
    [.149,.281],[.181,.281,.79],[.195,.244],[.227,.199],[.455,.168],[.527,.181],
    [.558,.214],[.577,.251,.681],[.596,.258],[.612,.241],[.635,.318],[.661,.361,.65]],0xb2b4ab)
  batch.turn(base,56,[[.653,.353,.625],[.671,.499,.742],[.689,.533],[.705,.545],[.714,.544],
    [.719,.539,.659],[.724,.546],[.767,.546],[.786,.541],[top,.529],[top,.497],
    [top-.003,.493,.701],[top,.49],[top,.44]],0xc3c2b5)
  world.circle(x,z,.548)
  for(const a of [.453,2.631,4.421]){
    const centre=to(base,a,1.034,0)
    batch.turn(centre,28,[[0,.224,.567],[.043,.224],[.062,.211],[.076,.192,.826],[.092,.204],
      [.142,.229],[.257,.241],[.309,.23],[.346,.199],[.373,.185,.82],
      [.389,.212],[.404,.228],[.439,.228],[.455,.217],[.457,.196]],0xb6b6a9)
    world.circle(centre.x,centre.z,.241)
  }
}

const palette=[0x5a8344,0x557e42,0x689246,0x698c48,0x497339,0x638545,0x577748]
const rows=[0,.067,.244,.47,.681,.858]
const widthAt=rows.map(t=>.033+.968*sin(Math.PI*t)**.728*(.65+.661*t))

export function loquat(scene,world){
  const group=new T.Group()
  group.name='枇杷园 · 果树石桌'
  const stone=surface('granite',0xffffff,T.DoubleSide)
  stone.name='枇杷园 · 青石'
  // Soften repetitive swirling granite streaks into aged, slightly mossy Suzhou bluestone.
  stone.customProgramCacheKey=()=>'garden:loquat-stone-aged'
  stone.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vSeatWorld;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvSeatWorld=(modelMatrix*vec4(transformed,1.)).xyz;'
    )
    shader.fragmentShader='varying vec3 vSeatWorld;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      {
        float lumS=dot(diffuseColor.rgb,vec3(.299,.587,.114));
        // Compress high-contrast streaks toward quiet weathered grey limestone.
        diffuseColor.rgb=mix(vec3(lumS),diffuseColor.rgb,.45);
        float baseAO=smoothstep(.0,.16,vSeatWorld.y);
        float moss=smoothstep(.25,.78,sin(vSeatWorld.x*7.1+vSeatWorld.z*5.3)*.5+.5)*(1.-baseAO*.65);
        diffuseColor.rgb*=mix(vec3(.78,.80,.74),vec3(1.),baseAO);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.30,.17),moss*.22);
      }
      `
    )
  }
  const bark=surface('granite',0xffffff,T.DoubleSide)
  bark.name='枇杷园 · 老皮'
  // Replace smooth stone look with fissured, lenticel-spotted, mossy loquat bark.
  bark.customProgramCacheKey=()=>'garden:loquat-bark-aged-uv'
  bark.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vLoqBark;\nvarying vec2 vLoqUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvLoqUV=uv;\nvLoqBark=(modelMatrix*vec4(transformed,1.)).xyz;'
    )
    shader.fragmentShader='varying vec3 vLoqBark;\nvarying vec2 vLoqUV;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      {
        float y=vLoqBark.y;
        float a=vLoqUV.x*6.2831853;
        float warp=sin(y*3.7+a*2.)*1.3+cos(y*9.1-a*3.)*.55;
        float fissure=smoothstep(.15,.85,sin(a*11.+warp)*.5+.5);
        float plate=sin(a*23.-y*7.5+warp*.8)*.5+.5;
        float micro=sin(a*47.+y*29.)*cos(a*31.-y*19.)*.5+.5;
        float lenticel=smoothstep(.82,.96,sin(y*34.+sin(a*5.)*1.9)*cos(a*7.+y*2.1));
        float rootAO=smoothstep(.0,.42,y);
        float lichen=smoothstep(.58,.86,sin(y*2.7+a*3.1)*cos(y*4.3-a*2.3)*.5+.5)*smoothstep(.15,1.6,y);
        float moss=smoothstep(.26,.76,sin(y*3.4+a*4.2+warp*.4)*.5+.5)*(1.-rootAO*.68);
        vec3 baseBark=mix(vec3(.24,.21,.19),vec3(.56,.51,.45),fissure*.62+plate*.26+micro*.12);
        baseBark=mix(baseBark,vec3(.68,.64,.57),lenticel*.38);
        baseBark=mix(baseBark,vec3(.48,.52,.44),lichen*.28);
        baseBark=mix(baseBark,vec3(.19,.26,.13),moss*.56);
        float lumV=dot(diffuseColor.rgb,vec3(.299,.587,.114));
        vec3 neutralV=mix(vec3(lumV),diffuseColor.rgb,.45);
        diffuseColor.rgb=neutralV*baseBark*2.45*mix(.58,1.,rootAO);
      }
      `
    ).replace(
      '#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      {
        float by=vLoqBark.y;
        float ba=vLoqUV.x*6.2831853;
        float bw=sin(by*3.7+ba*2.)*1.3+cos(by*9.1-ba*3.)*.55;
        float bf=smoothstep(.15,.85,sin(ba*11.+bw)*.5+.5);
        float bp=sin(ba*23.-by*7.5+bw*.8)*.5+.5;
        float bm=sin(ba*47.+by*29.)*cos(ba*31.-by*19.)*.5+.5;
        float bl=smoothstep(.82,.96,sin(by*34.+sin(ba*5.)*1.9)*cos(ba*7.+by*2.1));
        float barkH=(bf*.55+bp*.30+bl*.22+bm*.12)*.0016;
        vec3 bdx=dFdx(-vViewPosition),bdy=dFdy(-vViewPosition);
        vec3 br1=cross(bdy,normal),br2=cross(normal,bdx);
        float bdet=dot(br1,bdx);
        normal=normalize(normal+sign(bdet)*(br1*dFdx(barkH)+br2*dFdy(barkH))/max(1e-7,abs(bdet)));
      }
      `
    )
  }
  const fruitSkin=new T.MeshStandardMaterial({name:'枇杷 · 果皮',roughness:.72,vertexColors:true,color:0xe8d9be})
  const seats=meshBatch('石案与鼓凳',stone)
  const stem=meshBatch('斜干与簇枝',sway(bark))
  const crowns=meshBatch('枇杷 · 卷叶',sway(leafSkin(),true))
  const fruit=meshBatch('枇杷 · 金果',sway(fruitSkin))
  stoneSeats(seats,world)
  const sections=[]
  const random=rng(429312)
  // The three vertices in a row follow opposite banks of a curved midrib.
  // Arc length drives pitch, and each leaf rolls independently around it.
  function blade(p,azimuth,order,size){
    const length=(.211+.091*random())*size
    const width=length*(.123+.061*random())
    const pitch=.155+order*.989+random()*.36
    const fall=.835+random()*.81
    const curl=(random()-.5)*.413,twist=random()-.5
    const groove=.21+.18*random()
    const hue=order>.84&&random()>.44?0x93a64e:palette[Math.floor(random()*palette.length)]
    const axis=around(azimuth,1)
    const cross=around(azimuth+Math.PI/2,1)
    const k=length/fall
    const centre=t=>p.clone().addScaledVector(axis,k*(sin(pitch)-sin(pitch-fall*t)))
      .addScaledVector(cross,curl*length*t*t).add(v(0,k*(cos(pitch-fall*t)-cos(pitch)),0))
    let prev
    for(let i=0;i<rows.length;i++){
      const t=rows[i],q=centre(t),heading=pitch-fall*t
      const n=v(0,cos(heading),0).addScaledVector(axis,-sin(heading))
      const reach=width*widthAt[i]
      for(const side of [-1,0,1]){
        const rise=(twist*(.21+t)*side+abs(side)*groove)*reach
        const a=q.clone().addScaledVector(cross,reach*side).addScaledVector(n,rise)
        const id=crowns.push(a,hue,.5+side*.5,t,(.749+.405*t)*(side?1:.926))
        if(side===1){
          if(i)for(let j=0;j<2;j++)crowns.indices.push(prev+j,prev+j+1,prev+j+3,prev+j+3,prev+j+1,prev+j+4)
          prev=id-2
        }
      }
    }
    const tip=crowns.push(centre(1),hue,.5,1,1.134)
    crowns.indices.push(prev,prev+1,tip,prev+1,prev+2,tip)
  }
  function rosette(p,azimuth,w){
    const n=7+Math.floor(random()*4)
    const phase=random()*tau
    for(let i=0;i<n;i++){
      const order=i/(n-1),a=phase+i*2.39996+.168*random()
      blade(p,a+.369*sin(azimuth-a),order,w*(1.041-.163*order))
    }
  }
  function truss(root,yaw){
    const neck=to(root,yaw,.13,-.122),end=to(neck,yaw,.038,-.137)
    stem.tube([root,neck,end],[.009,.0054,.003],0x936c33,5)
    for(let j=0;j<6;j++){
      const angle=yaw+j*2.39996,p=neck.clone().lerp(end,j/5)
      const tip=to(p,angle,.041+random()*.019,-.021)
      const r=.017+.008*random(),h=r*(1.18+.255*random())
      stem.tube([p,tip],[.0034,.0023],0xa58138,4)
      const at=tip.clone()
      at.y-=h
      const tint=[0xe2a231,0xfbbb39,0xeab13c,0xd79a2e,0xf2ad2d,0xe6a332][j]
      fruit.turn(at,9,[[-h,.288*r,.665],[-.839*h,.663*r],[-.392*h,.948*r],
        [.172*h,.955*r],[.662*h,.781*r],[h,.214*r,.837]],tint)
      fruit.turn(at,5,[[-h-.0029,.133*r],[-h-.001,.273*r],[-h+.0004,.168*r]],0x66401b)
    }
  }
  function limb(points,radii,paint,n){
    stem.tube(points,radii,paint,n)
    // Clip trunk collision to the walking envelope. Subdivide horizontal
    // runs so an inclined limb never acquires a wall all the way to its tip.
    for(let j=1;j<points.length;j++){
      const p=points[j-1],q=points[j],r=radii[j-1]
      if(min(p.y,q.y)-r>1.896||max(p.y,q.y)+r<.058)continue
      const count=max(1,Math.ceil(Math.hypot(q.x-p.x,q.z-p.z)/.124))
      for(let i=0;i<=count;i++){
        const t=i/count,h=p.y+(q.y-p.y)*t,radius=r+(radii[j]-r)*t
        if(h+radius>.046&&h-radius<1.887)
          sections.push([p.x+(q.x-p.x)*t,p.z+(q.z-p.z)*t,radius*1.083+.007])
      }
    }
  }
  function tree(x,z,h,spread,count){
    const yaw=Math.atan2(56-z,5-x)
    const phase=tau*random()
    const at=v(x,0,z),b=.125*h/4.02
    const point=(y,r,a=0)=>to(at,phase+a,r,y)
    // Wide, fluted root collar, bending leader and lateral scaffold forks.
    const trunk=[point(-.037,0),point(.136,.012),point(.37,.042),point(.779,.052),point(1.179,.086,.46)]
    const radii=[b*1.679,b*1.324,b*1.113,b,b*.946]
    for(let i=0;i<count;i++){
      const t=i/(count-1)
      trunk.push(point(1.319+(h-1.828)*t,.117+.057*sin(i*.568),.439+.297*i))
      radii.push(b*(.844-.736*t))
    }
    limb(trunk,radii,0x765f48,11)
    for(let i=0;i<8;i++){
      const a=tau*i/8+phase
      const p=to(at,a,.389+random()*.184,-.047)
      limb([trunk[2],to(at,a,.159,.094),to(at,a,.277,.045),p],[.074,.071,.044,.012],0x67523e,6)
    }
    for(let i=0;i<count;i++){
      const t=i/(count-1),angle=yaw+i*2.39996+.194*(random()-.5)
      const p=trunk[i+5]
      const reach=(.723+.283*random())*(1.146-.356*t-.449*t**5)*spread
      const endY=2.059+(h-2.379)*t+.152*random()
      const a=to(p,angle+.31,reach*.283,(endY-p.y)*.28)
      const mid=to(p,angle-.095,reach*.664,(endY-p.y)*.53)
      const end=to(p,angle,reach,endY-p.y)
      const radius=.058*(1-t*.696)
      limb([p,a,mid,end],[radius,radius*.813,radius*.553,.013],0x846849,7)
      for(let j=0;j<4;j++){
        const bearing=angle+[-1.335,1.274,-.498,.37][j]+(random()-.5)*.462
        const joint=j<2?mid:end
        const distance=spread*(.162+.172*random())
        const lift=j<2?.315+.19*random():.111+.184*random()
        const pivot=to(joint,bearing+.197,distance*.564,lift*.44)
        const tip=to(joint,bearing,distance,lift)
        limb([joint,pivot,tip],[.017,.013,.008],0x8b6a42,5)
        for(let k=-1;k<=1;k++){
          const az=bearing+k*1.242
          const node=k===0?tip:to(pivot,az,spread*(.131+.079*random()),.064+.092*random())
          if(k)limb([pivot,node],[.0093,.0058],0x967346,4)
          rosette(node,az,k===0?1.072:.941)
          if(!k&&j===2&&(i===0||i===5||i===8&&count>11))truss(node,angle)
        }
      }
    }
  }
  tree(7.92,59.9,4.029,1.071,12)
  tree(-.33,59.402,4.416,1.253,13)
  tree(7.87,66.76,3.613,.863,10)
  tree(1.66,51.31,3.749,1.051,11)
  // Nested cross-sections at a root fork or branch junction are already
  // covered by their enclosing circle. Keep only the outer envelope.
  const kept=[]
  for(const circle of sections.sort((a,b)=>b[2]-a[2])){
    const [x,z,r]=circle
    if(kept.some(([a,b,d])=>(x-a)**2+(z-b)**2<=(d-r)**2))continue
    world.circle(x,z,r)
    kept.push(circle)
  }
  for(const batch of [seats,stem,crowns,fruit])batch.build(group)
  scene.add(group)
}
