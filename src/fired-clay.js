// Glazed highlights and weather on existing clay only. The older pavilions
// use two impressions, the detailed roofs use eight; gallery and wall clay
// are labelled as they are built because they share stone materials.
const early=new Set(['LiuJiao','xuexiang','daishuang'])
const detailed=new Set(['yuanxiang','jianshan','rainbow','boat','ducks','wuzhu'])
function role(mesh){
  const m=mesh.material
  if(!m?.isMeshStandardMaterial||!m.map||m.transparent)return ''
  if(mesh.geometry.getAttribute('clayPart'))return 'coping'
  if(m.map.repeat.x!==16)return ''
  if(mesh.userData.detailedRoof||detailed.has(mesh.name))return 'detailed'
  return early.has(mesh.name)?'early':''
}

const varying='varying vec4 vFired;\n'
const hook='#include <clearcoat_normal_fragment_begin>'
const wall=`
  float fired=step(.5,vFired.w);
  float basin=1.-step(1.5,vFired.w);
  float cover=1.-step(.5,abs(vFired.w-2.));
  float cap=1.-step(.5,abs(vFired.w-3.));
  float point=step(3.5,vFired.w);
  float ridge=0.;
  float petals=0.;
  float rim=cap*(1.-smoothstep(.045,.093,sampledDiffuseColor.g));
  float hang=point+.46*cap;
  float course=0.;
  float overlap=0.;
  float drain=basin*.27+.71*point+.43*cap;
  float batchVariation=.058*sin(vFired.x*11.7+vFired.z*5.1+positionOfTile.y*23.);
`
function rolled(newer){
  return `
  float section=1.-vMapUv.y;
  float basin=1.-step(.407,section);
  float ridge=step(.647,section)-step(.743,section);
  ${newer?`
    float stamp=step(.87,section);
    float cap=stamp*(1.-step(.5,vMapUv.x));
    vec2 stampXY=vec2((fract(vMapUv.x*8.)-.5)/.4,(section-.934)/.05);
  `:`
    float stamp=step(.824,section)*(1.-step(.49,vMapUv.x));
    float cap=stamp*(1.-step(.268,vMapUv.x));
    vec2 stampXY=vec2(vMapUv.x-mix(.173,.363,step(.268,vMapUv.x)),section-.908)/.063;
  `}
  float point=stamp-cap;
  float fired=basin+ridge+stamp;
  float radial=length(stampXY);
  float rim=cap*(1.-smoothstep(.022,.112,abs(radial-.862)));
  float angle=atan(stampXY.y,stampXY.x+.000001);
  float shell=radial-.48-.157*cos(angle*8.);
  float petals=cap*(1.-smoothstep(.024,.116,abs(shell)));
  petals*=1.-smoothstep(.18,.44,fwidth(radial));
  float hang=point*(1.-smoothstep(-.74,.26,stampXY.y))+.41*cap;
  float u=vMapUv.x*12.;
  float v=(section-.018)*84.210526;
  float profile=abs(fract(u+.5)-.5);
  float course=basin*(1.-smoothstep(.38,3.24,v));
  float cover=basin*(1.-smoothstep(.135,.306,profile));
  float channel=basin*smoothstep(.267,.427,profile);
  float drain=.83*channel+.35*point+.52*hang;
  float row=v+.27*cover+.13*profile*profile;
  float overlap=basin*(1.-smoothstep(.015,.136,abs(fract(row+.43)-.475)));
  float fidelity=1.-smoothstep(.18,.93,max(fwidth(u),fwidth(v)));
  overlap*=fidelity;
  // A slight firing change belongs to a tile. Suppress the high
  // frequencies before they reach a single pixel on a distant roof.
  vec2 batchID=vec2(floor(u*2.+.5),floor(row));
  float batchVariation=.078*sin(dot(batchID,vec2(8.369,23.165))+vFired.w)*basin*fidelity;
  `
}

function finish(kind){
  return `
  #ifdef USE_MAP
  {
    vec3 positionOfTile=vFired.xyz;
    ${kind==='coping'?wall:rolled(kind==='detailed')}
    vec3 earthNormal=inverseTransformDirection(normal,viewMatrix);
    float upturned=smoothstep(.04,.68,earthNormal.y);
    float northward=.5-.5*earthNormal.z;
    float closeView=1.-smoothstep(.008,.061,length(fwidth(positionOfTile)));
    vec2 meters=positionOfTile.xz+vec2(.584,.791)*positionOfTile.y;
    vec2 shelf=vec2(meters.x-.431*meters.y,meters.y+.289*positionOfTile.x);
    vec3 clayWash=texture2D(kilnStain,shelf*.437+vec2(.12,.073)).rgb;
    float broadPatch=texture2D(kilnStain,shelf*.145+vec2(.31,-.19)).g-.45;
    float fine=texture2D(kilnStain,mat2(2.63,.82,-1.02,2.85)*meters).g;
    float pale=clamp((clayWash.g-.454)*2.,-.67,.77);
    float pit=clamp((fine-.41)*3.2,-.66,.77);
    float waterway=clamp(.12+.43*drain+.32*course+.31*overlap+.14*ridge,0.,1.);
    float efflorescence=smoothstep(.246,.72,pale+.229*pit)*(.2+.64*waterway+.28*ridge);
    float spores=smoothstep(.28,.69,-pale-.54*pit+.16*northward);
    float lichen=spores*(.06+.39*waterway+.22*ridge+.12*course)*(.32+.68*upturned);
    float aged=clamp(.03+.055*hang+.135*overlap+.048*drain+.062*waterway-.055*cover,0.,.36);
    float waterFilm=clamp(.4*upturned+.265*waterway+.231*hang+.15*course,0.,1.)*kilnWet;
    // Enhance kiln batch variation across individual clay tiles + subtle broad roof weathering.
    vec3 patina=diffuseColor.rgb*(1.+batchVariation*1.45+broadPatch*.19*basin+.075*pit+.048*pale-aged-.146*waterFilm);
    patina=mix(patina,vec3(.058,.076,.032)*(1.+.25*pit),lichen);
    patina+=vec3(.021,.019,.014)*efflorescence;
    patina+=vec3(.014,.013,.011)*(.72*rim+.76*petals+.32*cover+.25*hang);
    float amount=fired*kilnStrength;
    diffuseColor.rgb=mix(diffuseColor.rgb,max(vec3(.002),patina),amount);
    float clayRoughness=mix(.74,roughnessFactor,.66)+.09*lichen-.065*rim-.05*cover+.06*broadPatch-.189*waterFilm+.043*pit;
    roughnessFactor=mix(roughnessFactor,clamp(clayRoughness,.34,.966),amount);
    // Local changes are fractions of a millimetre. Capping the slope
    // protects the grazing silhouette of a narrow finial or hollow roll.
    float h=(.00019*pit+.00047*efflorescence+.00042*lichen+.00068*petals
            +.00083*rim-.00072*overlap+.00039*cover)*closeView;
    vec3 pX=dFdx(-vViewPosition),pY=dFdy(-vViewPosition);
    vec3 aX=cross(pY,normal),aY=cross(normal,pX);
    float jac=dot(pX,aX);
    vec3 relief=sign(jac)*(aX*dFdx(h)+aY*dFdy(h))/max(1e-9,abs(jac));
    normal=normalize(normal-amount*relief*inversesqrt(1.+16.*dot(relief,relief)));
  }
  #endif
  `
}

export function firedClay(scene,stain,wet){
  const materials=new Map()
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return
    const m=mesh.material
    if(!materials.has(m))materials.set(m,new Map())
    const types=materials.get(m),kind=role(mesh)
    if(!types.has(kind))types.set(kind,[])
    types.get(kind).push(mesh)
  })
  const strength={value:1},counts={}
  for(const [original,byType] of materials)for(const [kind,parts] of byType){
    if(!kind)continue
    counts[kind]=(counts[kind]||0)+parts.length
    const material=byType.size===1?original:original.clone()
    if(material!==original)for(const part of parts)part.material=material
    const prior=original.onBeforeCompile
    const key=original.customProgramCacheKey()
    material.customProgramCacheKey=()=>key+'-clay-'+kind
    material.onBeforeCompile=function(shader,renderer){
      prior.call(this,shader,renderer)
      shader.uniforms.kilnStrength=strength
      shader.uniforms.kilnWet=wet
      shader.uniforms.kilnStain={value:stain}
      const source=kind==='coping'?'attribute float clayPart;\n':''
      shader.vertexShader=varying+source+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vFired=vec4((modelMatrix*vec4(position,1.)).xyz,
          ${kind==='coping'?'clayPart':'dot(modelMatrix[3].xz,vec2(.381,.746))'});
      `)
      shader.fragmentShader=varying+'uniform sampler2D kilnStain; uniform float kilnWet,kilnStrength;\n'+
        shader.fragmentShader.replace(hook,hook+'\n'+finish(kind))
    }
  }
  return {strength,counts}
}
