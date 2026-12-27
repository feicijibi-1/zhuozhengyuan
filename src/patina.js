import {lookup} from './window-layout.js'
import * as T from 'three'
import {weathering} from './weathering.js'

// Each panorama was captured at the centre of its own building while that
// building was hidden. Reproject a reflected ray from the actual pane to
// the ground or a finite shell of trees, then back to that capture point.
const weather=new WeakMap()
const glass=expanded=>`
  {
    ${lookup(expanded)}
    vec3 offset=vLampWorld-probe;
    vec3 V=normalize(cameraPosition-vLampWorld);
    vec3 N=inverseTransformDirection(normal,viewMatrix);
    float exterior=step(0.,dot(N.xz,offset.xz));
    float front=max(0.,dot(N.xz,vec2(-.965,-.263)));
    vec2 pane=vec2(vLampWorld.x+vLampWorld.z,vLampWorld.y);
    vec3 waviness=sin(pane.yxy*vec3(6.7,8.2,5.9)+pane.xyx*vec3(2.7,3.1,2.6));
    float blue=step(.69,diffuseColor.a);
    float jadeGlass=step(.25,diffuseColor.a)*(1.-blue)*step(diffuseColor.r+.04,diffuseColor.g);
    float shell=(step(.34,diffuseColor.a)-blue)*(1.-jadeGlass);
    float clean=1.-blue-shell-jadeGlass;
    N=normalize(N+mix(.0095,.0036,shell)*waviness);
    vec3 R=reflect(-V,N);
    float projected=dot(offset,R);
    float travel=sqrt(max(.05,324.-dot(offset,offset)+projected*projected))-projected;
    float ground=vLampWorld.y/max(.001,-R.y);
    vec3 ray=normalize(offset+R*min(travel,ground));
    vec2 uvProbe=vec2(.5+atan(ray.z,ray.x)/6.283185,.5-asin(clamp(ray.y,-1.,1.))/3.141593);
    // Use the direction derivative to avoid the +/-pi seam selecting
    // mip levels from the neighbouring tile of the panorama atlas.
    float lod=clamp(log2(max(1.,177.*length(fwidth(ray)))),.44,3.6);
    vec2 captureUV=(clamp(uvProbe,.012,.988)+tile)/sheet;
    vec3 reflection=textureLod(probeAtlas,captureUV,lod).rgb;
    if(probeMix>.001)reflection=mix(reflection,textureLod(probeTarget,captureUV,lod).rgb,probeMix);

    // A ray rising under an eave reflects its shaded timber soffit.
    // A pane seen from indoors only catches scattered garden light.
    float block=smoothstep(eave-.35,eave+.09,vLampWorld.y+max(0.,R.y)*.77/max(.19,dot(N,R)));
    vec3 rafters=vec3(.055,.029,.016)*(.88+.12*waviness.z);
    rafters*=mix(vec3(1.),vec3(.13,.17,.26),darkSky);
    reflection=mix(reflection,rafters,block);
    reflection*=mix(vec3(.29,.26,.23),vec3(1.13),exterior);
    reflection*=mix(vec3(1.),vec3(.86,.98,.92),jadeGlass*.45);
    reflection*=(1.-.09*rainSky)*(1.-.94*probeFallback*darkSky);

    float facing=clamp(abs(dot(V,N)),0.,1.);
    float film=rainSky*exterior*front*(.54+.46*waviness.z)*(1.-block);
    float fresnel=(.088+.022*jadeGlass+.018*film+mix(.80,.85,jadeGlass)*pow(1.-facing,mix(4.5,4.0,jadeGlass)))*(1.-.56*shell);
    float alpha=dot(vec3(clean,shell,blue),vec3(.138,.46,.60))+.29*jadeGlass+.035*film;
    // Match the dye of the blue-violet lozenges even when the lanterns
    // behind them are glowing. The garden probe replaces the generic HDRI.
    vec3 transmission=reflectedLight.indirectDiffuse+reflectedLight.directDiffuse;
    transmission+=reflectedLight.directSpecular*.54+reflectedLight.indirectSpecular*.11;
    float shellShift=.93+.12*sin(floor(pane.x*2.4)*17.3+floor(pane.y*2.4)*31.7)+.04*waviness.x;
    transmission*=mix(1.,shellShift,shell);
    transmission*=mix(vec3(1.),vec3(.78,1.11,.91),blue);
    transmission+=totalEmissiveRadiance*mix(vec3(.73,.81,.88),vec3(.173,.29,1.26),blue);
    diffuseColor.a=alpha+fresnel*(1.-alpha);
    outgoingLight=mix(transmission,reflection,fresnel/diffuseColor.a);
  }
  #include <opaque_fragment>
`

export function windowReflections(scene,atlas,night,rain){
  weather.set(scene,rain)
  if(!atlas)return
  const {width,height}=atlas.source.value.image
  const expanded=width*2===height*3
  const paneShader=glass(expanded)
  const seen=new Set()
  scene.traverse(o=>{
    if(!o.isMesh||seen.has(o.material))return
    const colored=o.name==='隔扇 · 明瓦'
    if(!o.name.endsWith('_glass')&&!(expanded&&colored))return
    const m=o.material
    seen.add(m)
    const prior=m.onBeforeCompile
    const key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+'-reflected-garden-'+expanded
    m.onBeforeCompile=function(shader,renderer){
      prior.call(this,shader,renderer)
      shader.uniforms.probeAtlas=atlas.source
      shader.uniforms.probeTarget=atlas.target
      shader.uniforms.probeMix=atlas.blend
      shader.uniforms.probeFallback=atlas.reduced
      shader.uniforms.darkSky=night
      shader.uniforms.rainSky=rain
      shader.fragmentShader='uniform sampler2D probeAtlas,probeTarget; uniform float probeMix,probeFallback,darkSky,rainSky;\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>',paneShader)
    }
  })
}

export async function scans(){
  const loader=new T.TextureLoader()
  const names=['weathered_brown_planks','worn_mossy_plasterwall','rock_01']
  const surfaces=await Promise.all(names.map(name=>
    loader.loadAsync(import.meta.env.BASE_URL+'detail/'+name+'_diff_1k.jpg')
  ))
  for(const tex of surfaces){
    // Sample as scalar data: the three source medians are in their encoded
    // colour space, so the scan cannot recolour all of the wood orange.
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.anisotropy=6
  }
  return surfaces
}

// Apply only to the actual painted structures. The source atlas carries
// individual tile overlaps, streaks are at metre scale in the assembled scene.
export function ageBuildings(scene,materials){
  const seen=new Set()
  // A column, beam or lattice kit can be shared by several pavilions.
  // Give each perimeter its own uniforms while retaining shader binaries,
  // texture objects, lantern lighting and the original instancing batches.
  const copies=new Map(),jobs=[]
  scene.traverse(o=>{
    if(!o.isMesh || !o.parent?.userData?.historicBuilding)return
    let m=o.material
    if(!m.isMeshStandardMaterial || m.transparent || m.emissive.getHex())return
    if(m.map?.isCanvasTexture){
      m.roughness=.58
      return
    }
    const eaves=o.parent.userData.eaveGrid
    if(eaves){
      if(!copies.has(eaves))copies.set(eaves,new Map())
      const local=copies.get(eaves)
      if(!local.has(m)){
        const copy=m.clone()
        copy.onBeforeCompile=m.onBeforeCompile
        copy.customProgramCacheKey=m.customProgramCacheKey
        local.set(m,copy)
      }
      m=o.material=local.get(m)
    }
    if(seen.has(m))return
    seen.add(m)
    jobs.push([m,o.isInstancedMesh,eaves])
  })
  for(const [m,batch,eaves] of jobs)weathering(m,materials,weather.get(scene)??{value:0},batch,eaves)
}
