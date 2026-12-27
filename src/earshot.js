// One byte at 12.5 cm spacing, one bit per section from waist height to
// the tree canopy. The sound rays pass through real doors and corridor gaps.
export const bands=[.88,1.53,2.16,2.78,3.42,4.06,4.72,5.41]
export const resolution=8,cols=324*resolution,rows=188*resolution,left=-127,top=-62
let trace
export async function loadEarshot(){
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('bake'))return
  const response=await fetch(import.meta.env.BASE_URL+'light/baffles.volume')
  if(!response.ok)throw Error('建筑声场数据未能加载')
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  if(bytes.byteLength!==cols*rows)throw Error('建筑声场尺寸异常')
  trace=new Uint8Array(bytes)
}
const bandAt=y=>1<<Math.max(0,Math.min(bands.length-1,Math.round((y-bands[0])/.646)))
function cell(x,z){
  const i=Math.floor((x-left)*resolution),j=Math.floor((z-top)*resolution)
  if(i<0||i>=cols||j<0||j>=rows)return 0
  return trace[j*cols+i]
}

// Ignore a single thin bar if there is a clear ray either side. Group
// both faces of a wall into one obstruction instead of charging per voxel.
export function barriers({x,z,y=0},a,b,h){
  if(!trace)return 0
  const u=a-x,v=b-z,L=Math.hypot(u,v)
  if(L<.18)return 0
  const dx=u/L,dz=v/L,ear=y+1.65
  let result=0
  for(const offset of [-.23,0,.23]){
    let previous=-1,hits=0
    for(let t=.045;t<L-.03;t+=.0625){
      const rise=ear+(h-ear)*t/L
      const flags=cell(x+t*dx+offset*dz,z+t*dz-offset*dx)
      if(flags&bandAt(rise)){
        if(t-previous>.57)hits++
        previous=t
      }
    }
    result+=Math.min(3,hits)*(offset===0?.42:.29)
  }
  return result
}

const spokes=Array.from({length:36},(_,i)=>{
  const a=2*Math.PI*(i+.5)/36
  return [Math.cos(a),Math.sin(a)]
})
export const times=[.004,.011,.021,.034,.053,.075]

// A footfall travels from the floor to a vertical reflector and then
// to the ear. Subtract the direct path. Distribute the excess delay
// between fixed taps to avoid retuning the sound while walking.
export function returnsAt({x,z,y=0},roof=0){
  const out=times.map(()=>({energy:0,x:0,z:0}))
  const add=(i,w,dx,dz)=>{
    out[i].energy+=w;out[i].x+=w*dx;out[i].z+=w*dz
  }
  const route=(d,w,dx,dz)=>{
    let i=0
    while(i<times.length-2&&times[i+1]<d)i++
    const t=Math.max(0,Math.min(1,(d-times[i])/(times[i+1]-times[i])))
    add(i,w*(1-t),dx,dz);add(i+1,w*t,dx,dz)
  }
  if(trace){
    const mask=bandAt(y+.97)|bandAt(y+1.52)
    for(const [dx,dz] of spokes){
      for(let d=.14;d<=12.8;d+=.081){
        if(!(cell(x+d*dx,z+d*dz)&mask))continue
        const distance=Math.hypot(2*d,1.65)
        route((distance-1.65)/343,1.73/(1+.26*distance)/spokes.length,dx,dz)
        break
      }
    }
  }
  if(roof>y+1.88){
    const extra=2*(roof-y-1.65)
    route(extra/343,.29/(1+.143*extra),0,0)
  }
  return out
}
