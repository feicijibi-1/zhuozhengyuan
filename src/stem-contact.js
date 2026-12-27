import * as T from 'three'
import {waterY} from './plan.js'
import {breezeUniforms} from './wind.js'

// Find the waterline on each curved stalk after the plants have leaned clear
// of their neighbours. Integrate edge midpoints by length. Tessellating the
// stem more finely must not shift the centre of curvature.
export function stemSections(scene){
  const sections=[],m=new T.Matrix4(),p=new T.Vector3()
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{
    if(!o.isInstancedMesh||o.name!=='lotus-stem')return
    const {attributes:{position},index}=o.geometry
    const coords=new Float64Array(position.count*3),ids=[0,0,0]
    for(let k=0;k<o.count;k++){
      o.getMatrixAt(k,m)
      m.premultiply(o.matrixWorld)
      for(let j=0;j<position.count;j++){
        p.fromBufferAttribute(position,j).applyMatrix4(m)
        coords[3*j]=p.x
        coords[3*j+1]=p.y-waterY
        coords[3*j+2]=p.z
      }
      let perimeter=0,x=0,z=0
      for(let j=0;j<(index?.count??position.count);j+=3){
        for(let h=0;h<3;h++)ids[h]=3*(index?index.getX(j+h):j+h)
        let a,b
        for(let t=0;t<3;t++){
          const u=ids[t],v=ids[(t+1)%3]
          if((coords[u+1]>0)===(coords[v+1]>0))continue
          const s=coords[u+1]/(coords[u+1]-coords[v+1])
          const X=coords[u]+s*(coords[v]-coords[u])
          const Z=coords[u+2]+s*(coords[v+2]-coords[u+2])
          if(a===undefined){a=X;b=Z;continue}
          const length=Math.hypot(X-a,Z-b)
          perimeter+=length
          x+=.5*(X+a)*length
          z+=.5*(Z+b)*length
        }
      }
      if(perimeter>.003)sections.push([x/perimeter,z/perimeter,perimeter/(2*Math.PI)])
    }
  })
  return sections
}

// A millimetre-scale curved interface at the stem. The larger ring is a
// short wavelet under a gust. Only the centre of the interface rises.
export function plantContact(scene,parent,pond){
  const shoots=stemSections(scene)
  if(!shoots.length)return
  const geo=new T.BufferGeometry(),points=[],tri=[]
  const M=10
  const section=[[.59,.0022],[1.03,.00172],[1.61,.00073],[3,.00019],[14,.00016]]
  for(const [r,[radius,y]] of section.entries()){
    for(let j=0;j<M;j++){
      const a=2*Math.PI*j/M
      points.push(Math.cos(a)*radius,y,Math.sin(a)*radius)
      if(r>0){
        const i=r*M+j,k=r*M+(j+1)%M
        tri.push(i-M,k-M,i,i,k-M,k)
      }
    }
  }
  geo.setIndex(tri)
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  const mat=new T.ShaderMaterial({
    uniforms:{...breezeUniforms,phase:pond.time,mirror:pond.mirrorSampler,night:pond.night,
      projection:pond.textureMatrix,sunDir:pond.sunDirection,rain:pond.rain},
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`varying vec3 world;
      varying vec2 centre;
      varying float radius;
      void main(){
        vec4 q=instanceMatrix*vec4(position,1.);
        world=q.xyz;
        centre=instanceMatrix[3].xz;
        radius=instanceMatrix[0].x;
        gl_Position=projectionMatrix*viewMatrix*q;
      }`,
    fragmentShader:`varying vec3 world;
      varying vec2 centre;
      varying float radius;
      uniform float windStrength,phase,night,rain;
      uniform vec3 sunDir;
      uniform sampler2D mirror;
      uniform mat4 projection;
      void main(){
        vec3 ray=world-cameraPosition;
        float dist=length(ray);
        float fade=(1.-smoothstep(4.,9.,dist))*(1.-.47*rain);
        if(fade<.003)discard;
        vec2 offset=world.xz-centre;
        float r=length(offset);
        vec2 dir=offset/max(.0001,r);
        float reach=clamp(radius*13.,.049,.11);
        float seed=dot(centre,vec2(.731,1.22));
        float age=fract(phase*.761+seed*2.31);
        float pulse=sin(seed*.52+phase*1.36)+.33*sin(1.15*seed-2.07*phase);
        float surge=smoothstep(.15,.96,abs(pulse));
        float arc=r/reach-age;
        float radial=(1.-smoothstep(.012,.23,abs(arc)))*sin(23.*arc);
        float tide=radial*.044*windStrength*surge*smoothstep(.0,.18,age)*(1.-smoothstep(.43,.98,age));
        float wet=exp(-max(.0,r-radius)*286.);
        float tilt=.35*wet+tide;
        vec3 N=normalize(vec3(tilt*dir.x,1.,tilt*dir.y));
        vec3 refl=reflect(ray/dist,N);
        vec4 q=projection*vec4(world+refl*1.7,1.);
        vec2 uv=q.xy/max(.001,q.w);
        vec3 env=texture2D(mirror,clamp(uv,.002,.998)).rgb;
        vec3 glow=mix(vec3(.23,.32,.39),vec3(.062,.132,.22),night);
        float shine=pow(max(0.,dot(refl,sunDir)),168.);
        float opacity=(.63*wet+abs(tide)*2.42)*fade*(1.-smoothstep(.68,1.,r/reach));
        vec3 wetEdge=mix(vec3(.009,.014,.011),mix(env,glow,.61),smoothstep(.85,1.62,r/radius));
        gl_FragColor=vec4(wetEdge+shine*(1.-night)*.34,opacity);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(geo,mat,shoots.length),m=new T.Matrix4()
  mesh.name='荷梗 · 弯月水线'
  mesh.renderOrder=3
  shoots.forEach(([x,z,r],i)=>mesh.setMatrixAt(i,m.makeScale(r,1,r).setPosition(x,waterY,z)))
  parent.add(mesh)
}
