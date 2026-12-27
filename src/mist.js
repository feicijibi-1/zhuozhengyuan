// Integrate light in the air between the eye and the first surface. The
// same packed depth map casts shadows on the paving and on these samples.
// Coarser than the main render, with depth in alpha for reconstruction.
export const airPass=`
#include <packing>
varying vec2 st;
uniform sampler2D zMap,shadowDepth,lampVolume,basin;
uniform float sunrise;
uniform mat4 eyeWorld,sunMatrix;
uniform vec2 rayScale,clipRange;
uniform vec3 lightDirection;
uniform vec4 worldBounds;
uniform float dusk,rainLevel,moment,clearSun;

float jitter(vec2 p){
  return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}
void main(){
  float z=clipRange.x/(1.-textureLod(zMap,st,0.).r*clipRange.y);
  vec3 v=mat3(eyeWorld)*vec3((st-.5)*rayScale,-1.);
  vec3 dir=normalize(v);
  float extent=min(length(v)*z,57.);
  vec3 origin=eyeWorld[3].xyz;
  // Low moisture layer over the water and shafts under a pierced canopy.
  float viewLight=max(0.,dot(dir,lightDirection));
  float forward=.175+.44*pow(viewLight,4.)+.57*pow(viewLight,12.);
  float energy=0.,amber=0.,density=0.;
  #ifdef SMALL_VIEW
  const int count=14;
  #else
  const int count=20;
  #endif
  float stepSize=extent/float(count);
  vec3 delta=dir*stepSize;
  vec3 seed=origin+delta*jitter(gl_FragCoord.xy);
  vec3 test=(sunMatrix*vec4(seed,1.)).xyz;
  vec3 advance=mat3(sunMatrix)*delta;
  vec2 drift=vec2(.183,-.114)*moment;
  for(int i=0;i<count;i++){
    vec3 p=seed+float(i)*delta;
    vec3 spot=test+advance*float(i);
    if(p.y>16.&&dir.y>0.)break;
    float humidity=exp(-.229*max(0.,p.y));
    float mist=.38+.62*humidity;
    if(rainLevel>.001){
      vec2 q=p.xz+drift;
      mist+=rainLevel*humidity*(.73+.39*sin(q.x*.33+1.1*sin(q.y*.24))+.27*cos(q.y*.78+q.x*.17));
    }
    // At first light, mist pools in shaded inlets. The blue channel of
    // the water field marks solid land and pier sections, even at night.
    if(sunrise>.001&&p.y<2.39){
  vec2 shoreUV=(p.xz+vec2(104.,42.))/vec2(264.,116.);
      vec3 coast=textureLod(basin,shoreUV,3.3).rgb;
      float pool=(1.-coast.b)*smoothstep(.02,.48,1.-coast.r);
      vec2 w=p.xz+vec2(.128,.091)*moment;
      float sweep=sin(.617*w.x+.347*w.y+1.78*sin(.371*w.y-.31*w.x));
      float billow=.49+.27*sweep+.24*cos(.75*w.y+.39*w.x+1.81*sweep);
      float layer=exp(-max(0.,p.y+.27)*1.67)*(1.-smoothstep(1.35,2.39,p.y));
      mist+=pool*layer*sunrise*(1.38+4.77*billow);
    }
    density+=mist;
    if(dusk<.999&&rainLevel<.999){
      float ground=unpackRGBAToDepth(textureLod(shadowDepth,spot.xy,0.));
      float exposed=step(spot.z-.00008,ground);
      energy+=mist*exposed;
    }
    if(dusk>.001&&p.y<8.){
      vec2 uv=(p.xz-worldBounds.xy)/worldBounds.zw;
      vec4 light=textureLod(lampVolume,uv,0.);
      float band=mix(light.x,light.y,smoothstep(.4,2.55,p.y));
      band=mix(band,light.z,smoothstep(2.55,4.2,p.y));
      band=mix(band,light.w,smoothstep(4.2,6.5,p.y));
      amber+=band*mist*(1.-smoothstep(6.45,7.84,p.y));
    }
  }
  float shaft=energy*forward*(1.-.98*dusk)*(1.-rainLevel)*stepSize*clearSun;
  float glow=amber*dusk*stepSize;
  gl_FragColor=vec4(shaft/40.,glow/6.,density*stepSize/96.,min(z/70.,1.));
}`

export const airBlend=`
uniform sampler2D air;
uniform vec2 airPixel;
uniform float airStrength,nightLevel,sunrise,sunset;
vec3 reconstructAir(float z){
  #ifdef SMALL_VIEW
  vec4 haze=texture2D(air,st);
  float target=min(z/70.,1.);
  float gap=max(haze.a-target,0.);
  return haze.rgb*(1.-smoothstep(.012,.14,gap));
  #else
  float target=min(z/70.,1.);
  float denominator=.008+.115*target;
  // 5-tap cross bilateral upsample preserves volumetric shaft edges while
  // cutting nearly half the full-screen air reconstruction lookups.
  vec4 c0=textureLod(air,st,0.);
  float dc=(c0.a-target)/denominator;
  float total=max(.0001,exp2(-2.*dc*dc));
  vec3 sum=total*c0.rgb;
  vec2 offsets[4];
  offsets[0]=vec2(-1.,0.);
  offsets[1]=vec2(1.,0.);
  offsets[2]=vec2(0.,-1.);
  offsets[3]=vec2(0.,1.);
  for(int i=0;i<4;i++){
    vec4 tap=textureLod(air,st+offsets[i]*airPixel*.81,0.);
    float delta=(tap.a-target)/denominator;
    float w=exp2(-.83-2.*delta*delta);
    total+=w;
    sum+=w*tap.rgb;
  }
  return sum/total;
  #endif
}
vec3 airlight(vec3 color,float depth){
  vec3 radiance=reconstructAir(depth);
  float wet=rainLevel;
  float aerosol=min(.45,radiance.b*(.012+.092*wet+.032*sunrise));
  vec3 haze=mix(vec3(.26,.34,.42),vec3(.027,.041,.072),nightLevel);
  haze=mix(haze,vec3(.632,.606,.532),.84*sunrise);
  vec3 beam=mix(vec3(1.,.858,.635),vec3(1.,.806,.478),sunrise);
  vec3 shine=mix(beam,vec3(.978,.531,.258),sunset)*radiance.r*(.064+.067*sunrise+.056*sunset);
  vec3 paper=vec3(1.,.396,.102)*radiance.g*(.043+.021*wet);
  return color+airStrength*((haze-color)*aerosol+shine+paper);
}`
