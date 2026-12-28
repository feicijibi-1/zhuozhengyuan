import {waterY} from './plan.js'

// Travelling patches of wind, shared by branches, reeds and the lotus pond.
// The time and strength are held during off-screen light studies.
const time={value:0},speed={value:0}
export const leafRainAmount={value:0}
export const breezeUniforms={gardenTime:time,windStrength:speed}
const quiet=matchMedia('(prefers-reduced-motion: reduce)')
export function animateWind(clock,climate){
  time.value=clock
  leafRainAmount.value=climate.rain.value
  speed.value=quiet.matches?0:
    .85+.15*climate.rain.value-.16*climate.morning.value-.09*climate.evening.value-.048*climate.night.value
}

export const breezeField=`
  uniform float gardenTime,windStrength;
  vec3 gustAt(vec3 p){
    float t=gardenTime;
    // Two non-collinear travelling wind fronts + slow swirling eddy prevent
    // the entire garden from swaying in lockstep.
    float phi1=dot(p.xz,vec2(.415,.305))+p.y*.16;
    float phi2=dot(p.xz,vec2(-.28,.49))+p.y*.09;
    float front=sin(phi1+1.28*t)+.38*sin(phi2-.86*t)+.22*sin(2.15*phi1-1.95*t);
    float side=.34*cos(phi1-.84*t)+.26*sin(phi2+1.12*t);
    float eddy=.74+.18*sin(p.x*.23+p.z*.11+t*.39)+.11*cos(p.z*.29-p.x*.14+t*.67);
    vec2 sway=vec2(front,side)*eddy*windStrength;
    return vec3(sway.x,.055*dot(sway,sway),sway.y);
  }
`
export function bindWind(shader){
  shader.uniforms.gardenTime=time
  shader.uniforms.windStrength=speed
  shader.vertexShader=breezeField+shader.vertexShader
}

// The deformation is evaluated from the original world coordinate. A stalk
// and its flower meet at the same point even though their instance axes and
// scales differ. Submerged vertices and floating pads stay fixed to the pond.
export const bendLotus=`
  vec3 waterPlantMotion(vec3 p){
    float h=clamp(p.y-(${waterY.toFixed(4)}),0.,1.4);
    float flex=smoothstep(.053,1.42,h);
    vec3 gust=gustAt(p);
    float breath=sin(p.x*1.73+p.z*1.41+gardenTime*2.76);
    vec2 tilt=flex*(vec2(.043,.062)*gust.xz+.0058*windStrength*breath*vec2(.94,-.51));
    float dip=-dot(tilt,tilt)/max(.14,1.6*h);
    return vec3(tilt.x,dip,tilt.y);
  }
`
export function windOnLotus(mat){
  const key=mat.customProgramCacheKey()
  const previous=mat.onBeforeCompile
  mat.customProgramCacheKey=()=>key+'-pond-breeze'
  mat.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer)
    shader.vertexShader=bendLotus+shader.vertexShader
    bindWind(shader)
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      mat4 planted=modelMatrix*instanceMatrix;
      mat3 basis=mat3(planted);
      vec3 delta=waterPlantMotion((planted*vec4(transformed,1.)).xyz);
      vec3 squaredScale=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      transformed+=(delta*basis)/max(squaredScale,vec3(.00000001));
    `)
  }
}
