import {rng} from './textures.js'

// Metres. The centre line and extent of each swim are inside the banks, away
// from pier footings. The three near the bridge are visible from both bends.
export const pools=[
  [-23.94,6.07,1.23,.47,3],[-19.17,.25,.51,1.99,3],
  [4.33,11.78,2.13,1.54,5],[-54,8.42,2.34,1.03,3],
  [-15.97,19.39,1.59,1.23,3],[-10.72,-13.15,2.77,1.68,4],
  [13.65,-21.43,1.76,1.56,3],[-5.98,6.39,2.08,1.52,3]
]

export function populate(){
  const r=rng(1847),swimmers=[]
  for(const [x,z,w,d,count] of pools){
    const pace=(r()>.5?-1:1)*.247/Math.max(w,d)
    for(let i=0;i<count;i++)swimmers.push({
      x,z,w,d,pace,phase:i*6.283/count+.18*r(),offset:.64+.35*r(),
      y:.145+.089*i+.023*r(),seed:47*r(),scale:.75+.53*r()
    })
  }
  return swimmers
}

// Differentiate the whole motion, including acceleration during a tail
// stroke. The tangent controls body orientation and the wake's direction.
export function trace(f,t,out){
  const {x,z,w,d,phase,pace,offset,seed,y,scale}=f
  const a=2.49*t*pace+seed,b=3.6*t*pace+phase
  const k=t*pace+phase+.192*Math.sin(a)+.076*Math.sin(b)
  const dk=pace*(1.+.192*2.49*Math.cos(a)+.076*3.6*Math.cos(b))
  const sin=Math.sin(k),cos=Math.cos(k)
  const theta=1.87*k+seed
  const radius=.84*offset+.078+.068*Math.cos(theta)
  const dr=-.068*1.87*Math.sin(theta)
  const d2r=-.068*1.87*1.87*Math.cos(theta)
  const fx=w*(dr*cos-radius*sin),fz=d*(dr*sin+radius*cos)
  const ax=w*((d2r-radius)*cos-2*dr*sin),az=d*((d2r-radius)*sin+2*dr*cos)
  const len=Math.hypot(fx,fz)
  const speed=len*Math.abs(dk)
  const angular=(fx*az-fz*ax)*dk/(len*len)
  const surge=Math.sin(.78*t+seed)
  out.x=x+w*cos*radius
  out.z=z+d*sin*radius
  out.depth=y-.021*surge
  out.dx=fx*dk/speed
  out.dz=fz*dk/speed
  out.speed=speed
  out.tilt=.039*Math.cos(.78*t+seed)
  out.bend=Math.tanh(.145*scale*angular/(speed+.12))
  out.strength=.35+.65*Math.min(1,speed*4.1/scale)
  out.beat=t*(4.89+(1.4-scale)*2.4)+seed+.52*Math.sin(1.2*t+seed)
  return out
}
