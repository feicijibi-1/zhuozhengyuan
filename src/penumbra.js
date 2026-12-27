import {MeshDepthMaterial,RGBADepthPacking,ShaderChunk} from 'three'
import {breezeField,breezeUniforms} from './wind.js'

// The orthographic light covers 142 by 136 metres. Resolve the projected
// solar disk against a receiver plane in shadow texels. Samples close to a
// stone footing keep a tight footprint, those cast by a canopy spread out.
// All taps stay fixed in light space as the visitor moves.
const soft=`
  vec2 units=1./shadowMapSize;
  vec2 projected=shadowCoord.xy*shadowMapSize-.5;
  vec2 nearest=floor(projected+.5);
  vec2 fraction=projected-nearest;
  vec2 uv=(nearest+.5)*units;
  vec3 pixel=vec3(projected,shadowCoord.z);
  vec3 plane=cross(dFdx(pixel),dFdy(pixel));
  vec2 slope=vec2(0.);
  if(abs(plane.z)>.000002){
    slope=clamp(-plane.xy/plane.z,vec2(-.00052),vec2(.00052));
  }
  float depth=shadowCoord.z-dot(fraction,slope);
  // A quadratic footprint goes to zero at its edges. It keeps the
  // blocker estimate continuous when crossing a shadow texel boundary.
  float blockers=0.,separation=0.,foliage=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 offset=vec2(float(x),float(y));
    vec4 tag=textureLod(shadowMap,uv+offset*units,0.);
    float gap=depth+dot(offset,slope)-unpackRGBAToDepth(tag);
    vec2 d=abs(offset-fraction);
    vec2 w=mix(.75-d*d,.5*(1.5-d)*(1.5-d),step(.5,d));
    float obstruct=smoothstep(.00005,.0004,gap)*w.x*w.y;
    blockers+=obstruct;
    separation+=obstruct*clamp(gap,0.,.091);
    foliage+=obstruct*tag.a;
  }
  float metres=185.*separation/max(.18,blockers);
  // Only leaves move. Evaluate the shared gust at the estimated position
  // of the branch and project it into the orthographic light view.
  if(foliage>.001&&windStrength>0.){
    vec3 plant=vGridWorld+toSource*metres;
    vec3 sway=gustAt(plant)*(.028*foliage/max(.39,blockers));
    vec2 motion=(mat3(lampTransform)*sway).xy*shadowMapSize;
    projected-=clamp(motion,vec2(-1.08),vec2(1.08));
    nearest=floor(projected+.5);
    fraction=projected-nearest;
    depth=shadowCoord.z-dot(fraction,slope);
    uv=(nearest+.5)*units;
  }
  // Slightly wider minimum PCF footprint softens diagonal eave-tile stair-stepping
  // on white plaster walls while keeping footing contacts grounded.
  float width=clamp(1.68+metres*.0062*shadowMapSize.x/142.,1.68,2.85);
  float sum=0.,weight=0.;
  for(int j=-2;j<=2;j++){
    if(abs(float(j)-fraction.y)>=width)continue;
    for(int i=-2;i<=2;i++){
      vec2 d=vec2(float(i),float(j));
      vec2 span=width-abs(d-fraction);
      if(span.x<=0.)continue;
      float w=span.x*span.y;
      float receiver=depth+dot(d,slope);
      float visible=texture2DCompare(shadowMap,uv+d*units,receiver);
      sum+=w*visible;
      weight+=w;
    }
  }
  shadow=sum/max(.0001,weight);
`

// Scope the replacement to participating materials. Cube shadows, the
// library shader chunks and the compact renderer keep the original filter.
function directional(){
  const source=ShaderChunk.shadowmap_pars_fragment
  const marker='#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'
  const start=source.indexOf(marker,source.indexOf('float getShadow('))
  const end=source.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )',start)
  if(start<0||end<0)return source
  return source.slice(0,start+marker.length)+'\n'+soft+'\n'+source.slice(end)
}
export const sunShadow=directional()
// The RGB channels of a packed directional depth retain 24 bits (11 μm
// over the 185 m range). Use only the least significant byte as a movement
// tag. The standard depth decoder differs by less than one 24-bit step.
export function labelShadows(scene){
  const depths=new Map()
  scene.traverse(o=>{
    if(!o.isMesh||!o.castShadow||o.customDepthMaterial||!o.material)return
    const source=o.material
    const leaf=source.alphaTest>0||o.name.startsWith('lotus-')
    // Use one depth material per source, including the source alpha mask.
    const id=source.uuid+leaf
    if(!depths.has(id)){
      const m=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
      m.customProgramCacheKey=()=>leaf?'leaf-depth':'rigid-depth'
      m.onBeforeCompile=shader=>{
        const token='gl_FragColor = packDepthToRGBA( fragCoordZ );'
        shader.fragmentShader=shader.fragmentShader.replace(token,token+'\n gl_FragColor.a='+(leaf?'1.;':'0.;'))
      }
      depths.set(id,m)
    }
    o.customDepthMaterial=depths.get(id)
  })
  return scene.children.find(o=>o.isDirectionalLight&&o.castShadow).shadow.matrix
}

export function receiveShadow(shader,transform,direction){
  shader.uniforms.lampTransform={value:transform}
  shader.uniforms.toSource={value:direction}
  Object.assign(shader.uniforms,breezeUniforms)
  shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',
    'uniform mat4 lampTransform;\nuniform vec3 toSource;\n'+breezeField+sunShadow)
}
