import * as T from 'three'

// Timber finish on the accessible woodwork. In the garden the grain shows
// through a chestnut stain. The vermilion bridge instead has a covering
// paint. Keep its hue until a worn arris actually breaks through the coat.
//
// A single linear texture. Across the grain is X, along the member is Y.
// R fibres, G uneven adhesion of the old film, B checks, A flecks of
// missing film. All channels wrap, including the ends of the drawn checks.
export function timberFilm(){
  const n=512,mask=n-1,size=n*n
  let seed=92418
  function rand(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  const bytes=new Uint8ClampedArray(size*4)
  const warp=new Float32Array(size)
  const grain=new Float32Array(size)
  const film=new Float32Array(size)
  function octave(dst,w,h,amount){
    const grid=Float32Array.from({length:w*h},()=>amount*(rand()*2-1))
    for(let y=0,i=0;y<n;y++){
      const sy=y*h/n,iy=sy|0,y0=iy*w,y1=(iy+1)%h*w
      const v=sy-iy,b=v*v*(3-2*v)
      for(let x=0;x<n;x++,i++){
        const sx=x*w/n,ix=sx|0,j=(ix+1)%w
        const u=sx-ix,a=u*u*(3-2*u)
        const lo=grid[y0+ix]*(1-a)+grid[y0+j]*a
        const hi=grid[y1+ix]*(1-a)+grid[y1+j]*a
        dst[i]+=lo*(1-b)+hi*b
      }
    }
  }
  octave(warp,6,4,8)
  octave(warp,9,12,2.1)
  octave(warp,19,39,.48)
  octave(grain,44,4,39)
  octave(grain,118,10,42)
  octave(grain,294,22,53)
  octave(grain,512,75,29)
  octave(film,6,16,68)
  octave(film,13,29,44)
  octave(film,36,64,33)
  octave(film,89,176,27)
  octave(film,218,411,19)
  for(let i=0;i<size;i++){
    const x=(i&mask)+warp[i]+n,ix=x|0,f=x-ix,row=i&~mask
    const g=grain[row+(ix&mask)]*(1-f)+grain[row+((ix+1)&mask)]*f
    bytes[i*4]=128+g+16*(rand()-.5)
    bytes[i*4+1]=128+film[i]+19*(rand()-.5)
  }
  // Trace the fibres so that a split tapers away along the grain instead
  // of turning into a random network of cracks across the paint.
  function streak(x,y,length,radius,dark,channel,slope){
    let wander=0
    const begin=warp[(y&mask)*n+(x&mask)]
    for(let k=0;k<length;k++){
      const row=((y+k)&mask)*n
      const drift=begin-warp[row+(x&mask)]
      wander=.94*wander+.54*(rand()-.5)
      const center=x+drift+wander+slope*k
      const tip=Math.min(1,(k+.4)/(.24*length),(length-k)/(.31*length))
      const width=radius*(.75+.5*rand())*tip
      const strength=dark*(.68+.32*rand())*Math.sqrt(tip)
      for(let j=Math.floor(center-width);j<=center+width+1;j++){
        const weight=Math.min(1,width+.5-Math.abs(j-center))
        const i=(row+(j&mask))*4+channel
        if(weight>0)bytes[i]=Math.max(bytes[i],strength*weight)
      }
    }
  }
  for(let i=0;i<68;i++){
    const x=rand()*n|0,y=rand()*n|0
    const len=11+Math.floor(89*rand()**2)
    const slope=rand()*.071-.035
    streak(x,y,len,.4+.54*rand(),191+rand()*64,2,slope)
    if(len>40){
      streak(x+1,y+3,Math.ceil(len*.53),.54,151,2,slope+.12)
      streak(x-1,y+1,Math.ceil(len*.23),1.22,178,3,slope)
    }
  }
  for(let i=0;i<441;i++){
    const x=rand()*n|0,y=rand()*n|0
    const factor=rand()*rand()
    const len=2+Math.floor(14*factor)
    streak(x,y,len,.38+factor*1.46,110+rand()*145,3,.18*rand()-.09)
  }
  const tex=new T.DataTexture(new Uint8Array(bytes.buffer),n,n)
  tex.name='栗壳色髹漆 · 底木与漆膜'
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true
  tex.anisotropy=4
  tex.needsUpdate=true
  return tex
}

// Existing UVs come from three different makers. Keep an exact turn round
// every cylinder. A seam at U=1 must have identical colour and roughness.
// Solid members are in metres. The separate seat and post bands refer to
// the atlas layout in tools/hefeng.py, not to the brightness of paint.
const layouts={
  column:`
    // The shaft and the drum base are turned around the same axis.
    // BridgePost has vermilion pigment over the PLASTER strip, the dark
    // columns are on TIMBER. Do not mark the stone plinth below either.
    float st=1.-vMapUv.y;
    float red=step(.74,st)*step(st,.825)*step(3.2*vColor.g,vColor.r);
    float dark=step(.555,st)*step(st,.647);
    float h=vCarpentry.y;
    accept=(red+dark)*step(.197,h)*step(h,2.929);
    grainUV=vec2(vMapUv.x,h*.68)+bay.w*vec2(.76,.52);
    pigment=red;
    timberBase=.226;
  `,
  east:`
    // Only the red pigment, never the lunar gates, inscriptions or tiles.
    float h=bay.y;
    accept=step(.209,h)*step(h,2.744)*step(4.*vColor.g,vColor.r)
      *step(.74,1.-vMapUv.y)*step(1.-vMapUv.y,.822);
    vec2 quadrant=step(vec2(0.),bay.xz);
    grainUV=vec2(vMapUv.x,.68*h)+quadrant*vec2(.31,.71)+quadrant.yx*vec2(.22,.36);
    pigment=1.;
    timberBase=.222;
  `,
  gallery:`
    // vMapUv already includes a different origin for each shaft.
    float h=vGallery.y;
    if(h<2.54){
      accept=step(.353,h)*step(1.256,abs(vGallery.z))
        *step(abs(vGallery.z),1.499)*step(vColor.g,.091);
      grainUV=vec2(vMapUv.x,vMapUv.y*.68);
      timberBase=.356;
    }else{
      // The transverse tie has a rounded 2.715 m lower arris. Keep
      // the ochre inlay above the capitals and the roof boards intact.
      accept=.58*step(vColor.g,.117)*step(h,2.947)*step(1.52*vColor.g,vColor.r);
      grainUV=vec2(vMapUv.x*1.49,vMapUv.y);
      float rim=min(abs(h-2.721),abs(h-2.924));
      edgeZone=.45*(1.-smoothstep(.003,.012,rim));
      fineJoinery=.38;
    }
    outside=smoothstep(-.34,.72,-woodN.x*vGallery.z);
  `,
  summit:`
    // The two hill pavilions have no historicBuilding wrapper. Their
    // eaves, stone feet, tablet and wood are a single indexed mesh.
    float h=vHillWood.y;
    float st=1.-vMapUv.y;
    vec2 p=abs(vHillWood.xz);
    vec2 center=vec2(1.47,1.23);
    if(vHillWood.w>.5)center=p.x>.7?vec2(1.377,.795):vec2(0.,1.59);
    vec2 axis=vHillWood.xz-sign(vHillWood.xz)*center;
    float radius=length(axis);
    float seat=step(.395,h)*step(h,.467);
    float rail=step(.737,h)*step(h,.811);
    accept=step(.41,st)*step(st,.647)*step(.12,h)*(1.-smoothstep(1.94,2.04,h));
    outside=smoothstep(-.35,.71,dot(woodN.xz,vHillWood.xz));
    if(radius>.069&&radius<.122){
      // This older export has no duplicated vertex at the lathe seam.
      // Reconstruct the angular coordinate around the actual shaft.
      grainUV=vec2(atan(axis.x,axis.y)*.15915494,.68*h)+.21*sign(vHillWood.xz)*step(vec2(.2),center);
      timberBase=.202;
    }else{
      grainUV=vec2(st*3.17,vMapUv.x*1.765)+vHillWood.ww*.19;
      touchZone=rail*(.31+.69*max(0.,woodN.y))+seat*.68*max(0.,woodN.y);
      footZone=1.-smoothstep(.12,.35,h);
      fineJoinery=.37;
    }
  `,
  pavilion:`
    float st=1.-vMapUv.y;
    float h=bay.y;
    float shaft=step(.507,st)*step(st,.555);
    float chestnut=step(.41,st)*step(st,.645);
    // The stiles finish within the crest rail. Exclude their upper
    // ends from its hand wear. Their short sweeps have their own UVs.
    float splat=step(.508,h)*step(h,.901)*step(vMapUv.x,.223);
    float rail=step(.863,h)*step(h,.992)*(1.-splat);
    float seat=step(.423,h)*step(h,.48);
    float topFace=max(0.,woodN.y);
    // Distance to the nearest of the six sides of the pavilion. All
    // mitred seat planks run parallel to a side and meet on its bisector.
    vec2 p=abs(bay.xz);
    float crossSeat=max(p.x,dot(p,vec2(.5,.8660254)))-2.05248;
    if(shaft>.5){
      grainUV=vec2(vMapUv.x,.68*h);
      timberBase=.177;
      accept=step(.174,h)*step(h,2.96);
    }else{
      float wide=max(seat,rail);
      float across=(crossSeat+h)*1.38;
      grainUV=mix(vec2(4.56*st,vMapUv.x*1.53),vec2(across,vMapUv.x*1.13),wide);
      // Eleven stiles per bay, each 19 cm on centre. A member keeps
      // its own offset even as its upper end curves towards the pond.
      if(splat>.5){
        vec2 n=p.x>dot(p,vec2(.5,.8660254))?vec2(1.,0.):vec2(.5,.8660254);
        n*=sign(bay.xz);
        float number=floor(dot(bay.xz,vec2(-n.y,n.x))/.19+.5);
        grainUV=vec2(st*2.29,vMapUv.x*1.56)+vec2(.411,.219)*number;
      }
      float lintel=step(2.11,h)*step(h,3.65);
      accept=chestnut*(step(.397,h)*step(h,1.021)+.37*lintel);
      fineJoinery=.94*lintel;
      touchZone=rail*(.21+.79*topFace)+seat*topFace*.84+splat*.076;
      edgeZone=rail*smoothstep(.908,.948,h)*(1.-smoothstep(.001,.014,abs(abs(crossSeat-.194)-.056)));
      edgeZone+=seat*(1.-smoothstep(.001,.021,abs(crossSeat+.29)));
      footZone=0.;
    }
  `,
  sash:`
    // UVs of the long battens are in metres. The blue lights are a
    // different material, but gilt bosses, plaster and stone share this
    // geometry. Select just the four original dark hardwood pigments.
    float h=bay.y;
    accept=step(vColor.r,.303)*step(vColor.g,.138)*step(1.32*vColor.g,vColor.r);
    vec2 inset=vec2(vMapUv.x,1.-vMapUv.y);
    grainUV=inset*vec2(1.48,.73)+bay.w*vec2(.87,.46);
    edgeZone=1.-smoothstep(.0006,.005,min(abs(inset.x),abs(inset.y)));
    touchZone=(1.-smoothstep(.08,.43,abs(h-1.14)))*(.17+.24*edgeZone);
    footZone=1.-smoothstep(.043,.35,h);
    fineJoinery=.78;
  `,
  beam:`
    float h=bay.y;
    vec3 d=vSpan;
    vec3 r=vCarpentry*d;
    // Follow the longest local dimension, even on the rotated bridge
    // fretwork. A square rail's arrises run continuously round its sides.
    vec2 plane=d.y>=max(d.x,d.z)?vec2(r.x+r.z,r.y):
      d.x>d.z?vec2(r.y+r.z,r.x):vec2(r.x+r.y,r.z);
    grainUV=plane*vec2(1.39,.651)+vec2(.53,.81)*bay.w;
    // Exclude tablet backings and the flat dummy ceiling above the
    // western vaults. The high lintels are still solid chestnut.
    float high=smoothstep(1.98,2.61,h);
    float board=step(.367,d.y)*step(1.,max(d.x,d.z))*high;
    accept=step(vColor.r,.334)*step(vColor.g,.119)*step(1.28*vColor.g,vColor.r)
      *step(.017,min(d.x,min(d.y,d.z)))*step(h,3.71)*step(min(d.x,d.z),.55)
      *(1.-board)*(1.-.57*high);
    pigment=step(3.58*vColor.g,vColor.r);
    vec3 gaps=(.5-abs(vCarpentry))*d;
    float bevel=max(min(gaps.x,gaps.y),min(max(gaps.x,gaps.y),gaps.z));
    float rail=step(.71,h)*step(h,1.)*step(.64,max(d.x,d.z));
    float seat=step(.382,h)*step(h,.501)*step(.312,min(d.x,d.z));
    // The three red cross rails on either bank catch slanting rain. A
    // shallow film levels the grooves across their upward-facing paint.
    pooled=archRain*step(.301,vColor.r)*step(.112,d.z)*step(h,.86)
      *step(3.9,d.x)*smoothstep(.69,.94,woodN.y);
    edgeZone=(1.-smoothstep(.0008,.009,bevel))*(1.-.74*high);
    touchZone=rail*(.23+.77*max(woodN.y,0.))+seat*.79*max(woodN.y,0.);
    footZone=1.-smoothstep(.11,.46,h);
    fineJoinery=max(.82*high,.56*(1.-step(.049,min(d.x,min(d.y,d.z)))));
  `
}

function finish(role){
  return `
    {
      vec3 woodN=inverseTransformDirection(normal,viewMatrix);
      float outside=${role==='gallery'||role==='summit'?'0.':'smoothstep(-.37,.75,dot(woodN.xz,bay.xz))'};
      float accept=0.,pigment=0.,fineJoinery=0.,pooled=0.;
      float timberBase=0.,touchZone=0.,edgeZone=0.,footZone=0.;
      vec2 grainUV;
      ${layouts[role]}
      if(timberBase>0.){
        // The inward face catches hands. Lower paint catches the spray
        // and the occasional knock next to the stone capital of the foot.
        float inward=1.-outside;
        touchZone=(.14+.63*inward)*(1.-smoothstep(.09,.55,abs(h-1.106)));
        footZone=1.-smoothstep(.035,.412,h-timberBase);
      }

      // Use the texel footprint to blend back to the original material
      // on the far bank. No temporal stipple or unfiltered micro-lines.
      vec3 vx=dFdx(-vViewPosition),vy=dFdy(-vViewPosition);
      float pitch=sqrt(max(dot(vx,vx),dot(vy,vy)));
      float visibleGrain=1.-smoothstep(.0025,.012,pitch);
      float intensity=accept*clamp(timberLevel.x,0.,1.65)*(1.-smoothstep(.005,.026,pitch));
      vec4 coatA=texture2D(timberFilmMap,grainUV);
      vec4 coatB=texture2D(timberFilmMap,grainUV*vec2(3.,1.926)+vec2(.227,.376));
      float fibre=coatA.r-.5+.54*(coatB.r-.5);
      float dull=coatA.g+.39*(coatB.g-.5);
      float coarse=smoothstep(.41,.77,dull);
      if(timberBase>0.){
        float rim=.008+.023*coatA.g+.014*(coatB.g-.5);
        edgeZone=(.21+.46*coarse)*(1.-smoothstep(.003,.016,abs(h-timberBase-rim)));
      }
      float dryFace=.43+.57*outside;
      float usage=clamp(touchZone*(.54+.77*coatA.g)+.33*edgeZone,0.,1.);
      float polish=usage*(1.-.31*coarse)*clamp(timberLevel.z,0.,1.6);
      float age=clamp(timberLevel.y,0.,1.6)*(1.-.66*fineJoinery);
      float fatigue=clamp(.089+.24*coarse*dryFace+.45*footZone+
        .63*edgeZone+.26*usage,0.,1.);
      float split=min(.83,age*visibleGrain*max(coatA.b,.53*coatB.b)*(.71+.69*fatigue));
      // Scattered breaks and thin amber rims reveal the substrate.
      // Most of the finish is intact. The vermilion covers more grain.
      float flake=max(coatA.a,.66*coatB.a);
      float rub=clamp(fatigue*(.37+1.4*max(0.,dull-.23)),0.,1.);
      float loss=age*visibleGrain*clamp(flake*(.21+.83*rub)+
        .37*edgeZone*smoothstep(.57,.804,dull)+.18*footZone*smoothstep(.68,.86,dull),0.,1.);
      vec3 before=diffuseColor.rgb;
      float pores=fibre*visibleGrain*(1.-.38*pigment)*(1.-.32*fineJoinery);
      vec3 stain=before*(1.+.65*pores+.19*(dull-.5)+.043*polish);
      stain*=1.-.126*footZone*(1.15-coatB.g)-.079*coarse*dryFace;
      vec3 bare=mix(vec3(.237,.115,.057),vec3(.294,.153,.065),pigment)*(.78+.49*coatA.r+.25*fibre);
      float thin=age*(.044*usage*coarse+.062*footZone*coarse+.051*edgeZone);
      stain=mix(stain,bare,clamp(thin+.77*loss,0.,.86));
      stain*=1.-.84*split;
      diffuseColor.rgb=max(vec3(0.),mix(before,stain,intensity));

      // The opaque paint on the bridge fills the pores. It burnishes to
      // a much broader highlight than the dark stained pavilion rail.
      float sheen=roughnessFactor+.09*(dull-.5)+.052*coarse*dryFace
        +.164*loss+.083*split-(.213-.154*pigment)*polish;
      roughnessFactor=mix(roughnessFactor,clamp(sheen,.274+.102*pigment,.935),min(intensity,1.));
      // Surface-gradient bump in metres. A worn finish is thinner than a
      // millimetre. It must never change the silhouette or shadow proxy.
      float depth=.00024*pores-.00054*loss-.00082*split;
      vec3 sx=cross(vy,normal),sy=cross(normal,vx);
      float det=dot(vx,sx);
      vec3 delta=(sx*dFdx(depth)+sy*dFdy(depth))*sign(det)/max(1e-9,abs(det));
      vec3 filmNormal=normal-clamp(delta,vec3(-.31),vec3(.31));
      float filling=min(.864,.37*pigment*usage+.691*pooled);
      filmNormal=mix(filmNormal,nonPerturbedNormal,filling*(1.-.71*loss));
      normal=mix(normal,normalize(filmNormal),min(1.,intensity));
    }
  `
}

// The detailed roof atlas reserves [.490,.555] for cut end grain.
// Those rings, the tiles and the lime remain untouched. Avoid even the
// texture lookup over the tiled area. Only a subdued dry finish belongs
// overhead, with no chips or hand polish from the lower rails.
const overhead=`
  {
    float section=1.-vMapUv.y;
    vec2 strip=vec2(section*6.9,vMapUv.x*1.72);
    // The western hall has four shallow 2.352 m vaults. Their soffit
    // boards span the room across X, the narrower bent ribs follow Z.
    bool vaulted=abs(vLampWorld.x+54.)<8.&&abs(vLampWorld.z-17.)<6.
      &&bay.y>3.21&&bay.y<3.55&&section<.49
      &&abs(bay.x)<6.78&&abs(bay.z)<4.71;
    if(vaulted)strip=bay.zx*vec2(1.36,.674);
    vec2 dx=dFdx(strip),dy=dFdy(strip);
    float visibility=1.-smoothstep(.012,.051,max(length(dx),length(dy)));
    if(visibility>.001&&((section>.413&&section<.488)||(section>.56&&section<.645))){
      vec4 film=textureGrad(timberFilmMap,strip,dx,dy);
      float subtle=visibility*clamp(timberLevel.x,0.,1.6);
      diffuseColor.rgb*=1.+subtle*(.24*(film.r-.5)+.086*(film.g-.5)-.12*film.b);
      roughnessFactor=clamp(roughnessFactor+subtle*.061*(film.g-.5),.2,.97);
    }
  }
`

const soffits=new Set(['yuanxiang','jianshan','ducks','rainbow','boat'])
function member(mesh,m){
  if(!m?.isMeshStandardMaterial||m.transparent||m.emissive.getHex()||
    m.map?.isCanvasTexture||m.metalness>.1||m.clearcoat>0)return null
  if(m.name==='chestnut'&&m.vertexColors&&mesh.parent?.userData.rainShelter)return 'gallery'
  if(m.map?.repeat.x===16&&(mesh.name==='xuexiang'||mesh.name==='daishuang'))return 'summit'
  if(!mesh.parent?.userData.historicBuilding)return null
  if(mesh.name.endsWith('_wood')&&m.name==='深褐木作'&&m.vertexColors)return 'sash'
  if(mesh.isInstancedMesh&&mesh.instanceColor&&!m.map&&mesh.geometry.type==='BoxGeometry')return 'beam'
  if(m.map?.repeat.x!==16)return null
  if(mesh.userData.detailedRoof||soffits.has(mesh.name))return 'soffit'
  if(mesh.name==='wuzhu'&&m.vertexColors)return 'east'
  if(mesh.name==='LiangJia'||mesh.name==='WuWangKao')return 'pavilion'
  if(mesh.isInstancedMesh&&mesh.instanceColor){
    const g=mesh.geometry
    if(!g.boundingBox)g.computeBoundingBox()
    if(g.boundingBox.min.y>-.001&&g.boundingBox.max.y>3.3)return 'column'
  }
  return null
}

const installed=new WeakMap()
const hook='#include <clearcoat_normal_fragment_begin>'

// The backrests at Xiangzhou and Jianshan have 41 mm splats, each
// assembled from five short pieces of a curve. For the old stain and
// the new film alike, they are one bent member, with two ends in all.
// Use the unmoving centre along the bench to choose a board per splat.
const splatUV=`
  #include <project_vertex>
  #ifdef USE_INSTANCING
  if(timberLevel.x>0.&&abs(vSpan.x-.041)+abs(vSpan.z-.041)<.0001
    &&vSpan.y>.096&&vSpan.y<.122&&instanceMatrix[3].y<.89&&instanceMatrix[3].y>.49){
    bool alongsideX=abs(instanceMatrix[1].z)>abs(instanceMatrix[1].x);
    float middle=alongsideX?instanceMatrix[3].x:instanceMatrix[3].z;
    vSpan.y=.45;
    vCarpentry.y=(bay.y-.685)/vSpan.y;
    bay.w=fract(middle*2.947+.581*modelMatrix[3].x);
    #ifndef FLAT_SHADED
    // Interpolate the normal of the original sine curve on the two
    // bent faces. The side edges, tenons and actual vertices stay put.
    if(abs(alongsideX?normal.z:normal.x)>.5){
      float t=(instanceMatrix[3].y+.09*position.y-.46)/.45;
      float slope=.174/.45*(1.+1.1938052*cos(6.2831853*t));
      vec3 bent=normal;
      bent.y=-slope*sign(dot(instanceMatrix[3].xz,normal.xz));
      vNormal=normalize(normalMatrix*bent);
    }
    #endif
  }
  #endif
`

// Each 2.51 m screen consists of four leaves. The recessed panel in
// garden_joinery.py uses one UV convention on its flat centre and the
// opposite on the four mitres. Align both bevels with their moulding and
// pick a different section of the same oak scan for each leaf. Stay off
// the flower relief, the pulls, the coloured panes and the dark grid.
const skirtUV=`
  #include <uv_vertex>
  {
    float faceZ=abs(normal.z),depthZ=abs(position.z);
    bool bevel=abs(faceZ-.501)<.003||abs(faceZ-.968)<.003;
    bool centre=faceZ>.999&&abs(depthZ-.043)<.0005;
    if(timberLevel.x>0.&&(centre||bevel)&&abs(position.x)<1.22
      &&position.y>=.117&&position.y<.699&&depthZ>.042&&depthZ<.063
      &&color.r>.108&&color.r<.29){
      float leaf=floor(position.x/.6275)+2.;
      float mid=(leaf-1.5)*.6275;
      vec2 board=vec2(position.x-mid+.272,position.y-.118);
      if(abs(normal.y)>.2)board=board.yx;
      vec2 seed=fract(vec2(.639,.377)*leaf+vec2(.134,.527));
      board+=.032+.312*seed;
      vMapUv=vec2(board.x,1.-board.y);
    }
  }
`

// Run after ageBuildings and before ambientVisibility. The hook is a
// standard Three.js chunk just after normal mapping. Existing glass,
// weather, lantern, shadow and sky plug-ins keep their own compile hooks.
export function timberAge(scene){
  if(installed.has(scene))return installed.get(scene)
  const groups=new Map()
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return
    const m=mesh.material
    if(!m?.isMeshStandardMaterial)return
    if(!groups.has(m))groups.set(m,new Map())
    const all=groups.get(m),role=member(mesh,m)
    if(!all.has(role))all.set(role,[])
    all.get(role).push(mesh)
  })
  const level={value:new T.Vector3(1,1,1)}
  const map={value:null}
  const counts={}
  for(const [original,uses] of groups){
    const previous=original.onBeforeCompile,key=original.customProgramCacheKey()
    for(const [role,parts] of uses){
      if(!role)continue
      // The pendant shares the atlas material of five kinds of column.
      // The hall signs, bench and lamp shell likewise share one map.
      // Fork only the finish, with no new textures or draws per member.
      const m=uses.size>1?original.clone():original
      if(m!==original)for(const o of parts)o.material=m
      map.value??=timberFilm()
      counts[role]=(counts[role]??0)+parts.length
      const layer=role==='soffit'?overhead:finish(role)
      m.customProgramCacheKey=()=>key+'-timber-'+role
      m.onBeforeCompile=function(shader,renderer){
        previous.call(this,shader,renderer)
        let fp=shader.fragmentShader
        const required=role==='summit'?'#include <map_fragment>':
          role==='gallery'?'varying vec3 vGallery;':'varying vec4 bay;'
        if(!fp.includes(required)||!fp.includes(hook))return
        if(role==='summit'){
          const varying='varying vec4 vHillWood;\n'
          shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n vHillWood=vec4(position,step(8.,modelMatrix[3].x));')
          fp=varying+fp
        }
        if(role==='beam'||role==='sash'){
          const beam=role==='beam'
          shader.vertexShader='uniform vec3 timberLevel;\n'+shader.vertexShader.replace(
            beam?'#include <project_vertex>':'#include <uv_vertex>',beam?splatUV:skirtUV)
        }
        shader.uniforms.timberFilmMap=map
        shader.uniforms.timberLevel=level
        shader.fragmentShader='uniform sampler2D timberFilmMap;\nuniform vec3 timberLevel;\n'+
          fp.replace(hook,layer+hook)
      }
      m.needsUpdate=true
    }
  }
  const state={level,counts}
  installed.set(scene,state)
  return state
}
