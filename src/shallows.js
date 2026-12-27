import * as T from 'three'
import {rng} from './textures.js'

// A 3.25 m tile of rounded gravel under a layer of silt. The height of each
// stone comes from intersecting an ellipsoid, perturbed near the rim. Sample
// the envelope to get self-shadow and normals without extra geometry passes.
export function riverbed(){
  const r=rng(179411),n=512,mask=n-1
  const heights=new Float32Array(n*n),pigments=new Float32Array(n*n)
  function pebble(radius){
    const x0=r()*n,y0=r()*n,depth=radius*(.35+.41*r())
    const angle=r()*Math.PI,c=Math.cos(angle),s=Math.sin(angle)
    const short=radius*(.42+.53*r())
    const base=.22+.74*r()**1.35
    const skew=.35*(r()-.5),cut=.09+.28*r(),r0=radius+1
    for(let y=Math.floor(y0-r0);y<y0+r0;y++)for(let x=Math.floor(x0-r0);x<x0+r0;x++){
      const u=((x-x0)*c-(y-y0)*s)/radius
      const v=((y-y0)*c+(x-x0)*s)/short
      const h=1.-u*u*(1.+v*skew)-v*v
      if(h<=0)continue
      const i=(y&mask)*n+(x&mask)
      const surface=depth*(Math.sqrt(h)-cut)
      if(surface>heights[i]){
        heights[i]=surface
        pigments[i]=base
      }
    }
  }
  for(let i=0;i<n*n;i++){
    heights[i]=r()*.24
    pigments[i]=.31+.25*r()
  }
  for(const [count,a,b] of [[13930,1.2,2.1],[1420,3.8,4.2],[232,8.,9.]]){
    for(let k=0;k<count;k++)pebble(a+r()**2*b)
  }
  const pixels=new Uint8Array(n*n*4)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const idx=y*n+x
    const h=heights[idx]
    const east=heights[y*n+((x+1)&mask)],west=heights[y*n+((x-1)&mask)]
    const north=heights[((y-1)&mask)*n+x],south=heights[((y+1)&mask)*n+x]
    const dx=(west-east)*.5,dy=(north-south)*.5
    const inv=1/Math.sqrt(dx*dx+dy*dy+1)
    let occlusion=0
    for(let k=1;k<=8;k*=2){
      const w=1/(k+.5)
      occlusion+=Math.max(0,heights[y*n+((x+k)&mask)]-h)*w
      occlusion+=Math.max(0,heights[y*n+((x-k)&mask)]-h)*w
      occlusion+=Math.max(0,heights[((y-k)&mask)*n+x]-h)*w
      occlusion+=Math.max(0,heights[((y+k)&mask)*n+x]-h)*w
    }
    pixels[idx*4]=127.5+126*dx*inv
    pixels[idx*4+1]=127.5+126*dy*inv
    pixels[idx*4+2]=Math.min(255,(pigments[idx]+(r()-.5)*.12)*255*Math.exp(-.118*occlusion))
    pixels[idx*4+3]=Math.min(255,h*25)
  }
  const map=new T.DataTexture(pixels,n,n)
  map.name='石滩 · 法线与泥沙'
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.needsUpdate=true
  return map
}

// Refract the line of sight through the moving interface and iterate against
// the bank profile. The inferred depth is an artistic reconstruction. The
// water + bed never require drawing a second copy of the terrain.
export const shallowLight=`
uniform sampler2D gravel;
uniform mat4 textureMatrix;
uniform vec4 fishBodies[10],fishDirections[10];
uniform int fishCount;

vec2 reflectedUV(vec3 outgoing,vec3 worldPos,float travel){
  vec4 projected=textureMatrix*vec4(worldPos+outgoing*travel,1.);
  return projected.xy/max(.001,projected.w);
}

// Screen-to-water scale changes under pitch and yaw. A mirrored camera
// reverses its horizontal axis. Undo the reversal to sample the koi buffer.
vec2 underwaterOffset(vec3 viewRay,vec3 N,vec3 worldPos,float depth){
  vec3 bent=refract(-viewRay,N,.75019);
  vec3 still=refract(-viewRay,vec3(0.,1.,0.),.75019);
  vec2 distanceXZ=depth*(bent.xz/max(.24,-bent.y)-still.xz/max(.24,-still.y));
  vec4 projected=textureMatrix*vec4(worldPos+vec3(distanceXZ.x,0.,distanceXZ.y),1.);
  vec2 calmCoord=mirrorCoord.xy/mirrorCoord.w;
  return (projected.xy/projected.w-calmCoord)*vec2(-1.,1.);
}
float blockingFish(vec2 p,float depth){
  vec3 light=refract(-sunDirection,vec3(0.,1.,0.),.75019);
  float lightFraction=1.;
  for(int i=0;i<10;i++){
    if(i>=fishCount)break;
    vec4 body=fishBodies[i];
    float gap=max(.025,depth-body.z);
    vec2 v=(p-body.xy+light.xz*gap/light.y)/body.w;
    if(dot(v,v)>.23)continue;
    vec4 dir=fishDirections[i];
    float along=dot(v,dir.xy);
    float side=dot(v,vec2(-dir.y,dir.x));
    side-=dir.z*smoothstep(.015,.21,-along);
    float width=.058+.023*gap;
    float mask=length(vec2((along-.044)/(.207+.02*gap),side/width));
    float tail=length(vec2((along+.167)/.099,side/(width*.56)));
    float feather=.39+.46*gap;
    lightFraction-=.57*(1.-smoothstep(1.-feather,1.+feather,min(mask,tail)))*exp(-.98*gap);
  }
  return max(.21,lightFraction);
}
vec2 waterUV(vec2 p){
  return (p+vec2(104.,42.))/vec2(264.,116.);
}
float bedDepth(float margin){
  return 1.68*(1.-margin);
}
float lightLines(vec2 p,float t){
  vec2 st=mat2(.821,.571,-.571,.821)*p;
  vec2 w=vec2(1.47,-1.26)*t;
  vec2 x=sin(st*7.9+.52*w)+.87*cos(13.1*st.yx+w);
  vec2 y=sin(12.6*st+.78*x-.81*w);
  float ridge=abs(dot(x,y)+.54*cos(dot(st,vec2(8.7,5.25))+t));
  return .91+.34*(1.-smoothstep(.0,.23,ridge));
}
vec3 sediment(vec3 medium,vec2 p,vec3 viewRay,vec3 N,vec3 shore,
              float sun,float distanceToEye,float noiseA,float noiseB){
  float visible=smoothstep(.145,.6,viewRay.y)*(1.-smoothstep(10.,18.,distanceToEye));
  float bank=shore.g;
  if(visible<=.001||bank<.018)return medium;
  vec3 ray=refract(-viewRay,N,.75019);
  vec2 dir=ray.xz/max(.5,-ray.y);
  float depth=bedDepth(bank);
  vec2 bottom=p+dir*depth;
  vec3 mask=textureLod(footprint,waterUV(bottom),0.).rgb;
  depth=mix(depth,bedDepth(mask.g),.72);
  bottom=p+dir*depth;
  float silt=noise2(bottom*.79+noiseA)+.36*noise2(bottom*3.42);
  float footprintMeters=max(1.,distanceToEye*.32);
  float lod=log2(footprintMeters)+.12;
  vec2 st=bottom/3.25;
  vec4 soil=textureLod(gravel,st,lod);
  st-=dir*soil.a*.018;
  soil=textureLod(gravel,st,lod);
  vec4 grain=textureLod(gravel,st*2.78+vec2(.842,.057),lod+1.47);
  vec4 channel=mix(soil,grain,smoothstep(.38,1.,silt)*.69);
  vec2 slope=channel.rg*2.-1.;
  vec3 stoneNormal=normalize(vec3(slope.x,sqrt(max(.015,1.-dot(slope,slope))),slope.y));
  float diffuse=max(0.,dot(stoneNormal,sunDirection));
  float contact=1.-.53*mask.b;
  float rays=lightLines(bottom+vec2(.12,-.07)*depth,time*.94);
  float caustics=mix(1.,rays,sun*(1.-night)*(1.-rain));
  float moss=smoothstep(.59,1.07,silt+.42*channel.a-.22*noiseB);
  vec3 base=mix(vec3(.202,.173,.107),vec3(.117,.14,.064),moss);
  float front=mix(.44,1.,sun)*(1.-.52*mask.r);
  float fishShadow=1.;
  if(fishCount>0&&depth<1.62)fishShadow=blockingFish(bottom,depth);
  front*=mix(1.,fishShadow,(1.-night)*(1.-rain)*sun);
  vec3 bed=base*(.111+channel.b*1.75+.2*channel.a)*(.43+diffuse*.84);
  bed*=front*contact*caustics;
  bed*=mix(vec3(1.),vec3(.065,.108,.168),night);
  float pathLength=depth/max(.25,-ray.y);
  vec3 transmit=exp(-vec3(2.63,1.55,2.1)*pathLength);
  float clarity=visible*(1.-.39*rain)*smoothstep(.02,.25,bank);
  medium*=mix(1.,fishShadow,.23*clarity*sun*(1.-night)*(1.-rain));
  return mix(medium,bed,clarity*transmit);
}
`
