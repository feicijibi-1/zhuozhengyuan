// A survey patch has the same physical units as the original central field.
// Integrate on the GPU. One shadow depth buffer is reused for every ray.
export async function skyPatch({left,top,samples=512,resolution=3072,phase=0}){
  const T=window.garden.three
  const {scene,renderer,camera}=window.garden
  camera.position.set(left+64,2,top+45)
  camera.updateMatrixWorld()
  scene.updateMatrixWorld(true)
  renderer.shadowMap.needsUpdate=true
  scene.onBeforeRender(renderer,scene,camera)
  const before=scene.onBeforeRender
  scene.onBeforeRender=()=>{}
  renderer.shadowMap.enabled=false
  renderer.shadowMap.needsUpdate=false
  scene.background=null
  const depth=new T.WebGLRenderTarget(resolution,resolution,{depthTexture:new T.DepthTexture(resolution,resolution)})
  const w=512,h=360
  if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('Sky bake requires floating point render targets')
  const wide=renderer.extensions.has('EXT_float_blend')
  if(!wide&&samples>640)throw Error('Use 640 samples or fewer for half-float accumulation')
  const target=new T.WebGLRenderTarget(4*w,3*h,{depthBuffer:false,type:wide?T.FloatType:T.HalfFloatType,count:3})
  const shaders=new Map()
  const saved=[]
  scene.traverse(o=>{
    if(!o.isMesh && !o.isLine)return
    saved.push([o,o.visible,o.material])
    if(!o.castShadow || !o.isMesh || o.material.transparent){
      o.visible=false
      return
    }
    const key=o.material.alphaTest>0?o.material:null
    if(!shaders.has(key)){
      const m=new T.MeshDepthMaterial({side:T.DoubleSide})
      m.colorWrite=false
      if(key){m.map=key.map;m.alphaTest=key.alphaTest}
      shaders.set(key,m)
    }
    o.material=shaders.get(key)
  })
  const light=new T.OrthographicCamera(-80,80,80,-80,1,296)
  const plane=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,2)
  const matrix=new T.Matrix4()
  const bake=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    uniforms:{origin:{value:new T.Vector2(left,top)},z:{value:depth.depthTexture},lightClip:{value:matrix},omega:{value:new T.Vector3()}},
    glslVersion:T.GLSL3,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D z;
      uniform mat4 lightClip;
      uniform vec2 origin;
      uniform vec3 omega;
      layout(location=0) out vec4 overhead;
      layout(location=1) out vec4 across;
      layout(location=2) out vec4 along;
      float visible(vec3 uv){
        float first=textureLod(z,uv.xy,0.).r;
        return (uv.z<first+.00023)?1.:0.;
      }
      void main(){
        vec2 cell=vec2(512.,360.);
        vec2 tile=floor(gl_FragCoord.xy/cell);
        vec2 xz=mod(gl_FragCoord.xy,cell)*.25+origin;
        vec3 p=vec3(xz.x,tile.x+tile.y*4.-.625,xz.y);
        vec3 uv=(lightClip*vec4(p,1.)).xyz*.5+.5;
        vec3 dh=lightClip[1].xyz*.125;
        vec4 sky=vec4(visible(uv),visible(uv+dh),visible(uv+2.*dh),visible(uv+3.*dh));
        overhead=sky*omega.y;
        across=sky*omega.x;
        along=sky*omega.z;
      }`
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),bake)
  quad.frustumCulled=false
  plane.add(quad)
  renderer.autoClear=false
  renderer.setRenderTarget(target)
  renderer.setClearColor(0,0)
  renderer.clear(true,false,false)
  const size=w*h*48
  const data=wide?new Float32Array(size):new Uint16Array(size)
  const half=size/8
  const volume=new Uint8Array(size+2*half)
  for(let i=0;i<samples;i++){
    const theta=i*2.39996323+phase*1.941611038
    const y=(i+.5)/samples,r=Math.sqrt(1-y*y)
    bake.uniforms.omega.value.set(r*Math.cos(theta),y,r*Math.sin(theta)).multiplyScalar(2/samples)
    light.position.set(left+64+156*r*Math.cos(theta),4+156*y,top+45+156*r*Math.sin(theta))
    light.lookAt(left+64,4,top+45)
    light.updateMatrixWorld()
    matrix.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
    renderer.setRenderTarget(depth)
    renderer.clear(false,true,false)
    renderer.render(scene,light)
    renderer.setRenderTarget(target)
    renderer.render(plane,flat)
    if((i+1)%128===0){
      console.log('Sky samples',i+1)
      // Bound GPU command backlog during long offline studies.
      renderer.getContext().finish()
      await new Promise(r=>setTimeout(r,0))
    }
  }
  const decode=Float32Array.from({length:65536},(_,i)=>T.DataUtils.fromHalfFloat(i))
  const quantise=value=>Math.max(0,Math.min(255,Math.round(value*255)))
  const bent=new Float32Array(half)
  for(let part=0;part<3;part++){
    renderer.readRenderTargetPixels(target,0,0,4*w,3*h,data,undefined,part)
    bent.fill(0)
    for(let s=0;s<48;s++){
      const y0=Math.floor(s/16)*h,x0=(Math.floor(s/4)%4)*w,c=s%4
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const v=data[4*((y+y0)*4*w+x0+x)+c],value=wide?v:decode[v]
        if(part===0)volume[(s*h+y)*w+x]=quantise(value)
        else bent[(((s>>1)*h/2+(y>>1))*w/2+(x>>1))]+=value/8
      }
    }
    // The projected solid angle in one horizontal direction is in
    // [-0.5,+0.5]. Both channels fit the spare alpha bytes of the probes.
    if(part!==0)for(let i=0;i<half;i++)volume[size+(part-1)*half+i]=quantise(.5+bent[i])
  }
  for(const [o,visible,material] of saved){o.visible=visible;o.material=material}
  scene.onBeforeRender=before
  for(const m of shaders.values())m.dispose()
  renderer.setRenderTarget(null)
  renderer.autoClear=true
  target.dispose()
  depth.dispose()
  bake.dispose()
  quad.geometry.dispose()
  const error=renderer.getContext().getError()
  if(error)throw Error('Sky WebGL '+error)
  return volume
}
