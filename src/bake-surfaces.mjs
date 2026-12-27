// Optional offline material workshop. See public/surfaces/SOURCES.md for inputs.
// Runtime only uses the finished, compressed albedo / tangent normal pairs.
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const root = new URL('../', import.meta.url)
const inDir = new URL('screens/stone-study/',root)
const outDir = new URL('public/surfaces/',root)
const inputs = {
  stone:'worn_rock_natural_01', surf:'concrete_floor_worn_001', ash:'rock_tile_floor',
  brick:'mossy_brick_floor', plaster:'white_plaster_02', leaf:'leafy_grass',
  stain:'worn_mossy_plasterwall', moss:'concrete_moss', turf:'grass_ground'
}
const dirs = [
  process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'
]
const browser = await chromium.launch({headless:true,executablePath:dirs.find(p=>p && fs.existsSync(p))})
try {
  fs.mkdirSync(outDir,{recursive:true})
  const page = await browser.newPage()
  for(const [key,asset] of Object.entries(inputs)) {
    for(const kind of ['diff','nor_gl']) {
      if(kind==='nor_gl' && ['surf','stain','turf','moss'].includes(key)) continue
      const bytes=fs.readFileSync(new URL(asset+'_'+kind+'_1k.jpg',inDir))
      const name=key+(kind==='nor_gl'?'N':'')
      await page.evaluate(async ({name,src})=>{
        const img=new Image()
        img.src='data:image/jpeg;base64,'+src
        await img.decode()
        const ctx=new OffscreenCanvas(1024,1024).getContext('2d')
        ctx.drawImage(img,0,0,1024,1024)
        window.atlas ??= {}
        window.atlas[name]=ctx.getImageData(0,0,1024,1024).data
      },{name,src:bytes.toString('base64')})
    }
  }
  for(const name of process.argv.length>2 ? process.argv.slice(2) :
    ['meadow','paving','ashlar','lime','granite','slab','hall']) {
    const bytes=await page.evaluate(bake,name)
    for(const suffix of ['','-n']) {
      const file=name+suffix+'.webp'
      const data=Buffer.from(bytes[suffix],'base64')
      console.log(file,Math.round(data.length/1024)+' KiB')
      fs.writeFileSync(new URL(file,outDir),data)
    }
  }
} finally { await browser.close() }

function bake(name) {
  const N=name==='slab'?1536:1024
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=N
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const diffuse=ctx.createImageData(N,N), normal=ctx.createImageData(N,N)
  const height=new Float32Array(N*N)
  const {leaf,leafN,stone,stoneN,surf,brick,brickN,plaster,plasterN,ash,ashN,moss,turf,stain}=window.atlas
  let seed=42
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const clamp=x=>Math.max(0,Math.min(x,1))
  const smooth=x=>clamp(x)**2*(3-2*clamp(x))
  const texel=(x,y)=>((x&1023)+((y&1023)<<10))*4
  const luma=(tex,i)=>(tex[i]+tex[i+1]*2+tex[i+2])*.25
  const fract=x=>x-Math.floor(x)
  const edge=x=>.5-Math.abs(fract(x)-.5)
  const tone=Array.from({length:64},()=>rand()-.5)
  const grain=(x,y)=>tone[(x&7)+((y&7)<<3)]

  // Traditional dark pebble bands with a hand-laid plum blossom repeat.
  // Depth is written separately to make the facing catch grazing light.
  let border
  if(name==='paving') {
    ctx.fillStyle='#3b3b3b'
    ctx.fillRect(0,0,N,N)
    function pebble(x,y,w,h,d,l){
      ctx.fillStyle='rgb('+l+','+l+','+l+')'
      ctx.beginPath()
      ctx.ellipse(x,y,w,h,d,0,Math.PI*2)
      ctx.fill()
    }
    for(const cy of [53,N-53]) {
      for(let i=-1;i<10;i++){
        const cx=i*128+64
        pebble(cx,cy,6,6,0,141)
        for(let j=0;j<6;j++){
          const a=j*Math.PI/3
          pebble(cx+Math.cos(a)*17,cy+Math.sin(a)*17,9+rand()*2,6+rand(),a,191+rand()*28)
          const u=a+Math.PI/6
          pebble(cx+Math.cos(u)*26,cy+Math.sin(u)*26,8,5,u,119+rand()*26)
        }
        for(let k=0;k<7;k++) {
          const x=cx+34+k*10,y=cy+9*Math.sin(k*Math.PI/3)
          pebble(x,y,4,9,.35*Math.sin(k),167+rand()*22)
          for(const s of [-1,1])pebble(x,y*.42+cy*.58+s*23,4.4,7+rand()*2,s*.23,92+rand()*35)
        }
      }
    }
    border=ctx.getImageData(0,0,N,N).data
  }
  for(let y=0;y<N;y++) for(let x=0;x<N;x++){
    const t=y*N+x, i=t*4, u=x/N,v=y/N
    const k=texel(x,y), q=texel(y+571,-x+22)
    const p=luma(stone,k)-140, d=luma(stain,k)-130, a=luma(moss,q)-73
    let r,g,b,h=0,n=stoneN,j=k,scale=1
    if(name==='meadow'){
      const cover=luma(leaf,k)-124,lawn=luma(turf,q)-91
      const bright=Math.max(0,leaf[k+1]-leaf[k]-3)
      const worn=smooth((5-lawn)*.056)
      const tone=cover*.94+lawn*.72+a*.77
      r=106+tone+17*worn
      g=131+tone+bright*1.05-12*worn
      b=67+tone*.69+12*worn
      n=leafN
      h=lawn*.018
    }else if(name==='lime'){
      const patch=luma(plaster,q)-135
      const runoff=luma(stain,texel(x,y*.28+719))-130
      const damp=smooth((v-.765)*5.6-patch*.007-runoff*.004)
      const under=smooth((.12-v)*8-runoff*.009)
      const dark=clamp(under*.76+damp*1.1)
      const local=smooth((-d-15)*.026)
      const l=240+patch*.47+d*(.18+.65*dark)+runoff*.15-31*dark-local*(13+25*dark)
      r=l+1-local*dark*8
      g=l+local*dark*3
      b=l-4-local*(4+dark*17)
      h=patch*.004+d*.004*dark
      n=plasterN
      j=q
      scale=.7
    }else if(name==='ashlar'){
      const value=luma(ash,k)-138
      const green=smooth((-value-25)*.04)
      const l=154+value*.72+p*.42+a*.47
      r=l-7*green
      g=l+2
      b=l+4-19*green
      h=p*.01
      n=ashN
    }else if(name==='paving'){
      const m=edge(v)*N
      // Keep the photographed herringbone in its natural rectangular proportions.
      const z=texel(x+y,x-y), off=texel(x,y+303)
      const brickValue=luma(brick,z)-110
      // Recess the original joints. Each pair of cells shares a long side,
      // and the short ends step over by one cell on the following course.
      const X=(x+y-15+p*.061)/64,Y=(x-y-3+a*.085)/64
      const cx=Math.floor(X),cy=Math.floor(Y),corner=(cx-cy)&3
      const along=corner<2?fract(X)+corner:fract(Y)+3-corner
      const across=corner<2?fract(Y):fract(X)
      const distance=Math.min(across,1-across,along,2-along)*64
      const joint=smooth((3.4-distance-brickValue*.032)*.42)
      const cut=smooth((6-distance)*.19)
      const tint=grain(cx-(corner===1),cy-(corner===2))
      const mossy=smooth((-brickValue-10)*.07+cut*.5)*smooth((18+a)*.07)
      const l=157+brickValue*1.62+p*.43+(luma(surf,off)-86)*1.06-22*smooth((174-m)*.014)
        +tint*26-joint*55-cut*15
      r=l-4-mossy*9
      g=l-1+mossy*2
      b=l+2-mossy*17
      h=brickValue*.013-joint*1.1-cut*.8
      j=z
      n=brickN
      if(m<104) {
        const band=(m<13 || m>92)
        const pebbles=border[k]
        const div=edge(x/128)*128
        const l=band ? 128+(m<3||m>100||Math.abs(m-52)<42||div<2?-62:0)
          :pebbles
        const shade=l+p*.92+a*.66+d*.39
        r=shade+2
        g=shade
        b=shade-8
        h=(l-125)*.009+p*.008
        n=stoneN
        j=k
      }
    }else if(name==='hall') {
      const xu=u*4,yv=v*4
      const spacing=Math.min(edge(xu),edge(yv))*256
      const rim=smooth((12-spacing+p*.12)*.095)
      const seam=smooth((2.3-spacing+p*.03)*.75)
      const l=176+p*.68+(luma(surf,q)-86)*1.53+d*.17+grain(xu|0,yv|0)*16-17*rim-seam*87
      r=l-1
      g=l
      b=l-2-rim*5
      h=p*.008-rim*.52-seam
      scale=.64
    }else if(name==='slab' || name==='granite'){
      const section=Math.floor(y/512), locY=y%512
      const sx=x+section*347, sy=y+section*66
      j=texel(sx,sy)
      const weather=luma(stain,texel(sy+530,-sx))-130
      const lichen=luma(moss,texel(sx,sy))-73
      const fleck=luma(stone,j)-140, hairline=luma(surf,texel(sx+274,sy))-86
      const width=Math.min(x,N-x-1,locY,511-locY)
      const fracture=clamp((-hairline-7)*.095)
      const joint=name==='slab' ? smooth((34-width+lichen*.81-fleck*.27)*.028) : 0
      const mossy=smooth((-weather-28+lichen+joint*43)*.032)
      const age=(name==='granite'?.48:.26)+joint*.57
      const l=185+fleck*1.17+hairline*1.4+weather*age+lichen*.43
        -mossy*(14+21*joint)-joint*24-fracture*13
      r=l-3-mossy*4
      g=l+1+mossy*4
      b=l+3-mossy*(17+8*joint)
      h=fleck*.013-fracture*.51-joint*.55
    }else throw Error('Unknown material '+name)
    diffuse.data[i]=r
    diffuse.data[i+1]=g
    diffuse.data[i+2]=b
    diffuse.data[i+3]=255
    normal.data[i]=128+(n[j]-128)*scale
    normal.data[i+1]=128+(n[j+1]-128)*scale
    normal.data[i+3]=255
    height[t]=h
  }
  const at=(x,y)=>height[((x+N)%N)+((y+N)%N)*N]
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=(x+y*N)*4
    let dx=normal.data[i]-128,dy=normal.data[i+1]-128
    if(name==='paving'&&edge(y/N)*N>=104)[dx,dy]=[(dx-dy)*.707,(-dy-dx)*.707]
    if(name==='lime')[dx,dy]=[dy,-dx]
    dx+=46*(at(x-1,y)-at(x+1,y))
    dy+=46*(at(x,y+1)-at(x,y-1))
    const m=127/Math.hypot(127,dx,dy)
    normal.data[i]=128+dx*m
    normal.data[i+1]=128+dy*m
    normal.data[i+2]=128+127*m
  }
  function encode(data,q){
    ctx.putImageData(data,0,0)
    return canvas.toDataURL('image/webp',q).split(',')[1]
  }
  return {'':encode(diffuse,.85),'-n':encode(normal,.9)}
}
