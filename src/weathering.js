// Sash dimensions are encoded in metres in garden_joinery.glb. The tiled
// roofs and turned posts instead have named strips of one shared atlas.
// Keep the material tests independent of the brightness of a painted texel.
const fields={
  sash:`
    float lime=step(.73,vColor.g);
    float stone=step(.22,vColor.g)*(1.-step(.39,vColor.r));
    float brass=step(.47,vColor.r)*(1.-lime);
    float wood=1.-lime-stone-brass;
    float tile=0.;
    vec2 timberST=vec2(1.-vMapUv.y,vMapUv.x);
    float arris=min(abs(timberST.x),abs(timberST.y));
    vec2 board=timberST*vec2(.33,.51)+.17*bay.w;
    float scuff=1.-smoothstep(.0007,.0045,arris);
    scuff*=1.-smoothstep(.003,.011,fwidth(arris));
    // Three planks close the broad apron below Xiangzhou's upper sash.
    // Keep the dark rebate and its worn edge confined to that timber.
    float apron=step(2.94,height)*step(vCarpentry.y,.831)*step(.069,vCarpentry.y)
      *(1.-step(.009,abs(vColor.r-.187)));
    float joint=min(abs(vCarpentry.y-.323),abs(vCarpentry.y-.577));
    float bevel=max(.002,fwidth(vCarpentry.y));
    float shadow=apron*(1.-smoothstep(.001,.006+bevel,joint))*.006/(.004+bevel);
    paint*=1.-.51*shadow;
    scuff+=apron*.48*(1.-smoothstep(.002,.007,abs(joint-.009)));
  `,
  atlas:`
    float section=1.-vMapUv.y;
    float plaster=step(.744,section)-step(.824,section);
    float paintOnLime=plaster*step(1.65*paint.g,paint.r);
    float wood=step(.41,section)-step(.647,section)+paintOnLime;
    float lime=plaster*(1.-paintOnLime)*step(.42,paint.g);
    float tile=1.-step(.41,section)+step(.647,section)-step(.744,section)+step(.824,section);
    float stone=max(0.,1.-wood-lime-tile);
    float brass=0.;
    // A swept member uses the distance along its path as the U coordinate.
    vec2 board=vec2(vMapUv.x*.82,section*3.96)+vec2(.38,.17)*bay.w;
    float scuff=0.;
    #ifdef TURNED_POST
      // Vertical grain wraps around the shaft. Plank seams in the source
      // scan should never run across a column.
      board=vec2(pos.y*.26,vMapUv.x*.49)+vec2(.51,.34)*bay.w;
      scuff=.39*(1.-smoothstep(.005,.018,abs(vCarpentry.y-.216)));
      if(vCarpentry.y<2.93){
        // Unroll the curved surface. A planar projection introduces bands
        // where the tangent points down the projection axis.
        faceUV=vec2(vMapUv.x,pos.y)+vec2(1.37,.47)*bay.w;
        side=faceUV;
      }
    #else
      // The six posts have their own atlas strip. A radial switch on the
      // whole pavilion also crossed the middle of the curved seat rails.
      bool summerhouse=distance(pos.xz-bay.xz,vec2(-10.,-2.))<.1;
      if(summerhouse?(section>.51 && section<.554):(height<2.76 && length(bay.xz)>2.24)){
        board=vec2(pos.y*.26,vMapUv.x*.47);
      }
    #endif
  `,
  beam:`
    float brass=step(.40,paint.r)*step(.18,paint.g);
    float wood=(1.-brass)*smoothstep(.002,.009,paint.r-paint.g);
    float lime=0.,tile=0.,stone=1.-wood-brass;
    // The median distance to the enclosing planes is zero along a box
    // edge, including when a curved bracket is made of short segments.
    vec3 inset=(.5-abs(vCarpentry))*vSpan;
    float arris=max(min(inset.x,inset.y),min(max(inset.x,inset.y),inset.z));
    float scuff=1.-smoothstep(.001,.009,arris);
    scuff*=step(-.0001,min(inset.x,min(inset.y,inset.z)))*(1.-smoothstep(.005,.018,fwidth(arris)));
    vec3 local=vCarpentry*vSpan;
    vec2 axis=vSpan.y>=max(vSpan.x,vSpan.z)?vec2(local.y,local.x+local.z):
      (vSpan.x>vSpan.z?vec2(local.x,local.y+local.z):vec2(local.z,local.y+local.x));
    vec2 board=axis*vec2(.32,.57)+vec2(.41,.69)*bay.w;
  `
}

const shared=`
  varying vec4 bay;
  varying vec3 vCarpentry;
  varying vec2 vEave;
`

function vertex(kind){
  return `
    vCarpentry=position;
    vec3 frameOrigin=modelMatrix[3].xyz;
    vec3 offsets=frameOrigin;
    vec3 localBay=position;
    #ifdef USE_INSTANCING
      localBay=(instanceMatrix*vec4(position,1.)).xyz;
      offsets+=instanceMatrix[3].xyz;
      ${kind==='beam'? `vSpan=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));`:''}
    #endif
    bay=vec4(localBay,fract(dot(offsets,vec3(.747,.911,.429))));
    // Perimeter in the column grid. Horizontal surfaces on the inside of
    // the hall should remain sheltered even when a gust strikes a railing.
    #ifdef ESTATE_GRID
    vEave=mat2(modelMatrix[0].xz,modelMatrix[2].xz)*localBay.xz;
    #else
    bool upper=localBay.y>3.9;
    vec2 line=frameOrigin.x>0.?vec2(6.99,4.25):
      frameOrigin.x< -39.?vec2(6.955,4.82):
      frameOrigin.x< -23.?vec2(2.12,4.55):
      frameOrigin.z< -15.?vec2(5.86,3.885)-(upper ? .555 : 0.):
      frameOrigin.z>0.?vec2(6.,1.346):vec2(2.05,2.37);
    vEave=abs(localBay.xz)-line;
    #endif
  `
}

// A secondary layer supplements the uniform sky wetness. Rain travels
// towards +X,+Z. A drip line on a windward sill catches more than its back,
// the underside of a projecting eave catches almost none.
function surface(kind){
  return `
  {
    vec3 paint=diffuseColor.rgb;
    vec3 pos=vLampWorld;
    vec3 outward=inverseTransformDirection(normal,viewMatrix);
    float up=max(0.,outward.y);
    float wall=1.-abs(outward.y);
    float height=bay.y;
    vec2 side=vec2(pos.x+pos.z,pos.y);
    vec2 faceUV=abs(outward.y)>.68?pos.xz:side;
    ${fields[kind]}
    #ifdef ESTATE_GRID
    // Resolve the facade at the fragment, so interior boards spanning
    // two perimeter posts are dry in the middle. Pavilions can be rotated
    // in the world, but the rain itself keeps one compass direction.
    float outside=smoothstep(-.23,.86,dot(outward.xz,vEave));
    float storey=step(gridHeight,height);
    float drip=-100.;
    for(int edge=0;edge<8;edge++){
      vec4 sidePlane=columnGrid[edge];
      drip=max(drip,dot(sidePlane.xy,bay.xz)-mix(sidePlane.z,sidePlane.w,storey));
    }
    #else
    float outside=smoothstep(-.23,.86,dot(outward.xz,bay.xz));
    float drip=max(vEave.x,vEave.y);
    #endif
    float wind=max(0.,dot(outward.xz,vec2(-.965,-.263)));
    float splash=1.-smoothstep(.03,.59,height);
    float eave=smoothstep(-.44,.13,drip);
    float sky=up*up*eave;
    float openFace=outside*wall*(.25+.75*wind);
    float reach=clamp(sky+openFace*(.54+.42*splash)*eave,0.,1.);

    // One sample for the broad, irregular islands of old wash, another
    // for long drips, then the fine grain aligned with the actual member.
    vec2 washUV=faceUV*.43+vec2(.056*pos.z,.09*pos.x);
    float wash=texture2D(wornLime,washUV).g;
    float drips=texture2D(wornLime,vec2(side.x*1.45,side.y*.28)+vec2(.39,.17)).g;
    // Centred at the measured green-channel medians of the two local
    // 1K scans in their raw (NoColorSpace) encoding.
    float pores=texture2D(mineral,faceUV*1.35).g-.412;
    float grain=clamp(texture2D(woodDetail,board).g-.298,-.245,.22);
    float old=clamp(.66-wash,-.12,.46);
    float trace=1.-smoothstep(.22,.61,drips);
    float wet=archRain*reach*clamp(.49+.57*trace+.14*splash,0.,1.);
    float grime=splash*(.34+.44*trace+.25*old);
    float bleached=wall*outside*(.28+.72*max(0.,dot(outward.xz,vec2(-.8,.6))));
    float hand=1.-smoothstep(.06,.52,abs(height-1.01));
    float rub=scuff*(.65+.67*hand)*clamp(.94+grain*3.-old,.18,1.35);

    // Worn lacquer becomes lighter and less saturated where the hands go.
    // The wooden core has deeper honey highlights than the red finish.
    vec3 oak=paint*(.838+(bay.w-.5)*.22+2.13*grain-.33*grime);
    oak+=vec3(.074,.042,.018)*rub;
    oak*=vec3(.976,1.088,1.061);
    oak=mix(oak,vec3(.172,.097,.056),.16*bleached*(.51+trace));
    oak*=1.-.26*openFace*trace-.24*old;
    vec3 chalk=paint*(.915-old*vec3(.78,.68,.95)-.135*trace*openFace-.42*grime+pores*.46);
    vec3 slate=paint*(.67+pores*1.55-old*vec3(.86,.62,1.03));
    slate+=vec3(.091,.108,.078)*tile*max(0.,old-.1)*up;
    vec3 coat=mix(slate,chalk,lime);
    coat=mix(coat,oak,wood);
    coat=mix(coat,paint*(1.03-.18*old+pores*.27),brass);

    // Rising damp is darker below the capillary front, pale where dissolved
    // minerals evaporate. Only sheltered grooves near the floor retain moss.
    float tide=.054+.084*old+.041*trace+.13*pores;
    float below=stone*(1.-smoothstep(tide-.024,tide+.018,height));
    float salt=stone*(1.-smoothstep(.003,.024,abs(height-tide)))*smoothstep(.11,.41,old+trace*.28);
    float growth=below*smoothstep(.19,.49,old+trace*.29)*(1.-.82*max(0.,-outward.y));
    coat*=1.-.33*below;
    coat=mix(coat,vec3(.044,.061,.025)*(1.+pores),.65*growth);
    coat+=vec3(.132,.127,.106)*salt;
    coat*=1.-.32*(1.-smoothstep(.0,.037,height));
    diffuseColor.rgb=max(coat,vec3(.001))*(1.-wet*.255);

    float relief=mix(.004*pores-.0027*old,.0021*grain-.00082*rub,wood);
    relief+=.0014*growth+.00061*salt+.0006*wet;
    vec3 dirX=dFdx(-vViewPosition),dirY=dFdy(-vViewPosition);
    vec3 perpX=cross(dirY,normal),perpY=cross(normal,dirX);
    float area=dot(dirX,perpX);
    vec3 dg=perpX*dFdx(relief)+perpY*dFdy(relief);
    normal=normalize(normal-sign(area)*dg/max(.000001,abs(area)));
    float matte=mix(roughnessFactor+.27*old+.31*pores,.52+.37*grain+.19*old-.22*rub,wood);
    roughnessFactor=clamp(matte-.35*wet-.13*below-.16*brass,.24,.97);
  }
  `
}

export function weathering(material,scans,rain,instanced,eaves){
  const prior=material.onBeforeCompile
  const kind=!material.map?'beam':material.map.repeat.x===16?'atlas':'sash'
  const post=kind==='atlas'&&instanced
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-weather-'+kind+(post?'-post':'')+(eaves?'-grid':'')
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    shader.uniforms.woodDetail={value:scans[0]}
    shader.uniforms.wornLime={value:scans[1]}
    shader.uniforms.mineral={value:scans[2]}
    shader.uniforms.archRain=rain
    if(eaves){
      shader.uniforms.columnGrid={value:eaves.grid}
      shader.uniforms.gridHeight={value:eaves.height}
    }
    const varyings=(eaves?'#define ESTATE_GRID\n':'')+shared+(kind==='beam'?'varying vec3 vSpan;\n':'')
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n'+vertex(kind))
    shader.fragmentShader=(post?'#define TURNED_POST\n':'')+varyings+`
      uniform sampler2D woodDetail,wornLime,mineral;
      uniform float archRain;
      #ifdef ESTATE_GRID
      uniform vec4 columnGrid[8];
      uniform float gridHeight;
      #endif
    `+shader.fragmentShader.replace('#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\n'+surface(kind))
  }
}
