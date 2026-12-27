import * as T from 'three'
import { rng } from './textures.js'

const boards=new Map()
const {abs,max,min,sin,cos}=Math

// The two entrances to the western hall bear incised brick plaques. These
// are original, rounded seal-style drawings of the four readable characters,
// not tracings of the historic calligrapher's hand.
const brickLetters={
  迎:`M14 15 Q29 18 38 34 M11 49 Q27 47 37 60 L27 78 Q22 89 33 94 L36 119
    M9 141 Q32 110 59 130 C86 150 120 139 148 138
    M82 13 Q59 16 58 34 V95 Q61 107 84 91 M95 120 V22 H132 Q142 23 142 34 V86 Q140 101 116 98`,
  旭:`M10 50 H62 V122 Q62 142 84 142 H133 Q146 141 148 126
    M34 13 V61 Q34 118 10 138
    M85 107 V29 Q85 16 99 16 H127 Q141 16 141 29 V107 Z M87 62 H140`,
  延:`M11 22 H43 Q41 42 21 60 H46 Q46 101 10 142
    M13 90 Q51 144 95 139 H149
    M136 11 Q105 23 67 23 M103 22 V110 M104 60 H142 M70 54 V110 H143`,
  爽:`M10 32 H150 M80 9 V71 Q80 123 20 145 M80 73 Q80 121 140 145
    M19 48 Q42 58 58 76 M56 48 Q43 65 19 76
    M103 48 Q120 64 142 76 M141 48 Q118 58 102 76
    M12 86 Q29 93 44 111 M48 86 Q33 101 13 110
    M112 86 Q127 102 148 110 M147 86 Q130 93 116 111`
}

// A small common field for the fine horizontal grain of lacquer, the
// different scales of gold leaf wear and the granular clay below a cut.
function fibre(){
  const cache=new Float32Array(256*256*4),random=rng(65745)
  // Cloth wiping and loss of pigment run along the fibres. A shorter
  // second scale breaks up the streaks without changing the letter mask.
  const dots=Float32Array.from({length:256*256},()=>2*random()-1)
  function stain(x,y){
    const a=Math.floor(x),b=Math.floor(y)
    const i=a&255,j=(a+1)&255,k=(b&255)*256,l=((b+1)&255)*256
    const s=x-a,t=y-b
    return (dots[k+i]*(1-s)+dots[k+j]*s)*(1-t)+(dots[l+i]*(1-s)+dots[l+j]*s)*t
  }
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const i=(y*256+x)*4,u=x*Math.PI/128,v=y*Math.PI/128
    const grain=v+.052*sin(u+2*v)+.017*cos(4*u-3*v)
    const veil=.44*sin(3*u+2*v)+.28*cos(7*u-4*v)+.17*sin(11*v+13*u)
    const pore=random()-.5
    cache[i]=.52*sin(grain*33)+.31*cos(grain*94)+.32*veil+pore*.58
    cache[i+1]=veil
    cache[i+2]=pore+random()-.5
    cache[i+3]=stain(x/6,y/22)+.65*stain(x/2,y/8)+.48*stain(x/10,y/8)
  }
  return cache
}
let grain

function script(c,text,kind,w,h){
  const vertical=kind==='couplet',clay=kind==='brick',jade=kind==='jade'
  const letters=[...text]
  if(!vertical)letters.reverse()
  // The ends of the long south tablet sit just behind the bracket blocks.
  const n=letters.length,bearing=n===7?105:jade?7:clay?10:19
  const step=vertical?h/n:(w-2*bearing)/n
  c.lineJoin=c.lineCap='round'
  c.textBaseline='alphabetic'
  c.textAlign='left'
  c.fillStyle=c.strokeStyle='#f00'
  c.font='164px KaiTi,STKaiti,"Kaiti SC",FangSong,"Noto Serif CJK SC",serif'
  for(const [i,ch] of letters.entries()){
    c.save()
    c.translate(vertical?w/2:bearing+(i+.5)*step,vertical?(i+.5)*step:h/2)
    const phase=ch.codePointAt(0)*.39
    if(clay){
      c.scale(.9,1.02)
      c.translate(-80,-78)
      c.lineWidth=7.3
      c.stroke(new Path2D(brickLetters[ch]))
    }else{
      // Keep the natural proportions of narrow strokes, especially 一, which
      // is not a full-height character. Slight optical corrections to spacing
      // avoid a rigid grid and keep dense characters inside the rim.
      const m=c.measureText(ch)
      const a=m.actualBoundingBoxAscent,b=m.actualBoundingBoxDescent
      const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2
      const y=(a-b)/2
      const size=vertical?.934:jade?1.065:1
      const sx=min(size*(1+.029*cos(phase)),(vertical?w*.842:step*.867)/
        max(1,m.actualBoundingBoxLeft+m.actualBoundingBoxRight))
      const sy=vertical?1.144:min(1.07+.028*sin(phase),h*.731/max(1,a+b))
      c.translate(1.34*sin(phase),1.83*cos(phase))
      c.rotate(.014*sin(phase))
      c.scale(sx,sy)
      c.lineWidth=(vertical?2.4:jade?2.68:2.28)+.32*cos(phase)
      c.strokeText(ch,x,y)
      c.fillText(ch,x,y)
    }
    c.restore()
  }
}

// Raised bead around a recessed field, with mitred corners and a short
// returning key. Do not add a signature, date or seal without a source.
function rule(c,w,h,kind){
  const gilt=kind==='gilt',vert=kind==='couplet'
  const inset=gilt?15:vert?6:11
  c.lineJoin='miter'
  c.lineCap='butt'
  c.strokeStyle='#0f0'
  c.lineWidth=gilt?2.4:1.8
  c.strokeRect(inset,inset,w-2*inset,h-2*inset)
  if(vert)return
  c.lineWidth=gilt?1.7:1.35
  c.strokeRect(5,5,w-10,h-10)
  if(kind==='jade')return
  for(const x of [0,w])for(const y of [0,h]){
    c.save()
    c.translate(x,y)
    c.scale(x?-1:1,y?-1:1)
    c.translate(inset,inset)
    c.beginPath()
    c.moveTo(0,15)
    c.lineTo(14,15)
    c.lineTo(14,5)
    c.lineTo(5,5)
    c.lineTo(5,10)
    c.lineTo(10,10)
    c.moveTo(0,20)
    c.lineTo(19,20)
    c.lineTo(19,0)
    c.stroke()
    c.restore()
  }
}

// Cast a short shadow from the actual lettering, then encode the surface
// in two maps. Red encodes height, green roughness and blue metal content.
// Standard material slots let the lamp, skylight and rain passes stay intact.
function paint(c,title,kind,w,h){
  const gilt=kind==='gilt',brick=kind==='brick',vert=kind==='couplet'
  const image=c.getImageData(0,0,w,h),pixels=image.data
  const shape=new Uint8Array(w*h),packed=new Uint8ClampedArray(w*h*4)
  const field=grain??=fibre()
  for(let i=0;i<shape.length;i++)shape[i]=pixels[4*i+3]
  const tone=title==='小飛虹'?[53,27,22]:
    title==='香洲'||title==='藕香榭'?[28,34,30]:[34,26,23]
  const back=brick?[150,151,143]:gilt?tone:[140,175,145]
  const edging=gilt?[159,114,58]:brick?[81,79,72]:[62,96,78]
  const lettering=gilt?[235,196,115]:brick?[53,52,46]:[23,35,29]
  const dry=brick?.94:gilt?.87:.852
  const matte=gilt?.62:.91
  const radius=vert?1:2,offset=vert?3:4
  const sx=title.codePointAt(0)%256,sy=title.length*37
  const grainStrength=brick?0:gilt?7:4,stainStrength=brick?0:gilt?3:10
  const poreStrength=brick?26:gilt?7:14,scar=brick?26:gilt?12:46
  for(let y=0;y<h;y++){
    const grainRow=((y+sy)&255)*1024,stainRow=((y+sx)&255)*1024+3,tilt=sy+Math.floor(y/3)
    const row=y*w,edgeY=min(y,h-y-1)
    for(let x=0;x<w;x++){
      const i=row+x,k=i*4
      const q=grainRow+4*((x+sx)&255)
      const wood=field[q],patina=field[q+1],pore=field[q+2]
      const wash=field[q+3]*.68+field[stainRow+4*((x+tilt)&255)]*.48
      const flake=max(0,wash+pore-.79)
      const mask=shape[i]/255,trim=pixels[k+1]>120
      const d=min(x,w-x-1,edgeY)
      let slope=0,halo=0,bevel=mask
      if(d>offset){
        const lo=shape[i-radius],hi=shape[i+radius]
        const top=shape[i-w*radius],bottom=shape[i+w*radius]
        slope=(.52*(hi-lo)+.76*(bottom-top))/255
        bevel=mask*.41+.1475*(lo+hi+top+bottom)/255
        const cast=i-(offset-1)*w-1
        halo=(shape[cast]+shape[cast-1]+shape[cast+1]+shape[cast+w]+shape[cast-w])/1275
      }
      const edge=gilt?max(0,1-abs(d-8)*.23):max(0,1-abs(d-4)*.42)
      const relief=gilt?bevel:-bevel
      const dust=poreStrength*pore+patina*(brick?11:6)-flake*scar
      const streak=wood*grainStrength+wash*stainStrength
      const base=(1-(gilt?.53:.08)*(1-mask)*halo)*(1+edge*.18)
      const cut=gilt?slope:-slope
      const light=mask*(1+cut*(gilt?.32:.24)+.039*patina+.071*pore-.23*flake-(gilt?0:.21*(1-halo)))
      const ink=trim?edging:lettering
      const ground=base*(1-mask),variation=ground*(dust+streak)-(gilt?0:slope*29)
      pixels[k]=ground*back[0]+ink[0]*light+variation
      pixels[k+1]=ground*back[1]+ink[1]*light+variation
      pixels[k+2]=ground*back[2]+ink[2]*light+variation
      pixels[k+3]=255
      packed[k]=118+relief*(trim?74:106)+edge*17+pore*(brick?23:6)+wood*(brick?0:6)-flake*28
      packed[k+1]=255*(dry+(matte-dry)*mask)+wood*12+pore*19+flake*46
      packed[k+2]=gilt?mask*(88+patina*23+pore*29-flake*83):0
      packed[k+3]=255
    }
  }
  c.putImageData(image,0,0)
  const texture=new T.DataTexture(new Uint8Array(packed.buffer),w,h,T.RGBAFormat)
  texture.flipY=true
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=texture.needsUpdate=true
  texture.anisotropy=4
  return texture
}

export function inscription(title,kind=(title==='迎旭'||title==='延爽')?'brick':'gilt'){
  if(typeof document==='undefined')return new T.MeshBasicMaterial({color:0x252822})
  if(boards.has(title))return boards.get(title)
  const vertical=kind==='couplet',jade=kind==='jade'
  const canvas=document.createElement('canvas')
  const w=canvas.width=vertical?164:(jade?212:196)*title.length
  const h=canvas.height=vertical?258*title.length:220
  const c=canvas.getContext('2d',{willReadFrequently:true})
  script(c,title,kind,w,h)
  rule(c,w,h,kind)
  const surface=paint(c,title,kind,w,h),map=new T.CanvasTexture(canvas)
  map.name=title
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  const mat=new T.MeshStandardMaterial({
    name:'题刻 · '+title,map,roughness:.67,metalness:1,
    metalnessMap:surface,roughnessMap:surface,bumpMap:surface,
    bumpScale:kind==='gilt'?.96:kind==='brick'?1.18:.65
  })
  boards.set(title,mat)
  return mat
}

// A mitred, moulded front seated in the existing wooden support. The
// projecting bead, shadow fillet and recessed field share the same UVs.
export function tabletFace(w,h){
  const p=[],uv=[],index=[]
  const molding=[[0,-.0018],[.011,.0002],[.021,.0035],[.032,.001],
    [.042,-.0018],[.061,-.0018],[.072,.0002],[.085,0]]
  for(const [i,[t,z]] of molding.entries()){
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const x=u*(w/2-t*h),y=v*(h/2-t*h)
      p.push(x,y,z)
      uv.push(.5+x/w,.5+y/h)
    }
    if(!i)continue
    for(let j=0;j<4;j++){
      const a=4*i+j,b=4*i+(j+1)%4
      index.push(a-4,b-4,a,a,b-4,b)
    }
  }
  const k=p.length/3-4
  index.push(k,k+1,k+2,k,k+2,k+3)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}
