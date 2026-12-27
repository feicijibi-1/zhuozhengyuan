import {Matrix4} from 'three'
import {floorAt} from './plan.js'
import {bankHeight} from './relief.js'

// Base discs already protect the full width of a walking person. A buttress
// root or an oblique culm can protrude from a disc at shin or head height.
// Leave 20 cm either side of the walking axis at shoulder height. On a
// slope, the ground under a projecting stem can sit several cm lower
// than the walker's feet, so include that difference at head height.
const low=.055,high=1.865,margin=.202
const bin=t=>Math.floor(t*3)
const stride=2**26 // Two local indices form one exact integer map key.
const key=(x,z)=>x*2048+z

function clip(input,output,count,limit,side){
  let k=0
  for(let i=0,j=count-3;i<count;j=i,i+=3){
    const inside=(input[i+1]-limit)*side>=0
    if(inside!==((input[j+1]-limit)*side>=0)){
      const t=(limit-input[j+1])/(input[i+1]-input[j+1])
      output[k++]=input[j]+(input[i]-input[j])*t
      output[k++]=limit
      output[k++]=input[j+2]+(input[i+2]-input[j+2])*t
    }
    if(inside){
      output[k++]=input[i]
      output[k++]=input[i+1]
      output[k++]=input[i+2]
    }
  }
  return k
}

// Project each clipped face counterclockwise and cancel its internal edges.
// The surviving circuits can overlap or have holes, so membership uses the
// sum of their winding numbers. From outside, a closest point is always on
// a surviving boundary. No simplification across gaps, branches or corners.
class Outlines {
  constructor(){
    this.byX=new Map()
    this.vertices=[]
    this.edges=new Map()
    this.flat=[]
  }
  vertex(x,z){
    // Compare exactly the coordinates that the packed outlines will hold.
    // A tolerance-based weld can erase a thin triangular projection.
    x=Math.fround(x)
    z=Math.fround(z)
    let row=this.byX.get(x)
    if(!row)this.byX.set(x,row=new Map())
    let id=row.get(z)
    if(id===undefined){
      id=this.vertices.length
      this.vertices.push({x,z,out:[]})
      row.set(z,id)
    }
    return id
  }
  add(face,n){
    const ids=[],v=this.vertices
    for(let i=0;i<n;i+=3)ids.push(this.vertex(face[i],face[i+2]))
    const p=v[ids[0]]
    let area=0
    for(let i=2;i<ids.length;i++){
      const a=v[ids[i-1]],b=v[ids[i]]
      area+=(a.x-p.x)*(b.z-p.z)-(a.z-p.z)*(b.x-p.x)
    }
    if(area===0){
      // A vertical face is still a solid segment for a moving circle.
      this.flat.push(ids)
      return
    }
    for(let i=0,j=ids.length-1;i<ids.length;j=i++){
      const a=ids[j],b=ids[i]
      if(a===b)continue
      const lo=Math.min(a,b),hi=Math.max(a,b)
      const id=lo*stride+hi
      const sign=(a<b)===(area>0)?1:-1
      this.edges.set(id,(this.edges.get(id)||0)+sign)
    }
  }
  emit(grid){
    const v=this.vertices
    for(const [id,count] of this.edges){
      const a=Math.floor(id/stride),b=id%stride
      for(let i=0;i<count;i++)v[a].out.push(b)
      for(let i=0;i>count;i--)v[b].out.push(a)
    }
    const poly=[]
    for(let start=0;start<v.length;start++)while(v[start].out.length){
      poly.length=0
      let next=start
      do{
        const p=v[next]
        poly.push(p.x,p.z)
        next=p.out.pop()
      }while(next!==start)
      grid.store(new Float32Array(poly))
    }
    for(const ids of this.flat){
      poly.length=0
      for(const id of ids)poly.push(v[id].x,v[id].z)
      grid.store(new Float32Array(poly))
    }
  }
}

export class StemClearance {
  constructor(world){
    this.world=world
    this.cells=new Map()
    this.patches=0
    this.faces=0
  }

  add(geometry,matrix){
    const p=geometry.getAttribute('position'),indices=geometry.index?.array
    const m=matrix.elements,points=new Float64Array(3*p.count)
    let min=Infinity,max=-Infinity
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const u=m[0]*x+m[4]*y+m[8]*z+m[12],v=m[2]*x+m[6]*y+m[10]*z+m[14]
      // A root can be below the trunk base yet exposed on the downhill side.
      const h=m[1]*x+m[5]*y+m[9]*z+m[13]-bankHeight(u,v)
      points[3*i]=u
      points[3*i+1]=h
      points[3*i+2]=v
      min=Math.min(h,min)
      max=Math.max(h,max)
    }
    if(min>high || max<low)return
    const n=indices?.length??p.count,a=new Float64Array(18),b=new Float64Array(18)
    let outlines
    for(let j=0;j<n;j+=3){
      const u=indices?3*indices[j]:3*j,v=indices?3*indices[j+1]:u+3,w=indices?3*indices[j+2]:u+6
      const y0=points[u+1],y1=points[v+1],y2=points[w+1]
      if(Math.min(y0,y1,y2)>high || Math.max(y0,y1,y2)<low)continue
      for(let k=0;k<3;k++){
        a[k]=points[u+k]
        a[k+3]=points[v+k]
        a[k+6]=points[w+k]
      }
      const count=clip(b,a,clip(a,b,9,low,1),high,-1)
      if(!count||this.covered(a,count))continue
      this.faces++
      outlines??=new Outlines()
      outlines.add(a,count)
    }
    outlines?.emit(this)
  }

  covered(p,count){
    // If a disc contains every corner of the expanded projected polygon,
    // convexity guarantees it contains the entire patch.
    const nearby=this.world.obstaclesAt(p[0],p[2])
    if(nearby)for(const o of nearby){
      if(o.r2===undefined)continue
      if(o.r2<=margin*margin)continue
      const inner=(Math.sqrt(o.r2)-margin)**2
      let i=0
      for(;i<count;i+=3)if((p[i]-o.x)**2+(p[i+2]-o.z)**2>inner)break
      if(i===count)return true
    }
    return false
  }

  store(poly){
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity
    for(let i=0;i<poly.length;i+=2){
      const x=poly[i],z=poly[i+1]
      x0=Math.min(x,x0)
      x1=Math.max(x,x1)
      z0=Math.min(z,z0)
      z1=Math.max(z,z1)
    }
    this.patches++
    for(let u=bin(x0-margin);u<=bin(x1+margin);u++)for(let v=bin(z0-margin);v<=bin(z1+margin);v++){
      const id=key(u,v)
      if(!this.cells.has(id))this.cells.set(id,[])
      this.cells.get(id).push(poly)
    }
  }

  install(scene){
    const matrix=new Matrix4()
    for(const mesh of scene.children){
      if(/^林木 · cane\d+$/.test(mesh.name)){
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,matrix)
          this.add(mesh.geometry,matrix)
        }
      }else if(/^林木 · cypress bark /.test(mesh.name))this.add(mesh.geometry,mesh.matrix)
    }
    this.world.stems=this
    this.world=null
  }

  contact(x,z){
    const shapes=this.cells.get(key(bin(x),bin(z)))
    if(!shapes || floorAt(x,z)!==bankHeight(x,z))return null
    // Only search the small local cell. Return a horizontal normal compatible
    // with the controller's existing tangent slide and short substeps.
    let winding=0,nx=0,nz=0,best=margin*margin
    for(const p of shapes){
      for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
        const a=x-p[j],b=z-p[j+1],dx=p[i]-p[j],dz=p[i+1]-p[j+1]
        if((p[j+1]>z)!==(p[i+1]>z) && dx*b/dz>a)winding+=dz>0?1:-1
        const t=Math.min(1,Math.max(0,(a*dx+b*dz)/(dx*dx+dz*dz||1)))
        const ux=a-dx*t,uz=b-dz*t
        const d=ux*ux+uz*uz
        if(d<best){nx=ux;nz=uz;best=d}
      }
    }
    return winding!==0||best<margin*margin ? [nx,nz]:null
  }
}
