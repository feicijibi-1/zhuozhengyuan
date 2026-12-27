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
    float phi=dot(p.xz,vec2(.465,.341))+p.y*.17;
    float front=sin(phi+1.36*t)+.33*sin(2.15*phi-2.07*t);
    float pulse=.77+.16*sin(p.x*.256+t*.44)+.07*cos(p.z*.31+t*.73);
    vec2 sway=vec2(front,.31*cos(phi-.91*t))*pulse*windStrength;
    return vec3(sway.x,.06*sway.x*sway.x,sway.y);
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
