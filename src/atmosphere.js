import * as T from 'three'
import {Water} from 'three/addons/objects/Water.js'
import {waterY} from './plan.js'
import {makeWaterGate} from './water-gate.js'
import {animateWind,breezeField,breezeUniforms} from './wind.js'
import {rainfall,impactField} from './rain.js'
import {moisture} from './moisture.js'
import {direction,suns} from './sun.js'
import {fromSun,skyYaw,sunlight} from './skylight.js'
import {shallowLight} from './shallows.js'
import {school,flotsam} from './pond.js'
import {plantContact} from './stem-contact.js'
import {floatingRafts} from './drift.js'

// Shared continuous value noise for the sky and the wind-ruffled reflection.
const noise = `
float hash21(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise2(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
             mix(hash21(i+vec2(0,1)),hash21(i+vec2(1)),f.x),f.y);
}
`
const skyFragment=`
uniform float time,night,rain,cloudPhase;
uniform vec3 horizon,zenith;
uniform sampler2D panorama;
uniform float yaw,morning,evening,clearSun;
uniform vec3 riseDirection,setDirection;
uniform vec3 sunPosition;
varying vec3 world;
${noise}

vec3 lookupSky(vec3 d,float offset){
  vec2 uv=vec2((atan(d.z,d.x)+offset)*.159154943+.5,
               asin(clamp(d.y,0.,1.))*.636619772);
  // Choose the short derivative across the longitude wrap. Averaging a
  // whole hemisphere at this seam leaves an obvious stripe during a pan.
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=floor(dx.x+.5);
  dy.x-=floor(dy.x+.5);
  vec3 encoded=textureGrad(panorama,uv,dx,dy).rgb;
  return (exp2(encoded*7.6)-1.)/16.;
}
vec3 advect(vec3 ray,vec3 source,vec2 drift){
  // The solar disc in the capture and the shadow-casting light stay aligned.
  float away=smoothstep(.0004,.22,1.-dot(ray,source));
  return normalize(ray+ray.y*away*vec3(drift.x,0.,drift.y));
}
float wisps(vec2 x,float t){
  mat2 m=mat2(1.81,1.03,-1.03,1.81);
  float v=.463*noise2(x);
  x=m*x+5.27;
  v+=.269*noise2(x+vec2(.003,.002)*t);
  x=m*x-16.17;
  v+=.151*noise2(x);
  x=m*x+24.61;
  v+=.079*noise2(x-vec2(.013,.016)*t);
  return v+.038*noise2(m*x);
}

vec3 nightSky(vec3 ray,float v,float veil,float cloud){
  vec3 high=mix(horizon,zenith,smoothstep(.0,.82,pow(v,.77)));
  vec3 direction=normalize(vec3(.95,.432,-.095));
  vec3 right=normalize(cross(direction,vec3(0.,1.,0.)));
  vec3 up=cross(right,direction);
  vec2 lunar=vec2(dot(ray,right),dot(ray,up))/.00665;
  float r=length(lunar);
  float penumbra=clamp(fwidth(r),.021,.44);
  float moon=max(0.,dot(ray,direction));
  float disc=(1.-smoothstep(1.-penumbra,1.+penumbra,r))*step(.8,moon);
  float maria=noise2(lunar*3.23+4.1)+.35*noise2(lunar*8.3);
  float albedo=.92-.46*smoothstep(.39,.89,maria)+.18*smoothstep(.54,.78,lunar.x);
  float vapour=.19*cloud+.42*veil;
  float trans=(1.-rain)*(1.-.86*vapour);
  float halo=.054*pow(moon,109.)+.07*pow(moon,854.)+.097*pow(moon,9350.);
  vec2 stars=ray.xz/(.76+v)*132.;
  vec2 id=floor(stars);
  vec2 point=.23+.54*vec2(hash21(id),hash21(id+67.));
  float size=clamp(length(fwidth(stars))*.64,.038,.32);
  float gap=length(fract(stars)-point);
  float power=max(0.,hash21(id+13.)-.985)/.015;
  float star=power*power*(1.-smoothstep(0.,size,gap))*.036/size;
  star*=smoothstep(.145,.57,v)*(1.-smoothstep(.96,1.,moon));
  high+=vec3(.013,.015,.018)*vapour*(1.+2.9*pow(moon,36.));
  high+=vec3(.944,.958,1.)*trans*(halo+disc*albedo*1.48+star*(1.-veil));
  return high;
}

// Sunrise and sunset have different directions. Cross-fade their two
// radiances, so switching modes never sends a light streak through the zenith.
vec3 lowSun(vec3 ray,float v,vec3 solar,float w,vec2 drift,float filaments){
  float alignment=clamp(dot(ray,solar),0.,1.);
  vec3 lowDir=advect(ray,solar,drift);
  lowDir=normalize(lowDir*vec3(1.,1.125/max(.01,solar.y),1.));
  vec3 cloud=lookupSky(lowDir,.595-atan(solar.z,solar.x));
  float value=dot(cloud,vec3(.2126,.7152,.0722));
  float cloudBank=smoothstep(.32,.92,value);
  float low=exp(-v*3.36);
  vec3 pale=mix(vec3(.212,.39,.59),vec3(.086,.143,.269),w);
  vec3 warm=mix(vec3(.989,.686,.375),vec3(1.,.373,.123),w);
  vec3 vault=mix(pale,warm,low*(.24+.72*alignment));
  vec3 washed=mix(vec3(.816,.728,.622),vec3(.513,.302,.264),w);
  vault=mix(vault,washed,cloudBank*(.817-.272*low));
  vault*=.42+.775*value/(.278+value);
  vault+=warm*(.129*pow(alignment,7.)+.241*pow(alignment,49.)+
          clearSun*(.602*pow(alignment,890.)+4.8*smoothstep(.999966,.999994,alignment)));
  vault=mix(vault,washed+warm*low*.44,filaments*(.111+.062*alignment));
  return vault;
}
void main(){
  vec3 ray=normalize(world);
  float v=max(.0,ray.y);
  float t=cloudPhase;
  vec2 drift=vec2(.164,.106)*sin(t*.0076)+vec2(-.055,.081)*sin(t*.0058);
  vec2 wind=vec2(.0041,.0031)*t;
  vec2 plane=ray.xz/(.175+v);
  vec2 path=plane+wind;
  float filaments=0.;
  vec3 day=vec3(0.);
  if(rain<.999||night>.001){
    float cloudiness=wisps(path*vec2(1.52,3.81)+3.17,t);
    float wispy=wisps(path*vec2(4.1,12.5)+cloudiness*3.8+wind*.58,t);
    filaments=smoothstep(.4,.745,cloudiness*.49+wispy*.51);
  }
  vec3 d=advect(ray,sunPosition,drift);
  vec3 sky=lookupSky(d,yaw);
  float lum=dot(sky,vec3(.2126,.7152,.0722));
  float bank=smoothstep(.32,.88,lum);
  if(rain<.999){
    day=mix(sky,vec3(lum),.27)*vec3(1.74,2.04,2.12);
    day=day/(1.+day*.498);
    float sun=max(0.,dot(ray,sunPosition));
    day=mix(day,vec3(.71,.79,.825),filaments*(.035+.121*(1.-bank)));
    day+=vec3(1.,.889,.714)*(.219*pow(sun,95.)+clearSun*2.*pow(sun,2240.));
    float warmth=morning+evening;
    if(warmth>.001){
      vec3 ambient=vec3(0.);
      if(morning>.0001)ambient+=morning*lowSun(ray,v,riseDirection,0.,drift,filaments);
      if(evening>.0001)ambient+=evening*lowSun(ray,v,setDirection,1.,drift,filaments);
      day=day*(1.-min(1.,warmth))+ambient/max(1.,warmth);
    }
  }
  // Soften overcast stratus layers for rainy/storm skies so clouds read as
  // misty Jiangnan cover rather than combed diagonal cirrus streaks.
  float stratusB=0.;
  vec3 color=day;
  if(rain>.001){
    float stratusA=wisps(path*vec2(1.45,1.95)+3.17,t);
    stratusB=wisps(path*vec2(2.6,3.1)+stratusA*1.35+wind*.45,t);
    float overcast=clamp(.62*stratusA+.38*stratusB,0.,1.);
    vec3 wet=mix(vec3(.232,.284,.336),vec3(.705,.746,.784),
                 clamp(.28*lum/(.47+lum)+.84*overcast,0.,1.));
    color=mix(day,wet,rain);
  }
  if(night>.001)color=mix(color,nightSky(ray,v,mix(filaments,stratusB*.55,rain),bank),night);
  float warmth=morning+evening;
  color=mix(horizon,color,smoothstep(0.,mix(.22,.097,warmth),v));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}`
const surface=`
uniform sampler2D mirrorSampler,mirrorDepth;
uniform float depthScale;
uniform sampler2D underwater,footprint;
uniform vec2 invPixels;
uniform float fishPresent;
uniform vec4 wakes[4],skimmerImpact;
uniform vec2 wakeAxes[4];
uniform vec3 eye,waterColor,sunDirection;
uniform float clearSun,evening,morning;
uniform float time,night,rain;
varying vec4 mirrorCoord,worldPosition;
#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
#include <fog_pars_fragment>
${noise}
${shallowLight}
${breezeField}
// Spatial derivative of a continuous height field. Each octave travels in a
// slightly different direction, so the reflections wobble without shearing.
vec2 slopeAt(vec2 p){
  vec2 a=floor(p),f=fract(p),s=f*f*(3.-2.*f);
  float a0=hash21(a),b=hash21(a+vec2(1.,0.)),c=hash21(a+vec2(0.,1.)),d=hash21(a+1.);
  return 6.*f*(1.-f)*(vec2(b-a0,c-a0)+(a0+d-c-b)*s.yx);
}
${impactField}
vec3 rings(vec2 p,float now,float pixels){
  vec2 id=floor(p);
  float cycle=rainClock(id,now);
  float age=fract(cycle);
  vec2 v=fract(p)-landing(id,floor(cycle));
  float d=length(v);
  // The packet and its edges stay within the cell. A finite initial
  // impulse widens and decays as the packet travels out from the impact.
  float radial=d-.235*age;
  float taper=1.-smoothstep(.007,.066,abs(radial));
  float damp=(1.-smoothstep(.07,.96,age))*smoothstep(.0,.031,age);
  float phase=radial*145.-.7;
  float ring=sin(phase)*taper*damp;
  float detail=1.-smoothstep(.008,.042,pixels);
  float pin=(1.-smoothstep(.0,.026,d))*(1.-smoothstep(.02,.09,age));
  return vec3(v*ring/max(.004,d),pin+.12*abs(ring))*detail;
}
void main(){
  vec2 p=worldPosition.xz;
  vec3 toEye=eye-worldPosition.xyz;
  float dist=length(toEye);
  vec3 look=toEye/dist;
  vec2 flow=vec2(.32,.19)*time;
  mat2 twist=mat2(.8,.6,-.6,.8);
  vec2 q=twist*p;
  float pixelSpan=max(length(dFdx(p)),length(dFdy(p)));
  float a=noise2(q*.76-.15*flow);
  float b=noise2(p*.283+flow*.09);
  vec2 n=slopeAt(q*vec2(1.72,3.9)+flow)*.012;
  n+=twist*slopeAt(p*vec2(7.5,3.1)-flow.yx*1.34)*.011;
  n+=slopeAt(q*vec2(10.,18.)+flow*2.92)*.007*(1.-smoothstep(.024,.064,pixelSpan));
  n+=twist*slopeAt(p*vec2(30.,25.)-flow*3.25)*.0035*(1.-smoothstep(.013,.043,pixelSpan));
  vec4 atlas=texture2D(footprint,waterUV(p));
  vec3 shore=atlas.rgb;
  // Signed world distance rather than a ring of constant screen width.
  float clearance=(atlas.a*255.-128.)*.002;
  float crisp=1.-smoothstep(.008,.048,pixelSpan);
  float collar=(1.-smoothstep(.002,.04,clearance))*crisp;
  float cover=shore.r;
  float midFade=1.-smoothstep(.032,.11,pixelSpan);
  n+=vec2(.51,1.)*.0065*sin(11.*q.y+9.*b+time*2.65+3.4*a)*midFade;
  n+=vec2(-.69,.54)*.0072*sin(22.*q.x+13.*a+2.2*b-time*3.2)*midFade;
  // Short wind waves are distributed in patches. Filter out frequencies
  // that cannot fit a pixel at grazing angles.
  vec4 phase=vec4(17.58,25.44,42.55,58.82)*q.x+vec4(-2.6,8.4,-16.2,11.4)*q.y;
  phase-=time*vec4(11.74,14.48,19.46,22.74);
  phase+=vec4(8.*a,6.*b,8.*b+4.*a,13.*a);
  vec4 wave=cos(phase)*vec4(.005,.004,.003,.0019)*
    (1.-smoothstep(vec4(.3),vec4(2.9),pixelSpan*vec4(18.,27.,45.,60.)));
  n+=vec2(dot(wave,vec4(.78,.95,.52,.91)),dot(wave,vec4(-.72,-.33,-.93,-.48)))*(.15+1.9*b);
  // The same moving fronts that bend the willows and stems modulate
  // long waves and the packet of wind ripples. Calm water in the lee
  // of the stone deck preserves legible near-field reflections while
  // open pond centres carry gentle layered wind texture.
  vec3 gust=gustAt(worldPosition.xyz);
  float calmPatch=smoothstep(.25,.78,noise2(p*.095+vec2(3.1,-1.7)+flow*.04));
  float breath=max(0.,.22+.39*windStrength+.36*gust.x+.38*a)*mix(.58,1.18,calmPatch);
  vec4 kx=vec4(2.35,5.61,7.65,9.58);
  vec4 kz=vec4(2.13,1.63,5.45,-2.91);
  vec4 crests=cos(kx*p.x+kz*p.y+time*vec4(5.58,7.57,9.6,9.91)+vec4(a,b,b,a)*1.65);
  vec4 swell=crests*vec4(.0023,.00077,.00071,.00042);
  n+=vec2(dot(swell,kx),dot(swell,kz));
  n*=(.14+.86*breath+.34*rain)*(1.-.74*cover);
  if(fishPresent>.5&&dist<13.){
    for(int i=0;i<4;i++){
      vec2 delta=p-wakes[i].xy;
      float d2=dot(delta,delta);
      if(d2<.54&&wakes[i].w>.001){
        vec2 axis=wakeAxes[i];
        vec2 crossAxis=vec2(-axis.y,axis.x);
        float back=-dot(delta,axis);
        float lateral=dot(delta,crossAxis);
        float angle=abs(lateral)-.39*back;
        float rib=sin(79.*angle-2.9*wakes[i].z);
        float behind=smoothstep(-.12,.19,back)*(1.-smoothstep(.19,.65,back));
        float bow=smoothstep(.0,.22,back);
        float spread=exp(-27.*abs(angle));
        n+=.021*behind*spread*rib*wakes[i].w*(crossAxis*sign(lateral)+.39*axis);
        float radius=sqrt(d2);
        float glow=smoothstep(.025,.12,radius)*(1.-smoothstep(.17,.55,radius))*(1.-.51*bow);
        n+=delta*(.019*sin(54.*radius-5.*wakes[i].z)*glow*wakes[i].w/(radius+.002));
      }
    }
  }
  float highlights=0.;
  if(rain>.01&&dist<28.){
    vec3 big=rings(p*1.85,time,pixelSpan*1.85);
    vec3 fine=rings(p*3.16+4.6,time*1.37,pixelSpan*3.16);
    float envelope=rain*(1.-smoothstep(15.,28.,dist))*(1.-.61*shore.b);
    n+=(.103*big.xy+.045*fine.xy)*envelope;
    highlights=(big.z+.38*fine.z)*envelope;
  }
  // A sub-millimetre pulse, phase speed 0.24 m/s. Only perturb the
  // local surface normal. The moving crest refracts the bed and bends the
  // reflection; there is no luminous decal or expanding mesh on the pond.
  if(skimmerImpact.w>.001&&dist<11.){
    vec2 radius=p-skimmerImpact.xy;
    float d=length(radius),age=skimmerImpact.z;
    float front=.239*age;
    float delta=d-front;
    float envelope=1.-smoothstep(.003,.039+.019*age,abs(delta));
    float swell=smoothstep(.0,.028,age)*(1.-smoothstep(.22,1.16,age));
    float transmission=(1.-smoothstep(.0021,.0112,pixelSpan))*smoothstep(.0,.038,clearance);
    float energy=skimmerImpact.w*swell*envelope*transmission/sqrt(1.+age*2.7);
    float angle=delta*(241.-68.*age)+.8;
    n+=.093*(sin(angle)+.238*sin(1.93*angle))*energy*radius/max(.001,d);
    highlights+=.178*energy*pow(max(0.,cos(angle)),4.);
  }
  if(collar>.001){
    vec2 uv=waterUV(p);
    vec2 stepUV=1./vec2(textureSize(footprint,0));
    // Slope of the small meniscus, pointing away from the wet solid.
    vec2 bank=vec2(textureLod(footprint,uv+vec2(stepUV.x,0.),0.).a-textureLod(footprint,uv-vec2(stepUV.x,0.),0.).a,
      textureLod(footprint,uv+vec2(0.,stepUV.y),0.).a-textureLod(footprint,uv-vec2(0.,stepUV.y),0.).a);
    float rim=exp(-max(.0,clearance)*115.);
    n=n*(1.-.66*collar)+bank*(.89*rim*collar);
  }
  vec3 normal=normalize(vec3(n.x,1.,n.y));
  float f=pow(1.-clamp(dot(look,normal),0.,1.),4.5);
  vec2 stillUV=mirrorCoord.xy/mirrorCoord.w;
  float edge=min(min(stillUV.x,1.-stillUV.x),min(stillUV.y,1.-stillUV.y));
  vec3 reflected=reflect(-look,normal);
  // In a planar reflection the oblique near plane coincides with the
  // water. Depth is proportional to height above that plane divided
  // by clip W. Undo that projection to find the length of the actual
  // reflected ray, not the eye-to-water distance.
  float z=texture2D(mirrorDepth,stillUV).x;
  float ratio=clamp(z*depthScale*mirrorCoord.w/max(.05,toEye.y),0.,.997);
  float travel=min(80.,dist*ratio/(1.-ratio));
  vec2 projected=reflectedUV(reflected,worldPosition.xyz,travel);
  vec2 uv=mix(stillUV,projected,smoothstep(.0,.045,edge));
  vec3 mirror=texture2D(mirrorSampler,clamp(uv,.002,.998)).rgb;
  // Only filter reflected detail that is smaller than a pixel. Follow
  // screen-space curvature on the water, without blurring dry masonry.
  #ifndef SHALLOW_MOBILE
    vec2 radius=vec2(.65,.94)/vec2(textureSize(mirrorSampler,0));
    float spread=(.23+1.9*rain+.52*breath)*ratio;
    vec2 h=radius*spread;
    vec3 adjacent=texture2D(mirrorSampler,uv+vec2(-.81,.68)*h).rgb;
    adjacent+=texture2D(mirrorSampler,uv+vec2(.95,.33)*h).rgb;
    adjacent+=texture2D(mirrorSampler,uv+vec2(-.14,-1.01)*h).rgb;
    mirror=mix(mirror,adjacent/3.,.64*smoothstep(.0,.71,ratio));
  #endif
  float axis=max(dot(reflected,sunDirection),.0);
  float glint=.19*pow(axis,117.)+1.22*pow(axis,1490.);
  float lit=getShadowMask();
  float bed=noise2(p*2.08+11.74*b+.38*a+.34*n);
  float caustic=pow(max(0.,.5+.5*sin(23.*q.x+7.*a+4.*sin(8.*q.y+time*.96)-time*1.63)),6.);
  vec3 deep=waterColor*(.65+.17*a+.29*b+.21*bed);
  float illumination=mix(.45,1.,max(lit,rain*.72));
  deep*=illumination*(1.-.67*cover);
  float marsh=noise2(.165*p+.21*b);
  deep*=mix(vec3(.83,.957,1.062),vec3(1.07,1.03,.876),marsh);
  deep+=vec3(.0028,.0061,.0056)*(1.-night)*(1.-cover)*shore.g;
  deep+=vec3(.044,.037,.012)*(.31+bed+caustic*.26)*cover*(1.-cover)*lit*(1.-night);
  deep=sediment(deep,p,look,normal,shore,lit,dist,a,b);
  if(fishPresent>.5&&dist<18.&&look.y>.09){
    vec2 screen=gl_FragCoord.xy*invPixels+underwaterOffset(look,normal,worldPosition.xyz,.245);
    vec4 koi=texture2D(underwater,screen);
    float visible=smoothstep(.09,.39,look.y)*(1.-smoothstep(11.,17.,dist));
    vec3 underLight=mix(vec3(1.03,1.,.87),vec3(.075,.15,.24),night);
    underLight*=illumination*(1.-cover*.52)*(.92+.18*caustic);
    deep+=visible*(underLight*koi.rgb-deep*koi.a);
  }
  float reflectance=.065+.881*f+.068*rain;
  reflectance=min(.977,reflectance+(.033+.071*shore.g)*(1.-look.y));
  float damp=(1.-smoothstep(-.025,.24,clearance))*(1.-smoothstep(.036,.105,pixelSpan));
  deep*=1.-.62*damp;
  vec3 color=mix(deep,mirror*vec3(.93,.968,.955),reflectance);
  color*=1.-.26*damp;
  color+=vec3(.23,.265,.29)*highlights*(1.-.74*night);
  vec3 sparkle=mix(vec3(1.,.91,.68),vec3(1.,.743,.43),morning);
  sparkle=mix(sparkle,vec3(1.,.501,.182),evening);
  // A moonlit glimmer follows the same moving wave facets and the same
  // occluders as its daytime counterpart. Shadowed water stays dark.
  sparkle=mix(sparkle*2.8,vec3(.052,.079,.132),night);
  color+=(1.-rain)*sparkle*glint*lit*clearSun;
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

export function atmosphere(scene,camera,renderer,lamps,hdr,pond,roofMap,fields){
  scene.environment=hdr
  scene.environmentRotation.y=skyYaw
  const sky=new T.Mesh(new T.BoxGeometry(260,260,260),new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false,
    vertexShader:`varying vec3 world;
    void main(){
      world=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*world,1.);
      gl_Position.z=gl_Position.w;
    }`,
    fragmentShader:skyFragment,
    uniforms:{panorama:{value:hdr},yaw:{value:skyYaw},sunPosition:{value:direction(sunlight)},
      morning:{value:0},evening:{value:0},clearSun:{value:1},
      riseDirection:{value:direction(suns.dawn)},setDirection:{value:direction(suns.dusk)},
      time:{value:0},night:{value:0},rain:{value:0},horizon:{value:new T.Color()},zenith:{value:new T.Color()}}
  }))
  // Draw the expensive sky after opaque surfaces, so depth rejection skips hidden clouds.
  sky.renderOrder=3
  sky.frustumCulled=false
  const u=sky.material.uniforms
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const cloudClock={value:0}
  u.cloudPhase=cloudClock
  const wide=renderer.capabilities.maxTextureSize>=8192&&innerWidth>=760&&!matchMedia('(pointer: coarse)').matches
  const picture=new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+'light/vault-'+(wide?8192:4096)+'.webp')
  const dome=picture.then(map=>{
    map.wrapS=T.RepeatWrapping
    map.anisotropy=2
    u.panorama.value=map
  })
  const wet=moisture()
  u.film=wet.film
  u.runoff=wet.runoff
  const hemi=new T.HemisphereLight(0xfffaf0,0xb4bbac,1.65)
  const sun=new T.DirectionalLight(0xffebc3,2)
  sun.target.position.set(-12,0,0)
  sun.position.copy(sun.target.position).addScaledVector(fromSun,99)
  sun.castShadow=true
  const small=matchMedia('(pointer: coarse)').matches||innerWidth<760
  const shadowSize=Math.min(renderer.capabilities.maxTextureSize,small?2048:6144)
  sun.shadow.mapSize.set(shadowSize,shadowSize)
  Object.assign(sun.shadow.camera,{left:-71,right:71,top:68,bottom:-68,near:5,far:190})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias=.038
  sun.shadow.bias=-.00018
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  const mist=new T.FogExp2(0xeaf2e9,.0165)
  scene.fog=mist
  const rain=rainfall(renderer,u,roofMap,small)
  const water=new Water(new T.PlaneGeometry(264,116),{
    textureWidth:small?640:960, textureHeight:small?576:640, fog:true,
    sunDirection:fromSun
  })
  water.rotation.x=-Math.PI/2
  water.position.set(28,waterY,16)
  const wu=water.material.uniforms
  water.material.fragmentShader=surface
  const mirror=wu.mirrorSampler.value.renderTarget
  Object.assign(wu,breezeUniforms)
  if(small)water.material.defines.SHALLOW_MOBILE=1
  else if(renderer.extensions.has('EXT_color_buffer_float'))mirror.texture.type=T.HalfFloatType
  mirror.depthTexture=new T.DepthTexture(mirror.width,mirror.height,T.UnsignedIntType)
  wu.mirrorDepth={value:mirror.depthTexture}
  wu.depthScale={value:1}
  wu.sunDirection.value=fromSun
  wu.clearSun=u.clearSun
  wu.evening=u.evening
  wu.morning=u.morning
  wu.night=u.night
  wu.rain=u.rain
  wu.film=wet.film
  wu.time=u.time
  wu.cloudPhase=u.cloudPhase
  const skimmerImpact=new T.Vector4(0,0,0,0)
  wu.skimmerImpact={value:skimmerImpact}
  function touchWater(impact){
    if(impact)skimmerImpact.fromArray(impact)
    else skimmerImpact.w=0
  }
  const swim=school(renderer,water,pond,small)
  // Keep the waterline overlays out of their own reflection pass. Their
  // coordinates are in metres, so undo the horizontal plane transform.
  const skin=new T.Group()
  water.updateMatrix()
  skin.matrixAutoUpdate=false
  skin.matrix.copy(water.matrix).invert()
  water.add(skin)
  const clock={value:0}
  flotsam(skin,clock,pond.field)
  plantContact(scene,skin,wu)
  const updateRafts=floatingRafts(skin,pond.field,breezeUniforms)
  water.receiveShadow=true
  water.renderOrder=2
  // The waves are shaded on every frame. The reflected buildings only need
  // a fresh pass when the camera, light or clouds change.
  const seesPond=makeWaterGate()
  const renderReflection=water.onBeforeRender
  const lastView=new T.Matrix4(),lastProjection=new T.Matrix4()
  let lastNight=-1,lastRain=-1,lastReflection=-1,dirtySky=true
  water.userData.reflections=0
  water.onBeforeRender=function(renderer,scene,view,...args){
    if(view===camera&&!seesPond(view))return
    const {time,night,rain}=u
    if(!dirtySky&&lastView.equals(view.matrixWorld)&&lastProjection.equals(view.projectionMatrix)&&
       lastNight===night.value&&lastRain===rain.value&&time.value-lastReflection<(rain.value?.11:.16))return
    dirtySky=false
    lastView.copy(view.matrixWorld)
    lastProjection.copy(view.projectionMatrix)
    lastNight=night.value
    lastRain=rain.value
    lastReflection=time.value
    water.userData.reflections++
    // Oblique frustum scale for Water's reflected camera. Use its far
    // corner along the plane normal, including rotated cube-map views.
    const e=view.matrixWorld.elements,P=view.projectionMatrix.elements
    const h=e[13]-waterY
    wu.depthScale.value=e[9]+Math.abs(e[1])/P[0]+Math.abs(e[5])/P[5]-h*(1+P[10])/P[14]
    // Three's planar reflection restores the target, but drops the active
    // cube face. Keep all six faces intact when baking the window atlas.
    // Skip strictly flat/sub-pixel ground and meniscus decals in planar water
    // reflections while keeping all buildings, walls, trees, lotus and rocks.
    const hidden=[]
    for(const child of scene.children){
      if(!child.visible)continue
      const n=child.name||''
      if(n==='园路 · 细草与落叶'||n==='背风水湾 · 浮萍'||n==='荷梗 · 弯月水线'){
        hidden.push(child)
        child.visible=false
      }
    }
    const target=renderer.getRenderTarget()
    const restore=()=>{for(const child of hidden)child.visible=true}
    if(!target?.isWebGLCubeRenderTarget){
      try{return renderReflection.call(this,renderer,scene,view,...args)}
      finally{restore()}
    }
    const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
    try{renderReflection.call(this,renderer,scene,view,...args)}
    finally{
      restore()
      renderer.setRenderTarget(target,face,level)
    }
  }
  scene.add(hemi,sun,sun.target,sky,water,rain)
  const mode={night:false,rain:false,sun:'day',
    get groundWet(){return wet.film.value},
    get eaveDrip(){return wet.runoff.value}}
  const angles={day:direction(sunlight),dawn:direction(suns.dawn),dusk:direction(suns.dusk),
    moon:new T.Vector3(.95,.432,-.095).normalize()}
  let activeSun='day'
  function pointSun(wanted){
    activeSun=wanted
    fields.apply(wanted==='moon'?'day':wanted)
    fromSun.copy(angles[wanted])
    sun.position.copy(sun.target.position).addScaledVector(fromSun,99)
    scene.environmentRotation.y=.595-Math.atan2(fromSun.z,fromSun.x)
    renderer.shadowMap.needsUpdate=true
    dirtySky=true
  }
  const factor=key=>Number(key==='morning'?mode.sun==='dawn':key==='evening'?mode.sun==='dusk':mode[key])
  const channels=['night','rain','morning','evening']
  // A shared link opens straight into the chosen weather. Wait only for
  // that study, and leave the unused pair on disk.
  async function prime(){
    const desired=mode.sun
    await Promise.all([fields.prepare(desired),dome])
    if(mode.sun!==desired)return prime()
    for(const key of channels)u[key].value=factor(key)
    wet.reset(u.rain.value)
    if(mode.night||mode.sun!=='day')pointSun(mode.night?'moon':mode.sun)
    light()
  }
  function solarStep(dt){
    const wanted=mode.night?'moon':mode.sun
    const field=wanted==='moon'?'day':wanted
    const old=u.clearSun.value
    const turning=wanted!==activeSun&&fields.ready(field)
    u.clearSun.value=T.MathUtils.clamp(old+dt*(turning?-2.8:2.14),0,1)
    if(turning&&u.clearSun.value===0)pointSun(wanted)
    return old!==u.clearSun.value||turning
  }
  function light(){
    const n=u.night.value,r=u.rain.value
    const morning=u.morning.value,evening=u.evening.value
    const low=(c,first,last)=>c.lerp(new T.Color(first),morning).lerp(new T.Color(last),evening)
    const tint=(c,day,wet,dark,storm)=>c.set(day).lerp(new T.Color(wet),r).lerp(new T.Color(dark).lerp(new T.Color(storm),r),n)
    tint(mist.color,0xc8dce6,0xb7c9cd,0x1d3450,0x213146)
    low(mist.color,0xf3e9d6,0xe2baa3)
    u.horizon.value.copy(mist.color)
    tint(u.zenith.value,0x589bc8,0x76858f,0x091934,0x102038)
    tint(wu.waterColor.value,0x3d5136,0x3a504e,0x0f2d45,0x162c38)
    low(wu.waterColor.value,0x45583d,0x3a4937)
    // Clearer Jiangnan afternoon air so midground trees (25–50 m) keep crisp
    // depth contrast instead of washing into milky green-grey haze.
    mist.density=.0024+.0195*r+.0046*n+.0054*morning+.0036*evening
    tint(hemi.color,0xd8e8ff,0xcedeee,0x7090d4,0x708bb0)
    tint(hemi.groundColor,0xaeb9a4,0xa5adb6,0x6c6e80,0x606678)
    low(hemi.color,0xdaf1ff,0xbecbff)
    low(hemi.groundColor,0xcab79a,0xae8978)
    hemi.intensity=(0.94+.56*r)*(1.-.31*n-.03*morning-.20*evening)
    scene.environmentIntensity=(.46-.075*r)*(1.-.92*n-.24*morning-.56*evening)
    tint(sun.color,0xffebd0,0xe2edff,0x99bef2,0x8bb1da)
    low(sun.color,0xffd088,0xff9e56)
    sun.intensity=(4.35-.72*morning-.92*evening)*(1.-.84*r)*(1.-.72*n)*u.clearSun.value
    lamps.forEach(mat=>mat.emissiveIntensity= .028+2.28*n+.14*r+.52*evening)
  }
  light()
  function update(time,dt,windowsReady=true){
    // Re-centre the sun only after crossing a generous inner rectangle.
    // Quantise in light space, so a static tile keeps the same shadow texel.
    const offset=sun.target.position
    if(Math.abs(camera.position.x-offset.x)>39||Math.abs(camera.position.z-offset.z)>34){
      const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),fromSun).normalize()
      const up=new T.Vector3().crossVectors(fromSun,right)
      offset.set(camera.position.x,0,camera.position.z)
      for(const [axis,size] of [[right,142],[up,136]]){
        const step=size/shadowSize,q=offset.dot(axis)
        offset.addScaledVector(axis,Math.round(q/step)*step-q)
      }
      sun.position.copy(offset).addScaledVector(fromSun,99)
      renderer.shadowMap.needsUpdate=true
      dirtySky=true
    }
    u.time.value=time
    if(!reduced.matches)cloudClock.value=time
    const ready=fields.ready(mode.sun)&&windowsReady
    let changed=ready&&solarStep(dt)
    if(ready)for(const key of channels){
      const want=factor(key)
      const prev=u[key].value
      if(want!==prev){
        u[key].value=prev+Math.sign(want-prev)*Math.min(Math.abs(want-prev),dt*1.3)
        changed=true
      }
    }
    if(changed){dirtySky=true;light()}
    wet.tick(dt,u.rain.value,u.night.value)
    animateWind(time,u)
    if(breezeUniforms.windStrength.value>0)clock.value=time
    updateRafts?.(camera)
    swim(camera,dt)
    sky.position.copy(camera.position)
    rain.visible=wet.runoff.value>0
    return ready
  }
  return {update,prime,mode,water,sun,touchWater,get source(){return activeSun},uniforms:u}
}
