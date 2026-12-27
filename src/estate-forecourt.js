import * as T from 'three'
import { surface } from './surfaces.js'

// The street, front court and the two exits share these paving limits.
// The test is also used when placing grass, so a new joint never acquires
// a row of meadow plants simply because it crosses an earlier garden path.
const eastApron=[179.62,38.82,184,47.18]
const rectangles=[
  [-126,108,194.12,122.12], [184,-60,194.12,108],
  [73.96,94.65,98.04,108], [77.88,92.22,94.12,94.65],
  [15.82,103.62,24.18,108], eastApron
]

// The two short returns meet the actual diagonal runs west and east of
// (86,88). End each strip on the granite edge of the three-metre path.
const returns=[[79.682,-3/10],[92.318,1/19]]
const pathEdge=(x,m)=>88+(x-86)*m+1.451*Math.sqrt(1+m*m)
const half=1.104
// The east lawn rises on the north side of the exit. A narrower leading
// apron clears its shoulder and opens out before the door leaves.
const breakX=181.64,eastHalf=3.076
export function onFrontStone(x,z,pad=0){
  if(x<73.96-pad&&z<103.62-pad||x<179.62-pad&&z<89.53-pad)return false
  if(z<=92.22+pad&&z>=89.53-pad){
    for(const [centre,m] of returns)
      if(Math.abs(x-centre)<=half+pad&&z>=pathEdge(x,m)-pad*1.05)return true
  }
  for(const area of rectangles){
    if(area===eastApron&&x<breakX-pad&&Math.abs(z-43)>eastHalf+pad)continue
    const [x0,z0,x1,z1]=area
    if(x>=x0-pad&&x<=x1+pad&&z>=z0-pad&&z<=z1+pad)return true
  }
  return false
}

// The colour and tangent relief of the existing granite map still go
// through lantern, rain, light-probe and wet-pavement reflection passes.
function coursedStone(material,contact){
  const prior=material.onBeforeCompile,key=material.customProgramCacheKey()
  const varyings='varying vec4 vStreetBlock;\nvarying vec2 vStreetShade;\n'
  material.customProgramCacheKey=()=>key+'-street-coursing'
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    shader.uniforms.streetContact={value:contact}
    shader.vertexShader=varyings+'attribute vec4 streetBlock;\nattribute vec2 streetShade;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vStreetBlock=streetBlock; vStreetShade=streetShade;')
    shader.fragmentShader=varyings+'uniform sampler2D streetContact;\n'+shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',[
        '#include <normal_fragment_maps>',
        '#ifdef USE_MAP',
        blockFinish,
        '#endif'
      ].join('\n'))
  }
}

const blockFinish=[
  '{',
  '  vec2 course=vStreetBlock.xy;',
  '  vec2 metric=abs(vStreetBlock.zw);',
  '  vec2 px=max(vec2(.00045),fwidth(course)*metric);',
  '  float row=floor(course.y);',
  '  if(vStreetBlock.z>0.)course.x+=.5*mod(row,2.)+.037*sin(13.73*row);',
  '  vec3 source=fract(floor(course.xyx)*vec3(.1371,.1721,.1378));',
  '  source+=dot(source,source.yzx+21.39);',
  '  vec2 stone=fract((source.xx+source.yz)*source.zy)-.5;',
  '  vec2 d=(.5-abs(fract(course)-.5))*metric;',
  '  float coarseness=sampledDiffuseColor.g-.39;',
  '  vec2 wear=vec2(.00345+.0031*clamp(coarseness,-.39,.38));',
  '  vec2 r=clamp((wear-d)/px+.5,0.,1.)-clamp((-wear-d)/px+.5,0.,1.);',
  '  float groove=max(r.x,r.y);',
  '  float a=min(d.x,d.y);',
  '  float edge=(1.-smoothstep(.003,.012,a))*(1.-smoothstep(.006,.036,min(px.x,px.y)));',
  '  float shade=texture2D(streetContact,vStreetShade).r;',
  '  vec3 mineral=vec3(1.+stone.x*.076,1.+stone.y*.018,1.-stone.x*.082);',
  '  float grain=clamp(1.+.28*stone.y-.56*coarseness,.62,1.36);',
  '  float wash=texture2D(map,vMapUv*.237+vec2(.357,-.891)).r-.37;',
  '  float broadWear=texture2D(map,vMapUv*.071+vec2(-.21,.53)).r-.39;',
  '  vec3 dampMoss=mix(vec3(1.),vec3(.88,.94,.86),smoothstep(.06,.45,shade)*.55);',
  '  diffuseColor.rgb*=mineral*dampMoss*grain*(1.+.27*wash+.16*broadWear)*(1.+edge*.12-.84*groove)*(1.-.80*shade);',
  '  roughnessFactor=clamp(roughnessFactor+.12*groove+.06*wash+.05*broadWear-.085*shade,.52,.975);',
  '  float z=.00101*edge+.00191*groove;',
  '  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);',
  '  vec3 a1=cross(dy,normal),a2=cross(normal,dx);',
  '  float det=dot(a1,dx);',
  '  normal=normalize(normal+sign(det)*(a1*dFdx(z)+a2*dFdy(z))/max(.0000001,abs(det)));',
  '}'
].join('\n')

// Only a narrow band around a pedestal or wall needs close-contact
// shading. Six local charts keep a physical 3–8 cm sample spacing without
// requiring an occlusion texture spanning the rest of the garden.
const W=2048,H=1024
const charts=[
  [-126,108,34,122.12,7,7,12.46],
  [34,108,194.12,122.12,7,192,12.46],
  [184,-60,194.12,108,7,377,12.01,true],
  [...rectangles[2],7,529,31],
  [...rectangles[3],801,631,31],
  [...rectangles[4],801,799,31],
  [...rectangles[5],1110,799,31,true]
]

function stamp(shades,cx,cz,w,d){
  const west=cx-w/2,east=cx+w/2,north=cz-d/2,south=cz+d/2
  for(const [x0,z0,x1,z1,u,v,k,flip] of charts){
    if(x0>east+.47||x1<west-.47||z0>south+.47||z1<north-.47)continue
    const lo=Math.floor((Math.max(x0-.11,west-.48)-x0)*k)
    const hi=Math.ceil((Math.min(x1+.11,east+.48)-x0)*k)
    const left=Math.floor((Math.max(z0-.11,north-.48)-z0)*k)
    const right=Math.ceil((Math.min(z1+.11,south+.48)-z0)*k)
    for(let i=lo;i<=hi;i++)for(let j=left;j<=right;j++){
      const x=x0+(i+.5)/k,z=z0+(j+.5)/k
      const dx=Math.max(0,Math.abs(x-cx)-w*.5)
      const dz=Math.max(0,Math.abs(z-cz)-d*.5)
      const q=dx*dx+dz*dz
      if(q>.23)continue
      const f=.662/(1+q*329)+.338/(1+q*32)
      const at=(v+(flip?i:j))*W+u+(flip?j:i)
      shades[at]=Math.max(shades[at],Math.round(235*f))
    }
  }
}

function pave(scene,mat,id){
  const [x0,z0,x1,z1,u,v,k,flip]=charts[id]
  const points=[],uv=[],rgb=[],cells=[],shade=[],index=[]
  const paint=new T.Color()
  const A=flip?z0:x0,B=flip?x0:z0,C=flip?z1:x1,D=flip?x1:z1
  const base=.0215
  // Cell width is signed. Positive values select staggered running bond,
  // negative widths retain the straight joints in the apron and threshold.
  function strip(a,b,c,d,pitch,length,tone,heading=0,cut=null){
    if(c-a<.001||d-b<.001)return
    const first=points.length/3
    paint.set(tone)
    const course=(d-b)/Math.max(1,Math.round((d-b)/length))
    const left=cut===null?b:pathEdge(a,cut),right=cut===null?b:pathEdge(c,cut)
    for(const [s,t] of [[a,left],[c,right],[c,d],[a,d]]){
      const x=flip?t:s,z=flip?s:t
      points.push(x,base,z)
      uv.push(s+.067*id,t+.241*id)
      cells.push((s-heading)/Math.abs(pitch),(t-b)/course,pitch,course)
      shade.push((u+k*(s-A))/W,(v+k*(t-B))/H)
      rgb.push(paint.r,paint.g,paint.b)
    }
    if(flip)index.push(first,first+1,first+2,first,first+2,first+3)
    else index.push(first,first+2,first+1,first,first+3,first+2)
  }
  if(id<3){
    const curb=id===2?B+1.784:B+2.331,far=D-1.483
    strip(A,B,C,curb,.711,.382,0xb7b4a9)
    strip(A,curb,C,curb+.173,-1.24,.172,0x84847d)
    strip(A,curb+.173,C,curb+.49,-1.24,.316,0xa9a698)
    strip(A,curb+.49,C,far,.573,.292,0xc2beb4)
    strip(A,far,C,far+.171,-1.211,.171,0x8e8a7e)
    strip(A,far+.171,C,D,-.509,.509,0xafa99d)
  }else{
    const entry=id===3,court=entry||id===4
    const frame=entry?.386:.237
    function framed(a,b,c,d){
      strip(a,b,c,b+frame,-1.053,frame,0xa29e95,a)
      strip(a,b+frame,a+frame,d-frame,-frame,1.036,0xa09d95,a)
      strip(c-frame,b+frame,c,d-frame,-frame,1.036,0xa09d95,c)
      strip(a+frame,b+frame,c-frame,d-frame,court?-.577:.703,court?.576:.376,0xc8c6bd,a+frame)
      strip(a,d-frame,c,d,-1.053,frame,0xa29e95,a)
    }
    if(id===6){
      framed(43-eastHalf,B,43+eastHalf,breakX)
      framed(A,breakX,C,D)
    }else framed(A,B,C,D)
    if(id===4)for(const [mid,m] of returns){
      const a=mid-half,b=mid+half,edge=pathEdge(mid,m),w=.174
      strip(a,edge,a+w,B,-w,.741,0xa09d95,a,m)
      strip(a+w,edge,b-w,B,-(half-w)*2/3,.46,0xbcbcb1,a+w,m)
      strip(b-w,edge,b,B,-w,.741,0xa09d95,b-w,m)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(index)
  for(const [name,data,size] of [
    ['position',points,3],['uv',uv,2],['color',rgb,3],['streetBlock',cells,4],['streetShade',shade,2]
  ])geo.setAttribute(name,new T.Float32BufferAttribute(data,size))
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,mat)
  mesh.receiveShadow=true
  mesh.name=['东北街西段','东北街东段','东巷','入口前庭','月门散水','南出口石坪','东出口石坪'][id]+' · 铺石'
  scene.add(mesh)
}

export function streetBed(scene,world){
  const shades=new Uint8Array(W*H)
  const contact=new T.DataTexture(shades,W,H,T.RedFormat)
  contact.name='前庭 · 近地遮蔽'
  contact.magFilter=contact.minFilter=T.LinearFilter
  const material=surface('granite')
  material.normalScale.setScalar(.496)
  material.roughness=.886
  coursedStone(material,contact)
  for(let i=0;i<charts.length;i++)pave(scene,material,i)
  for(const [a,b] of [[-126,17.5],[22.5,83],[89,184]])stamp(shades,(a+b)*.5,108,b-a,.456)
  for(const [a,b] of [[-60,40.5],[45.5,108]])stamp(shades,184,(a+b)*.5,.456,b-a)
  contact.needsUpdate=true
  // Sample local contact at the same time as the real footprints are
  // registered. Tree trunks are inside planters already marked as boxes.
  return {
    box(x,z,w,d,angle=0){
      world.box(x,z,w,d,angle)
      if(d<.37&&w>1&&w<1.21)w=.349
      if(Math.abs(Math.sin(angle))>.5)stamp(shades,x,z,d,w)
      else stamp(shades,x,z,w,d)
    }
  }
}
