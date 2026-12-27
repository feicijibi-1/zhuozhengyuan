import * as T from 'three'
import {floorAt,waterY,inPond,onDeck,pathDistance} from './plan.js'
import {rng} from './textures.js'
import {resolution,width,height,westEdge,northEdge,roofAt} from './shelter.js'

// The first group is a toroidal cloud fixed in world coordinates. A streak
// is generated from a single drop head after wrapping, never from two
// independently wrapped endpoints. The other group starts on the drip edge.
// The same lattice and clock index each falling drop and its expanding
// wave packet. Change the landing point only after the old packet dissipates.
export const impactField=`
float rainHash(vec2 id){
  vec3 s=fract(id.xyx*vec3(.10319,.10703,.09711));
  s+=dot(s,s.yzx+31.175);
  return fract((s.x+s.y)*s.z);
}
vec2 landing(vec2 id,float cycle){
  vec2 k=id+mod(cycle,97.)*vec2(.51,.027);
  return .295+.41*vec2(rainHash(k+2.16),rainHash(k+.187));
}
float rainClock(vec2 id,float now){
  return now*1.247+rainHash(id+18.92);
}
`
const drops=`
  ${impactField}
  attribute vec4 site;
  attribute vec4 fall;
  varying vec2 profile;
  varying float weight;
  uniform float time,shower,runoffLevel;
  uniform sampler2D rainMap;
  uniform vec2 screen;
  uniform float phaseOfDay;
  void main(){
    vec3 head;
    vec3 trail;
    float speed,thickness,opacity;
    float size=fall.x;
    float seed=fall.y;
    float amount=site.y>0.?runoffLevel:shower;
    if(amount<.001||fall.w*.87>amount+.04){
      gl_Position=vec4(2.,2.,2.,1.);return;
    }
    float drizzle=sin(.64*time+seed*.12);
    float t=time+seed;
    if(site.y< -1.5){
      // Centre a downward stroke over the next contact on the pond.
      float cycle=rainClock(site.xz,time);
      vec2 spot=(site.xz+landing(site.xz,floor(cycle)+1.))/1.85;
      float delay=(1.-fract(cycle))/1.247;
      if(delay>.37||distance(spot,cameraPosition.xz)>10.6){
        gl_Position=vec4(2.,2.,2.,1.);return;
      }
      speed=4.91+size*2.05;
      float delta=delay*speed;
      head=vec3(spot.x,-.36,spot.y)+delta*vec3(-.071,1.,-.026);
      trail=vec3(-.071,1.,-.026)*.085;
      thickness=.00154;
      opacity=.34*(1.-smoothstep(.18,.37,delay));
    }else if(site.y<0.){
      speed=5.2+size*3.62;
      float h=mod(18.-speed*t,18.)-.42;
      vec2 shift=vec2(.078,.024)*(h+2.)+vec2(.09,.06)*drizzle;
      vec2 xy=cameraPosition.xz+mod(site.xz-shift-cameraPosition.xz+vec2(18.),36.)-vec2(18.);
      vec2 uv=(xy+vec2(127.,62.))/vec2(324.,188.);
      float shield=texture2D(rainMap,uv).r*(255./16.);
      float floorY=shield>.1?shield:-.38;
      if(h<floorY||distance(xy,cameraPosition.xz)>17.9){
        gl_Position=vec4(2.,2.,2.,1.);return;
      }
      head=vec3(xy.x,h,xy.y);
      trail=vec3(-.078,1.,-.024)*speed*(.009+size*.011);
      thickness=.00073+.00072*size;
      opacity=.146+.18*size;
    }else{
      float span=site.y-site.w;
      float life=sqrt(2.*span/9.81);
      float age=mod(t,life+fall.z);
      bool rebound=size<0.;
      if((rebound?age<life:age>life)||distance(cameraPosition.xz,site.xz)>(rebound?7.8:15.8)){
        gl_Position=vec4(2.,2.,2.,1.);return;
      }
      if(rebound){
        // The source and its droplets share one cycle and the actual
        // landing elevation. End each arc at the next surface contact.
        float elapsed=age-life;
        float angle=2.39996*size+seed*19.4+floor(t/(life+fall.z))*3.172;
        float h=.38+.39*fract(-size*5.963);
        float period=2.*h/9.81;
        if(elapsed>=period){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 start=site.xyz+vec3(.019,-1.,.007)*span;
        vec3 velocity=vec3(cos(angle)*.33,h,sin(angle)*.33);
        head=start+elapsed*velocity-vec3(0.,4.905*elapsed*elapsed,0.);
        float prev=max(0.,elapsed-.014);
        trail=start+prev*velocity-vec3(0.,4.905*prev*prev,0.)-head;
        thickness=.0023;
        opacity=.55*(1.-smoothstep(.34,1.,elapsed/period));
      }else{
        speed=9.81*age;
        float distanceFallen=4.905*age*age;
        head=site.xyz+vec3(.019,-1.,.007)*distanceFallen;
        trail=vec3(-.019,1.,-.007)*min(.012+speed*.016,distanceFallen);
        thickness=.00154+.0009*size;
        opacity=.281+.205*size;
      }
    }
    float d=distance(head,cameraPosition);
    float fade=smoothstep(.36,1.6,d)*(1.-smoothstep(9.1,17.95,d));
    float dense=1.-smoothstep(amount-.1,amount+.04,fall.w*.87);
    vec4 bottom=projectionMatrix*viewMatrix*vec4(head,1.);
    vec4 top=projectionMatrix*viewMatrix*vec4(head+trail,1.);
    if(min(bottom.w,top.w)<.18){
      gl_Position=vec4(2.,2.,2.,1.);return;
    }
    vec2 line=(top.xy/top.w-bottom.xy/bottom.w)*screen;
    vec2 normal=normalize(vec2(-line.y,line.x)+vec2(.00003,.00001));
    float apparent=thickness*projectionMatrix[1][1]*screen.y/bottom.w;
    float halfPixels=clamp(.42+.68*apparent,.52,1.8);
    vec4 clip=mix(bottom,top,position.y);
    clip.xy+=2.*position.x*normal*halfPixels*clip.w/screen;
    gl_Position=clip;
    profile=position.xy;
    weight=amount*fade*dense*opacity*clamp(.25+apparent,.3,1.)*(1.-.26*phaseOfDay);
  }
`
const vapour=`
  varying vec2 profile;
  varying float weight;
  uniform float phaseOfDay;
  void main(){
    float edge=1.-smoothstep(.075,1.,abs(profile.x));
    float streak=smoothstep(.0,.11,profile.y)*(1.-smoothstep(.18,1.,profile.y));
    vec3 mist=mix(vec3(.71,.78,.83),vec3(.23,.34,.48),phaseOfDay);
    gl_FragColor=vec4(mist,weight*edge*streak);
    #include <colorspace_fragment>
  }
`

// Find drip lines from exposed eave boundaries. The local 4-step test
// rejects tiny gaps between tiles and internal ridges. Interleave sources so
// neighbouring drops do not start with the same phase.
export function runoff(map,random){
  const points=[]
  if(!map)return points
  const data=map.image.data
  const steps=[-width,1,width,-1]
  for(let j=5;j<height-5;j++)for(let i=5;i<width-5;i++){
    const index=j*width+i
    if(!data[index])continue
    for(const [k,step] of steps.entries()){
      if(data[index+step]||data[index+step*4]||!data[index-step*3])continue
      if(random()>.26)break
      const x=westEdge+(i+.5)/resolution
      const z=northEdge+(j+.5)/resolution
      const dx=[0,1,0,-1][k],dz=[-1,0,1,0][k]
      const u=x+.084*dx,v=z+.084*dz
      if(roofAt(u,v))break
      const top=data[index]/16-.104
      // Resolve the end of the trajectory after wind drift. At deck
      // edges the floor directly beneath the tile can differ by 48 cm.
      let base=floorAt(u,v)??waterY
      for(let n=0;n<3;n++){
        const span=top-base
        base=floorAt(u+.019*span,v+.007*span)??waterY
      }
      const tx=u+.019*(top-base),tz=v+.007*(top-base)
      if(Math.abs((floorAt(tx,tz)??waterY)-base)>.001)break
      if(roofAt(tx,tz)>0&&roofAt(tx,tz)<top-.21)break
      if(top-base>1.7)points.push([u,top,v,base])
      break
    }
  }
  return points
}

export function rainfall(renderer,climate,map,compact){
  const random=rng(671),sticks=[],rates=[]
  const count=compact?3650:7800
  for(let i=0;i<count;i++){
    sticks.push(random()*36,-1,random()*36,0)
    rates.push(random(),random()*39.,0,random())
  }
  const falls=sticks.length/4
  for(let j=-65;j<=65;j++){
    for(let i=-128;i<=70;i++){
      const x=(i+.5)/1.85,z=(j+.5)/1.85
      if(!inPond(x,z)||onDeck(x,z,.09)||roofAt(x,z))continue
      sticks.push(i,-2,j,0)
      rates.push(random(),random()*11.,0,random()*.58)
    }
  }
  const contacts=sticks.length/4-falls
  const drips=runoff(map,random)
  let splashes=0
  for(const spot of drips){
    const [x,y,z,base]=spot
    const size=random(),seed=random()*29.,pause=random()*.61+.22,threshold=random()
    sticks.push(...spot)
    rates.push(size,seed,pause,threshold)
    const u=x+.019*(y-base),v=z+.007*(y-base)
    if(base===waterY&&!inPond(u,v))continue
    if(base===0&&pathDistance(u,v)>1.48)continue
    for(let k=0;k<(compact?2:3);k++){
      sticks.push(...spot)
      rates.push(-.1-k-size*.28,seed,pause,threshold)
      splashes++
    }
  }
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,1,1,0,-1,1,0],3))
  geo.setIndex([0,1,2,0,2,3])
  geo.setAttribute('site',new T.InstancedBufferAttribute(new Float32Array(sticks),4))
  geo.setAttribute('fall',new T.InstancedBufferAttribute(new Float32Array(rates),4))
  geo.instanceCount=sticks.length/4
  const visiblePixels={value:new T.Vector2()}
  const mat=new T.ShaderMaterial({
    uniforms:{rainMap:{value:map},time:climate.time,shower:climate.rain,runoffLevel:climate.runoff,
      phaseOfDay:climate.night,screen:visiblePixels},
    depthWrite:false,side:T.DoubleSide,forceSinglePass:true,transparent:true,
    vertexShader:drops,fragmentShader:vapour
  })
  const cloud=new T.Mesh(geo,mat)
  cloud.name='烟雨 · 檐滴'
  cloud.userData.contacts=contacts
  cloud.userData.drips=drips.length
  cloud.userData.splashes=splashes
  cloud.frustumCulled=false
  cloud.visible=false
  cloud.renderOrder=4
  cloud.onBeforeRender=()=>renderer.getDrawingBufferSize(visiblePixels.value)
  return cloud
}
