import * as T from 'three'
import {rng} from './textures.js'

// Millimetre features attached to a split banana leaf. No alpha billboards.
// R is mottling, G necrotic freckles with a yellow rim, B water depth,
// A cuticular grain. Mips suppress isolated glints in distant views.
export function bananaSurface(){
  const w=1024,h=256,r=rng(78427),data=new Uint8ClampedArray(w*h*4)
  function field(width,height){
    const value=Float32Array.from({length:width*height},()=>r())
    return (x,y)=>{
      const u=x*width/w,v=y*height/h,i=Math.floor(u),j=Math.floor(v)
      const a=(u-i)**2*(3-2*(u-i)),b=(v-j)**2*(3-2*(v-j))
      const i1=(i+1)%width,j1=(j+1)%height
      return (1-b)*((1-a)*value[i+j*width]+a*value[i1+j*width])+
        b*((1-a)*value[i+j1*width]+a*value[i1+j1*width])
    }
  }
  const wide=field(24,5),narrow=field(87,13),fine=field(319,76),wax=field(712,35)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const n=(i+j*w)*4
    data[n]=255*(.44*wide(i,j)+.31*narrow(i,j)+.19*fine(i,j)+.06*r())
    data[n+3]=255*(.63*wax(i,j)+.37*r())
  }
  function lens(x,y,rx,ry,channel,amount){
    for(let j=Math.ceil(y-ry);j<=y+ry;j++)for(let i=Math.ceil(x-rx);i<=x+rx;i++){
      const q=1-((i-x)/rx)**2-((j-y)/ry)**2
      if(q<=0)continue
      const n=(((i+w)%w)+((j+h)%h)*w)*4+channel
      data[n]=Math.max(data[n],amount*(channel===2?Math.sqrt(q):Math.min(1,q*1.51)))
    }
  }
  for(let i=0;i<192;i++){
    const x=r()*w,y=r()*h,k=.6+4.8*r()**3
    lens(x,y,k,k*(.68+1.93*r()),1,163+92*r())
    for(let j=0;j<5;j++)lens(x+(r()-.5)*17,y+(r()-.5)*29,.5+r(),.47+r()*1.2,1,240)
  }
  for(let j=0;j<1240;j++){
    const size=.43+2.14*r()**2.6
    lens(w*r(),h*r(),size,size*(.82+r()*.68),2,Math.min(255,39+82*size))
  }
  const tex=new T.DataTexture(new Uint8Array(data.buffer),w,h)
  tex.name='芭蕉 · 叶蜡与水珠'
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.anisotropy=4
  tex.needsUpdate=true
  return tex
}

export const leafPigment=`
  #include <color_fragment>
  float leafMask=step(0.,vLeaf.x);
  float oldBlade=vSeason.x;
  float seed=vSeason.y;
  float crossBlade=vLeaf.y;
  float alongBlade=vLeaf.x;
  float sector=alongBlade+.023*crossBlade*(1.-.49*alongBlade)+.0017*crossBlade*crossBlade;
  // A shallow crown beside each of the lateral veins, then a second
  // finer network. The two halves are wound in the same direction.
  float rib=sector*(149.+seed*41.)+.21*sin(sector*106.+seed);
  float frequency=fwidth(rib);
  float detail=1.-smoothstep(.20,.82,frequency);
  float major=sin(rib*6.2831853);
  float minor=sin(rib*25.132741)*(.5+.5*sin(rib*3.1415926));
  float ridge=pow(max(major,0.),6.);
  float sub=(1.-smoothstep(.045,.20,frequency))*minor;
  vec2 leafUV=vec2(sector*.96,crossBlade*.77)+vec2(seed,seed*3.15);
  vec2 peelUV=vec2(vLeaf.y*.44,alongBlade*.082)+vec2(seed,.41);
  vec4 skin=texture2D(leafSurface,mix(peelUV,leafUV,leafMask));
  float pore=skin.a-.5;
  float pale=skin.r-.5;
  float damage=smoothstep(.44,.92,oldBlade)+.18;
  float edge=smoothstep(.82,.995,crossBlade+.28*pale+.08*pore);
  float rim=smoothstep(.46,.94,oldBlade)*edge*leafMask;
  float freckle=skin.g*damage*leafMask*(.46+.54*detail);
  vec3 tint=diffuseColor.rgb;
  tint*=1.+pale*vec3(.65,.42,.46)+.095*pore;
  tint*=1.+leafMask*(detail*(.022*major+.042*ridge)+.016*sub+.012*sin(rib*.87));
  // Shift overly bright yellow-green banana blades toward deeper Jiangnan jade green.
  float leafLum=dot(tint,vec3(.2126,.7152,.0722));
  tint=mix(tint,mix(tint,vec3(leafLum),.22)*vec3(.66,.86,.74),leafMask);
  tint=mix(tint,tint*vec3(1.48,1.08,.76),min(.56,rim+freckle*.65));
  tint=mix(tint,vec3(.13,.075,.028)*(1.+pale*.8),smoothstep(.34,.85,freckle)*.86+.14*rim);
  float bevel=1.-smoothstep(.0,.065,crossBlade);
  tint*=1.-.13*bevel*leafMask;
  if(!gl_FrontFacing)tint*=mix(vec3(1.),vec3(1.06,1.08,1.16),leafMask);
  diffuseColor.rgb=tint;
  float beads=skin.b*leafRainAmount*leafMask*detail;
  float leafHeight=leafMask*(detail*(.00008*major+.00005*ridge)+.00002*sub+.00072*bevel);
  leafHeight+=.00125*beads+.00005*pore+.00009*pale-.00016*freckle;
`

export const leafNormals=`
  #include <normal_fragment_maps>
  vec3 dxLeaf=dFdx(-vViewPosition),dyLeaf=dFdy(-vViewPosition);
  vec3 txLeaf=cross(dyLeaf,normal),tyLeaf=cross(normal,dxLeaf);
  float leafJac=dot(dxLeaf,txLeaf);
  vec3 leafBump=sign(leafJac)*(txLeaf*dFdx(leafHeight)+tyLeaf*dFdy(leafHeight))/max(1e-9,abs(leafJac));
  float limitLeaf=mix(12.,2.75,beads);
  normal=normalize(normal-leafBump*inversesqrt(1.+limitLeaf*dot(leafBump,leafBump)));
`
