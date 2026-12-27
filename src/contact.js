import {airPass,airBlend} from './mist.js'
import {fromSun} from './skylight.js'
import {impactField} from './rain.js'
import {pavementMirror} from './pavement-mirror.js'
import * as T from 'three'

// One depth resolve, no scene redraw. Reconstruct the surface by choosing the
// shorter difference on each axis so a slim column does not inherit the normal
// of the wall behind it. Work in metres, with a wider radius down by the feet.
const occlusion=`
varying vec2 st;
uniform sampler2D zMap;
uniform vec2 pixel, rayScale, clipRange;
float eyeZ(vec2 p) {
  float d=textureLod(zMap,p,0.).r;
  return clipRange.x/(1.-d*clipRange.y);
}
vec3 eyePos(vec2 p) {
  return vec3((p-.5)*rayScale,-1.)*eyeZ(p);
}
vec3 slope(vec3 center,vec2 stepUV) {
  vec3 a=eyePos(st+stepUV)-center;
  vec3 b=center-eyePos(st-stepUV);
  return (abs(a.z)<abs(b.z)) ? a : b;
}
void main(){
  vec3 P=eyePos(st);
  float z=-P.z;
  if(z>48.){
    gl_FragColor=vec4(1.);
    return;
  }
  vec3 dx=slope(P,vec2(pixel.x,0.)),dy=slope(P,vec2(0.,pixel.y));
  vec3 N=normalize(cross(dx,dy));
  float angle=6.283185*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 direction=vec2(cos(angle),sin(angle));
  mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
  float footprint=z*pixel.y*rayScale.y;
  float scale=min(.92,.18+z*.115);
  float reach=min(105.,scale/footprint);
  float occ=0.;
  for(int k=0;k<16;k++){
    float f=(float(k)+.5)/16.;
    float radius=1.6+reach*f*f;
    vec2 offset=floor(direction*radius+.5)*pixel;
    direction=turn*direction;
    vec3 delta=eyePos(st+offset)-P;
    float d2=dot(delta,delta)+.000001;
    float vertical=(dot(delta,N)-max(.0013,footprint*.27))*inversesqrt(d2);
    occ+=max(0.,vertical-.063)*max(0.,1.-d2/(scale*scale));
  }
  float ao=max(.34,1.-.1305*occ*(1.-smoothstep(26.,48.,z)));
  gl_FragColor=vec4(vec3(ao),1.);
}`

// Bright cloud and lantern spill. Filter before selecting highlights so
// thin needles against the sky never produce hard, flickering outlines.
const scatter=`
varying vec2 st;
uniform sampler2D base;
uniform vec2 pixel;
void main(){
  vec3 c=vec3(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec3 tap=textureLod(base,st+pixel*vec2(float(x),float(y))*1.8,0.).rgb;
    c+=min(tap,vec3(3.));
  }
  c/=9.;
  float value=dot(c,vec3(.26,.65,.09));
  gl_FragColor=vec4(c*smoothstep(.37,1.57,value),1.);
}`
const filterLight=`
varying vec2 st;
uniform sampler2D src;
uniform vec2 stride;
void main(){
  vec3 c=texture2D(src,st).rgb*.16397;
  for(int i=1;i<=4;i++){
    float x=float(i)*2.-.55;
    vec2 delta=x*stride;
    float w=exp(-.076*x*x);
    c+=.326*w*(texture2D(src,st+delta).rgb+texture2D(src,st-delta).rgb);
  }
  gl_FragColor=vec4(c,1.);
}`

// Meter the linear light in the centre of the actual view, excluding outlier
// highlights. A pair of one-pixel targets carries the adaptation across frames.
const adapt=`
uniform sampler2D base,previous;
uniform float elapsed,dusk;
uniform sampler2D zMap;
uniform vec2 clipRange;
void main(){
  float meter=0.,weights=0.;
  for(int j=0;j<12;j++)for(int i=0;i<18;i++){
    vec2 uv=(vec2(float(i),float(j))+.5)/vec2(18.,12.);
    float value=dot(textureLod(base,uv,0.).rgb,vec3(.2126,.7152,.0722));
    float depth=clipRange.x/(1.-textureLod(zMap,uv,0.).r*clipRange.y);
    float w=1.22-dot(uv-.5,uv-.5)*1.97;
    w*=1.+.76*(1.-smoothstep(2.5,13.,depth));
    w*=1.-.77*smoothstep(44.,84.,depth);
    meter+=w*log2(clamp(value,.007,1.3));
    weights+=w;
  }
  float avg=exp2(meter/weights);
  float boost=clamp(log2(.122/max(.005,avg))*.67,0.,2.72);
  boost*=1.-.956*dusk;
  float last=texture2D(previous,vec2(.5)).r*3.;
  float rate=boost<last?4.7:1.87;
  float now=mix(last,boost,1.-exp(-elapsed*rate));
  gl_FragColor=vec4(vec3(now/3.),1.);
}`

// Bilateral reconstruction follows the depth discontinuities along the
// rafters. Broad highlights in the sky and on the water keep their colour.
const compose=`
varying vec2 st;
uniform vec2 clipRange,pixel;
uniform sampler2D zMap,aoMap,base,veil,exposure;
uniform sampler2D stoneMirror;
uniform mat4 eyeWorld,stoneProjection;
uniform float stoneLevel;
uniform vec2 rayScale;
uniform float rainLevel,stoneFilm,weatherTime;
${impactField}
// A shallow puddle confines a wave more tightly than the open pond.
// Follow individual impacts in world space, fading before they alias.
vec2 filmRipples(vec2 p,float z){
  vec2 cell=p*3.25;
  vec2 id=floor(cell);
  float t=rainClock(id,weatherTime*1.14);
  float age=fract(t);
  vec2 v=fract(cell)-landing(id,floor(t));
  float dist=length(v);
  float rim=dist-age*.215;
  float signal=(1.-smoothstep(.01,.089,abs(rim)))*(1.-smoothstep(.12,.96,age));
  float amplitude=sin(rim*119.)*signal*smoothstep(0.,.044,age);
  return (v/max(dist,.01))*amplitude*(1.-smoothstep(3.4,8.8,z));
}
${airBlend}
float eyeZ(vec2 p){
  return clipRange.x/(1.-textureLod(zMap,p,0.).r*clipRange.y);
}
void main(){
  float z=eyeZ(st);
  #ifdef SMALL_VIEW
  // Opposite taps suppress the response on a sloping slab. Reject samples
  // on a distant background so they do not darken the outline of a column.
  float amount=1.,ao=1.;
  float span=.006*z+.001;
  for(int i=0;i<3;i++){
    float a=1.04719755*float(i);
    vec2 r=vec2(cos(a),sin(a))*pixel*min(7.,1.65+18./max(.1,z));
    float l=z-eyeZ(st+r),h=z-eyeZ(st-r);
    float crease=smoothstep(span,span*8.,l+h)*(1.-smoothstep(.125,.54,max(abs(l),abs(h))));
    ao-=.079*crease;
  }
  #else
  float ao=textureLod(aoMap,st,0.).r*2.;
  float amount=2.;
  if(z<48.){
    for(int x=-1;x<=1;x++){
      for(int y=-1;y<=1;y++){
        if(x==0&&y==0)continue;
        vec2 p=st+vec2(float(x),float(y))*pixel;
        float dz=(eyeZ(p)-z)/(.014+z*.006);
        float w=1./(1.+dz*dz);
        amount+=w;
        ao+=w*textureLod(aoMap,p,0.).r;
      }
    }
  }
  #endif
  vec4 rendered=textureLod(base,st,0.);
  vec3 rgb=rendered.rgb;
  if(stoneFilm>.001 && rendered.a<.994 && z<35.){
    vec3 ray=mat3(eyeWorld)*vec3((st-.5)*rayScale,-1.);
    vec3 pos=eyeWorld[3].xyz+ray*z;
    if(pos.y>-.06&&pos.y<.29&&ray.y<0.){
      // Reproject from the height of the paving. The clipping plane
      // clears the tiny ridges on each stone but keeps the rail above.
      vec4 clip=stoneProjection*vec4(pos.x,2.*stoneLevel-pos.y,pos.z,1.);
      vec2 uv=clip.xy/clip.w;
      float fresnel=pow(1.-abs(normalize(ray).y),3.);
      float film=(1.-rendered.a)*smoothstep(.004,.37,stoneFilm);
      if(rainLevel>.001&&z<8.8){
        uv+=vec2(.019,.029)*filmRipples(pos.xz,z)*rainLevel*film;
      }
      vec2 cracks=pos.xz*vec2(3.4,7.3);
      vec2 masonry=sin(cracks+1.4*cos(cracks.yx*2.61));
      uv+=masonry*vec2(.0038,.006)*(1.-.73*film);
      float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      vec3 reflected=vec3(0.);
      vec2 basis=vec2(cos(6.283*grain),sin(6.283*grain));
      for(int i=1;i<=9;i++){
        vec2 ox=basis*vec2(.0049,.015)*sqrt(float(i)/9.)*(1.324-.845*film);
        reflected+=textureLod(stoneMirror,clamp(uv+ox,.002,.998),0.).rgb;
        basis=mat2(-.73737,.67549,-.67549,-.73737)*basis;
      }
      rgb=mix(rgb*(1.-.34*film),reflected/9.,(.194+.66*fresnel)*film*film);
    }
  }
  rgb*=ao/amount;
  if(airStrength>.001)rgb=airlight(rgb,z);
  #ifndef SMALL_VIEW
  vec3 glow=texture2D(veil,st).rgb;
  rgb+=glow*mix(.044,.083,max(nightLevel,max(sunrise,sunset)));
  #endif
  float gain=exp2(texture2D(exposure,vec2(.5)).r*3.)-1.;
  rgb*=1.+gain/(1.+(5.2+gain*1.3)*max(rgb.r,max(rgb.g,rgb.b)));
  vec2 lens=st-.5;
  rgb*=1.095-.248*dot(lens,lens);
  float lum=dot(rgb,vec3(.2126,.7152,.0722));
  // Subtle filmic warmth in sunlit stone/plaster, cooler sky-lit shadow fill.
  rgb=mix(vec3(lum),rgb,1.06-.14*smoothstep(.26,.85,lum));
  rgb*=mix(vec3(1.005,1.008,1.045),vec3(1.022,1.002,.955),smoothstep(.03,.36,lum));
  rgb=max(rgb,vec3(0.));
  // Gently anchor deep shadows for crisp sunlit/shaded photographic contrast
  // without crushing interior timber details.
  float daylight=(1.-nightLevel)*(1.-rainLevel*.76);
  rgb*=mix(.88+.16*smoothstep(0.,.16,lum),.84+.24*smoothstep(.002,.18,lum),daylight);
  vec3 highlight=max(rgb-vec3(.53),vec3(0.));
  rgb=min(rgb,vec3(.53))+.47*(1.-exp(-highlight/.47));
  rgb+=vec3(.0011,.00135,.00165);
  gl_FragColor=vec4(rgb,1.);
  #include <colorspace_fragment>
}`

export function contactPass(renderer,camera,water,sun,field) {
  const pond=water.material.uniforms
  const full=new T.Scene()
  const flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const pixel={value:new T.Vector2()}
  const rayScale={value:new T.Vector2()}
  const clipRange={value:new T.Vector2(camera.near,1-camera.near/camera.far)}
  const zMap={value:new T.DepthTexture(1,1,T.UnsignedIntType)}
  const hdr=renderer.extensions.has('EXT_color_buffer_float') && renderer.extensions.has('EXT_float_blend')
  const compact=matchMedia('(pointer: coarse)').matches||renderer.domElement.clientWidth<720
  const pavement=pavementMirror(water,compact)
  const target=new T.WebGLRenderTarget(1,1,{
    depthTexture:zMap.value, samples:Math.min(compact?2:4,renderer.capabilities.maxSamples),
    colorSpace:hdr?T.LinearSRGBColorSpace:T.SRGBColorSpace,
    type:hdr?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:false
  })
  const mask=new T.WebGLRenderTarget(1,1,{depthBuffer:false,format:T.RedFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter})
  const aoPixel={value:new T.Vector2()}
  const material=(fragmentShader,uniforms)=>new T.ShaderMaterial({
    vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,depthTest:false,depthWrite:false,uniforms
  })
  const sample=material(occlusion,{pixel:aoPixel,zMap,clipRange,rayScale})
  const blur=()=>new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:hdr?T.HalfFloatType:T.UnsignedByteType})
  const a=blur(),b=blur()
  let last=blur(),next=blur()
  const previousPosition=new T.Vector3(999,999,999)
  const meter=material(adapt,{zMap,clipRange,base:{value:target.texture},previous:{value:last.texture},
    elapsed:{value:0},dusk:pond.night})
  const extract=material(scatter,{base:{value:target.texture},pixel})
  const horizontal=material(filterLight,{src:{value:a.texture},stride:{value:new T.Vector2()}})
  const vertical=material(filterLight,{src:{value:b.texture},stride:{value:new T.Vector2()}})
  const airTarget=blur(),airPixel={value:new T.Vector2()}
  const eyeWorld={value:camera.matrixWorld}
  const airStrength={value:1}
  const atmosphere=material(airPass,{
    zMap,rayScale,clipRange,eyeWorld,shadowDepth:{value:null},
    lampVolume:{value:field.map},worldBounds:{value:field.scale},
    sunMatrix:{value:sun.shadow.matrix},lightDirection:{value:fromSun},
    dusk:pond.night,rainLevel:pond.rain,moment:pond.cloudPhase,clearSun:pond.clearSun,
    sunrise:pond.morning,basin:pond.footprint
  })
  const combine=material(compose,{pixel,zMap,clipRange,rayScale,aoMap:{value:mask.texture},exposure:{value:next.texture},
    base:{value:target.texture},veil:{value:a.texture},stoneMirror:pavement.texture,stoneLevel:pavement.level,
    stoneProjection:pavement.matrix,eyeWorld,rainLevel:pond.rain,stoneFilm:pond.film,weatherTime:pond.time,
    nightLevel:pond.night,sunset:pond.evening,sunrise:pond.morning,air:{value:airTarget.texture},airPixel,airStrength})
  if(compact){
    atmosphere.defines.SMALL_VIEW=1
    combine.defines.SMALL_VIEW=1
  }
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),sample)
  plane.frustumCulled=false
  full.add(plane)
  const size=new T.Vector2()
  function direct(){
    return renderer.getPixelRatio()<.84 || (compact&&(!hdr||renderer.capabilities.maxSamples<2))
  }
  // Three r180 renders the shared solar map once before walking through
  // the colour views of an ArrayCamera. Supply no colour views for this
  // prepass. No displaced tree level can leak into the visible frame.
  const solar=new T.ArrayCamera([])
  solar.userData.solar=true
  function draw(scene,dt){
    if(renderer.shadowMap.enabled&&renderer.shadowMap.needsUpdate){
      // The caster list shares the current building-detail thresholds.
      // A solar camera at the origin also changed which window geometry
      // survived the hysteresis band on the way back to the eye camera.
      solar.position.copy(camera.position)
      solar.quaternion.copy(camera.quaternion)
      solar.zoom=camera.zoom
      solar.aspect=camera.aspect
      solar.projectionMatrix.copy(camera.projectionMatrix)
      solar.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
      renderer.render(scene,solar)
      // r180 increments its upload epoch AFTER collecting colour objects,
      // just before rendering shadows. Thus the shadow list and the next
      // eye list would share an epoch in WebGLObjects.update(). Separate
      // them so culled tree matrices reach the GPU on this very frame.
      // This does not touch the simulation clock or visible frame count.
      renderer.info.render.frame++
    }
    // Keep a direct render path if the frame budget falls too low.
    if(direct()){
      renderer.render(scene,camera)
      return
    }
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x,size.y)
    if(!compact){
      const mw=Math.max(1,Math.round(size.x*.67)),mh=Math.max(1,Math.round(size.y*.67))
      mask.setSize(mw,mh)
      aoPixel.value.set(1/mw,1/mh)
    }
    pixel.value.set(1/size.x,1/size.y)
    const proj=camera.projectionMatrix.elements
    rayScale.value.set(2/proj[0],2/proj[5])
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    pavement.update(renderer,scene,camera,pond.time,pond.film.value)
    meter.uniforms.elapsed.value=previousPosition.distanceToSquared(camera.position)>4 ? 5 : dt
    previousPosition.copy(camera.position)
    meter.uniforms.previous.value=last.texture
    renderer.setRenderTarget(next)
    plane.material=meter
    renderer.render(full,flat)
    combine.uniforms.exposure.value=next.texture
    const swap=last
    last=next
    next=swap
    const factor=compact?7:5
    const width=Math.ceil(size.x/factor),height=Math.ceil(size.y/factor)
    if(airStrength.value>.001&&sun.shadow.map){
      airTarget.setSize(width,height)
      airPixel.value.set(1/width,1/height)
      atmosphere.uniforms.shadowDepth.value=sun.shadow.map.texture
      plane.material=atmosphere
      renderer.setRenderTarget(airTarget)
      renderer.render(full,flat)
    }
    if(!compact){
      a.setSize(width,height)
      b.setSize(width,height)
      horizontal.uniforms.stride.value.set(1.18/width,0)
      vertical.uniforms.stride.value.set(0,1.18/height)
      renderer.setRenderTarget(a)
      plane.material=extract
      renderer.render(full,flat)
      renderer.setRenderTarget(b)
      plane.material=horizontal
      renderer.render(full,flat)
      renderer.setRenderTarget(a)
      plane.material=vertical
      renderer.render(full,flat)
      renderer.setRenderTarget(mask)
      plane.material=sample
      renderer.render(full,flat)
    }
    renderer.setRenderTarget(null)
    plane.material=combine
    renderer.render(full,flat)
  }
  draw.prepare=async scene=>{
    // Compile with the same colour space as the first scene pass. A compile
    // against the canvas would create a second set of material programs.
    camera.updateMatrixWorld()
    scene.updateMatrixWorld()
    scene.onBeforeRender(renderer,scene,camera,null)
    if(!direct()){
      renderer.getDrawingBufferSize(size)
      target.setSize(size.x,size.y)
      renderer.setRenderTarget(target)
    }
    try {
      const programs=[renderer.compileAsync(scene,camera)]
      if(!direct()){
        const list=compact?[meter,atmosphere]:[meter,atmosphere,extract,horizontal,vertical,sample]
        for(const pass of list){
          plane.material=pass
          programs.push(renderer.compileAsync(full,flat))
        }
        renderer.setRenderTarget(null)
        plane.material=combine
        programs.push(renderer.compileAsync(full,flat))
      }
      // Upload textures for both sides of a turn while the shader compiler
      // is busy. Otherwise the first glance behind a wall can stall a frame.
      const textures=new Set()
      scene.traverse(object=>{
        const mat=object.material
        if(!mat||mat.isShaderMaterial)return
        for(const value of Object.values(mat)){
          if(value?.isTexture&&value.image&&!value.isRenderTargetTexture)textures.add(value)
        }
      })
      for(const texture of textures)renderer.initTexture(texture)
      await Promise.all(programs)
    }
    finally { renderer.setRenderTarget(null) }
  }
  draw.air=airStrength
  return draw
}
