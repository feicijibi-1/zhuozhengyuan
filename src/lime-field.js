// A small relief field in physical units. Each channel has its own use:
// the trowel's pressure, fine shrinkage lines, intermittent runoff, and
// the outer skin of a later repair. Three independent wall projections
// prevent the same trowel mark following a damp patch onto the next bay.
export function makeLimeField(seed=718041){
  let state=seed
  const rand=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296
  const range=(a,b)=>a+(b-a)*rand()
  const {abs,sin,cos,max,min,floor,ceil,PI}=Math
  const w=1024,h=512
  const field=new Uint8Array(w*h*4)
  for(let i=0;i<field.length;i+=4)field[i]=127
  const index=(x,y)=>4*((x&(w-1))+w*(y&(h-1)))
  // Adjacent strokes share a wrist angle. Each one leaves a narrow
  // feather and a small ridge along just one side of the blade.
  for(let k=0;k<337;k++){
    const px=range(0,w),py=range(0,h)
    const a=range(-.68,.64),coat=rand()<.117
    const n=range(3,11)
    for(let j=0;j<n;j++){
      const angle=a+range(-.15,.15)
      const c=cos(angle),s=sin(angle)
      const x=px+range(-14,14)-s*j*7,y=py+range(-9,9)+c*j*6
      const width=range(7,37),height=range(3,15)
      const bx=ceil(abs(width*c)+abs(height*s))+2,by=ceil(abs(width*s)+abs(height*c))+2
      const strength=range(-22,26),phase=range(0,2*PI)
      for(let v=floor(y-by);v<=y+by;v++)for(let u=floor(x-bx);u<=x+bx;u++){
        const dx=u-x,dy=v-y
        const across=(dx*c+dy*s)/width
        const along=(dy*c-dx*s)/height+.128*across*across+.034*sin(7*across+phase)
        const d=max(abs(along)+.106*across*across,abs(across)+.112*abs(along))
        if(d>=1.)continue
        const p=index(u,v)
        const mix=min(1,(1.-d)*8)
        const lip=max(0,1.-abs(along-.79)*10)*(1.-abs(across))
        field[p]=min(255,max(0,field[p]+mix*(strength+lip*39)))
        if(coat)field[p+3]=max(field[p+3],(151+lip*86+strength)*mix)
      }
    }
  }
  // Soft-edged tracks start inside the return of the coping. Once a
  // drop is absorbed its tail ends, with no line at the vertical seam.
  for(let i=0;i<180;i++){
    const length=range(10,229)*range(.33,1.)
    const weight=range(57,237)
    let x=range(0,w)
    const slope=range(-.053,.053),radius=range(.68,6.4)
    const phase=range(0,2*PI)
    for(let j=0;j<length;j++){
      const f=j/length
      x+=slope+range(-.23,.22)
      const b=radius*(1.22-.56*f+.19*sin(.23*j+phase))
      const strength=(1.-f*f)*weight*range(.87,1.)
      for(let u=floor(x-b);u<=x+b;u++){
        const p=index(u,j)+2
        field[p]=max(field[p],strength*max(0,1-abs(u-x)/b))
      }
    }
  }
  // A few tapered hairlines branch at the edge of old patches.
  function line(x,y,heading,count,ink){
    let drift=0
    for(let i=0;i<count;i++){
      drift=.878*drift+range(-.16,.16)
      if(i%9===0)heading+=range(-.37,.37)
      const a=heading+drift+range(-.58,.58)
      x+=.67*cos(a)
      y+=.67*sin(a)
      const shade=ink*(1.-i/count)**.58*range(.69,1.)
      for(let u=floor(x);u<=floor(x)+1;u++)for(let v=floor(y);v<=floor(y)+1;v++){
        const p=index(u,v)+1
        field[p]=max(field[p],shade*max(0,1.-.84*((u-x)**2+(v-y)**2)))
      }
      if(ink>131&&i>7&&i<count*.73&&rand()<.029)
        line(x,y,heading+(rand()<.5?-1:1)*.927,count*.4,ink*.51)
    }
  }
  for(let i=0;i<57;i++)line(range(0,w),range(0,h),range(.11,3.04),range(17,112),range(127,237))
  return field
}
