import {routeDistance,isPlatform,partitions} from './estate.js'

// These rectangles lie entirely on dry ground. The grass uses the very same
// SW–NE triangles as the walker. All four edges meet the level lawn at y=0.
const {max,min,hypot,sin,cos}=Math
const clamp=x=>min(1,max(0,x))
const ease=t=>t*t*(3-2*t)
const grid=2
function bed(left,top,right,bottom,ridges){
  const rows=(bottom-top)*grid+1,cols=(right-left)*grid+1
  const y=new Float32Array(rows*cols)
  for(let j=1;j<rows-1;j++)for(let i=1;i<cols-1;i++){
    const x=left+i/grid,z=top+j/grid
    let h=0
    for(const [cx,cz,w,d,height,skew=0] of ridges){
      const a=(x-cx+skew*(z-cz))/w,b=(z-cz)/d
      const t=1-a*a-b*b
      if(t>0)h+=height*t*t*t
    }
    if(h<.00001)continue
    let span=min(x-left,right-x,z-top,bottom-z,routeDistance(x,z)-2.68)
    for(const [a,b,u,v] of partitions){
      if(x<a-10||x>u+10||z<b-10||z>v+10)continue
      span=min(span,hypot(max(x-u,0,a-x),max(z-v,0,b-z))-1.03)
    }
    if(span<=0||isPlatform(x,z,2.5))continue
    h*=1+.038*sin(x*.74+z*.61)+.025*sin(z*1.05-x*.27)
    y[i+j*cols]=min(h,.155*span)*ease(clamp(span/2.42))
  }
  // Enforce a gradient bound next to narrow footways and keep hard edges
  // flat. Work from both directions before the short soil diffusion pass.
  const stride=[1,cols,-1,-cols]
  for(const step of stride){
    const sign=step<0?-1:1
    for(let i=sign>0?0:y.length-1;i>=0&&i<y.length;i+=sign){
      if(y[i]>0)y[i]=min(y[i],y[i-step]+.167/grid)
    }
  }
  for(let k=0;k<3;k++){
    const v=y.slice()
    for(let i=cols;i<y.length-cols;i++)if(y[i])y[i]=min(y[i],
      .2*v[i]+.2*(v[i-1]+v[i+1]+v[i-cols]+v[i+cols]))
  }
  return {left,top,right,bottom,rows,cols,grid,y}
}

export const lawns=[
  bed(98,6,182,44,[
    [130,23,26,18,.76,-.36],[146,18,12,13,.42,.25],[142,34,20,12,.4,-.68],
    [111,26,11,18,1.21,-.37],[159,13,13,14,1.43,-.27],
    [177,26,10,26,1.48,.16],[118,38,11,7,.68,.21]
  ]),
  bed(122,-56,182,5,[
    [139,-18,13,19,1.58,.5],[153,-32,21,14,1.12,.25],
    [156,-48,26,13,1.32,-.36],[164,-7,12,18,1.51,-.12],
    [129,-2,7,13,.65,.26],[176,-37,14,21,1.87,.24]
  ]),
  bed(47,-55,64,42,[
    [55,10,9,16,1.22,.08],[53,31,7,14,.86,-.24],[56,-5,9,10,.76,.4],
    [55,-36,10,18,1.51,-.18]
  ]),
  bed(66,-58,120,-31,[[83,-48,17,10,1.05,-.33],[107,-51,20,10,1.29,.4]]),
  bed(114,70,181,106,[[146,94,25,12,1.36,.34],[127,78,14,7,.49],[164,73,12,12,.84,.05]])
]

export function bankHeight(x,z){
  if(x<=47||x>=182)return 0
  for(const b of lawns){
    if(x<=b.left||x>=b.right||z<=b.top||z>=b.bottom)continue
    const u=(x-b.left)*grid,v=(z-b.top)*grid
    const i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j,k=i+j*b.cols
    const a=b.y[k+1],c=b.y[k+b.cols]
    return f+g<=1?b.y[k]*(1-f-g)+f*a+g*c:
      b.y[k+b.cols+1]*(f+g-1)+a*(1-g)+c*(1-f)
  }
  return 0
}
