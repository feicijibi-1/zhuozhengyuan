import * as T from 'three'

import {makeLimeField} from './lime-field.js'

// Compute the plaster in parallel with the model downloads. If an embedded
// viewer blocks workers, the shader creates the same texture synchronously.
let boot,pixels
export function prepareLime(){
  if(boot)return boot
  boot=new Promise(resolve=>{
    let worker
    try{
      worker=new Worker(new URL('./lime-worker.js',import.meta.url),{type:'module'})
    }catch{
      resolve(false)
      return
    }
    const timeout=setTimeout(()=>finish(),12000)
    function finish(data){
      clearTimeout(timeout)
      worker.terminate()
      if(data instanceof Uint8Array&&data.length===1024*512*4)pixels=data
      resolve(!!pixels)
    }
    worker.onmessage=event=>finish(event.data)
    worker.onmessageerror=()=>finish()
    worker.onerror=event=>{event.preventDefault();finish()}
  })
  return boot
}

function skinTexture(){
  const data=pixels??makeLimeField()
  pixels=null
  const tex=new T.DataTexture(data,1024,512,T.RGBAFormat)
  tex.name='抹灰刀痕与吸水纹'
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true
  tex.anisotropy=4
  tex.needsUpdate=true
  return tex
}

const local='varying vec4 vMasonry;\n'
const staining=`
  vec2 face=vMasonry.xy;
  float station=face.x;
  float sideOffset=vMasonry.z;
  float divider=vMasonry.w;
  float h=face.y;
  float a=station+sideOffset;
  float tide=.596+.061*sin(a*2.13)+.043*cos(4.34*a+.7);
  vec2 localUV=vec2(a,h);
  vec4 work=texture2D(limeField,localUV*vec2(.143,.286));
  float ridges=work.r-.498;
  float seam=work.g;
  vec4 mended=texture2D(limeField,mat2(.181,-.074,.065,.371)*localUV+.337);
  float fleck=clamp(sampledDiffuseColor.g-.66,-.36,.24);
  float repairs=mended.a*smoothstep(-.71,.66,sin(a*1.128)+.46*cos(h*5.41-a));
  float plinth=1.-smoothstep(tide-.13,tide+.38,h+.19*fleck+.065*ridges);
  float carry=0.,wetEdge=0.,groove=0.;
`
const plaster=`
  // Match the profile used by enclosure(). A section sheltered by the
  // pine or beside a repaired course is quieter than an exposed bay.
  float arch=station+6.;
  float crest=mix(3.14+.23*sin(station*.28)+.08*cos(station*.53),
    2.93+.20*cos(arch*.42)+.60*exp(-arch*arch/11.),divider);
  float depth=max(.0,crest-h);
  float track=.5+.24*cos(2.672*a)+.21*sin(.89*a)+.107*sin(5.372*a-.75);
  float damp=1.-smoothstep(.018,.208+.124*track,depth+.061*ridges+.08*fleck);
  float feed=depth/(.43+.73*track);
  vec2 drift=vec2((a+sin(.79*a)*.17+.012*ridges+.013*fleck)*.163,
                  min(.968,feed*.357+.013));
  float drip=texture2D(limeField,drift).b;
  float escape=1.-smoothstep(.58,1.05,feed);
  float stain=drip*escape*(.24+.83*track);
  float mould=clamp(plinth*(.22-1.47*fleck+.48*ridges),.0,1.);
  float salt=1.-smoothstep(.004,.083,abs(h-tide-.095+fleck*.27+.06*ridges));
  float spring=0.;
  if(divider>.5){
    // Project the sills of the ten actual tracery openings, preserving
    // the doorway and the lettering. Only the wall skin is in this batch.
    float bay=clamp(floor(station/6.+.5),-5.,5.);
    float centre=6.*bay+step(4.9,bay)*2.-step(bay,-4.9)*2.+step(3.9,bay)*step(bay,4.1);
    float lateral=abs(station-centre);
    float under=1.56-sqrt(max(.018,.69-lateral*lateral))-h;
    float sill=(1.-smoothstep(.57,.81,lateral))*(1.-step(abs(bay+1.),.01));
    sill*=smoothstep(-.075,.014,under)*(1.-smoothstep(.037,.35,under));
    float rim=length(vec2(arch,h-1.))-1.77;
    float radius=length(vec2(lateral,h-1.56))-.835;
    float lip=1.-smoothstep(.0,.073,abs(radius));
    float surround=1.-step(abs(bay+1.),.01);
    groove=max(lip*surround,1.-smoothstep(-.017,.073,rim));
    float cap=2.757-h;
    float edge=abs(abs(arch)-1.053);
    float runnel=(1.-smoothstep(.004,.062,edge+.021*ridges+.021*fleck))*
      smoothstep(-.02,.01,cap)*(1.-smoothstep(.012,.422,cap));
    spring=sill*(.59+.8*ridges-.43*fleck)+.92*runnel;
    seam*=.72+.66*spring+.48*groove;
  }
  float mineral=.048*ridges+.052*repairs-.24*seam-.12*groove;
  float falloff=.145*damp+.275*stain+.145*spring;
  carry=clamp(.64*plinth+stain*1.12+.29*damp+.44*spring,0.,1.);
  wetEdge=clamp(.46*plinth+.78*stain+.62*spring,0.,1.);
  float soot=.064*salt*plinth;
  // Slightly warmer aged limewash with softer cloud mottling and cleaner rain streaks.
  vec3 tone=vec3(1.+mineral-falloff+soot)-vec3(.135,.088,.172)*mould;
  tone-=vec3(.014,.009,-.010)*repairs;
  tone-=vec3(.145,.108,.083)*wetEdge*soak;
  diffuseColor.rgb*=max(vec3(.46),tone);
  float relief=.0012*ridges+.00045*repairs-.0013*seam-.00031*falloff;
`
const masonry=`
  // A curved tide line follows ground moisture, interrupted by the real
  // mortar texture. Use model-space height even when the base UV repeats.
  float rise=.124+.061*sin(1.97*a+.3)+.029*cos(6.47*a)-.029*ridges;
  float d=h-rise-.088*(sampledDiffuseColor.g-.276);
  float band=1.-smoothstep(.027,.152,d);
  float chalk=1.-smoothstep(.005,.032,abs(d-.046+.037*ridges));
  float tuft=smoothstep(.071,.35,mended.r-.28*sampledDiffuseColor.g-.21);
  float crust=tuft*band*(.67+.31*sin(a*4.583));
  carry=band;
  diffuseColor.rgb*=vec3(1.+.08*ridges+.129*chalk-.179*seam-.149*band*soak)-crust*vec3(.33,.19,.42);
  float relief=.0008*ridges-.00098*seam+.00067*crust;
`
const bump=`
  // Perturb in metres, so magnification changes the footprint but never
  // the height of a ridge. Grazing faces retain the scanned lime normal.
  vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
  vec3 r0=cross(sy,normal),r1=cross(normal,sx);
  float det=dot(sx,r0);
  vec3 slope=sign(det)*(dFdx(relief)*r0+dFdy(relief)*r1)/max(1e-9,abs(det));
  normal=normalize(normal-slope*influence);
`

export function mineralFinish(lime,brick){
  const settings={amount:{value:1},wet:{value:0}}
  let map
  for(const m of [lime,brick]){
    const prior=m.onBeforeCompile,key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+'-mineral-age'
    m.onBeforeCompile=function(shader,renderer){
      prior.call(this,shader,renderer)
      shader.uniforms.limeField={value:map??=skinTexture()}
      shader.uniforms.masonryAge=settings.amount
      shader.uniforms.masonryWater=settings.wet
      shader.vertexShader=local+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float sideOffset=modelMatrix[3].x*.807+modelMatrix[3].z*.476+sign(position.z)*2.641;
        float divider=1.-step(.01,abs(modelMatrix[3].x+39.));
        vMasonry=vec4(position.xy,sideOffset,divider);
      `)
      shader.fragmentShader=local+'uniform sampler2D limeField; uniform float masonryAge,masonryWater;\n'+
        shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          #ifdef USE_MAP
          vec3 existing=diffuseColor.rgb;
          float influence=masonryAge;
          float soak=clamp(masonryWater,0.,1.);
          ${staining}
          ${m===lime?plaster:masonry}
          diffuseColor.rgb=mix(existing,diffuseColor.rgb,influence);
          roughnessFactor=clamp(roughnessFactor-influence*(.028*repairs+.086*carry*soak),.39,1.);
          #endif
        `).replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          #ifdef USE_MAP
          { ${bump} }
          #endif
        `)
    }
  }
  return settings
}
