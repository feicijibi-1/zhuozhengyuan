import {bankHeight} from './relief.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { hills,inPond,onDeck } from './plan.js'
import {StemClearance} from './stem-clearance.js'
import {bindWind} from './wind.js'

const extent = { Willow:10.5, Grove:12.25, Pine:8.71, Shore:10.3 }
const up = new T.Vector3(0,1,0)

// The "Response" UV set is exported with every Blender leaf mesh. The first
// channel travels down the stem, the second travels along the leaf blade.
export function windMaterial(material,kind) {
  const weight = {
    tree: `
      float t=uv1.y;
      float hanging=1.-step(.2,uv.x)+step(.8,uv.x)*step(.5,uv.y);
      float arm=uv1.x*.158;
      vec2 fromWood=uv-vec2(.81,.475);
      float singleBlade=step(.8,uv.x)*step(.0001,dot(fromWood,fromWood));
      vShoot=vec4(hanging,t,1.-step(.8,uv.x),singleBlade);
      // Local radial direction from crown centroid in view space for macro volume shading.
      vec3 crownOffset=position-vec3(0.,5.4,0.);
      crownOffset.y*=0.82;
      float crownDist=length(crownOffset);
      vec3 crownLocal=crownDist>0.01?crownOffset/crownDist:vec3(0.,1.,0.);
      mat3 basis=mat3(modelMatrix*instanceMatrix);
      vec3 crownWorld=basis*crownLocal;
      vCrown=vec4(normalize(mat3(viewMatrix)*crownWorld),clamp(crownDist/4.6,0.,1.));
    `,
    reed:`float arm = .034*clamp((uv.y-.13)/.85,0.,1.);`,
    bamboo:`float arm = .038*pow(clamp((uv.y-.13)*1.15,.0,1.),2.);`,
    grass:`float arm = .051*max(.0,position.y)*max(.0,position.y);`,
  }[kind]
  const crown=kind==='tree'
  const tint=crown ? `
      // Broad changes in leaf age span many neighbouring sprays. The phase
      // uses the planted position, so it remains stable at each LOD.
      float age = sin(dot(plant,vec3(.91,1.54,.72))) +
                  .52*sin(dot(plant,vec3(3.52,2.33,-3.25)));
      float young = smoothstep(.29,.96,t);
      #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
        vColor.rgb *= vec3(.99+.143*age+.109*young,1.01+.087*age+.041*young,1.038-.063*age);
      #endif
  ` : ''
  const motion=crown ? `
      vec3 scale2=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      // Gusts propagate down a hanging shoot. Keep the free edge lively
      // while the weight of the entire shoot keeps its upward travel small.
      vec3 breeze=gustAt(plant+vec3(0.,-.73*uv1.x,0.));
      float phase=dot(plant,vec3(1.69,2.29,-1.41))+gardenTime*2.91;
      float turn=sin(phase)*cos(phase*.31-gardenTime*1.43)*t*t*windStrength;
      vec3 drift=arm*breeze+vec3(.009,.011,.015)*turn;
      // A tip flexes independently about the petiole. Its displacement
      // vanishes at the root, which follows precisely the parent whip.
      float leafPulse=sin(dot(plant,vec3(15.4,9.3,11.6))+gardenTime*5.5);
      drift+=vec3(.0018,.0031,-.0024)*leafPulse*t*t*windStrength*singleBlade;
      drift.y+=.131*dot(drift.xz,drift.xz)*hanging;
      transformed+=(drift*basis)/max(vec3(.000001),scale2);
  ` : `
      vec3 wind=gustAt(plant);
      transformed+=(wind*mat3(instanceMatrix))*arm;
  `
  material.customProgramCacheKey=()=> 'garden:canopy:'+kind
  material.onBeforeCompile=shader=>{
    bindWind(shader)
    if(crown){
      shader.vertexShader=`
        #ifndef USE_UV1
          attribute vec2 uv1;
        #endif
        varying vec4 vShoot;
        varying vec4 vCrown;
      `+shader.vertexShader
      shader.fragmentShader='varying vec4 vShoot;\nvarying vec4 vCrown;\n'+shader.fragmentShader
    }
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 plant = (modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      ${weight}
      ${tint}
      ${kind==='reed'?'plant=instanceMatrix[3].xyz;':''}
      ${motion}
    `)
    if(crown){
      // MSAA resolves subpixel needles and partial coverage while the opaque
      // depth buffer still orders every spray. Keep the centre of the mask
      // aligned with the alpha threshold used in the shadow pass.
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
        #if defined(ALPHA_TO_COVERAGE) && defined(USE_ALPHATEST)
          float edgeWidth=clamp(fwidth(diffuseColor.a),.045,.43);
          diffuseColor.a=smoothstep(alphaTest-.44*edgeWidth,alphaTest+.62*edgeWidth,diffuseColor.a);
          if(diffuseColor.a<.08)discard;
        #else
          #include <alphatest_fragment>
        #endif
      `)
    }
    const normals=crown?'#include <normal_fragment_maps>':'#include <normal_fragment_begin>'
    shader.fragmentShader=shader.fragmentShader
      .replace(normals,`
        ${normals}
        vec3 skyward = mat3(viewMatrix)*vec3(0.,1.,0.);
        vec3 leafSurface=normal;
        float lamina=.54;
        #ifdef USE_MAP
          lamina=smoothstep(.16,.86,sampledDiffuseColor.g);
        #endif
        ${crown?`
          float fall=vShoot.x;
          #if defined(USE_MAP) && !defined(USE_NORMALMAP_TANGENTSPACE)
            // Each painted leaf has a stable red/green and blue/green
            // ratio. Vary its surface tilt inside the spray while the
            // separate folded leaves retain their geometric normals.
            vec2 hue=sampledDiffuseColor.rb/max(.086,sampledDiffuseColor.g);
            vec2 tilt=clamp((hue-vec2(.958,.771))*vec2(1.47,.78),vec2(-.28),vec2(.28));
            leafSurface=normalize(normal+mat3(viewMatrix)*vec3(tilt.x,.27*tilt.y,tilt.y)*vShoot.z);
          #endif
          // A grouped spray needs a diffuse, upward-facing normal. A
          // curved blade can instead receive the sun on its actual fold.
          float blade=vShoot.w;
          // Blend radial crown normal with local spray normal so distant and
          // mid-range trees read as rounded sunlit volumes from every angle.
          float crownShell=vCrown.w;
          float crownCore=smoothstep(.15,.92,vShoot.y);
          vec3 volumeNormal=vCrown.xyz*.62+skyward*.58;
          vec3 cardNormal=mix(leafSurface,volumeNormal,.42+.24*crownShell);
          cardNormal=cardNormal*(.62+.12*lamina+.06*fall)+skyward*(.38+.14*crownCore);
          normal=normalize(mix(cardNormal,leafSurface+.28*volumeNormal+.16*skyward,blade));
          float lowerFace=smoothstep(-.22,.83,-dot(leafSurface,skyward));
          // Deepen inner-crown self-occlusion while letting sun-kissed shell breathe.
          float canopyAO=mix(.48,1.07,clamp(.18+.36*vShoot.y+.34*crownShell+.24*max(0.,dot(volumeNormal,skyward)),0.,1.));
          diffuseColor.rgb*=canopyAO;
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.03,1.015,1.22),fall*lowerFace);
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.05,1.075,1.20),blade*lowerFace);
          diffuseColor.rgb*=mix(vec3(.93,.98,.93),vec3(1.03,1.00,.90),smoothstep(.42,.92,vShoot.y)*.42);
          float sap=dot(vec3(.245,.695,.06),diffuseColor.rgb);
          // Subtly tame synthetic bright greens toward natural Jiangnan foliage.
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(sap),.10+.055*fall+.04*lowerFace);
          diffuseColor.rgb*=vec3(.96,.985,.94);
        `:kind==='reed'?'normal=normalize(normal*.835+skyward*.42);':
          'normal=normalize(normal*(.495+.096*lamina)+skyward*.696);'}
      `)
      .replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        #if NUM_DIR_LIGHTS > 0
          vec3 sunDir=directionalLights[0].direction;
          vec3 toEye=normalize(vViewPosition);
          float fs=max(0.,dot(-toEye,sunDir));
          float forwardScatter=fs*fs*fs;
          float backlit=max(.0,-dot(leafSurface,sunDir));
          float diffusion=(.032+.085*backlit+.175*forwardScatter)*(.43+.68*lamina);
          vec3 filteredSun=mix(directionalLights[0].color,directLight.color,.69);
          reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.05,1.02,.46)*filteredSun*diffusion;
          ${crown?`
            float edgeLight=(.036+.125*forwardScatter+.032*vShoot.y)*backlit;
            vec3 tissue=mix(vec3(1.08,.97,.54),vec3(1.10,1.02,.68),fall);
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*filteredSun*tissue*edgeLight*lamina;
            // Pale wax and transmitted light reveal the rolling edges
            // without drawing an outline on the distant tree textures.
            float grazing=1.-clamp(dot(leafSurface,toEye),0.,1.);
            float tissueLight=(.128+.152*forwardScatter+.072*grazing)*backlit;
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*tissue*filteredSun*blade*
              (.076+lamina*tissueLight+.082*grazing*grazing);
          `:''}
          vec3 halfVector=normalize(sunDir+toEye+skyward*.001);
          float glint=pow(max(0.,dot(leafSurface,halfVector)),13.);
          ${crown?'glint*=1.+blade*(1.6+2.4*glint);':''}
          reflectedLight.directDiffuse+=directLight.color*vec3(.014,.016,.013)*lamina*glint;
          float upFace=smoothstep(.05,.85,dot(leafSurface,skyward));
          float rim1=1.-clamp(abs(dot(leafSurface,toEye)),0.,1.);
          float cuticle=rim1*rim1*rim1*upFace*(.40+.60*lamina);
          reflectedLight.indirectDiffuse+=vec3(.075,.092,.108)*cuticle*(.45+.55*max(0.,dot(leafSurface,sunDir)))*directLight.color;
        #endif
      `)
  }
  return material
}

function canopy(source) {
  const mat = new T.MeshLambertMaterial({
    map:source.map, vertexColors:true, alphaTest:.29, alphaToCoverage:true, side:T.DoubleSide,
  })
  mat.map.anisotropy = 4
  if(source.normalMap){
    mat.normalMap=source.normalMap
    mat.normalScale.copy(source.normalScale)
    mat.normalMap.anisotropy=4
  }
  return windMaterial(mat,'tree')
}

// Keep the trunk and the whole crown on the same side of an ordered
// coverage test. Both geometries then share the depth buffer without a
// transparency pass. The threshold is fixed in screen pixels: standing
// still between levels must not sparkle as the wind or the clock changes.
function dissolveBranches(mat){
  // The crown uses alpha-hashed dissolve for smooth distance transitions.
  // Solid tree trunks/bark should never dissolve into speckled holes.
  if(!mat.alphaToCoverage&&!mat.alphaTest){
    return mat
  }
  const prior=mat.onBeforeCompile
  const key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-branch-sampling'
  mat.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    shader.vertexShader=`
      attribute float tier;
      flat varying float vTier;
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vTier=tier;
      `)
    shader.fragmentShader='flat varying float vTier;\n'+shader.fragmentShader.replace(
      '#include <alphahash_fragment>',`
        #include <alphahash_fragment>
        if(vTier!=0.){
          float grain=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
          if((vTier>0.)!=(grain<abs(vTier)))discard;
        }`)
  }
  return mat
}

// The same sculpted upload can serve several groups, each with its own
// per-instance fade. Leave their position and normal buffers shared.
function withTier(source,tier){
  const geometry=new T.BufferGeometry()
  geometry.setIndex(source.index)
  for(const [name,attr] of Object.entries(source.attributes))geometry.setAttribute(name,attr)
  geometry.setAttribute('tier',tier)
  geometry.boundingBox=source.boundingBox
  geometry.boundingSphere=source.boundingSphere
  return geometry
}

// Distances refer to a 60 degree vertical lens. A magnified view exposes
// smaller branch details, while the density of the remote skyline itself
// is limited by the width of each planted tree.
export function crownLevel(tree,distance,zoom,phone){
  if(tree.distant)return 2
  const extra=Math.max(0,Math.min(5,zoom-1))
  const willow=tree.kind==='Willow'||tree.kind==='Shore'
  const focus=distance/(1+(willow?.345:.56)*extra)
  if(!tree.secondary){
    const near=focus/((tree.kind==='Shore'?22/12:1)*(phone?.75:1))
    if(near<=10.2)return 0
    if(near<14.5)return T.MathUtils.smoothstep(near,10.2,14.5)
  }
  if(tree.kind==='Shore')return 1
  const far=distance/((1+.54*extra)*(tree.secondary?14/34:phone?29/34:1))
  return 1+T.MathUtils.smoothstep(far,29.7,37.5)
}

// The low crowns in the shelter of the wall spread further than the
// narrow, exposed leaders on the skyline. Keep every planted root fixed.
function forestForm({kind,x,z,height,distant}){
  if(kind!=='Grove'||!distant)return kind
  const phase=Math.sin(.72*x+1.27*z)+.54*Math.cos(.37*x-.911*z)
  return height>12 ? phase>.22?'Elm':phase<-.79?'Hackberry':kind :
    phase<-.13?'Hackberry':phase>.92?'Elm':kind
}

// Two growth habits for exposed trees, shared across each grove. An open
// site favours a leaning, spreading leader. Competition makes the second
// leader rise above its neighbour on a narrower, more upright crown.
function growthHabit(tree,scale) {
  const {x,z,kind,height,island}=tree
  if(kind==='Shore')return 0
  if(island){
    if(kind==='Willow'&&x>hills[0].x)return z<hills[0].z?-1:1
    if(kind==='Grove'&&z<hills[0].z)return Math.sin(x)>.52?1:-1
    return 0
  }
  if(kind==='Pine'&&height<7.9&&!tree.distant&&!onDeck(x,z,5.7*scale))return -1
  if(height<7.8)return 0
  if(onDeck(x,z,6.8*scale+1.2))return 0
  const phase=Math.sin(3.17*x+5.23*z)+.36*Math.cos(z*.612-x*.823)
  return phase>.29?1:(phase<-.3&&kind==='Grove'?-1:0)
}

function growCrown(geometry,kind,habit) {
  const source=geometry.attributes.position
  const out=source.clone()
  const axis=extent[kind]
  const strength=kind==='Willow'?.56:kind==='Pine'?.71:1
  for(let i=0;i<source.count;i++){
    const x=source.getX(i),y=source.getY(i),z=source.getZ(i)
    if(y<2.46)continue
    const weight=T.MathUtils.smoothstep(y,2.46,axis*.72)*strength
    const upper=T.MathUtils.smoothstep(y,axis*.51,axis)
    const split=Math.tanh((x-.53*z)*.685)
    const angle=weight*(habit*.19+split*.096-.28*upper)
    const c=Math.cos(angle),s=Math.sin(angle)
    const lean=weight*(.62+.72*upper)
    if(kind==='Pine'&&habit<0){
      // The upper leader of a smaller, trained pine bends away from
      // the more vigorous neighbour. All the low forks remain fixed.
      const arm=T.MathUtils.smoothstep(y,2.94,5.38)
      const lean=arm*(.65+.92*upper)
      out.setXYZ(i,(c*x-s*z)*(1.-.094*arm)+lean,
        y+arm*(.34*split-.51*upper-.061*z),
        (s*x+c*z)*(1.-.146*arm)-.57*lean)
    }else if(habit>0){
      out.setXYZ(i,(c*x-s*z)*(1+.073*weight)-lean,
        y+weight*(.68*split-.82*upper+.13*z),
        (s*x+c*z)*(1-.135*weight)+.26*lean)
    }else{
      out.setXYZ(i,(c*x-s*z)*(1-.214*weight)+.63*lean,
        y+weight*(.73*upper-.46*split-.18*z),
        (s*x+c*z)*(1-.09*weight)-.56*lean)
    }
  }
  return shapedGeometry(geometry,out)
}

// The source uses packed unit normals. Drop the old normals during shaping
// and recompute once after the last cut. Pigment, UVs and indices are shared.
function shapedGeometry(geometry,out){
  const shaped=new T.BufferGeometry()
  shaped.setIndex(geometry.index)
  for(const [name,attribute] of Object.entries(geometry.attributes)){
    if(name!=='normal'&&name!=='uv2')shaped.setAttribute(name,name==='position'?out:attribute)
  }
  return shaped
}

// The long willow whips are authored in Blender. Use a common envelope of
// the three levels so the gardening cut stays the same at any distance.
function willowTips(scene){
  const bounds=new Map()
  scene.traverse(o=>{
    if(!o.isMesh||!/^Willow_\d_Leaves$/.test(o.name))return
    const {position,uv2}=o.geometry.attributes
    if(!uv2)return
    for(let i=0;i<position.count;i++){
      const id=uv2.getX(i)
      if(!id||position.getY(i)>3.46)continue
      const x=position.getX(i),z=position.getZ(i)
      const rect=bounds.get(id)
      if(!rect)bounds.set(id,[x,z,x,z])
      else{
        rect[0]=Math.min(rect[0],x)
        rect[1]=Math.min(rect[1],z)
        rect[2]=Math.max(rect[2],x)
        rect[3]=Math.max(rect[3],z)
      }
    }
  })
  return bounds
}

function overWater(bounds,tree,radius){
  const free=new Set()
  const v=new T.Vector3()
  for(const [id,[a,b,c,d]] of bounds){
    const {x,z}=v.set((a+c)*.5,0,(b+d)*.5).applyMatrix4(tree.matrix)
    // The rim keeps a gap from the bank, including a full amplitude gust.
    const rim=.84+.5*radius*Math.hypot(c-a,d-b)
    if(onDeck(x,z,rim)||!inPond(x,z))continue
    let clear=true
    for(let k=0;k<12;k++){
      const angle=k*Math.PI/6
      if(!inPond(x+rim*Math.cos(angle),z+rim*Math.sin(angle))){
        clear=false
        break
      }
    }
    if(clear)free.add(id)
  }
  return free
}

// Each stem joint and all its real leaf vertices share one pruning weight.
function pruneWillow(geometry,free){
  const {uv2,position}=geometry.attributes
  const out=position.clone()
  for(let i=0;i<position.count;i++){
    const id=uv2.getX(i)
    if(id&&!free?.has(id))out.setY(i,position.getY(i)+4*uv2.getY(i))
  }
  return shapedGeometry(geometry,out)
}

// Guide the courtyard-facing leaders sideways, leaving the trunk, roots and
// outside of the crown intact. Apply this once, in world metres, to the bark
// and foliage of each level so the shadow pass sees the same branch profile.
function trainCrown(geometry,tree) {
  const {matrix,x,z}=tree
  const inverse=matrix.clone().invert()
  const vertex=new T.Vector3()
  const source=geometry.attributes.position
  let out
  for(const {x:cx,z:cz,sign} of hills){
    const roof=sign>0?6.5:7.5
    const distance=Math.hypot(x-cx,z-cz)
    if(distance>8.1)continue
    const ax=(x-cx)/distance,az=(z-cz)/distance
    for(let i=0;i<source.count;i++){
      vertex.fromBufferAttribute(out||source,i).applyMatrix4(matrix)
      const dx=vertex.x-cx,dz=vertex.z-cz
      const across=ax*dz-az*dx
      const side=Math.abs(across)
      if(side>4.7||vertex.y>roof+2.2)continue
      const along=dx*ax+dz*az
      const limit=3.02-.114*side*side
      const start=Math.min(distance-.32,limit+2.45)
      if(along>=start)continue
      const room=start-limit
      const retreat=start-along-room*Math.tanh((start-along)/room)
      const gain=(1-T.MathUtils.smoothstep(side,3,4.7))*(1-T.MathUtils.smoothstep(vertex.y,roof+.46,roof+2.2))
      const curl=Math.tanh(across*.85)*.73
      vertex.x+=(ax-az*curl)*retreat*gain
      vertex.z+=(az+ax*curl)*retreat*gain
      vertex.y+=.37*retreat*gain
      vertex.applyMatrix4(inverse)
      out??=source.clone()
      out.setXYZ(i,vertex.x,vertex.y,vertex.z)
    }
  }
  if(!out)return geometry
  return shapedGeometry(geometry,out)
}

// Training an adult crown down to sapling height can put a large fork
// through the eye plane. Raise the fork and keep the trunk narrow in the
// lower two metres. Apply identically to bark and leaves at all three LODs.
function trainYoung(geometry,young){
  const positions=geometry.attributes.position.clone()
  const crotch=young===1?7.24:5.35
  const axis=extent.Grove
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i)
    if(y<=.49)continue
    const lift=y<3.68?.49+(y-.49)*(crotch-.49)/3.19:
      crotch+(y-3.68)*(axis-crotch)/(axis-3.68)
    const r=Math.hypot(x,z)
    const limit=.51+.22*T.MathUtils.smoothstep(y,3.42,4.48)
    const weight=T.MathUtils.smoothstep(y,3.53,5.33)
    const factor=r>limit?weight+(1-weight)*limit/r:1
    positions.setXYZ(i,x*factor,lift,z*factor)
  }
  return shapedGeometry(geometry,positions)
}

// Conservative oriented bounds for leaning trunks and overhanging branches.
function crownBounds(box,matrix){
  const center=box.getCenter(new T.Vector3()).applyMatrix4(matrix)
  const half=box.getSize(new T.Vector3()).multiplyScalar(.5)
  const m=matrix.elements
  return {center,ux:m[0]*half.x,uz:m[2]*half.x,vx:m[8]*half.z,vz:m[10]*half.z,ry:m[5]*half.y}
}

function inFrame(planes,{center,ux,uz,vx,vz,ry}){
  for(const {normal:{x,y,z},constant} of planes){
    // 0.28 m exceeds the largest gust and flutter displacement.
    const radius=.28+Math.abs(x*ux+z*uz)+Math.abs(y)*ry+Math.abs(x*vx+z*vz)
    if(x*center.x+y*center.y+z*center.z+constant+radius<0)return false
  }
  return true
}

// Water renders a nested camera midway through the opaque pass. Its
// projection clips along the surface, and its visible trees need not be
// visible to the walker. Keep the two small lists of instance attributes
// independent; the large geometry buffers are shared by both lists.
function treePass(geometry,n){
  const dynamic=(data,size)=>new T.InstancedBufferAttribute(data,size).setUsage(T.DynamicDrawUsage)
  const tier=dynamic(new Float32Array(n),1)
  const matrices=dynamic(new Float32Array(16*n),16),colors=dynamic(new Float32Array(3*n),3)
  const surface=withTier(geometry,tier)
  // r180 caches an object's instance upload for a whole render frame.
  // The shadow draw and the first mirror projection can share that frame
  // number. Let each geometry upload its own attributes independently.
  surface.setAttribute('instanceMatrix',matrices)
  surface.setAttribute('instanceColor',colors)
  return {
    geometry:surface,tier,matrices,colors,
    plants:[],count:0
  }
}

function bindPass(mesh,state){
  mesh.visible=state.count>0
  mesh.count=state.count
  mesh.geometry=state.geometry
  mesh.instanceMatrix=state.matrices
  mesh.instanceColor=state.colors
}

function submit({mesh,items,level,isBark},state,planes,shadow,reflected=false){
  let n=0,changed=false,blending=false
  const {matrices,colors,tier,plants}=state
  for(const {tree,bounds} of items){
    const x=reflected?tree.mirrorLevel:tree.level
    if(!tree.active)continue
    if(isBark||reflected){
      // Avoid double-drawing opaque trunks during LOD cross-fade and keep
      // reflection passes single-LOD for massive triangle reduction.
      if(Math.round(x)!==level)continue
    }else{
      if(Math.abs(x-level)>=1)continue
    }
    if(!shadow&&!inFrame(planes,bounds))continue
    const mix=(isBark||reflected)?0:Math.fround((x>level?-1:1)*(x%1))
    if(tier.array[n]!==mix){
      tier.array[n]=mix
      blending=true
    }
    if(plants[n]!==tree){
      plants[n]=tree
      tree.matrix.toArray(matrices.array,n*16)
      tree.tint.toArray(colors.array,n*3)
      changed=true
    }
    n++
  }
  state.count=n
  if(changed){
    matrices.needsUpdate=true
    colors.needsUpdate=true
  }
  if(blending)tier.needsUpdate=true
  bindPass(mesh,state)
}

// The exported meshes are in local tree coordinates. Their object offsets are
// only for browsing the separate specimens side-by-side in Blender.
let request
export function prepareGrove(){
  request??=new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/garden_trees.glb')
  return request
}
export async function plantTrees(scene,plants,world) {
  const pending=prepareGrove()
  request=undefined
  const trees=await pending
  const batches=[]
  const envelopes=new Map()
  const templates=new Map()
  // The web export keeps leaf coordinates as signed 16-bit values with
  // a glTF node scale. Restore metres once, before any pruning, grafting
  // or measurement. The original floats for walkable wood are unchanged.
  trees.scene.traverse(o=>{
    if(!o.isMesh||!o.name.endsWith('_Leaves')||o.scale.x===1)return
    const g=o.geometry,p=g.getAttribute('position')
    const xyz=new Float32Array(3*p.count)
    for(let i=0;i<p.count;i++){
      xyz[3*i]=p.getX(i)*o.scale.x
      xyz[3*i+1]=p.getY(i)*o.scale.y
      xyz[3*i+2]=p.getZ(i)*o.scale.z
    }
    g.setAttribute('position',new T.BufferAttribute(xyz,3))
    g.boundingBox=g.boundingSphere=null
    o.scale.setScalar(1)
  })
  const whips=willowTips(trees.scene)
  const stems=world && new StemClearance(world)
  for(const [n,tree] of plants.entries()){
    const {kind,x,z,height,width,yaw,color}=tree
    tree.young=kind==='Grove'&&!tree.distant&&!tree.island&&height<7.81?(height<4.75?1:2):0
    const leader=tree.young===1?Math.max(3.65,height):height
    const vertical=leader/extent[kind]
    const radius=height/extent[kind]*width
    const base=bankHeight(x,z)
    tree.matrix=new T.Matrix4().compose(new T.Vector3(x,base,z),
      new T.Quaternion().setFromAxisAngle(up,yaw), new T.Vector3(radius,vertical,radius))
    tree.tint=new T.Color(color)
    if(kind==='Willow'&&tree.island)tree.free=overWater(whips,tree,radius)
    tree.form=forestForm(tree)
    tree.habit=tree.form===kind?growthHabit(tree,radius):0
    tree.key=tree.young ? kind+'Young'+tree.young : tree.island ? kind+n+'i' : tree.habit ? kind+(tree.habit>0?'Open':'Rising') : tree.form
    tree.focus=kind==='Shore' ? new T.Vector3(x+6,5,z) : new T.Vector3(x,base+leader*.5,z)
    tree.level=2
  }
  trees.scene.traverse(o=>{
    if(!o.isMesh)return
    const [kind,lod,part]=o.name.split('_')
    const instances=plants.filter(t=>t.form===kind)
    if(!instances.length)return
    const surface=part==='Bark'?o.material.name:part
    if(!templates.has(surface)){
      const mat=part==='Bark' ? o.material : canopy(o.material)
      if(part==='Bark'){
        mat.map.anisotropy=4
        mat.bumpMap=mat.map
        mat.bumpScale=kind==='Pine'?.052:.047
      }
      templates.set(surface,dissolveBranches(mat))
    }
    let trimmed
    for(const id of new Set(instances.map(t=>t.key))){
      const subset=instances.filter(t=>t.key===id)
      const exemplar=subset[0]
      let geometry=o.geometry
      if(kind==='Willow'&&geometry.attributes.uv2){
        if(exemplar.free?.size)geometry=pruneWillow(geometry,exemplar.free)
        else geometry=trimmed??=pruneWillow(geometry)
      }
      if(exemplar.young)geometry=trainYoung(geometry,exemplar.young)
      else if(exemplar.habit)geometry=growCrown(geometry,kind,exemplar.habit)
      if(exemplar.island)geometry=trainCrown(geometry,exemplar)
      if(!geometry.attributes.normal)geometry.computeVertexNormals()
      if(!geometry.boundingBox)geometry.computeBoundingBox()
      if(!envelopes.has(id))envelopes.set(id,new T.Box3())
      envelopes.get(id).union(geometry.boundingBox)
      if(stems && part==='Bark'){
        // Secondary leaders use LOD 1 even at arm's length.
        for(const plant of subset){
          if(!plant.distant && Number(lod)===(plant.secondary?1:0))stems.add(geometry,plant.matrix)
        }
      }
      const direct=treePass(geometry,subset.length)
      const mirror=treePass(geometry,subset.length)
      const isBark=part==='Bark'
      const mesh=new T.InstancedMesh(direct.geometry,templates.get(surface),subset.length)
      mesh.name='园树 · '+o.name.replace(kind,id)
      mesh.castShadow=mesh.receiveShadow=true
      mesh.frustumCulled=false
      // A fixed sorting sphere also avoids rebuilding the bound whenever
      // the reflection selects a different subset.
      subset.forEach((t,i)=>mesh.setMatrixAt(i,t.matrix))
      mesh.computeBoundingSphere()
      const items=subset.map(tree=>({tree,bounds:crownBounds(geometry.boundingBox,tree.matrix)}))
      batches.push({mesh,direct,mirror,level:Number(lod),items,isBark})
      bindPass(mesh,direct)
      scene.add(mesh)
    }
  })

  if(stems)stems.install(scene)
  for(const tree of plants)tree.box=crownBounds(envelopes.get(tree.key),tree.matrix)
  const frustum=new T.Frustum(),matrix=new T.Matrix4()
  const handheld=window.matchMedia('(pointer:coarse)')
  const prior=scene.onBeforeRender,after=scene.onAfterRender
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    prior.call(this,renderer,root,camera,...rest)
    if(!camera.isPerspectiveCamera)return
    const reflected=camera.position.y<0
    const shadow=!reflected&&renderer.shadowMap.needsUpdate
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const tree of plants){
      tree.active=shadow||inFrame(frustum.planes,tree.box)
      if(reflected){
        // Keep near water reflections crisp; step down distant/blurred
        // pavement reflections to avoid drawing millions of sub-pixel leaves.
        if(root.userData.pavementMirror){
          tree.mirrorLevel=2
        }else{
          const dist=camera.position.distanceTo(tree.focus)
          tree.mirrorLevel=Math.min(2,Math.max(Math.round(tree.level),dist>12?2:1))
        }
        continue
      }
      const distance=camera.position.distanceTo(tree.focus)
      const level=crownLevel(tree,distance,camera.zoom,handheld.matches)
      // Only one model casts into the static sunlight atlas. Overdrawing
      // both for this pass would artificially double its leaf coverage.
      tree.level=camera.userData.solar?(tree.distant||tree.secondary?2:1):shadow?Math.round(level):level
    }
    for(const b of batches)submit(b,reflected?b.mirror:b.direct,frustum.planes,shadow,reflected)
  }
  scene.onAfterRender=function(renderer,root,camera,...rest){
    if(camera.isPerspectiveCamera&&camera.position.y<0)
      for(const b of batches)bindPass(b.mesh,b.direct)
    after.call(this,renderer,root,camera,...rest)
  }
}
