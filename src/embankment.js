import * as T from 'three'
import {inPond} from './plan.js'
import {rng} from './textures.js'

// Samples of the actual eroded mesh. The height query is used only during
// construction. A row of rocks beside a flight should never hang above it.
export function retainingSoil(){
  const bins=new Map(),cell=.22
  const key=(x,z)=>x*2048+z
  function include(geo){
    const pos=geo.attributes.position.array,idx=geo.index.array
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
      const x=pos[a],y=pos[a+1],z=pos[a+2]
      const ux=pos[b]-x,uz=pos[b+2]-z
      const vx=pos[c]-x,vz=pos[c+2]-z
      const det=ux*vz-uz*vx
      if(Math.abs(det)<1e-9)continue
      const tile={x,y,z,ux:ux/det,uz:uz/det,uy:pos[b+1]-y,vx:vx/det,vz:vz/det,vy:pos[c+1]-y}
      const west=Math.floor((x+Math.min(0,ux,vx))/cell),north=Math.floor((z+Math.min(0,uz,vz))/cell)
      const east=Math.floor((x+Math.max(0,ux,vx))/cell),south=Math.floor((z+Math.max(0,uz,vz))/cell)
      for(let j=west;j<=east;j++)for(let k=north;k<=south;k++){
        const id=key(j,k)
        if(!bins.has(id))bins.set(id,[])
        bins.get(id).push(tile)
      }
    }
  }
  function level(x,z){
    let high=-Infinity
    const bin=bins.get(key(Math.floor(x/cell),Math.floor(z/cell)))
    if(bin)for(const f of bin){
      const u=(x-f.x)*f.vz-(z-f.z)*f.vx
      const v=f.ux*(z-f.z)-f.uz*(x-f.x)
      if(u>=0&&v>=0&&u+v<=1)high=Math.max(high,f.y+u*f.uy+v*f.vy)
    }
    return high>0?high:inPond(x,z)?high:0
  }
  return {level,include}
}

// Slender sedges and a compact, once-pinnate fern. All leaflets are
// attached to their rachis, which emerges just below the parent stone.
export function rockPlants(fern){
  const r=rng(fern?29046:5181),p=[],rgb=[],idx=[]
  const {cos,sin,PI}=Math
  const add=(x,y,z,c,k)=>{
    p.push(x,y,z)
    rgb.push(c.r*k,c.g*k,c.b*k)
    return p.length/3-1
  }
  for(let j=0;j<(fern?8:13);j++){
    const angle=j*2.399963+r()*.27,a=cos(angle),b=sin(angle)
    const L=fern?.128+.196*r():.063+.19*r()
    const h=(fern?.22:.35)+.14*r()-.55*L
    const arch=.117*r(),curl=.11*(r()-.5)
    const tip=.89+.29*r()
    const color=new T.Color().setHSL(.201+.051*r(),.39+.35*r(),.18+.13*r())
    const steps=fern?13:6
    const tall=t=>h*t+arch*sin(PI*t)-.072*t**3
    for(let i=0;i<=steps;i++){
      const t=i/steps
      const d=L*(.19*t+.81*t*t)
      const u=curl*t*t
      const x=a*d-b*u,y=tall(t),z=b*d+a*u
      const width=(fern?.00104:.0079)*(1-.853*t*t)
      const gain=(.26+.72*t+.23*sin(PI*t))*tip
      const start=add(x-b*width,y,z+a*width,color,gain*.81)
      add(x+a*width*.32,y+width*.34,z+b*width*.32,color,gain*1.23)
      add(x+b*width,y,z-a*width,color,gain*.75)
      const prev=start-(fern&&i>3?11:3)
      if(i>0)idx.push(prev,prev+1,start,prev+1,start+1,start,prev+1,prev+2,start+1,prev+2,start+2,start+1)
      if(!fern||i<3||i===steps)continue
      for(const sign of [-1,1]){
        const length=.063*(1-.56*t**3)*(.67+.41*r())
        const across=length*sign
        const reach=.014+.017*t
        const w=(.011-.006*t*t)*(.75+.5*r())
        const leaf=(t,side,up,k)=>add(x+a*(reach*t+side)-b*across*t,y+up+.018*t,z+b*(reach*t+side)+a*across*t,color,k*gain)
        const v=leaf(.42,-w,.005,.65)
        leaf(.67,0,.009,1.34)
        leaf(.42,w,.005,.89)
        leaf(1,0,.003,1.11)
        const origin=start+1
        idx.push(origin,v,v+1,origin,v+1,v+2,v,v+3,v+1,v+1,v+3,v+2)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(idx)
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.computeVertexNormals()
  return geo
}
