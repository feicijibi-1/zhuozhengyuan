import * as T from 'three'
import {windMaterial} from './tree-assets.js'
import {rng} from './textures.js'

const {sin,cos,PI}=Math
const tau=2*PI
const vec=(x,y,z)=>new T.Vector3(x,y,z)
const up=vec(0,1,0)
const polar=(a,d,h)=>vec(d*cos(a),h,d*sin(a))

// Each half of the atlas is one short, scale-bearing shoot. Paint the
// overlapping scales from the inside out in linear light. Store the same
// pixels on the CPU and GPU so mip and silhouette checks need no canvas.
function foliageMap(){
  const size=384,width=size*2,pixels=new Uint8ClampedArray(width*size*4)
  const rand=rng(68042)
  const r=(a,b)=>a+(b-a)*rand()
  for(let k=0;k<pixels.length;k+=4){
    pixels[k]=150;pixels[k+1]=158;pixels[k+2]=121
  }
  // Narrow, tapered brush. Only visit the strip occupied by this stroke,
  // including a single antialias pixel on the outer edge.
  function scale(x,y,X,Y,radius,shade,tone,end=.06){
    const dx=X-x,dy=Y-y,ax=Math.abs(dx),ay=Math.abs(dy)
    const len=Math.hypot(dx,dy)
    if(len<.1)return
    const u=dx/len,v=dy/len,vertical=ay>ax
    const count=Math.max(ax,ay),sign=(vertical?dy:dx)>0?1:-1
    const stroke=vertical?x:y,start=vertical?y:x
    const slope=(vertical?dx:dy)/count
    const pitch=1/Math.max(Math.abs(u),Math.abs(v))
    const first=Math.ceil(Math.min(start,start+sign*count)-.44)
    const last=Math.floor(Math.max(start,start+sign*count)+.44)
    for(let i=first;i<=last;i++){
      const along=(i-start)*sign,t=Math.max(0,Math.min(1,along/count))
      const c=stroke+along*slope
      const w=radius*(1-(1-end)*t)*pitch
      for(let j=Math.ceil(c-w-.52);j<=c+w+.52;j++){
        const a=vertical?j:i,b=vertical?i:j
        if(a<0||a>=width||b<0||b>=size)continue
        const coverage=Math.min(1,Math.max(0,w+.52-Math.abs(j-c)))
        const k=4*(a+width*b)
        const alpha=coverage+(1-coverage)*pixels[k+3]/255
        if(!alpha)continue
        const paint=coverage/alpha
        const light=shade*(.85+.186*t+.08*(j>=c?1:-1))
        pixels[k]+=paint*(light*(.95+.13*tone)-pixels[k])
        pixels[k+1]+=paint*(light-pixels[k+1])
        pixels[k+2]+=paint*(light*(.77-.14*tone)-pixels[k+2])
        pixels[k+3]=alpha*255
      }
    }
  }
  function tuft(x,y,a,h,light){
    const c=sin(a),s=cos(a),tone=r(-.94,.95)
    scale(x,y,x+c*h,y+s*h,2.43,light*.84,tone,.3)
    for(let j=0;j<9;j++){
      const t=.096*j,w=a+(j%2?1:-1)*r(.38,1.1)*(1-.71*t)
      const l=h*r(.28,.61)*(1-.45*t)
      const u=x+c*h*t,v=y+s*h*t
      scale(u,v,u+sin(w)*l,v+cos(w)*l,r(1.85,3.27),light*r(.73,1.28),tone)
    }
    scale(x+c*h*.78,y+s*h*.78,x+c*h*1.29,y+s*h*1.29,2.41,light*1.16,tone)
  }
  for(let tile=0;tile<2;tile++){
    const x0=size*(tile+.5),turn=tile?-1:1
    let x=x0,y=0
    for(let j=1;j<=19;j++){
      const t=j/19
      const X=x0+turn*7.5*sin(2*PI*t),Y=336*t
      scale(x,y,X,Y,6.1-4.7*t,98+74*t,.65,.94)
      if(j>1){
        const side=j%2?1:-1
        const reach=side*r(98,123)*(.6+.49*Math.sin(PI*t))*(1-.78*t*t)
        const rise=r(57,94)*(1-.82*t)
        const light=r(143,213)*(.88+.24*t)
        let a=x,b=y
        for(let k=1;k<=5;k++){
          const s=k/5
          const A=x+reach*s,B=y+rise*(.61*s+.39*s*s)
          scale(a,b,A,B,2.53-1.34*s,light*.72,-.3,.83)
          const h=r(27,39)*(1-.39*t*t)
          const axis=side*(.4+s*.63)
          tuft(A,B,axis+r(-.48,.45),h,light)
          if(k<5)tuft(A,B,axis-r(.83,1.26)*side,h*r(.65,1.24),light*r(.71,1.1))
          a=A;b=B
        }
      }
      x=X;y=Y
    }
    tuft(x,y,.03*turn,30,223)
  }
  // Tuck the fine tips under the curved silhouette before mipmapping.
  // No green atlas texels can be sliced off along a straight triangle edge.
  for(let tile=0;tile<2;tile++)for(let y=0;y<size;y++){
    const half=Math.max(8,size*.444*Math.min(y/size/.489,(.991-y/size)/.509))
    for(let x=0;x<size;x++){
      const k=(y*width+size*tile+x)*4+3
      pixels[k]*=T.MathUtils.smoothstep(half-Math.abs(x-size*.5),0,6)
    }
  }
  // The very slim round rachises use a neutral swatch outside the sprays.
  for(let i=320;i<size;i++)pixels.fill(255,4*i*width,4*(i*width+64))
  const map=new T.DataTexture(new Uint8Array(pixels.buffer),width,size)
  map.channel=1
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

// Wrapped grain keeps the long, peeling fibres aligned with each fork.
// Fine, warm ridges share a relief map with the dark fissures between them.
function fibrousBark(){
  if(typeof document==='undefined')return null
  const rand=rng(310732)
  const field=Float32Array.from({length:256*64},()=>rand())
  function sample(u,v,w,h){
    const x=u*w,y=v*h
    const i=Math.floor(x),j=Math.floor(y)
    const a=i&(w-1),b=(i+1)&(w-1),c=(j&(h-1))*256,d=((j+1)&(h-1))*256
    const du=x-i,dv=y-j
    const t=du*du*(3-2*du),s=dv*dv*(3-2*dv)
    return (field[c+a]*(1-t)+field[c+b]*t)*(1-s)+(field[d+a]*(1-t)+field[d+b]*t)*s
  }
  const size=512,texels=new Uint8ClampedArray(size*size*4)
  for(let i=0;i<size*size;i++){
    const u=(i%size)/size,v=Math.floor(i/size)/size
    const warp=u+.067*sample(u,v,8,4)+.015*sample(u,v,16,16)+.004*sample(u,v,32,32)
    const vein=sample(warp,v,32,8),strand=sample(warp,v,128,16),fibre=sample(warp,v,256,64)
    const fissure=1-T.MathUtils.smoothstep(vein+.22*strand+.13*fibre,.28,.61)
    const lichen=T.MathUtils.smoothstep(sample(u,v,16,16)+.41*fibre,.87,1.16)
    const split=1-T.MathUtils.smoothstep(Math.abs(fibre-.34),.024,.127)
    const albedo=91+68*vein+66*strand+82*fibre-84*fissure-45*split+63*(rand()-.5)
    texels[i*4]=albedo-9*lichen
    texels[i*4+1]=albedo+96*lichen+8*strand
    texels[i*4+2]=albedo+44*lichen+16*fissure
    texels[i*4+3]=255
  }
  const bark=new T.DataTexture(new Uint8Array(texels.buffer),size,size)
  bark.wrapS=bark.wrapT=T.RepeatWrapping
  bark.generateMipmaps=true
  bark.magFilter=T.LinearFilter
  bark.minFilter=T.LinearMipmapLinearFilter
  bark.anisotropy=4
  bark.needsUpdate=true
  return bark
}

function geometry(position,uv,color,indices){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// The base and the two forks share woody attachments. Each branchlet
// turns about its own midrib and has a narrow, raised outer tip. Keep the
// first UV channel as distance along the stem for the shared wind shader.
function fronds(){
  const position=[],uv=[],atlas=[],color=[],indices=[]
  function vertex(p,flex,u,v,light,age=0){
    position.push(p.x,p.y,p.z)
    uv.push(0,flex)
    atlas.push(u,v)
    color.push(light*(.89+.21*age),light,light*(1.09-.22*age))
    return position.length/3-1
  }
  function stem(a,b,r0,r1){
    const d=b.p.clone().sub(a.p).normalize()
    const cross=d.clone().cross(vec(1,0,0)).normalize()
    const other=d.clone().cross(cross)
    const start=position.length/3
    for(let i=0;i<3;i++){
      const axis=cross.clone().multiplyScalar(cos(i*tau/3)).addScaledVector(other,sin(i*tau/3))
      for(const [p,r] of [[a,r0],[b,r1]]){
        const j=vertex(p.p.clone().addScaledVector(axis,r),p.flex,32/768,352/384,0)
        color[3*j]=1.03+.31*p.flex
        color[3*j+1]=.36+.31*p.flex
        color[3*j+2]=.19+.14*p.flex
      }
      const j=start+i*2,k=start+(i+1)%3*2
      indices.push(j,k,k+1,j,k+1,j+1)
    }
  }
  function shoot(root,extent,width,roll,turn,age,tile){
    const mid=root.p,tip=mid.clone().add(extent)
    const d=extent.clone().normalize()
    const axis=d.clone().cross(up).normalize().applyAxisAngle(d,roll)
    const out=axis.clone().cross(d)
    const ending=Math.min(.998,root.flex+.98*extent.length())
    const height=Math.min(1,tip.y)
    const light=.73+.49*height+.077*age
    // One central petiole at either end of the painted spray is enough.
    // Place the wing vertices only at its widest section. This removes
    // the transparent basal corners while preserving the rolled silhouette.
    const a=vertex(mid,root.flex,(tile+.5)*.5,.004,light*.59,age)
    const t=.49
    const p=mid.clone().lerp(tip,t).addScaledVector(out,.652*width*sin(PI*t))
    const x=axis.clone().applyAxisAngle(d,turn*t*.83)
    const y=x.clone().cross(d)
    const v=root.flex+(ending-root.flex)*t
    for(const side of [-1,0,1]){
      const w=side*width*(.78+.45*t)*(1+.083*side*turn)
      const q=p.clone().addScaledVector(x,w).addScaledVector(y,-Math.abs(w)*(.84+.115*side))
      vertex(q,v,(tile+.5+side*.451)*.5,.004+.992*t,
        light*(.59+.544*t)*(1-.16*Math.abs(side)+side*.11),age)
    }
    const end=vertex(tip,ending,(tile+.5)*.5,.998,light*1.25,age)
    indices.push(a,a+2,a+1,a,a+3,a+2,a+1,a+2,end,a+2,a+3,end)
  }
  const foot={p:vec(),flex:0},low={p:vec(.04,.18,.02),flex:.18}
  const high={p:vec(.033,.436,-.051),flex:.424}
  const side={p:vec(-.136,.248,.048),flex:.257}
  stem(foot,low,.014,.011)
  stem(low,high,.011,.0061)
  stem(foot,side,.011,.0057)
  shoot(low,vec(.32,.318,.177),.202,-.21,1.19,.12,0)
  shoot(low,vec(.236,.247,-.309),.207,.67,-1.28,.6,1)
  shoot(low,vec(-.089,.301,-.368),.193,-.57,.73,.83,0)
  shoot(high,vec(.216,.419,-.171),.224,.21,-1.12,.41,1)
  shoot(high,vec(-.132,.398,.309),.205,-.36,1.32,.2,0)
  shoot(high,vec(.034,.561,.042),.241,-.57,.89,.89,1)
  shoot(side,vec(-.269,.326,.111),.18,-.29,.83,.43,1)
  shoot(side,vec(-.217,.312,-.226),.224,.25,-.89,.09,0)
  shoot(side,vec(-.093,.454,.064),.211,.72,-1.22,.8,1)
  const g=geometry(position,uv,color,indices)
  g.setAttribute('uv1',new T.Float32BufferAttribute(atlas,2))
  return g
}

// Transport a ring along a tapered limb. The same centreline is used for
// the next fork and the leaf anchors, including bends at the trunk.
function tube(batch,points,widths,sides,color,phase){
  const {position,uv,rgb,indices}=batch
  const radial=vec(cos(phase),0,sin(phase))
  let arc=phase%1
  for(let i=0;i<points.length;i++){
    const p=points[i]
    if(i)arc+=p.distanceTo(points[i-1])
    const tangent=points[Math.min(i+1,points.length-1)].clone()
      .sub(points[Math.max(i-1,0)]).normalize()
    if(Math.abs(tangent.dot(radial))>.97){
      if(Math.abs(tangent.y)>.85)radial.set(1,0,0)
      else radial.copy(up)
    }
    const across=tangent.clone().cross(radial).normalize()
    radial.crossVectors(across,tangent).normalize()
    for(let j=0;j<=sides;j++){
      const a=j*tau/sides
      const grain=.094*cos(3*a+phase+.54*arc)+.06*sin(5*a-.54*arc)
      const n=radial.clone().multiplyScalar(cos(a)).addScaledVector(across,sin(a))
      const q=p.clone().addScaledVector(n,widths[i]*(1+grain))
      const k=position.length/3
      position.push(q.x,q.y,q.z)
      uv.push(j/sides*(sides===11?1:Math.max(.15,widths[0]*3.4)),arc*.74)
      const light=(.99+grain*1.62+.16*n.y)*(.64+.36*Math.min(1,Math.max(0,p.y)*1.39))
      const moss=(1-T.MathUtils.smoothstep(p.y,.28,1.32))*(.47+.39*n.z)
      rgb.push(color.r*light*(1-.25*moss),color.g*light*(1+.28*moss),color.b*light*(1-.31*moss))
      if(i&&j)indices.push(k-sides-2,k-sides-1,k-1,k-1,k-sides-1,k)
    }
  }
}

export function cypressNursery(scene){
  const groups=new Map()
  function plant(x,z,h,r){
    // Keep the gallery trees separate from the south bank. Their eastern
    // neighbours are often behind the viewer.
    const region=z<0 ? (x< -50?0:x< -30?1:x<0?2:3) :
      (x< -40?4:x< -22?5:x<0?6:x<31?7:8)
    if(!groups.has(region))groups.set(region,{position:[],uv:[],rgb:[],indices:[],sprays:[]})
    const batch=groups.get(region)
    const phase=r(0,tau)
    const wood=new T.Color(0x775f4b).multiplyScalar(r(.8,1.17))
    const palette=[0x406e50,0x547b43,0x42754b]
    const green=new T.Color(palette[Math.floor(r(0,palette.length))])
    const size=h*.017
    const base=vec(x,-.06,z)
    // Trained wall-side trees open upwards, spreading above the coping
    // and eaves. Reserve room for the outer branchlets and their wind sway.
    const byWall=x< -36&&x> -38.5
    const gallery=byWall&&z<16&&z> -26
    const westHall=x< -63&&x> -66&&z>9&&z<26
    const byYuanxiang=x> -4&&x<14&&z>27.7&&z<31
    const southHall=byYuanxiang||(x> -63&&x< -45&&z>23&&z<27)
    const roof=gallery?4.4:byYuanxiang?6.94:westHall||southHall?6.82:3.75
    const minX=byWall?-38.39:-Infinity
    const maxX=gallery?-36.47:westHall?-62.49:Infinity
    const minZ=byYuanxiang?27.94:southHall?23.37:-Infinity
    function train(p){
      const d=southHall?p.z-z:p.x-x
      const reach=(southHall&&d<0?z-minZ:d<0?x-minX:maxX-x)-.31
      if(!Number.isFinite(reach)||p.y>=roof+2.25)return
      const openness=T.MathUtils.smoothstep(p.y,roof+.82,roof+2.25)
      const offset=T.MathUtils.lerp(reach*Math.tanh(d/reach),d,openness)
      if(southHall)p.z=z+offset
      else p.x=x+offset
    }
    function trainedSpray(matrix,p){
      if(p.y>roof+h*.11)return matrix
      const m=matrix.elements
      let low=p.y,fraction=1
      for(let i=0;i<sprout.count;i++){
        corner.fromBufferAttribute(sprout,i).applyMatrix4(matrix)
        low=Math.min(low,corner.y)
        if(corner.x>maxX)fraction=Math.min(fraction,(maxX-p.x)/(corner.x-p.x))
        if(corner.x<minX)fraction=Math.min(fraction,(minX-p.x)/(corner.x-p.x))
        if(corner.z<minZ)fraction=Math.min(fraction,(minZ-p.z)/(corner.z-p.z))
      }
      // Check the whole frond against eaves, including edges between
      // vertices. Keep the joint fixed when raising the lowest tips.
      if(low<roof&&fraction<1){
        for(const n of [0,4,8])m[n+(southHall?2:0)]*=Math.max(.05,fraction)
      }
      if(low<2.25&&p.y>low){
        for(const n of [1,5,9])m[n]*=Math.max(.05,(p.y-2.25)/(p.y-low))
      }
      return matrix
    }
    for(let j=0;j<5;j++){
      const a=j*tau/5+phase
      const length=size*r(2.5,4.25)
      const bend=.23*sin(a*3.13)
      tube(batch,[base.clone().add(polar(a,.49*size,.45)),
        base.clone().add(polar(a+bend,length*.44,.151)),
        base.clone().add(polar(a+.06,length*.72,.073)),
        base.clone().add(polar(a-bend*.51,length,-.029))],
        [size*.58,size*.39,size*.23,size*.08],5,wood,a)
    }
    const spine=[],radii=[]
    const fork=sin(phase*7.81+x*.9)
    const steps=21
    for(let j=0;j<=steps;j++){
      const t=j/steps
      const lean=h*t*(.039+.034*fork)*(.77+.23*t)
      const sway=h*t*(sin(8.5*t+phase)*.028+.012*sin(16*t+z))+.005*h*sin(13*t)
      const p=base.clone().add(polar(phase,lean,h*t*.937)).add(polar(phase+PI/2,sway,0))
      // Keep the centre of the lower trunk inside its planted footprint.
      const bend=T.MathUtils.smoothstep(p.y,.78,2.47)
      p.x=T.MathUtils.lerp(x,p.x,.35+.65*bend)
      p.z=T.MathUtils.lerp(z,p.z,.35+.65*bend)
      spine.push(p)
      radii.push(size*(1.017-.93*t+.39*Math.exp(-t*28)))
    }
    tube(batch,spine,radii,11,wood,phase)

    // Preserve the garden's planting sequence: four draws per lateral and
    // one roll plus four groups of seven shoot traits for each of 27 tips.
    // The free terminal shares this packet but has no parent lateral.
    for(let j=0;j<=26;j++){
      const t=j/26,terminal=j===26
      let a=phase
      const branch=[]
      if(!terminal){
        a+=j*2.39996+r(-.32,.32)
        const broad=(j===3||j===10||j===14)
        const reach=h*(broad?.093:.155)*(1-.62*t**1.85)*r(.67,1.13)
        const bend=r(-.38,.38)
        const rise=h*(r(.015,.11)+(broad?.262:.055))*(1-.28*t*t)
        const low=Math.max(gallery?.318:.234,2.86/h)
        const level=T.MathUtils.lerp(low,.918,t)+.015*sin(31*t+phase)
        const f=steps*level
        const root=spine[Math.floor(f)].clone().lerp(spine[Math.ceil(f)],f%1)
        const thick=size*(broad?.46:.295)*(1-.71*t)
        const taper=[]
        for(const k of [0,.18,.44,.71,1]){
          const turn=a+bend*(1-k)+.11*sin(tau*k+phase+j)
          const p=root.clone().add(polar(turn,reach*(1.4*k-.4*k*k),
            rise*(.42*k+.58*k*k)-h*(.009+.007*cos(a))*sin(PI*k)))
          if(k)train(p)
          branch.push(p)
          const cap=T.MathUtils.smoothstep(p.y/h,.76,.88)
          taper.push(k===1?.013+.0035*cap:Math.max(.017+.002*cap,thick*(1.02-.86*k+.26*Math.exp(-k*13))))
        }
        tube(batch,branch,taper,t<.18||broad?5:t<.61?4:3,wood,a)
      }else{
        for(let k=0;k<4;k++)branch.push(spine[steps-3+k])
      }
      const roll=r(0,tau)
      for(let k=0;k<4;k++){
        const tilt=a+(k%2?1:-1)*r(.39,1.28)+(terminal?k*1.57:0)
        const f=terminal?k*.8+r(.22,.59):k+(k===3?r(.84,1):r(.44,.99))
        const p=branch[Math.floor(f)].clone().lerp(branch[Math.ceil(f)],f%1)
        const w=h*r(.094,.156)*(1-.29*t)
        const height=h*r(.122,.187)*(1-.32*t)
        const slope=r(.22,.98)*(k===3?.51:1)
        const turn=roll+k*1.53+r(-.48,.48)
        const light=(.7+t*.66)*r(.76,1.31)
        const direction=polar(tilt,sin(slope),cos(slope))
        const q=new T.Quaternion().setFromUnitVectors(up,direction)
          .multiply(new T.Quaternion().setFromAxisAngle(up,turn))
        batch.sprays.push({matrix:trainedSpray(new T.Matrix4().compose(p,q,vec(w,height,w)),p),
          color:green.clone().multiplyScalar(light)})
        // The bare joint of a windward leader can fall below a pixel
        // against the sky. One younger lateral at the same node bridges
        // the short distance up to its first pair of scale leaves.
        if(k===3&&p.y>h*.845){
          const facing=q.clone().multiply(new T.Quaternion().setFromAxisAngle(up,1.35+.41*sin(j)))
          const reach=.4+.039*cos(phase+j)
          const scale=vec(.394*w,reach*height,.394*w)
          batch.sprays.push({matrix:trainedSpray(new T.Matrix4().compose(p,facing,scale),p),
            color:green.clone().multiplyScalar(light*.91)})
        }
      }
    }
  }
  const frond=fronds()
  const sprout=frond.attributes.position,corner=vec()
  function finish(){
    const leaves=windMaterial(new T.MeshLambertMaterial({
      map:foliageMap(),alphaTest:.27,alphaToCoverage:true,side:T.DoubleSide,vertexColors:true
    }),'bamboo')
    const bark=fibrousBark()
    const wood=new T.MeshLambertMaterial({map:bark,bumpMap:bark,bumpScale:.031,vertexColors:true})
    for(const [id,batch] of groups){
      const trunk=new T.Mesh(geometry(batch.position,batch.uv,batch.rgb,batch.indices),wood)
      trunk.name='林木 · cypress bark '+id
      const mesh=new T.InstancedMesh(frond,leaves,batch.sprays.length)
      mesh.name='林木 · cypress foliage '+id
      for(const [i,s] of batch.sprays.entries()){
        mesh.setMatrixAt(i,s.matrix)
        mesh.setColorAt(i,s.color)
      }
      trunk.castShadow=trunk.receiveShadow=mesh.castShadow=mesh.receiveShadow=true
      scene.add(trunk,mesh)
    }
  }
  return {plant,finish}
}
