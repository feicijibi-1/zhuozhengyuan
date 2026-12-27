import * as T from 'three'
import { inscription,tabletFace } from './inscriptions.js'
import { rng } from './textures.js'

// Hand-built relief based on accounts of the entrance's three carved bands.
// The flower and bird motifs are an interpretation, not a tracing. One
// shared pair of maps supplies both raking highlights and the deeper cuts.
const {sin,cos,abs,max,min,PI}=Math
function panelMaps(){
  const W=1024,H=192,relief=new Float32Array(W*H),random=rng(672312)
  function dab(x,y,rx,ry,angle,z,dz=1){
    const c=cos(angle),s=sin(angle)
    const w=abs(c)*rx+abs(s)*ry,h=abs(c)*ry+abs(s)*rx
    for(let j=max(0,Math.floor(y-h));j<=min(H-1,y+h);j++){
      for(let i=max(0,Math.floor(x-w));i<=min(W-1,x+w);i++){
        const a=((i-x)*c+(j-y)*s)/rx,b=((j-y)*c-(i-x)*s)/ry
        const d=1-a*a-b*b
        if(d>0)relief[i+W*j]=max(relief[i+W*j],z+dz*Math.sqrt(d))
      }
    }
  }
  function stroke(points,r0,r1,z,dz=1){
    const [a,b,c]=points
    const n=Math.ceil((Math.hypot(a[0]-b[0],a[1]-b[1])+Math.hypot(b[0]-c[0],b[1]-c[1]))*.76)
    for(let i=0;i<=n;i++){
      const t=i/n,k=1-t,r=r0*k+r1*t
      const p=axis=>k*k*a[axis]+2*k*t*b[axis]+t*t*c[axis]
      dab(p(0),p(1),r,r,0,z,dz)
    }
  }
  function flower(x,y,r){
    for(let j=0;j<7;j++){
      const a=j*PI*2/7+.32,c=cos(a),s=sin(a)
      dab(x+r*c*.59,y+r*s*.59,r*.47,r*.284,a,1.32,1.21)
      dab(x+r*c*.52,y+r*s*.52,r*.369,r*.049,a,2.26,.63)
    }
    dab(x,y,r*.31,r*.31,0,2.67,.922)
    dab(x,y,r*.142,r*.142,0,3.43,.526)
  }
  function leaf(x,y,a,r){
    const c=cos(a),s=sin(a),px=x+c*r,py=y+s*r
    dab(px,py,r,r*.313,a,.744,.964)
    dab(px,py,r*.871,1.095,a,1.208,.893)
  }
  function bird(x,y,sign){
    const at=(a,b)=>[x+sign*a,y+b]
    for(let j=0;j<3;j++){
      const d=j*9
      stroke([at(-8,3),at(-47,-4-d),at(-96,-21-d)],6,1.12,1.662-.19*j)
    }
    dab(x,y,39,20,-sign*.094,1.53,1.21)
    dab(...at(24,13),18.6,17.2,0,1.83,1.38)
    stroke([at(37,11),at(51,12),at(62,8)],5,.842,1.986)
    dab(...at(28,18),3.515,3.514,0,3.48,.583)
    dab(...at(-6,4),28,13,sign*.179,2.447,.834)
    for(let j=0;j<5;j++)stroke([at(11,.3+j*2),at(-6,9-j),at(-41,-14+j*4)],2,.831,2.784-j*.091,.73)
    for(const a of [-13,2])stroke([at(a,-13),at(a-4,-22),at(a+1,-31)],1.88,1.118,1.436)
  }
  stroke([[0,66],[116,149],[268,65]],8,5.4,.411)
  stroke([[204,94],[358,27],[512,74]],6.48,4.2,.726)
  stroke([[0,81],[57,10],[176,35]],5.53,1.45,.406)
  stroke([[188,93],[256,143],[363,124]],4.35,1.03,.777)
  stroke([[69,101],[113,157],[187,154]],4.631,1.3,.642)
  stroke([[403,56],[449,126],[516,133]],3.7,1,.534)
  for(const [x,y,k,r] of [
    [31,88,1.42,29],[54,51,-.69,17],[74,103,.087,26],[96,127,2.137,21],
    [153,101,-.42,25],[157,151,-.59,24],[185,87,-1.12,21],[225,73,-1.71,26],
    [241,118,1.44,20],[253,122,-.53,28],[291,62,2.66,23],[338,61,-.67,25],
    [313,128,.653,22],[351,56,.728,22],[432,64,-.753,19],[455,111,1.3,23],
    [472,117,-.47,23],[374,57,-2.119,21],[481,64,-2.74,25]
  ])leaf(x,y,k,r)
  for(const [x,y,r] of [[81,121,23],[151,46,22],[228,120,28],[320,129,19],[432,63,23],[480,141,18]])flower(x,y,r)
  bird(391,99,-1)
  for(let j=0;j<H;j++)for(let i=0;i<W/2;i++){
    relief[W*(j+1)-i-1]=relief[j*W+i]
  }
  flower(512,111,33)
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const edge=min(j,H-1-j)
    relief[W*j+i]+=max(0,1-abs(edge-8)/2)*2.27+max(0,1-abs(edge-15)/3)*1.55
  }
  const map=new Uint8Array(W*H*4),normals=new Uint8Array(map.length)
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const k=j*W+i,l=relief[k]
    const x=relief[k-(i>0?1:0)]-relief[k+(i<W-1?1:0)]
    const y=relief[k-(j>0?W:0)]-relief[k+(j<H-1?W:0)]
    const n=125/Math.hypot(x,y,1.6)
    const cast=max(0,(relief[k+3*W-2]||0)-l)
    const grit=12*(random()-.5)+5*sin(.026*i+.081*j)
    const tone=92+grit+min(l,3.3)*17-10.5*cast
    map.set([tone-2,tone+1,tone,255],k*4)
    normals.set([128+x*n,128+y*n,128+1.6*n,255],k*4)
  }
  function texture(data){
    const tex=new T.DataTexture(data,W,H)
    tex.magFilter=T.LinearFilter
    tex.minFilter=T.LinearMipmapLinearFilter
    tex.anisotropy=6
    tex.wrapS=T.RepeatWrapping
    tex.generateMipmaps=tex.needsUpdate=true
    return tex
  }
  const clay=texture(map)
  clay.name='旧砖 · 折枝花鸟'
  clay.userData.stoneFinish=true
  clay.colorSpace=T.SRGBColorSpace
  return new T.MeshStandardMaterial({name:'花鸟浅刻',map:clay,normalMap:texture(normals),
    vertexColors:true,roughness:.863,normalScale:new T.Vector2(.927,.936)})
}

function gildedStone(title){
  const m=inscription(title).clone()
  if(!m.isMeshStandardMaterial)return m
  // Preserve the lettering and relief of the inscription. Replace only the
  // lacquer surrounding the gilding with a matte, worn, grey brick field.
  m.customProgramCacheKey=()=> 'entrance-tablet'
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',[
      '#include <roughnessmap_fragment>',
      '#ifdef USE_MAP',
      ' {',
      '   float gold=smoothstep(.046,.375,sampledDiffuseColor.r);',
      '   float grit=texture2D(roughnessMap,vRoughnessMapUv).g-.87;',
      '   float v=sampledDiffuseColor.g*1.8+.058*grit;',
      '   vec3 slab=vec3(.069,.075,.073)+vec3(v);',
      '   diffuseColor.rgb=mix(slab,diffuseColor.rgb*vec3(1.09,1.12,.91),gold);',
      '   roughnessFactor=mix(.877,roughnessFactor,gold);',
      ' }',
      '#endif'
    ].join('\n'))
  }
  return m
}

// Mitred fillets around each tablet are solid. The dark recess is followed
// by a raised arris and a lighter narrow edge where the stone catches sun.
function rim(f,x,y,z,w,h,t,depth,shade){
  const {stone,face}=f
  const outer=[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]]
  const inner=outer.map(([u,v])=>[u+Math.sign(x-u)*t,v+Math.sign(y-v)*t,z+depth])
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    face(stone,[outer[i],outer[j],inner[j],inner[i]],shade,null,i===2?.856:i===0?1.113:1)
  }
}

export function entranceCarving(f){
  const ornament=panelMaps()
  function plaque(x,y,z,w,h,title){
    const t=h*.112
    f.box(x,y,z+.042,w,h,.086,0x747974)
    const profiles=[[0,.087,.199,0x464c4b],[.199,.122,.267,0xaeb0a9],
      [.466,.122,.188,0x898c84],[.654,.098,.189,0x535854],[.843,.11,.177,0x8f948f]]
    for(const [i,[inset,depth,width,tone]] of profiles.entries()){
      const next=profiles[i+1]?.[1]??.113
      rim(f,x,y,z+depth,w-inset*2*t,h-inset*2*t,t*width,next-depth,tone)
    }
    const mesh=new T.Mesh(tabletFace(w-2*t,h-2*t),gildedStone(title))
    mesh.name='门额 · '+title
    mesh.position.set(x,y,z+.113)
    mesh.receiveShadow=true
    f.joinery.add(mesh)
  }
  function lintel(x,y,z,w,h,times){
    f.box(x,y,z+.041,w+.227,h+.102,.106,0x616865)
    rim(f,x,y,z+.081,w+.173,h+.114,.039,.063,0x9c9d96)
    rim(f,x,y,z+.144,w+.095,h+.036,.024,-.031,0x787d76)
    f.face(ornament,[[x-w/2,y-h/2,z+.119],[x+w/2,y-h/2,z+.119],
      [x+w/2,y+h/2,z+.119],[x-w/2,y+h/2,z+.119]],0xffffff,[0,0,times,0,times,1,0,1])
    for(const d of [-1,1]){
      f.box(x+d*(w/2+.032),y,z+.126,.065,h+.006,.044,0x838682)
      f.box(x,y+d*(h/2+.011),z+.117,w+.087,.022,.051,0x737972)
    }
  }
  plaque(0,4.354,.792,2.973,1.033,'拙政園')
  lintel(0,5.111,.791,7.329,.356,4)
  for(const s of [-1,1]){
    plaque(s*7.41,3.145,.617,1.393,.698,s<0?'疏朗':'淡泊')
    lintel(s*7.41,3.755,.616,3.295,.247,2.5)
  }
}

// A laid square rotated by 45 degrees reads as a diamond. The joint
// width is in metres and is filtered by screen footprint, so the facade
// does not crawl between the entry view and arm's length.
export function dressedBrick(m){
  m.name='门庭 · 磨砖细作'
  m.normalScale.setScalar(.243)
  const prior=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>key+'-entrance-brick'
  m.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    const vary='varying vec2 vDiamond;\n'
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vDiamond=position.xy;')
    shader.fragmentShader=vary+shader.fragmentShader.replace('#include <normal_fragment_maps>',[
      '#include <normal_fragment_maps>',
      '#ifdef USE_MAP',
      ' {',
      '  vec2 p=vDiamond;',
      '  vec2 tile=vec2(p.x+p.y,p.x-p.y)/.526+.5;',
      '  vec2 footprint=max(vec2(.00032),fwidth(tile)*.372);',
      '  vec2 edge=abs(fract(tile+.5)-.5)*.372;',
      '  vec3 seed=fract(floor(tile.yxy)*vec3(.138,.165,.312));',
      '  seed+=dot(seed,seed.zxy+17.123);',
      '  vec2 shade=fract((seed.xx+seed.yz)*seed.zy)-.5;',
      '  float noise=sampledDiffuseColor.r-.46;',
      '  vec2 gap=vec2(.00453+.0021*noise);',
      '  vec2 mort=clamp(.5+(gap-edge)/footprint,0.,1.)-clamp(.5+(-gap-edge)/footprint,0.,1.);',
      '  float joint=max(mort.x,mort.y);',
      '  float f=min(footprint.x,footprint.y);',
      '  float wear=(1.-smoothstep(.002,.011,min(edge.x,edge.y)))*(1.-smoothstep(.006,.031,f));',
      '  float mineral=texture2D(map,vMapUv*.273-.331).r-.4;',
      '  float openBase=1.-smoothstep(.44,.798,p.y+.119*mineral+.044*noise+.026*sin(p.x*7.067));',
      '  float course=abs(p.x)<5.14?5.51:3.878;',
      '  float drops=texture2D(map,vMapUv*vec2(1.86,.31)).r;',
      '  float weather=smoothstep(-.72,.042,p.y-course+.28*drops);',
      '  float patina=1.-(.098+.288*drops)*weather-.068*openBase;',
      '  vec3 clay=vec3(1.+.088*shade.y,1.,1.-.08*shade.y);',
      '  clay*=1.+.212*shade.x+.153*mineral-.438*noise;',
      '  clay*=1.-openBase*vec3(.155,.067,.193);',
      '  diffuseColor.rgb*=patina*clay*(1.+wear*.093-joint*.629);',
      '  roughnessFactor=clamp(roughnessFactor+.056*joint+.132*mineral,.62,.982);',
      '  float depth=.00113*wear+.00142*joint;',
      '  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);',
      '  vec3 a=cross(dy,normal),b=cross(normal,dx);',
      '  float det=dot(a,dx);',
      '  normal=normalize(normal+sign(det)*(a*dFdx(depth)+b*dFdy(depth))/max(.0000001,abs(det)));',
      ' }',
      '#endif'
    ].join('\n'))
  }
  return m
}
