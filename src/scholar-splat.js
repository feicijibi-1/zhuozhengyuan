import * as T from 'three'

// Decode the local 32-byte SPLAT format. Keep the centres, ellipsoids and
// colours in one immutable GPU texture. Only a depth order changes on a turn.
export async function scholarSplat(x,z){
  const response=await fetch(import.meta.env.BASE_URL+'models/xiuyun.splat')
  if(!response.ok)throw Error('岫云试样不可用')
  const bytes=await response.arrayBuffer()
  const n=bytes.byteLength/32
  if(n!==32768)throw Error('岫云试样不完整')
  const values=new Float32Array(bytes)
  const raw=new Uint8Array(bytes)
  const texels=new Float32Array(n*16)
  for(let i=0;i<n;i++){
    const k=i*16
    for(let a=0;a<3;a++){
      texels[k+a]=values[i*8+a]
      texels[k+4+a]=values[i*8+3+a]
    }
    for(let a=0;a<4;a++){
      texels[k+8+a]=raw[32*i+28+a]-128
      texels[k+12+a]=raw[32*i+24+a]/255
    }
  }
  const data=new T.DataTexture(texels,1024,n/256,T.RGBAFormat,T.FloatType)
  data.needsUpdate=true
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  g.setIndex([0,1,2,0,2,3])
  const order=new T.InstancedBufferAttribute(new Float32Array(n),1).setUsage(T.DynamicDrawUsage)
  for(let i=0;i<n;i++)order.array[i]=i
  g.setAttribute('sequence',order)
  g.instanceCount=n
  g.boundingSphere=new T.Sphere(new T.Vector3(),.74)
  const viewport=new T.Vector2()
  const m=new T.ShaderMaterial({
    uniforms:{data:{value:data},pixels:{value:viewport},ambient:{value:1}},
    transparent:true,depthWrite:false,depthTest:true,
    vertexShader:`
    uniform sampler2D data;
    uniform vec2 pixels;
    attribute float sequence;
    varying vec2 delta;
    varying vec4 color4;
    void main(){
      int id=int(sequence);
      ivec2 uv=ivec2((id&255)*4,id>>8);
      vec3 p=texelFetch(data,uv,0).xyz;
      vec3 s=texelFetchOffset(data,uv,0,ivec2(1,0)).xyz;
      vec4 q=texelFetchOffset(data,uv,0,ivec2(2,0));
      color4=texelFetchOffset(data,uv,0,ivec2(3,0));
      vec4 eye=modelViewMatrix*vec4(p,1.);
      // Retain the load-bearing stone plinth from the original GLB.
      if(eye.z>-.045||color4.a<.004||p.y>.346){gl_Position=vec4(2.,2.,2.,1.);return;}
      q=dot(q,q)>0.?normalize(q):vec4(1.,0.,0.,0.);
      float w=q.x,x=q.y,y=q.z,z=q.w;
      mat3 basis=mat3(
        vec3(1.-2.*(y*y+z*z),2.*(x*y+w*z),2.*(x*z-w*y))*s.x,
        vec3(2.*(x*y-w*z),1.-2.*(x*x+z*z),2.*(y*z+w*x))*s.y,
        vec3(2.*(x*z+w*y),2.*(y*z-w*x),1.-2.*(x*x+y*y))*s.z);
      mat3 viewAxes=mat3(modelViewMatrix)*basis;
      vec2 focal=.5*pixels*vec2(projectionMatrix[0][0],projectionMatrix[1][1])/(-eye.z);
      vec3 u=(vec3(1.,0.,-eye.x/eye.z)*viewAxes)*focal.x;
      vec3 v=(vec3(0.,1.,-eye.y/eye.z)*viewAxes)*focal.y;
      // Project the 3D covariance with the perspective Jacobian.
      // Cholesky yields a pair of (possibly oblique) ellipse axes.
      float a=dot(u,u),b=dot(u,v),c=dot(v,v);
      float d=sqrt(a+.26),e=b/d,f=sqrt(max(.26,c+.26-e*e));
      color4.a*=sqrt(max(0.,a*c-b*b))/(d*f);
      delta=position.xy*3.28;
      vec2 offset=vec2(d*delta.x,e*delta.x+f*delta.y);
      gl_Position=projectionMatrix*eye;
      gl_Position.xy+=offset*gl_Position.w*2./pixels;
    }`,
    fragmentShader:`
    uniform float ambient;
    varying vec2 delta;
    varying vec4 color4;
    void main(){
      float a=color4.a*exp(-.5*dot(delta,delta));
      if(a<.00392)discard;
      vec3 rgb=(pow(color4.rgb,vec3(2.25))*.73+vec3(.018,.022,.023))*ambient;
      gl_FragColor=vec4(rgb,a);
      #include <colorspace_fragment>
    }`
  })
  const mesh=new T.Mesh(g,m)
  mesh.name='岫云 · TripoSplat'
  mesh.position.set(x,1.384,z)
  mesh.scale.setScalar(2.86)
  mesh.quaternion.setFromAxisAngle(new T.Vector3(1,0,-1).normalize(),Math.PI)
  const bins=new Uint32Array(2048),keys=new Uint16Array(n)
  const last=new T.Vector3(9,9,9),axis=new T.Vector3()
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    const rt=renderer.getRenderTarget()
    if(rt)viewport.set(rt.width,rt.height)
    else renderer.getDrawingBufferSize(viewport)
    m.uniforms.ambient.value=.16+.92*Math.min(1,scene.environmentIntensity*1.8)
    const e=camera.matrixWorldInverse.elements,h=mesh.matrixWorld.elements
    axis.set(e[2]*h[0]+e[6]*h[1]+e[10]*h[2],e[2]*h[4]+e[6]*h[5]+e[10]*h[6],e[2]*h[8]+e[6]*h[9]+e[10]*h[10]).normalize()
    if(axis.distanceToSquared(last)<.00003)return
    last.copy(axis)
    bins.fill(0)
    for(let i=0;i<n;i++){
      const p=i*8
      const depth=axis.x*values[p]+axis.y*values[p+1]+axis.z*values[p+2]
      const k=1024+Math.round(depth*1460)
      bins[k]++
      keys[i]=k
    }
    for(let i=1;i<bins.length;i++)bins[i]+=bins[i-1]
    for(let i=n-1;i>=0;i--)order.array[--bins[keys[i]]]=i
    order.needsUpdate=true
  }
  return mesh
}
