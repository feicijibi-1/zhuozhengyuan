import * as T from 'three'
import { worldBounds as bounds } from './plan.js'

// One RGBA texel records four height samples of the baked lantern light.
// Sampling it on the actual paving avoids floating decals over the water.
function bakeLight(points) {
  const [x0,z0,x1,z1]=bounds
  const w=(x1-x0)*5,h=(z1-z0)*5
  const pixels=new Uint8Array(w*h*4)
  function stamp(x,z,r,channels){
    const a=(x-x0)*5-.5,b=(z-z0)*5-.5,s=r*5
    for(let i=Math.max(0,Math.floor(a-s));i<=Math.min(w-1,a+s);i++){
      for(let j=Math.max(0,Math.floor(b-s));j<=Math.min(h-1,b+s);j++){
        const d=((i-a)**2+(j-b)**2)/(s*s)
        if(d>=1)continue
        const weight=255*(1-d)**3
        for(let k=0;k<4;k++){
          const ix=(j*w+i)*4+k
          pixels[ix]=Math.min(255,pixels[ix]+weight*channels[k])
        }
      }
    }
  }
  for(const {x,y,z} of points){
    if(y>4){
      stamp(x,z,3.4,[0,.01,.09,.44])
    }else{
      stamp(x,z,3.65,[.22,.16,.07,0])
      stamp(x,z,2.12,[.025,.54,.12,0])
    }
  }
  const map=new T.DataTexture(pixels,w,h)
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return {map,scale:new T.Vector4(x0,z0,x1-x0,z1-z0)}
}

function illuminate(material,field,night){
  const windowPane=material.transparent
  const prior=material.onBeforeCompile
  const previousKey=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>previousKey+(windowPane?'-garden-glass':'-garden-amber')
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    shader.uniforms.uLampField={value:field.map}
    shader.uniforms.uLampBounds={value:field.scale}
    shader.uniforms.uLampNight=night
    shader.vertexShader='varying vec3 vLampWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec4 lampVertex=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        lampVertex=instanceMatrix*lampVertex;
      #endif
      vLampWorld=(modelMatrix*lampVertex).xyz;
    `)
    shader.fragmentShader=`
      varying vec3 vLampWorld;
      uniform sampler2D uLampField;
      uniform vec4 uLampBounds;
      uniform float uLampNight;
    `+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      if(uLampNight>.001){
        vec2 st=(vLampWorld.xz-uLampBounds.xy)/uLampBounds.zw;
        vec4 samples=texture2D(uLampField,st);
        float y=vLampWorld.y;
        float light=mix(samples.r,samples.g,smoothstep(.0,2.55,y));
        light=mix(light,samples.b,smoothstep(2.55,4.2,y));
        light=mix(light,samples.a,smoothstep(4.2,6.5,y));
        light*=smoothstep(-.36,.11,y)*(1.-smoothstep(6.6,7.6,y));
        vec3 amber=vec3(1.,.345,.082);
        totalEmissiveRadiance+=uLampNight*amber*light*(diffuseColor.rgb*1.02+vec3(.042));
        ${windowPane?`
          float paper=.23+.36*light+.085*cos((y-1.62)*1.76);
          totalEmissiveRadiance+=uLampNight*amber*paper;
        `:''}
      }
    `)
  }
  material.needsUpdate=true
}

function softHalo(points,night){
  const n=128,bytes=new Uint8Array(n*n)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const d=((2*i+1)/n-1)**2+((2*j+1)/n-1)**2
    const a=.48*Math.exp(-d*67)+.29*Math.exp(-d*12)+.23*Math.exp(-d*4)
    bytes[j*n+i]=255*a*Math.max(0,1-d)
  }
  const texture=new T.DataTexture(bytes,n,n,T.RedFormat)
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  const material=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{mask:{value:texture},intensity:night},
    vertexShader:`
      attribute float pendant;
      varying vec2 st;
      varying float fade;
      void main(){
        st=uv;
        mat4 lampView=modelViewMatrix*instanceMatrix;
        vec4 center=lampView[3];
        fade=(1.-smoothstep(25.,66.,-center.z))*smoothstep(.36,1.8,-center.z);
        float radius=length(instanceMatrix[0].xyz);
        // The shade is a capped cylinder. Its depth support depends on
        // elevation as well as radius. Put the veil in front of the ribs
        // without inflating it as the eye approaches or looks upward.
        float reach=length(vec2(lampView[0].z,lampView[2].z))+abs(lampView[1].z);
        if(pendant>.5){
          // The eight outer beads and the long centre tassel project
          // beyond the lower rim when looking up from a seat.
          float down=max(0.,-lampView[1].z/length(lampView[1].xyz));
          float side=sqrt(max(0.,1.-down*down));
          reach=max(reach,max(.24*side+.542*down,.04*side+.654*down));
        }
        float front=1.-min(.78,(reach+.046)/max(.32,-center.z));
        center.xyz*=front;
        center.xy+=position.xy*radius*12.1*front;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float fade;
      uniform sampler2D mask;
      uniform float intensity;
      void main(){
        float strength=texture2D(mask,st).r;
        gl_FragColor=vec4(mix(vec3(1.,.35,.085),vec3(1.,.77,.42),strength),strength*.39*fade*intensity);
      }`
  })
  const halos=new T.InstancedMesh(new T.PlaneGeometry(),material,points.length)
  const pendants=Float32Array.from(points,p=>Number(p.pendant))
  halos.geometry.setAttribute('pendant',new T.InstancedBufferAttribute(pendants,1))
  halos.name='灯纱余晕'
  halos.frustumCulled=false
  halos.renderOrder=3
  points.forEach(({matrix},i)=>halos.setMatrixAt(i,matrix))
  return halos
}

// Light diffuses through a thin paper shade. The poles and the wooden
// mullions block more of it than the centre of each panel.
function lanternShade(material,kind){
  const previous=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-shade-'+kind
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer)
    shader.vertexShader='varying vec3 vShade;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vShade=position;')
    shader.fragmentShader='varying vec3 vShade;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float heightShade=abs(vShade.y);
      float across=dot(vShade.xz,vec2(1.,.71));
      float border=${kind===0?'smoothstep(.68,.93,heightShade)':'max(smoothstep(.65,1.,heightShade),smoothstep(.945,1.,length(vShade.xz)))'};
      float through=exp(-1.72*heightShade*heightShade)*(1.-.64*border);
      float warp=sin(across*313.)*(1.-smoothstep(.003,.012,fwidth(across)));
      float weft=sin(vShade.y*218.+.58*sin(across*12.))*(1.-smoothstep(.004,.015,fwidth(vShade.y)));
      float tissue=1.+.046*warp+.041*weft+.028*sin(26.*across+18.*vShade.y)*cos(38.*vShade.y);
      diffuseColor.rgb*=tissue*(.81+.27*through-.28*border);
      totalEmissiveRadiance*=tissue*mix(vec3(.34,.20,.105),vec3(1.45,1.49,1.68),through);
    `)
  }
}
export function lanterns(scene,lamps){
  lamps.forEach(lanternShade)
  const sources=new Set(lamps),architecture=new Set(),materials=new Set()
  const points=[]
  scene.updateMatrixWorld(true)
  scene.traverse(mesh=>{
    // Even an unlit pavilion uses the world-space varying for its plaster
    // and rain streaks. It may also catch light from a neighbouring lamp.
    if(mesh.userData.historicBuilding)architecture.add(mesh)
    // The four tea tables share root-level instances across the two halls.
    if(mesh.userData.furnishing)materials.add(mesh.material)
    if(mesh.isInstancedMesh&&sources.has(mesh.material)){
      architecture.add(mesh.parent)
      for(let i=0;i<mesh.count;i++){
        const matrix=new T.Matrix4()
        mesh.getMatrixAt(i,matrix)
        matrix.premultiply(mesh.matrixWorld)
        const {x,y,z}=new T.Vector3().setFromMatrixPosition(matrix)
        points.push({x,y,z,matrix,pendant:mesh.name==='八棱宫灯'})
      }
    }
    if(mesh.isMesh&&!mesh.isInstancedMesh&&mesh.material.isMeshStandardMaterial&&
      mesh.material.vertexColors&&(mesh.material.map?.isCanvasTexture||mesh.material.map?.userData.stoneFinish)) materials.add(mesh.material)
  })
  for(const group of architecture)for(const child of group.children){
    const mat=child.material
    if(mat?.isMeshStandardMaterial&&!sources.has(mat))materials.add(mat)
  }
  const night={value:0}, field=bakeLight(points)
  for(const material of materials)illuminate(material,field,night)
  const halo=softHalo(points,night)
  halo.visible=false
  scene.add(halo)
  const update=nightFactor=>{
    night.value=nightFactor
    halo.visible=nightFactor>.001
  }
  return {field,update}
}
