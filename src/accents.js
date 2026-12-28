import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {stoneSites} from './plan.js'
import {scholarSplat} from './scholar-splat.js'
import {finishScholarRock} from './rock-detail.js'

// The three instanced meshes share one binding. The red channel follows
// fibres in the swept Blender UVs, green is glaze mottling, blue is the cane
// over-under weave and alpha is the fine, irregular glaze craze network.
function finishMap(){
  const size=512,bytes=new Uint8ClampedArray(size*size*4)
  let state=438
  const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
  const {sin,cos,PI}=Math
  const field=(w,h)=>{
    const knots=Float32Array.from({length:w*h},()=>rand()-.5)
    return (u,v)=>{
      const x=(1+u)*w,y=(1+v)*h,i=x|0,j=y|0
      const a=i&(w-1),b=(i+1)&(w-1),c=(j&(h-1))*w,d=((j+1)&(h-1))*w
      const p=x-i,q=y-j,s=p*p*(3-2*p),t=q*q*(3-2*q)
      return (1-t)*(knots[c+a]*(1-s)+knots[c+b]*s)+t*(knots[d+a]*(1-s)+knots[d+b]*s)
    }
  }
  const bend=field(4,4),whorl=field(16,4),grain=field(128,8),fine=field(256,32)
  const bloom=field(16,16),speck=field(64,64)
  const cells=Float32Array.from({length:32*32*2},rand)
  const cane=Float32Array.from({length:size},(_,i)=>Math.abs(sin(PI*i*16/size)))
  const crown=cane.map(v=>v**.44)
  const twist=Float32Array.from({length:size},(_,i)=>10*cos(PI*i*128/size))
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=4*(i+j*size),x=i/size,y=j/size
    const curl=bend(x,y),swirl=whorl(x,y)
    const drift=x-.357,along=y-.607
    const knot=Math.max(0,1-59*drift*drift-18*along*along)
    const axis=x+.052*curl+.015*swirl+.0018*bloom(x,y)+.027*knot*knot
    const strand=grain(axis,y),pore=fine(axis,y),pin=Math.max(0,pore-.19)
    const ribbon=Math.abs(whorl(axis+.028*curl,y))
    bytes[k]=129+25*curl+62*whorl(axis,y)+44*ribbon+76*strand+53*pore-pin*246+(rand()-.55)*18
    bytes[k+1]=127+52*bloom(x,y)+35*speck(x,y)+23*curl+(rand()-.5)*52
    const a=x*16,b=y*16,warp=((a|0)+(b|0))%2===0
    const u=warp?i:j,v=warp?j:i
    bytes[k+2]=26+crown[u]*(93+75*cane[v])+(warp?-16:7)+twist[u]+(rand()-.5)*29
    const cx=x*32+.119*speck(x,y),cy=y*32+.131*bloom(x,y)
    let first=9,second=9
    for(let q=(j>>4)-1;q<=(j>>4)+1;q++)for(let p=(i>>4)-1;p<=(i>>4)+1;p++){
      const idx=2*((p&31)+(q&31)*32),dx=p+cells[idx]-cx,dy=q+cells[idx+1]-cy
      const dist=dx*dx+dy*dy
      if(dist<first){second=first;first=dist}
      else if(dist<second)second=dist
    }
    bytes[k+3]=255*Math.max(0,1-15*(second-first))
  }
  const t=new T.DataTexture(new Uint8Array(bytes.buffer),size,size)
  t.name='木纹、釉下层、藤屉与细开片'
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.generateMipmaps=t.needsUpdate=true
  t.magFilter=T.LinearFilter
  t.minFilter=T.LinearMipmapLinearFilter
  t.anisotropy=4
  return t
}

// Follow a reflected ray to the first of the four walls in its own hall.
// The five-bay frontage and central opening remain fixed in room space.
// Integrated with indirect irradiance so these glints fade with daylight.
const fenestration=`
  vec3 hallReflection(vec3 p,vec3 ray,vec2 origin,float blur){
    bool ducks=origin.x<0.;
    vec2 halfExtent=ducks?vec2(6.955,4.82):vec2(6.99,4.25);
    vec2 centre=ducks?vec2(-54.,17.):vec2(5.,22.);
    vec2 local=origin-centre+(ducks?-1.:1.)*p.xz;
    vec2 reach=(halfExtent-sign(ray.xz)*local)/max(abs(ray.xz),vec2(.00001));
    float distanceToWall=min(reach.x,reach.y);
    vec2 hit=local+distanceToWall*ray.xz;
    bool side=reach.x<reach.y;
    float h=p.y+distanceToWall*ray.y;
    float along=side?hit.y:hit.x;
    float span=side?halfExtent.y*(2./3.):halfExtent.x*.4;
    float fringe=blur*min(distanceToWall,6.)+.011;
    float edge=abs(along)/span;
    float open=1.-smoothstep(.436-fringe*.25,.436+fringe*.25,edge);
    float pane=1.-smoothstep(1.156-fringe,1.156+fringe,abs(h-1.95));
    float panel=ducks||side?1.-smoothstep(1.39-fringe*.3,1.43+fringe*.3,edge):1.;
    float x=along/span;
    float distanceToPost=abs(fract(x)-.5)*span;
    float bars=abs(fract(x*10.)-.5)*span*.1;
    float framing=smoothstep(.114-fringe,.162+fringe,distanceToPost);
    float glazing=smoothstep(.014-fringe,.022+fringe,bars);
    float crossRail=abs(fract(h*1.5)-.5)*.667;
    glazing*=smoothstep(.009-fringe,.021+fringe,crossRail);
    float bay=panel*pane*framing*(.24+.76*glazing);
    vec3 tint=ducks?vec3(.54,.7,1.):vec3(.9,.99,1.);
    vec3 portal=vec3(.9,.98,.94)*(1.-smoothstep(2.77-fringe,2.91+fringe,h))*smoothstep(-.2,.1,h);
    return mix(bay*tint,portal,open)*smoothstep(.19,.59,max(abs(ray.x),abs(ray.z)));
  }
`

const furnishings={
  '髹蜡红木':`
    // Distinct boards in the four suites. The crest is laid out in angular
    // coordinates so a lap travels around the rail without an extra decal.
    float offset=fract(abs(vFurnishLayout.z)*.3746);
    vec2 grainUV=st*vec2(3.67,1.09)+vec2(.29,.78)*offset;
    float lap=0.;
    if(part==5){
      float along=abs(st.y-1.);
      float local=along-(along<.361?.174:.551);
      float top=cos(st.x*6.2831853)*.024;
      float cut=local-sign(top)*.021;
      float shoulder=max(abs(local)-.021,abs(top));
      float gap=min(abs(cut),shoulder);
      float feather=max(.00011,fwidth(st.y)+.024*fwidth(st.x));
      lap=(1.-smoothstep(.00008,.00068+feather*.51,gap))*(1.-smoothstep(.0011,.005,feather));
      float board=step(.174,along-.021*sign(top))+step(.551,along-.021*sign(top));
      grainUV.x=.58*st.x+.365*board+.091*offset;
    }
    vec4 ribbon=texture2D(furnishFinish,grainUV);
    vec4 second=texture2D(furnishFinish,grainUV*vec2(1.72,1.46)+vec2(.39,.67));
    float fibres=ribbon.r-.492+(second.r-.492)*.58;
    float wax=ribbon.g-.5;
    float reed=texture2D(furnishFinish,st/vec2(.079,.094)).b-.53;
    diffuseColor.rgb*=max(vec3(.19),vec3(1.046,1.026,1.02)+fibres*vec3(1.64,1.98,2.127)+wax*.25);
    roughnessFactor=clamp(.323-fibres*.49+wax*.17,.196,.55);
    relief=fibres*.00036-lap*.00016;
    diffuseColor.rgb*=1.-.53*lap;
    reflectionWeight=max(.0,.032+.042*fibres)*(part==5?.87:1.);
    if(part==2){
      vec2 border=abs(st-vec2(.2195,.274))-vec2(.2195,.274);
      float hem=1.-smoothstep(-.026,.0,max(border.x,border.y));
      vec2 corner=border+vec2(.0,.004);
      float cornerLight=smoothstep(.02,.05,length(corner));
      diffuseColor.rgb=vColor.rgb*(1.036+reed*1.155+wax*.325)*(.64+.415*hem)*(.93+.07*cornerLight);
      roughnessFactor=.69;
      reflectionWeight=.0;
      relief=reed*.00118;
    }else if(part==3){
      metalnessFactor=.54;
      diffuseColor.rgb*=vec3(1.12,1.07,1.01);
      roughnessFactor=.38+wax*.22;
      reflectionWeight=.14;
    }else if(part==1){
      // Short-range shadows from the foot ring and the rounded tea tray.
      float foot=length(fp.xz-vec2(.447,-.373));
      float shade=.49*(1.-smoothstep(.061,.074,foot))+.365*(1.-smoothstep(.063,.169,foot));
      vec2 rim=abs(fp.xz-vec2(-.253,-.31))-vec2(.307,.173);
      float gap=length(max(rim,vec2(0.)))-.006;
      shade+=.43*(1.-smoothstep(-.001,.011,gap))+.22*(1.-smoothstep(.0,.045,gap));
      furnishContact=1.-shade;
      roughnessFactor=clamp(.24-fibres*.36+wax*.14,.16,.44);
      reflectionWeight=max(.0,.078+.068*fibres);
    }else if(part==4){
      vec2 tray=abs(fp.xz-vec2(-.253,-.31));
      float trim=max(tray.x-.281,tray.y-.151);
      float inset=1.-smoothstep(.00059,.00136+fwidth(trim),abs(trim));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.208,.074),inset*.73);
      float pot=length(fp.xz-vec2(-.28,-.338));
      float saucer=length(fp.xz-vec2(fp.x<-.2805?-.482:-.079,-.257));
      float occlusion=.53*(1.-smoothstep(.044,.059,pot))+.31*(1.-smoothstep(.048,.118,pot));
      occlusion+=.48*(1.-smoothstep(.031,.049,saucer))+.36*(1.-smoothstep(.036,.091,saucer));
      float lip=max(tray.x-.296,tray.y-.1635);
      furnishContact=(1.-occlusion)*(1.-.37*smoothstep(-.027,-.001,lip));
      reflectionWeight=max(.0,.039+.05*fibres);
    }
  `,
  '粉青釉':`
    vec2 cup=fp.xz-vec2(fp.x<-.28?-.482:-.079,-.257);
    float cupRadius=length(cup);
    float h=fp.y-(part==6?.852:part==10?.89175:.8825);
    float originSeed=fract(abs(vFurnishLayout.z)*.619);
    float nx=fp.x-fp.z*.429+.118*originSeed;
    vec4 glaze=texture2D(furnishFinish,vec2(nx,fp.y)*2.82);
    vec4 fine=texture2D(furnishFinish,vec2(fp.x+fp.z*.73,fp.y)*5.13+vec2(.15,.47));
    float mottling=glaze.g-.5+.54*(fine.g-.5);
    float craze=glaze.a*(.59+.72*fine.g);
    float wheel=sin(1667.*h+3.2*glaze.g)*(1.-smoothstep(.0009,.0031,fwidth(h)));
    float painted=0.,ridge=0.;
    float dx=max(.00013,fwidth(h));
    if(part==6){
      furnishContact=.56+.44*smoothstep(.0,.045,h);
      float foot=min(abs(h-.037),abs(h-.04));
      float neck=min(abs(h-.331),abs(h-.336));
      // Incised double line and lotus shoulder panels. Subtle glaze pools
      // along the recessed cut rather than a decal sitting above the skin.
      float scallop=abs(fract(st.x*14.)-.5)*2.;
      float arc=.248-.032*pow(max(0.,1.-scallop),.72);
      float petal=min(abs(h-arc),abs(h-arc-.0036));
      float mark=min(min(foot,neck),petal);
      float border=min(abs(h-.252),abs(h-.257));
      painted=1.-smoothstep(.00037,.00116+dx*.51,min(mark,border));
      ridge=(1.-smoothstep(.001,.0033+dx*.51,mark))*(1.-painted);
      float stem=1.-smoothstep(.0,.19,scallop);
      ridge+=stem*smoothstep(arc+.002,arc+.009,h)*(1.-smoothstep(.24,.248,h));
    }else if(part==7){
      float mark=min(abs(h-.092),abs(h-.0957));
      painted=.72*(1.-smoothstep(.00049,.00128+dx*.51,mark));
      furnishContact=.59+.41*smoothstep(.0,.019,h);
    }else if(part==9){
      float mark=min(abs(cupRadius-.059),abs(cupRadius-.0622));
      painted=.68*(1.-smoothstep(.00045,.00111+fwidth(cupRadius)*.46,mark));
      float cupShade=1.-smoothstep(.02,.039,cupRadius);
      furnishContact=(.66+.34*smoothstep(.0,.008,h))*(1.-.52*cupShade);
    }else if(part==10){
      float line=abs(h-.0515)+max(.0436-cupRadius,.0);
      float lobe=abs(fract(st.x*10.+.5)-.5);
      float shape=abs(h-(.0415-.024*lobe*lobe));
      float seam=1.-smoothstep(.036,.051,h);
      float edge=smoothstep(.006,.019,h);
      painted=.32*(1.-smoothstep(.0003,.001+dx*.5,min(line,shape)));
      painted+=.26*smoothstep(.416,.495,lobe)*seam*edge;
      ridge=.76*edge*seam*(1.-smoothstep(.045,.114,lobe));
      furnishContact=.62+.38*smoothstep(.0,.013,h);
    }
    if(part==11){
      // The liquid is a raised meniscus with an independent, calm centre.
      // The warm translucent body darkens toward the deeper central pool.
      // Refract into the bowl and solve the intersection against its
      // tapering inner wall. The shallower path close to the lip is amber.
      vec3 sight=inverseTransformDirection(normalize(-vViewPosition),viewMatrix);
      sight.xz*=vFurnishLayout.z<0.?-1.:1.;
      vec3 beam=refract(sight,vec3(0.,1.,0.),.751);
      float radius=fp.x<-.28?.0401:.0404;
      float taper=-beam.y*.392;
      float a=dot(beam.xz,beam.xz)-taper*taper;
      float b=dot(beam.xz,cup)+radius*taper;
      float c=min(.0,cupRadius*cupRadius-radius*radius);
      float distanceInTea=clamp(-c/max(.00025,b+sqrt(max(.0,b*b-a*c))),.003,.033);
      vec3 through=exp(-distanceInTea*vec3(35.,77.,113.));
      diffuseColor.rgb=mix(diffuseColor.rgb,through*vec3(.728,.376,.091),.8);
      roughnessFactor=.079;
      relief=.000006*mottling;
      furnishContact=1.-.39*smoothstep(.037,radius,cupRadius);
      reflectionWeight=.092+.261*smoothstep(.032,.04,cupRadius);
    }else{
      painted*=1.-smoothstep(.003,.015,dx);
      diffuseColor.rgb*=vec3(.989,1.049,1.063)+mottling*.61-craze*.173+ridge*.222;
      diffuseColor.rgb+=diffuseColor.rgb*vec3(.063,.006,-.064)*(originSeed-.5);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.038,.141,.116),painted*.635);
      roughnessFactor=clamp(.164+mottling*.089+painted*.04+cupRadius*.018,.128,.247);
      relief=.000048*mottling-.000019*craze+.000033*ridge-.000063*painted;
      if(part==6||part==7)relief+=.00001*wheel;
      reflectionWeight=.208-.078*painted;
    }
  `,
  '荷叶与花瓣':`
    vec4 tissue=texture2D(furnishFinish,st*vec2(2.,1.33));
    float mottling=tissue.g-.5;
    float fibre=texture2D(furnishFinish,st*vec2(.227,.364)+vec2(.15,.07)).r-.5;
    if(part==13){
      // Each vein divides toward the rim. Angular UVs are the actual blade
      // coordinates and remain aligned as the rim undulates.
      float phase=18.*st.x;
      float radius=st.y;
      float across=abs(fract(phase+.5)-.5);
      float fork=across-.116*sin(radius*7.+.29*sin(6.283*phase));
      float branch=radius*(8.8+1.2*sin(phase*1.39626))-.91*across;
      branch+=.244*sin(phase*2.44346)+.14*sin(radius*25.+phase);
      float pixel=18.*fwidth(st.x);
      float primary=(1.-smoothstep(.005,.024+pixel,across))*(1.-smoothstep(.093,.38,pixel));
      float side=1.-smoothstep(.004,.018+fwidth(branch),abs(fract(branch+.5)-.5));
      float split=side*(1.-smoothstep(.13,.41,fwidth(branch)))*(1.-smoothstep(.29,.5,fork));
      float vein=primary+.23*split;
      vein*=smoothstep(.01,.12,radius)*(1.-smoothstep(.561,1.,radius)*.63);
      vein*=.75+.19*sin(.69813*phase+2.5*radius)+.26*mottling;
      diffuseColor.rgb*=vec3(.915,1.,1.06)+mottling*.86+fibre*.21;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.429,.512,.217),.56*vein);
      roughnessFactor=.565+.09*mottling;
      relief=.000273*vein+.00021*mottling;
    }else if(part==14){
      float stripe=st.x*16.+sin(5.2*st.y+4.*st.x)*.164+.166*sin(44.*st.x+3.92*st.y);
      float trace=pow(.5+.5*cos(6.28318*stripe),8.)*(1.-smoothstep(.15,.48,fwidth(stripe)));
      float edge=smoothstep(.37,.5,abs(st.x-.5));
      diffuseColor.rgb*=vec3(1.108,1.056,1.041)+vec3(.19,.44,.25)*fibre+edge*.098;
      diffuseColor.rgb.gb*=1.-trace*.158;
      diffuseColor.rgb*=vec3(1.084,1.061,1.052)-.117*smoothstep(.77,1.,st.y)*vec3(0.,1.,.47);
      roughnessFactor=.652;
      relief=.000085*fibre+.000073*trace;
    }else{
      diffuseColor.rgb*=1.+fibre*.37+mottling*.61;
      roughnessFactor=.594;
      relief=.000095*fibre;
    }
  `
}

export function finishFurniture(root){
  const texture=finishMap()
  root.traverse(mesh=>{
    if(!mesh.isMesh)return
    const mat=mesh.material,body=furnishings[mat.name]
    if(!body)return
    const glazed=mat.name==='粉青釉'
    const leaves=mat.name==='荷叶与花瓣'
    if(mat.isMeshPhysicalMaterial){
      mat.clearcoat=glazed?.34:leaves?0:.104
      mat.clearcoatRoughness=glazed?.164:.32
    }
    mat.customProgramCacheKey=()=>'furniture-'+mat.name
    mat.onBeforeCompile=shader=>{
      shader.uniforms.furnishFinish={value:texture}
      const varying='varying vec3 vFurnishPos; varying vec4 vFurnishLayout;\n'
      shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vFurnishPos=position;
        vFurnishLayout.xy=uv*vec2(16.,2.);
        #ifdef USE_INSTANCING
          vFurnishLayout.zw=instanceMatrix[3].xz;
        #else
          vFurnishLayout.zw=vec2(1.55,19.55);
        #endif
      `)
      const light=leaves?`
        float scatter=part==14?.515:part==13?.139:part==15?.406:.049;
        float glancing=1.-abs(dot(normal,normalize(vViewPosition)));
        outgoingLight+=reflectedLight.indirectDiffuse*scatter*(1.+.68*glancing);
      `:`
        vec3 eye=normalize(vViewPosition);
        vec3 gloss=normalize(mix(nonPerturbedNormal,normal,.286));
        vec3 ray=inverseTransformDirection(reflect(-eye,gloss),viewMatrix);
        float fresnel=pow(1.-clamp(dot(eye,normal),.0,1.),4.);
        float blur=.895*roughnessFactor*roughnessFactor+.256*length(fwidth(ray));
        float specularWeight=reflectionWeight*(1.+1.71*fresnel)*(1.-smoothstep(5.,15.,length(vViewPosition)));
        if(specularWeight>.0001){
          vec3 panes=hallReflection(vFurnishPos,ray,vFurnishLayout.zw,blur);
          vec3 luma=vec3(.213,.715,.072);
          float radiance=dot(reflectedLight.indirectDiffuse,luma)/max(.019,dot(diffuseColor.rgb,luma));
          outgoingLight+=panes*specularWeight*min(radiance,1.19);
          // Warm reflections use the existing room lamp response.
          vec3 lampRay=normalize(vec3(-vFurnishPos.x,3.32-vFurnishPos.y,-2.26-vFurnishPos.z));
          lampRay.xz*=vFurnishLayout.z<0.?-1.:1.;
          float flame=pow(max(.0,dot(lampRay,ray)),83.);
          outgoingLight+=flame*totalEmissiveRadiance*specularWeight*27.;
        }
      `
      shader.fragmentShader='uniform sampler2D furnishFinish;\n'+varying+(leaves?'':fenestration)+
        shader.fragmentShader.replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          float furnishContact=1.,reflectionWeight=0.;
          int part=int(floor(vFurnishLayout.x));
          {
            vec2 st=vec2(fract(vFurnishLayout.x)*2.-.15,vFurnishLayout.y);
            vec3 fp=vFurnishPos;
            float relief=0.;
            ${body}
            vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
            vec3 ax=cross(sy,normal),ay=cross(normal,sx);
            float det=dot(sx,ax);
            vec3 slope=ax*dFdx(relief)+ay*dFdy(relief);
            normal=normalize(normal-sign(det)*slope/max(abs(det),1.e-10));
          }
        `).replace('#include <opaque_fragment>',`
          {
            ${light}
            outgoingLight*=furnishContact;
          }
          #include <opaque_fragment>
        `)
    }
  })
}

// Use the same positions, normals, UVs and precomputed contacts at both
// distances. Only index buffers differ. A little hysteresis avoids switching
// repeatedly while looking through a doorway. Mirrors reuse the eye choice.
function furnitureDetail(scene,placements,parts){
  if(!parts.length||import.meta.env.DEV&&new URLSearchParams(location.search).has('bake'))return
  const levels=parts.map(([mesh,data])=>{
    const near=mesh.geometry,far=new T.BufferGeometry()
    for(const [key,value] of Object.entries(near.attributes))far.setAttribute(key,value)
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    const index=new Uint16Array(bytes.buffer)
    far.setIndex(new T.BufferAttribute(index,1))
    far.name=near.name
    far.boundingBox=near.boundingBox
    far.boundingSphere=near.boundingSphere
    return {mesh,near,far}
  })
  let detailed=true
  const previous=scene.onBeforeRender
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    previous.call(this,renderer,root,camera,...rest)
    if(!camera.isPerspectiveCamera||camera.position.y<0)return
    const {x,z}=camera.position
    const reach=(detailed?16:14)*Math.max(1,.57735*camera.projectionMatrix.elements[5])
    const close=placements.some(([px,,pz])=>(px-x)**2+(pz-z)**2<reach*reach)
    if(close===detailed)return
    detailed=close
    for(const {mesh,near,far} of levels)mesh.geometry=close?near:far
  }
}

export async function addAccents(scene,world){
  const loader=new GLTFLoader()
  const [rooms,stone]=await Promise.all(['furnishings','scholar_rock'].map(name=>
    loader.loadAsync(import.meta.env.BASE_URL+'models/'+name+'.glb')
  ))
  // Positions are the centres of the Blender footprints at floor level.
  const roomDetails=[]
  const furniture=[
    [1.55,.12,19.55,0],[8.45,.12,19.55,0],
    [-57.35,.12,19.85,Math.PI],[-50.65,.12,19.85,Math.PI]
  ]
  const statues=stoneSites.map(([x,z,yaw])=>[x,0,z,yaw])
  const lab=new URLSearchParams(location.search).get('splat')==='1'
  const sample=[-96,0,61.4,Math.PI]
  let hybrid=false
  if(lab){
    try{
      scene.add(await scholarSplat(-96,61.4))
      world.box(-96,61.4,1.7,1.2)
      hybrid=true
    }catch{
      statues.push(sample)
    }
  }else statues.push(sample)
  function scatter(asset,placements,w,d){
    asset.scene.updateMatrixWorld(true)
    for(const [x,,z,angle] of placements)world.box(x,z,w,d,angle)
    asset.scene.traverse(o=>{
      if(!o.isMesh)return
      const places=hybrid&&asset===stone&&o.name.includes('座')?[...placements,sample]:placements
      const mesh=new T.InstancedMesh(o.geometry,o.material,places.length)
      mesh.name=o.name
      mesh.userData.furnishing=asset===rooms
      if(asset===rooms&&o.userData.distanceIndex)roomDetails.push([mesh,o.userData.distanceIndex])
      mesh.castShadow=mesh.receiveShadow=true
      const transform=new T.Matrix4()
      places.forEach(([x,y,z,angle],i)=>{
        transform.makeRotationY(angle).setPosition(x,y,z).multiply(o.matrixWorld)
        mesh.setMatrixAt(i,transform)
      })
      scene.add(mesh)
    })
  }
  finishFurniture(rooms.scene)
  finishScholarRock(stone.scene)
  scatter(rooms,furniture,3.14,1.25)
  furnitureDetail(scene,furniture,roomDetails)
  scatter(stone,statues,1.7,1.2)
}
