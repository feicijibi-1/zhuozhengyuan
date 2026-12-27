import * as T from 'three'
import {ponds,islets,pavilion,surfaces,bridgeSlabs,estateBuildings,waterY,inPond} from '../src/plan.js'
import {shoreWidth as W,shoreHeight as H,shoreRate as rate,shoreX as X,shoreZ as Z,distanceUnit} from '../src/shore.js'

// Section every solid with a horizontal plane. Keep the direction of the
// cuts so overlapping pier blocks fill the union, not an even-odd pattern.
export function section(scene){
  const events=Array.from({length:H},()=>[])
  const limit=127*distanceUnit*rate
  const dist2=new Float32Array(W*H).fill(limit*limit)
  const parts={},sections=[]
  const local=new T.Matrix4(),matrix=new T.Matrix4(),box=new T.Box3()
  const triangles=[[0,1],[1,2],[2,0]]
  function edge(x,z,u,v,label){
    const dx=u-x,dz=v-z,L=dx*dx+dz*dz
    if(L<1e-12)return
    const sign=dz<0?-1:1
    const lo=Math.max(0,Math.ceil(Math.min(z,v)))
    const hi=Math.min(H,Math.ceil(Math.max(z,v)))
    for(let row=lo;row<hi;row++)events[row].push([x+(row-z)*dx/dz,sign])
    const left=Math.max(0,Math.ceil(Math.min(x,u)-limit))
    const right=Math.min(W-1,Math.floor(Math.max(x,u)+limit))
    const top=Math.max(0,Math.ceil(Math.min(z,v)-limit))
    const bottom=Math.min(H-1,Math.floor(Math.max(z,v)+limit))
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const t=Math.max(0,Math.min(1,((i-x)*dx+(j-z)*dz)/L))
      const d=(i-x-dx*t)**2+(j-z-dz*t)**2
      const k=j*W+i
      dist2[k]=Math.min(d,dist2[k])
    }
    parts[label]=(parts[label]||0)+1
    sections.push([x,z,u,v,label])
  }
  function slice(geometry,m,label){
    if(!geometry.boundingBox)geometry.computeBoundingBox()
    box.copy(geometry.boundingBox).applyMatrix4(m)
    if(box.min.y>waterY||box.max.y<=waterY)return
    const pos=geometry.attributes.position,idx=geometry.index
    const world=new Float64Array(3*pos.count),p=new T.Vector3()
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(m)
      world[3*i]=(p.x-X)*rate-.5
      world[3*i+1]=p.y-waterY
      world[3*i+2]=(p.z-Z)*rate-.5
    }
    const count=idx?.count??pos.count
    const at=[0,0,0]
    for(let i=0;i<count;i+=3){
      for(let j=0;j<3;j++)at[j]=3*(idx?idx.getX(i+j):i+j)
      const side=world[at[0]+1]>0
      if((world[at[1]+1]>0)===side&&(world[at[2]+1]>0)===side)continue
      let x,z,u,v
      for(const [a,b] of triangles){
        const A=at[a],B=at[b]
        if((world[A+1]>0)===(world[B+1]>0))continue
        const t=world[A+1]/(world[A+1]-world[B+1])
        const q=world[A]+(world[B]-world[A])*t
        const s=world[A+2]+(world[B+2]-world[A+2])*t
        if(world[A+1]>0){x=q;z=s}else{u=q;v=s}
      }
      edge(x,z,u,v,label)
    }
  }
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{
    if(!o.isMesh)return
    const rock=['叠石与驳岸','岸脚碎石','太湖石'].includes(o.name)
    const support=o.geometry.hasAttribute('stoneJoints')
    if(!rock&&!support&&(o.name||!['ashlar','granite','slab','hall'].includes(o.material.name)))return
    const id=support?'pier':o.name||o.material.name
    if(!o.isInstancedMesh)return slice(o.geometry,o.matrixWorld,id)
    for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,local)
      slice(o.geometry,matrix.multiplyMatrices(o.matrixWorld,local),id)
    }
  })
  const sdf=new Uint8Array(W*H)
  let unclosed=0,inside=0,contact=0
  for(let j=0;j<H;j++){
    const changes=events[j].sort((a,b)=>a[0]-b[0])
    let winding=0,n=0
    for(let i=0;i<W;i++){
      while(n<changes.length&&changes[n][0]<=i)winding+=changes[n++][1]
      const k=i+W*j
      const d=Math.round(Math.sqrt(dist2[k])/(rate*distanceUnit))
      sdf[k]=128+(winding?-d:d)
      if(winding)inside++
      if(d<=25)contact++
    }
    // Street foundations extend past the water atlas. Check the full scanline,
    // including the cut returning to land beyond the final texel.
    while(n<changes.length)winding+=changes[n++][1]
    if(winding!==0)unclosed++
  }
  // Independent subpixel samples on long planar segments. An edge buried
  // behind another stone may be negative on both sides. Only test exposed
  // straight cuts with unambiguous interior and exterior samples.
  function read(x,z){
    const i=Math.floor(x),j=Math.floor(z),a=x-i,b=z-j,k=W*j+i
    return ((1-b)*((1-a)*sdf[k]+a*sdf[k+1])+b*((1-a)*sdf[k+W]+a*sdf[k+W+1])-128)*distanceUnit
  }
  const errors=[]
  for(const [a,b,c,d] of sections){
    const length=Math.hypot(c-a,d-b)
    if(length<4)continue
    const nx=(d-b)/length,nz=(a-c)/length
    for(let i=1.8;i<length-1.8;i+=.37){
      const x=a-i*nz,z=b+i*nx
      if(x<1||z<1||x>=W-2||z>=H-2)continue
      const v1=read(x+nx,z+nz),v2=read(x-nx,z-nz)
      if(Math.max(v1,v2)<.056||Math.min(v1,v2)>-.056)continue
      errors.push(Math.abs(read(x,z))*1000)
    }
  }
  errors.sort((a,b)=>a-b)
  return {sdf,summary:{parts,total:sections.length,inside,contact,unclosed,exposed:errors.length,
    rmsMM:Math.sqrt(errors.reduce((n,a)=>n+a*a,0)/errors.length),p99MM:errors[Math.floor(.99*errors.length)],maxMM:errors.at(-1)}}
}

// Store depth in the green channel. The wide slope is a visual estimate,
// constrained locally by the bearing points of real stones and plant roots.
// The plane through the sampled bed must intersect each submerged footing.
function fitBed(scene,rgba){
  const previous=new Uint8Array(W*H),v=new T.Vector3(),matrix=new T.Matrix4()
  for(let i=0;i<previous.length;i++){
    const slope=T.MathUtils.smoothstep(rgba[i*4+1]/255,.045,.715)
    previous[i]=rgba[4*i+1]=Math.round(255*1.27*slope/1.68)
  }
  const footings=[]
  function seat(x,y,z,span){
    if(y>=waterY)return
    const cx=(x-X)*rate-.5,cz=(z-Z)*rate-.5
    const radius=span*rate
    const shallow=Math.min(254,Math.ceil(255*(1-(waterY-y-.027)/1.68)))
    const left=Math.max(0,Math.floor(cx-radius))
    const right=Math.min(W-1,Math.ceil(cx+radius))
    const top=Math.max(0,Math.floor(cz-radius))
    const bottom=Math.min(H-1,Math.ceil(cz+radius))
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const d=Math.hypot(cx-i,cz-j)
      if(d>=radius)continue
      const k=j*W+i
      const fade=T.MathUtils.smoothstep(d,1.54,radius)
      const target=Math.round(shallow+(previous[k]-shallow)*fade)
      rgba[k*4+1]=Math.max(rgba[k*4+1],target)
    }
    footings.push([cx,cz,y])
  }
  scene.traverse(o=>{
    if(!o.isInstancedMesh||!['叠石与驳岸','岸脚碎石','太湖石','临水菖蒲'].includes(o.name))return
    const attr=o.geometry.attributes.position
    const reed=o.name==='临水菖蒲'
    let low=0
    for(let i=1;i<attr.count;i++)if(attr.getY(i)<attr.getY(low))low=i
    for(let j=0;j<o.count;j++){
      o.getMatrixAt(j,matrix)
      matrix.premultiply(o.matrixWorld)
      const w=matrix.elements
      if(w[13]>=0&&!inPond(w[12],w[14]))continue
      const spread=Math.hypot(w[0],w[2])
      const span=.32+Math.min(.85,spread*.8)
      v.fromBufferAttribute(attr,low).applyMatrix4(matrix)
      if(v.y>=waterY)continue
      seat(v.x,v.y,v.z,reed?.51:span)
      if(reed){
        // A fan carries many individual blades, distributed around a rhizome.
        // The bed should also extend beneath the outlying blades.
        seat(w[12],w[13],w[14],.63)
        for(let i=0;i<attr.count;i++){
          if(i===low||attr.getY(i)>attr.getY(low)+.002)continue
          v.fromBufferAttribute(attr,i).applyMatrix4(matrix)
          seat(v.x,v.y,v.z,.43)
        }
      }
    }
  })
  let clearance=-Infinity
  for(const [x,z,y] of footings){
    const i=Math.floor(x),j=Math.floor(z)
    const at=(x,z)=>waterY-1.68*(1-rgba[(x+z*W)*4+1]/255)
    const a=x-i,b=z-j
    const bed=(1-b)*((1-a)*at(i,j)+a*at(i+1,j))+b*((1-a)*at(i,j+1)+a*at(i+1,j+1))
    clearance=Math.max(clearance,y-bed)
  }
  return {footings:footings.length,highestGap:clearance}
}

export function bakeShore(scene){
  const {sdf,summary}=section(scene)
  const canvas=()=>{
    const c=document.createElement('canvas')
    c.width=W;c.height=H
    return c.getContext('2d',{willReadFrequently:true})
  }
  const stamp=canvas(),field=canvas()
  const world=()=>stamp.setTransform(rate,0,0,rate,-X*rate,-Z*rate)
  function outline(points){
    for(const [i,[x,z]] of points.entries())i?stamp.lineTo(x,z):stamp.moveTo(x,z)
    stamp.closePath()
  }
  function blur(m,w){
    field.filter='blur('+m*rate+'px)'
    field.globalAlpha=w
    field.drawImage(stamp.canvas,0,0)
  }
  const cells=new Uint8Array(W*H*4)
  function collect(channel){
    const buf=field.getImageData(0,0,W,H).data
    for(let i=0;i<sdf.length;i++)cells[4*i+channel]=buf[4*i+3]
    field.clearRect(0,0,W,H)
  }
  // The bed rises only at solid banks and footings. A bridge open to the
  // water below must not generate a 2 m wide bar of shallow gravel.
  const img=stamp.createImageData(W,H)
  for(let i=0;i<sdf.length;i++){
    cells[4*i+3]=sdf[i]
    img.data[4*i+3]=Math.min(255,Math.max(0,Math.round(127.5+(128-sdf[i])*255*distanceUnit*rate)))
  }
  stamp.putImageData(img,0,0)
  world()
  stamp.beginPath()
  stamp.rect(X,Z,W/rate,H/rate)
  for(const ring of [...ponds,...islets])outline(ring)
  stamp.fill('evenodd')
  blur(2.1,.77)
  blur(.82,.58)
  collect(1)
  blur(.105,1)
  collect(2)
  // Broad sky occlusion still includes the overhead deck and the leaves.
  for(const [x,z,w,d] of surfaces)stamp.fillRect(x-w/2,z-d/2,w,d)
  for(const [x,z,u,v] of bridgeSlabs)stamp.fillRect(x-u,z-v,2*u,2*v)
  for(const {x,z,w,d} of estateBuildings)stamp.fillRect(x-w/2,z-d/2,w,d)
  stamp.beginPath()
  outline(pavilion)
  stamp.fill()
  stamp.fillRect(7.62,-10.2,2,1.6)
  blur(1.21,.65)
  blur(.27,.75)
  blur(.068,.54)
  stamp.resetTransform()
  stamp.clearRect(0,0,W,H)
  world()
  stamp.beginPath()
  const m=new T.Matrix4()
  let pads=0
  scene.traverse(obj=>{
    if(!obj.isInstancedMesh||!/^lotus-(pad|lilyPad|rim|curl)$/.test(obj.name))return
    for(let i=0;i<obj.count;i++){
      obj.getMatrixAt(i,m)
      m.premultiply(obj.matrixWorld)
      const v=m.elements
      if(v[13]-waterY>.47)continue
      const a=Math.hypot(v[0],v[2])*.94,b=Math.hypot(v[8],v[10])*.94
      stamp.moveTo(v[12]+a,v[14])
      stamp.ellipse(v[12],v[14],a,b,Math.atan2(v[2],v[0]),0,Math.PI*2)
      stamp.closePath()
      pads++
    }
  })
  stamp.fill()
  blur(.17,.53)
  blur(.047,.46)
  collect(0)
  const terrace=fitBed(scene,cells)
  return {cells,summary:{...summary,pads,...terrace}}
}
