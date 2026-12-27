import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {waterY,inPond,onDeck} from './plan.js'
import {rng} from './textures.js'
import {shoreSample} from './drift.js'
import {loadShore} from './shore.js'
import {riverbed} from './shallows.js'

import {populate,trace} from './koi.js'
export {pools} from './koi.js'

export async function loadPond(){
  const [carp,field]=await Promise.all([
    new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/carp.glb'),
    loadShore()
  ])
  return {geometry:carp.scene.getObjectByName('Koi').geometry,field}
}

// All fish share the same editable model. A travelling curvature wave starts
// behind the rigid skull. The outermost tail rays have the longest lever arm.
const vertebrae=`
uniform float clock;
attribute float strokePower;
varying vec3 original,shade,axis;
varying float key,depth;
varying vec3 looking,along;
varying vec2 tissue;
void main(){
  original=position;
  tissue=uv;
  shade=color.rgb;
  key=instanceColor.x;
  vec3 p=position;
  float dist=max(.0,.133-p.x);
  float a=instanceColor.y-11.2*dist;
  float turn=instanceColor.z;
  float stroke=strokePower;
  p.z+=dist*dist*(.38*stroke*sin(a)+.89*turn);
  p.z+=.0021*sin(4.7*clock+key)*sign(p.z)*smoothstep(.06,.132,p.x)*(1.-smoothstep(.132,.159,p.x));
  p.y-=.0028*(.5+.5*cos(3.5*clock+key))*smoothstep(.193,.226,p.x);
  p.y+=smoothstep(.046,.08,abs(p.z))*.015*cos(a+1.17)*smoothstep(.012,.105,p.x);
  vec3 n=normal;
  float slope=(.76*dist*sin(a)-4.25*dist*dist*cos(a))*stroke+1.78*turn*dist;
  n.x+=n.z*slope;
  axis=normalize(mat3(instanceMatrix)*n);
  along=normalize(mat3(instanceMatrix)*vec3(1.,0.,-slope));
  vec4 q=instanceMatrix*vec4(p,1.);
  depth=-.36-q.y;
  // Apparent depth decreases at oblique angles. Approximate the crossing
  // point on the plane with Snell's law before resolving small wave slopes.
  vec3 V=normalize(cameraPosition-q.xyz);
  looking=V;
  q.y=-.36-depth*(.751*max(.0,V.y)/sqrt(.436+.564*V.y*V.y));
  gl_Position=projectionMatrix*viewMatrix*q;
}`
// Refract the directions entering the water from above. The lighting
// outside the pond, cast shadows and pond tint are applied by the water.
const submerged=`
varying vec3 original,shade,axis,along,looking;
varying float key,depth;
varying vec2 tissue;
uniform vec3 sunDirection;
uniform float rain,clearSun,morning,evening;
vec3 insideWater(vec3 d){
  vec2 xz=.751*d.xz;
  return vec3(xz.x,sqrt(max(.001,1.-dot(xz,xz))),xz.y);
}
float beam(){
  return clearSun*(1.-rain*.86);
}
vec3 lightAxis(){
  // At a time-of-day handoff both the outgoing and incoming sun vanish
  // into the diffuse sky. Rain broadens and cools this same light.
  return insideWater(normalize(mix(vec3(.0,1.,.0),sunDirection,beam())));
}
vec3 tint(){
  vec3 warm=morning*vec3(.065,-.037,-.171)+evening*vec3(.143,-.142,-.317);
  return vec3(1.)+beam()*warm+rain*vec3(-.036,.003,.065);
}
float transmission(){
  return exp(-3.6*max(.03,depth));
}
vec3 variety(vec3 p,float motif){
  float spot=sin(42.*p.x+key+1.97*sin(p.z*47.))+cos(67.*p.z+1.7*key+sin(p.x*89.));
  spot+=.23*sin(97.*p.x-142.*p.y+key)+.14*cos(p.z*291.+p.x*179.);
  spot+=.053*sin(dot(p,vec3(210.,290.,437.))+key)*cos(860.*p.x+.49*key);
  vec3 ivory=vec3(.945,.894,.767),vermilion=vec3(.97,.09,.013);
  vec3 pigment=mix(ivory,vermilion,smoothstep(-.16,.117,spot));
  if(motif<.28){
    float hue=.5+.5*sin(key*2.71);
    pigment=mix(vec3(.89,.259,.017),vec3(1.,.738,.12),.405+.287*hue+.128*spot);
  }else if(motif>.78){
    float ebony=sin(36.*p.x-30.*p.z+key)+.19*spot;
    pigment=mix(pigment,vec3(.027,.04,.036),smoothstep(.62,.935,ebony));
  }
  return pigment;
}
`

const scales=submerged+`
void main(){
  vec3 p=original;
  float motif=fract(key*.371);
  vec3 pigment=variety(p,motif);
  vec3 N=normalize(axis);
  vec3 sun=lightAxis();
  vec3 eye=insideWater(normalize(looking));
  vec3 halfRay=normalize(sun+eye);
  float direct=beam();
  // A trailing, notched edge overlaps the next scale. The rows wrap
  // around the shoulder and contract towards the base of the tail.
  float dorsal=p.y-mix(.010,.001,smoothstep(-.182,.027,p.x));
  vec2 rows=vec2((.14-p.x)*(87.+6.*smoothstep(-.01,.15,-p.x)),
                 atan(p.z,.838*dorsal)*4.775+.5);
  rows.x+=.09*sin(1.06*rows.y+.41*rows.x)+.061*cos(1.03*rows.x+.798*rows.y);
  rows.y+=.161*sin(p.x*28.+key)+.085*cos(p.x*76.+4.*p.z);
  float footprint=max(length(dFdx(rows)),length(dFdy(rows)));
  float detail=1.-smoothstep(.18,.825,footprint);
  float side=fract(rows.y)-.5;
  float stagger=.5*mod(floor(rows.y),2.);
  float x=rows.x+stagger-.427*sqrt(max(.0,1.-3.92*side*side));
  x+=.011*sin(rows.x*7.1+side*13.7+key);
  float edge=fract(x+.5)-.5;
  // Keep pigment and roughness constant across a scale. Their boundary
  // coincides with the overlap, even when the fish turns in sunlight.
  float seed=fract(37.23*sin(5.21*floor(x)+19.88*floor(rows.y)+key));
  float centre=fract(x)-.5;
  float seam=exp(-129.*edge*edge);
  float lip=exp(-171.*(edge+.105)*(edge+.105));
  float amount=detail*(1.-smoothstep(.118,.147,p.x))*smoothstep(-.178,-.108,p.x);
  vec3 across=normalize(cross(N,along)+vec3(0.,.000001,0.));
  N=normalize(N+amount*(along*(.073*centre+.14*lip-.112*seam)+across*(.147*side+.086*(seed-.5))));
  float gleam=pow(max(.0,dot(halfRay,N)),31.);
  float viewCos=clamp(dot(eye,N),.0,1.);
  float satin=pow(viewCos,5.);
  float pearl=.5+.5*sin(27.*p.x+7.*N.x+39.*p.z+seed);
  // Ragged concentric growth lines disappear before they become sub-pixel.
  float core=exp(-15.*side*side-19.*centre*centre);
  float lines=cos(31.*centre+seed*17.+sin(17.*side+key));
  float layer=1.+amount*(-.166*seam+.124*lip+.232*(seed-.5)-.074*abs(side)
    -.086*core+.045*lines*(1.-smoothstep(.04,.098,footprint)));
  float strength=motif<.28 ? .228 : .139;
  pigment*=mix(vec3(1.),vec3(.96,.855,.628),.24*seam*amount);
  pigment+=amount*lip*(.025+.069*pearl)*vec3(1.,.91,.62);
  // The operculum curves around the cheek, ending above the pectoral fin.
  float cheek=abs(p.z);
  float flank=.135+.012*smoothstep(.012,.042,p.y)-.0031*sin(72.*p.y);
  float cover=p.x-flank;
  float gill=exp(-cover*cover*217000.)*smoothstep(.012,.031,cheek);
  float fold=exp(-pow(abs(cover-.003)*397.,2.))*smoothstep(.014,.033,cheek);
  vec2 pore=(vec2(p.x,cheek)-vec2(.208,.015))*vec2(461.,702.);
  pore.y+=pore.x*.58-.23*pore.x*pore.x;
  float nose=length(pore);
  float nostril=(1.-smoothstep(.28,.97,nose))*smoothstep(.007,.015,p.y);
  float nare=exp(-pow(abs(nose-.97)*2.5,2.))*smoothstep(.007,.014,p.y);
  float mouth=exp(-pow(abs(p.y+.011)*478.,2.))*smoothstep(.217,.23,p.x);
  float snout=smoothstep(.18,.215,p.x);
  float upper=p.x-.2274+15.37*cheek*cheek;
  float lipLine=exp(-upper*upper*397000.)*snout;
  float crown=smoothstep(.123,.154,p.x)*(1.-smoothstep(.218,.231,p.x));
  float mottling=sin(123.*p.x+48.*cheek)+.79*sin(517.*cheek+212.*p.x)*sin(407.*p.x);
  float brow=length((vec2(p.x,p.y)-vec2(.1914,.0118))*vec2(114.,137.));
  float lid=exp(-pow(abs(brow-.788)*3.,2.))*smoothstep(.009,.023,cheek);
  float temple=exp(-pow(abs(brow-1.04)*4.,2.))*smoothstep(.011,.019,p.y);
  float seat=exp(-p.z*p.z*67024.)*smoothstep(.015,.036,p.y)
    *smoothstep(-.133,-.091,p.x)*(1.-smoothstep(.082,.11,p.x));
  pigment*=1.-.292*gill+.166*fold-.561*nostril-.413*mouth+.231*nare-.261*seat;
  pigment*=1.+crown*(.053*mottling-.479*lid+.143*temple)-.241*lipLine;
  pigment=mix(pigment,vec3(.875,.494,.326),smoothstep(.225,.231,p.x)*.512);
  vec3 glitter=mix(vec3(1.,.91,.682),vec3(.81,.96,1.),pearl);
  float up=clamp(N.y*.5+.5,.0,1.);
  float lighting=.29+.471*up+.368*max(.0,dot(N,sun))*(.546+.454*direct);
  vec3 fish=pigment*shade*lighting*layer;
  fish+=glitter*strength*(gleam*(.33+.67*direct)+.121*satin)*(1.+amount*(seed-.5)*1.37);
  fish+=vec3(.051,.066,.073)*pow(1.-viewCos,3.)*up;
  float softIris=smoothstep(.044,.159,length(fwidth(tissue)));
  if(tissue.x>=2.&&tissue.x<=3.){
    vec2 local=(tissue-vec2(2.5,.5))*2.;
    float r=length(local);
    float glints=cos(41.*atan(local.x+1.e-6,local.y)+7.*r)*.5*(1.-softIris)+.5;
    vec3 irisTint=motif<.28?vec3(.951,.583,.167):vec3(.837,.799,.651);
    vec3 iris=mix(vec3(.201,.091,.018),irisTint,glints*.524+.341);
    iris=mix(iris,vec3(.066,.025,.009),smoothstep(.607,.719,r));
    float pupil=1.-smoothstep(.424,.498,r);
    vec3 lens=mix(iris,vec3(.004,.009,.012),pupil)*(.414+.49*up);
    vec2 spark=local-vec2(.179,.316);
    lens+=.884*exp(-64.*dot(spark,spark))+.174*gleam;
    lens+=vec3(.082,.104,.109)*smoothstep(.15,.61,local.y)*pupil;
    fish=mix(lens,fish,smoothstep(.672,.848,r));
  }else if(tissue.x>3.)fish=shade*(.62+.38*up);
  float opacity=transmission()*.965;
  gl_FragColor=vec4(fish*tint()*opacity,opacity);
}`

// Blend the translucent membrane over the previously drawn scales. The
// dorsal fin can overlap the back without replacing it with pond water.
const fins=submerged+`
void main(){
  vec3 normal=normalize(axis);
  vec3 sun=lightAxis();
  vec3 halfRay=normalize(sun+insideWater(normalize(looking)));
  float shine=pow(abs(dot(halfRay,normal)),14.);
  float motif=fract(key*.371);
  float t=tissue.y;
  float kind=floor((tissue.x-8.)/24.);
  float phase=tissue.x+.157*sin(tissue.x*1.339)*sin(3.14159*t);
  float branch=.241*smoothstep(.244+.165*cos(phase*1.34),.984,t);
  float d=abs(fract(phase+.5)-.5);
  float line=abs(d-branch);
  float fade=1.-smoothstep(.15,.85,fwidth(phase));
  float rib=mix(.23,exp(-line*line*(63.+212.*t)),fade);
  rib*=.859+.163*cos(2.65*phase)+.099*fade*cos(t*94.+phase);
  float fringe=smoothstep(.936,1.,t);
  vec3 margin=motif<.28?vec3(.96,.84,.65):vec3(.929,.922,.846);
  vec3 colour=mix(variety(original,motif),margin,.171+.582*t);
  colour*=.47+.42*abs(dot(normal,sun))*(.577+.423*beam());
  colour+=vec3(.151,.142,.092)*(rib+.48*shine);
  float density=.181+.32*(1.-t)+(.317-.041*t)*rib+.144*fringe;
  density+=.035*sin(phase*1.32+key+2.7*t);
  if(kind==2.)density+=.104;
  if(kind==3.)density+=.153;
  float opacity=transmission()*density;
  gl_FragColor=vec4(colour*tint()*opacity,opacity);
}`

function surfaces(geometry){
  const {uv}=geometry.attributes
  const ids=geometry.index.array
  const scales=[],fins=[]
  for(let i=0;i<ids.length;i+=3){
    const to=uv.getX(ids[i])>=8?fins:scales
    to.push(ids[i],ids[i+1],ids[i+2])
  }
  ids.set(scales)
  ids.set(fins,scales.length)
  geometry.clearGroups()
  geometry.addGroup(0,scales.length,0)
  geometry.addGroup(scales.length,fins.length,1)
}

export function school(renderer,water,{geometry,field},small){
  const rt=new T.WebGLRenderTarget(1,1)
  const world=new T.Scene(),swimmers=populate(),motion={}
  const clock={value:0}
  const {sunDirection,rain,clearSun,morning,evening}=water.material.uniforms
  const shared={uniforms:{clock,sunDirection,rain,clearSun,morning,evening},side:T.DoubleSide,
    vertexColors:true,vertexShader:vertebrae}
  const body=new T.ShaderMaterial({...shared,fragmentShader:scales})
  const film=new T.ShaderMaterial({...shared,fragmentShader:fins,transparent:true,
    forceSinglePass:true,depthWrite:false,blending:T.CustomBlending,
    blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor})
  const material=[body,film]
  surfaces(geometry)
  const strength=new T.InstancedBufferAttribute(new Float32Array(swimmers.length),1)
  geometry.setAttribute('strokePower',strength)
  const fish=new T.InstancedMesh(geometry,material,swimmers.length)
  fish.frustumCulled=false
  fish.name='鲤群'
  world.add(fish)
  const unit=new T.Object3D(),clear=new T.Color(),viewport=new T.Vector4(),tone=new T.Color()
  const u=water.material.uniforms
  u.footprint={value:field}
  u.gravel={value:riverbed()}
  u.underwater={value:rt.texture}
  u.invPixels={value:new T.Vector2(1,1)}
  u.fishPresent={value:0}
  u.fishCount={value:0}
  u.fishBodies={value:Array.from({length:10},()=>new T.Vector4())}
  u.fishDirections={value:Array.from({length:10},()=>new T.Vector4())}
  u.wakeAxes={value:Array.from({length:4},()=>new T.Vector2())}
  u.wakes={value:Array.from({length:4},()=>new T.Vector4())}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const inProbe=import.meta.env.DEV && new URLSearchParams(location.search).has('probes')
  return (view,dt)=>{
    if(inProbe)return
    if(!reduced.matches)clock.value+=dt
    const eye=view.position,t=clock.value
    let n=0,rings=0,near=0
    for(const ring of u.wakes.value)ring.set(0,0,0,0)
    for(const f of swimmers){
      const {x,z,seed,y,scale}=f
      if((eye.x-x)**2+(eye.z-z)**2>18**2)continue
      const {dx,dz,speed,beat,bend}=trace(f,t,motion)
      unit.position.set(motion.x,waterY-motion.depth,motion.z)
      unit.rotation.set(.14*bend,Math.atan2(-dz,dx),motion.tilt,'YXZ')
      unit.scale.setScalar(scale)
      unit.updateMatrix()
      if((unit.position.x-eye.x)**2+(unit.position.z-eye.z)**2<10**2&&near<10){
        const swing=.053*motion.strength*Math.sin(beat-3.94)+.089*bend
        u.fishBodies.value[near].set(unit.position.x,unit.position.z,waterY-unit.position.y,scale)
        u.fishDirections.value[near].set(dx,dz,swing,speed)
        near++
      }
      if(y<.18&&rings<4){
        u.wakeAxes.value[rings].set(dx,dz)
        const pulse=.18+.82*Math.pow(Math.max(0,Math.cos(1.64*t+seed)),4)
        u.wakes.value[rings++].set(unit.position.x,unit.position.z,1.48*t+seed,Math.min(1,pulse*5.*speed))
      }
      fish.setMatrixAt(n,unit.matrix)
      fish.setColorAt(n,tone.setRGB(seed,beat%(Math.PI*2),bend))
      strength.setX(n,motion.strength)
      n++
    }
    u.fishCount.value=near
    fish.count=n
    u.fishPresent.value=n?1:0
    if(!n)return
    strength.needsUpdate=true
    fish.instanceMatrix.needsUpdate=fish.instanceColor.needsUpdate=true
    const oldTarget=renderer.getRenderTarget(),shadows=renderer.shadowMap.needsUpdate
    renderer.getDrawingBufferSize(u.invPixels.value)
    const {x:w,y:h}=u.invPixels.value
    u.invPixels.value.set(1/w,1/h)
    const ratio=Math.min(.73,(small?520:1050)/Math.max(w,h))
    rt.setSize(Math.ceil(w*ratio),Math.ceil(h*ratio))
    const a=renderer.getClearAlpha()
    renderer.getClearColor(clear)
    renderer.getViewport(viewport)
    renderer.setClearColor(0,0)
    renderer.shadowMap.needsUpdate=false
    renderer.setRenderTarget(rt)
    renderer.render(world,view)
    renderer.setRenderTarget(oldTarget)
    renderer.setViewport(viewport)
    renderer.setClearColor(clear,a)
    renderer.shadowMap.needsUpdate=shadows
  }
}

// A handful of very small curled leaves on the water give the viewer a scale
// for the short waves. They drift within a few centimetres of their anchor.
export function flotsam(scene,timer,field){
  const r=rng(7611),dummy=new T.Object3D()
  const g=new T.BufferGeometry(),points=[],indices=[],rgb=[]
  for(let i=0;i<=8;i++){
    const t=i/8,x=t-.5,width=Math.pow(Math.sin(Math.PI*t),.84)*.084
    for(let j=-1;j<=1;j++){
      points.push(x,Math.abs(j)*width*.28+.12*x*x-.0028,.053*Math.sin(t*4)+j*width)
      const val=j===0?1.26:j>0?.93:.63
      rgb.push(val,val,val)
    }
    if(i>0)for(let j=0;j<2;j++){
      const a=(i-1)*3+j
      indices.push(a,a+1,a+4,a,a+4,a+3)
    }
  }
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.pondTime=timer
    shader.vertexShader='uniform float pondTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 place=instanceMatrix[3].xz;
      float phase=dot(place,vec2(1.03,1.27))+.44*pondTime;
      float angle=.34*sin(phase);
      transformed.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*transformed.xz;
      transformed.xz+=vec2(.38*sin(phase),.24*cos(.8*phase));
    `)
  }
  const collection=new T.InstancedMesh(g,mat,1500)
  collection.name='浮叶'
  collection.receiveShadow=true
  let n=0
  for(let i=0;i<1156;i++){
    const x=-68+102*r(),z=-29+62*r()
    if(!inPond(x,z)||onDeck(x,z,.14))continue
    if(field&&shoreSample(field,x,z)<.169)continue
    dummy.position.set(x,waterY,z)
    dummy.scale.setScalar(.057+.083*r())
    dummy.rotation.y=6.283*r()
    dummy.updateMatrix()
    collection.setMatrixAt(n,dummy.matrix)
    collection.setColorAt(n,new T.Color([0x907b2e,0x6b7425,0x926324,0xaa963d][i%4]))
    n++
  }
  collection.count=n
  scene.add(collection)
}
