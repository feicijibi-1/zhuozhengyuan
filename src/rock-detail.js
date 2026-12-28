import * as T from 'three'
import { rng } from './textures.js'
import { waterY } from './plan.js'

let mineral

// R stores broad dissolution, G the surface grain, B the broken joints
// between mineral beds, A the finer pits. One repeatable field for all rocks.
function mineralMap(){
  if(mineral)return mineral
  const size=256,n=size*size,rand=rng(11941)
  const relief=new Float32Array(n),grit=new Float32Array(n),data=new Uint8ClampedArray(n*4)
  const ease=t=>t*t*(3-2*t)
  for(let s=4;s<=size;s*=2){
    const points=Float32Array.from({length:s*s},()=>rand()-.5)
    const strength=.76*(4/s)**.64
    for(let y=0;y<size;y++){
      const v=y*s/size,j=v|0,fy=ease(v-j)
      for(let x=0;x<size;x++){
        const u=x*s/size,i=u|0,fx=ease(u-i)
        const row=k=>points[i+s*k]*(1-fx)+points[(i+1)%s+s*k]*fx
        const g=row(j)*(1-fy)+row((j+1)%s)*fy
        relief[x+y*size]+=strength*g
        if(s>=16)grit[x+y*size]+=g*.35
      }
    }
  }
  // Distort a sparse network of joints and let some faces heal over.
  // The cell positions tile so that fractures run through the texture seam.
  const cells=6,centres=Array.from({length:cells*cells},()=>[rand(),rand()])
  for(let i=0;i<n;i++){
    const x=i%size,y=i>>8,a=relief[i],b=grit[i]
    const c=relief[((x+81)&255)+((y+127)&255)*size]
    const u=x*cells/size+.49*a+.059*b,v=y*cells/size+.44*c+.047*b
    let r1=9,r2=9
    for(let j=Math.floor(v)-1;j<=Math.floor(v)+1;j++){
      for(let k=Math.floor(u)-1;k<=Math.floor(u)+1;k++){
        const [dx,dy]=centres[(k+cells)%cells+cells*((j+cells)%cells)]
        const d=(k+dx-u)**2+(j+dy-v)**2
        if(d<r1){r2=r1;r1=d}
        else if(d<r2)r2=d
      }
    }
    const split=Math.max(0,1-7*(Math.sqrt(r2)-Math.sqrt(r1)))**2
    const pore=Math.max(0,-b-.225)*3.6+(rand()<.032?.71:0)
    data[4*i]=128+a*245
    data[4*i+1]=128+b*177+69*(rand()-.5)
    data[4*i+2]=255*split*Math.min(1,Math.max(0,.34+2.4*c+.33*b))
    data[4*i+3]=255*pore
  }
  mineral=new T.DataTexture(new Uint8Array(data.buffer),size,size,T.RGBAFormat)
  mineral.name='湖石 · 蚀痕与节理'
  mineral.wrapS=mineral.wrapT=T.RepeatWrapping
  mineral.minFilter=T.LinearMipmapLinearFilter
  mineral.magFilter=T.LinearFilter
  mineral.generateMipmaps=mineral.needsUpdate=true
  return mineral
}

const vary='varying vec3 vStoneP, vStoneN; varying float vStoneHeight, vDryStone;\n'
const prelude=`
uniform sampler2D mineralField, stoneScan;
uniform float poolLevel;
vec4 stoneProjection(sampler2D image, vec3 p, vec3 w){
  return texture2D(image,p.zy)*w.x+texture2D(image,p.xz)*w.y+texture2D(image,p.xy)*w.z;
}
`

// Evaluate the relief after the usual Three.js normal calculation. Deriving
// the slope in view space avoids UV stretching around holes and undercuts.
const weather=`
  {
    vec3 N=normalize(vStoneN);
    vec3 w=N*N;
    w=w*w;
    w/=max(.00001,dot(w,vec3(1.)));
    vec3 p=vStoneP;
    vec4 coarse=stoneProjection(mineralField,p*vec3(.69,.81,.67),w);
    vec4 grit=stoneProjection(mineralField,p*2.27+vec3(.241,.04,.617),w);
    float fleck=grit.g-.5;
    float scratch=coarse.b*(.67+grit.r*.72);
    float pores=grit.a+.52*coarse.a;
    float relief=0.;
    #ifdef CARVED_BASE
      float ledge=1.-smoothstep(.393,.418,vStoneHeight);
      float skirt=1.-smoothstep(.018,.113,vStoneHeight+.018*fleck);
      diffuseColor.rgb*=.96+.12*(coarse.r-.5)+.30*fleck-.22*pores-.095*scratch;
      float foot=texture2D(stoneScan,p.xz/vec2(1.7,1.2)+.5).r;
      diffuseColor.rgb*=1.-.22*skirt-.069*ledge-.70*foot*(1.-ledge);
      relief=.0011*fleck-.00049*pores+.00048*grit.r;
    #else
      #ifdef GARDEN_PEAK
        vec3 stoneGrain=vec3(.50+fleck*.065);
        float water=0.;
        float humid=1.-smoothstep(.42,.72,vStoneHeight);
        // Long washed channels narrow where two convex ridges meet.
        vec4 runnel=stoneProjection(mineralField,p*vec3(1.18,.41,1.34),w);
        float seam=abs(runnel.r-.47+.062*fleck);
        float weathering=(1.-smoothstep(.016,.052,seam))*smoothstep(.19,.64,coarse.r);
        float quartz=smoothstep(.48,.82,grit.r+.25*coarse.g)*(1.-weathering);
      #else
        vec3 stoneGrain=stoneProjection(stoneScan,p*.72,w).rgb;
        float distanceToPool=vStoneHeight-poolLevel+.146*(coarse.r-.5)+.041*fleck;
        // Dark narrow capillary margin, with weaker tide marks higher up.
        float algae=1.-smoothstep(.032,.131,distanceToPool+.024*(grit.r-.5));
        float water=(1.-smoothstep(.008,.124,distanceToPool))*.78+.22*algae;
        vec3 seepage=stoneProjection(mineralField,p*vec3(1.79,.263,1.21),w).rgb;
        float streak=smoothstep(.39,.69,seepage.r+.084*grit.g);
        float line=1.-smoothstep(.005,.024,abs(distanceToPool-.094+.016*seepage.g));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.65,.784,.529),algae*(.61+.39*streak));
        diffuseColor.rgb*=1.-.082*streak+.089*line;
        float soil=vDryStone*(1.-smoothstep(.023,.155,vStoneHeight+.061*(coarse.r-.47)));
        float humid=max(soil,1.-smoothstep(.087,.314,distanceToPool));
        diffuseColor.rgb*=1.-.35*soil;
        // Folded mineral veins stop at broken edges. Both the exposed and
        // submerged ends of a vein follow the same bed inside an instance.
        float shear=dot(p,vec3(.57,2.63,-.83))+.39*coarse.r+.12*grit.r;
        float seam=abs(fract(shear)-.47);
        float width=min(.11,.021+fwidth(shear)*.32);
        float weathering=(1.-smoothstep(.006,width,seam))*smoothstep(.29,.68,coarse.g+.33*coarse.r)
          *(1.-.56*smoothstep(.025,.72,vStoneHeight));
        float quartz=(1.-smoothstep(.005,width,abs(seam-.041)))*smoothstep(.41,.77,coarse.r);
      #endif
      float stain=coarse.r-.5;
      float grain=stoneGrain.g-.456;
      float gritTone=grit.r-.5;
      float pockets=pores*smoothstep(.26,.71,.5-stain+.4*grain);
      float joint=scratch*smoothstep(.12,.54,coarse.r+.38*fleck)+weathering*.49;
      float calcite=smoothstep(.49,.83,grit.r+.3*grain)*(.64+.36*coarse.g);
      float brush=.72*stain+.51*gritTone+.7*fleck+.24*max(N.y,0.)+.26*humid+.22*scratch+.084*weathering;
      float lichen=smoothstep(.24,.44,brush);
      float moss=smoothstep(.31,.58,brush+.25*coarse.g-.045);
      // Warm weathered limestone highlights vs crisp charcoal karst cavities.
      vec3 gray=vec3(1.03+grain*1.68+fleck*.40+.76*stain+.26*gritTone,
                     1.00+grain*1.64+fleck*.38+.72*stain+.24*gritTone,
                     0.94+grain*1.58+fleck*.34+.68*stain+.21*gritTone);
      gray+=vec3(.36,.34,.28)*(calcite+.78*quartz);
      gray*=1.-.78*joint-.38*pockets;
      // Darken undercuts and crevices to replace soft "clay" look with karst depth.
      float cavity=smoothstep(.05,.65,-N.y)*smoothstep(.15,.75,1.-coarse.r);
      gray*=1.-.32*cavity;
      gray=mix(gray,vec3(.86,.95,.70)*(.78+grit.r*.38),lichen*.58);
      gray=mix(gray,vec3(.31,.48,.145)*(.95+fleck*1.25+grain),moss*.90);
      diffuseColor.rgb*=max(gray,vec3(.13))*mix(vec3(1.),vec3(.44,.52,.43),water);
      roughnessFactor=mix(clamp(.84+.18*fleck+.06*moss,.62,.98),.28,water*.92);
      relief=.028*stain+.0088*gritTone+.0019*fleck+.0022*grain-.0072*joint
        -.0016*pockets+.00085*calcite+.0019*moss;
      #ifdef GARDEN_PEAK
        relief*=.86;
      #endif
    #endif
    vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
    vec3 u=cross(dy,normal),v=cross(normal,dx);
    float det=dot(u,dx);
    vec3 slope=(u*dFdx(relief)+v*dFdy(relief))*sign(det)/max(abs(det),1.e-9);
    normal=normalize(normal-slope*min(1.35,.82/max(.001,length(slope))));
  }
`

export function stoneFinish(material,scan,kind='bank'){
  const field=mineralMap()
  const define=kind==='pedestal'?'#define CARVED_BASE\n':kind==='peak'?'#define GARDEN_PEAK\n':''
  material.customProgramCacheKey=()=>'limestone-'+kind
  material.onBeforeCompile=shader=>{
    shader.uniforms.mineralField={value:field}
    shader.uniforms.stoneScan={value:scan||field}
    shader.uniforms.poolLevel={value:waterY}
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      mat3 basis=mat3(instanceMatrix);
      vec3 scaleSq=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      vStoneP=${kind==='pedestal'?'position':'basis*position+instanceMatrix[3].zxy*.804'};
      vStoneHeight=(instanceMatrix*vec4(position,1.)).y;
      vDryStone=step(.0,instanceMatrix[3].y);
      vStoneN=normalize(basis*(normal/scaleSq));
    `)
    shader.fragmentShader=define+vary+prelude+shader.fragmentShader.replace(
      '#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+weather)
  }
  return material
}

// A small contact mask follows the intersection of the real base and the
// sculpted foot. All sites reuse the same mask in the plinth's local frame.
function contactMap(geometry,y){
  const width=170,height=120,pixels=new Uint8Array(width*height)
  const {position:p}=geometry.attributes,index=geometry.index
  const point=i=>new T.Vector3().fromBufferAttribute(p,index?index.getX(i):i)
  function stamp(x,z){
    const u=x*100+width/2-.5,v=z*100+height/2-.5
    for(let j=Math.max(0,Math.ceil(v-14));j<height&&j<=v+14;j++){
      for(let i=Math.max(0,Math.ceil(u-14));i<width&&i<=u+14;i++){
        const d=Math.hypot(i-u,j-v)
        const shade=179*Math.exp(-d*.78)+76*Math.exp(-.024*d*d)
        pixels[j*width+i]=Math.max(pixels[j*width+i],shade)
      }
    }
  }
  for(let i=0;i<(index?.count??p.count);i+=3){
    const a=point(i)
    if(Math.abs(a.y-y)>.18)continue
    const tri=[a,point(i+1),point(i+2)]
    let start
    for(let j=0;j<3;j++){
      const v=tri[j],w=tri[(j+1)%3]
      if((v.y<y)===(w.y<y))continue
      const end=v.clone().lerp(w,(y-v.y)/(w.y-v.y))
      if(start){
        const steps=Math.max(1,Math.ceil(start.distanceTo(end)*100))
        for(let k=0;k<steps;k++){
          stamp(start.x+(end.x-start.x)*k/steps,start.z+(end.z-start.z)*k/steps)
        }
      }else start=end
    }
  }
  const map=new T.DataTexture(pixels,width,height,T.RedFormat)
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

export function finishScholarRock(root){
  let body,base
  root.traverse(mesh=>{
    if(!mesh.isMesh)return
    if(mesh.name.includes('座'))base=mesh
    else body=mesh
  })
  base.geometry.computeBoundingBox()
  const mask=contactMap(body.geometry,base.geometry.boundingBox.max.y)
  stoneFinish(base.material,mask,'pedestal')
  stoneFinish(body.material,null,'peak')
}
