import * as T from 'three'
import { bounds,partitions,passages,waveWay } from './plan.js'
import { surface } from './surfaces.js'
import { tabletFace } from './inscriptions.js'
import {mineralFinish} from './lime.js'

const pi = Math.PI
const { sin, cos, abs } = Math
const vec = (x, y, z) => new T.Vector3(x, y, z)
const tile = 0x454d50, ink = 0x30383a
const wood = 0x633328, lacquer = 0x773e30

// Fine chestnut fibres visible through the old lacquer on the covered walk.
function timberGrain() {
  const size = 512
  const pixels = new Uint8Array(size * size * 4)
  let seed = 1331
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296)
  const noise = Float32Array.from({ length: size * size }, rand)
  const grain = (x, y, n, rows=n) => {
    const f = x * n / size, g = y * n / size
    const u = Math.floor(f), v = Math.floor(g)
    const at = (i, j) => noise[(j % rows) * size + i % n]
    const a = T.MathUtils.lerp(at(u, v), at(u + 1, v), f - u)
    const b = T.MathUtils.lerp(at(u, v + 1), at(u + 1, v + 1), f - u)
    return T.MathUtils.lerp(a, b, g - v)
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = 4 * (x + size * y)
    const warp=grain(x,y,4)-.5
    const u=x+size+warp*11.2+3.9*grain(x,y,8)
    const line=grain(u,y*.0625,256,16)
    const pore=Math.max(0,(line-.63)*2.28)
    const waves=.5+.5*cos(30*pi*u/size+10*grain(u,y*.125,32,4))
    const pigment=grain(x,y,8)*.43+grain(u,y*.125,64,8)*.31+.26*waves
    const tone=Math.min(254,134+102*pigment+18*rand()-67*pore+19*line)
    pixels.set([tone,tone-17*pore+7*warp,tone-26*pore+10*warp,255],index)
  }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// Shared, indexed batches per wall allow the renderer to cull the far enclosures.
function batch(group, material) {
  const xyz = [], uv = [], rgb = [], indices = [], pairs = []
  const clay=[]
  let part=0
  function tiles(){part=1}
  function smooth(i,j){ pairs.push(i,j) }
  const tint = new T.Color()
  function vertex(p, color, level = 1) {
    const i = xyz.length / 3
    xyz.push(p.x, p.y, p.z)
    if(material.name==='granite')clay.push(part)
    // Use an affine, metre-based projection even on the crest. Mapping every
    // high point to V=1 collapses triangles between adjacent sloping tiles.
    if (material.name==='lime') uv.push(p.x / 5.15,(p.y - .31) / 3.52)
    else if(material.name==='ashlar') uv.push(p.x * 1.735,p.y * 2.91+.011)
    else if(material.name==='granite') uv.push(p.x+p.z*.85,p.y+p.z*.41)
    else uv.push((p.x + p.z * .2) * .5, (p.y + p.z * .06) * .5)
    tint.set(color).multiplyScalar(level)
    if(material.name==='ashlar'){
      const damp=1-T.MathUtils.smoothstep(p.y,-.025,.25)
      tint.r*=1-.53*damp
      tint.g*=1-.43*damp
      tint.b*=1-.59*damp
    }
    rgb.push(tint.r, tint.g, tint.b)
    return i
  }
  function quad(a, b, c, d, color, l = 1, h = 1, atlas) {
    const i = vertex(a, color, l)
    vertex(b, color, l)
    vertex(c, color, h)
    vertex(d, color, h)
    if(atlas){
      for(let n=0;n<8;n++)uv[2*i+n]=atlas[n]
    }else if(material.name==='granite'||material.name==='ashlar'){
      const brick=material.name==='ashlar'
      const u=b.clone().sub(a).cross(d.clone().sub(a))
      const n=abs(u.x)>abs(u.z)?'x':'z'
      const side=abs(u.y)>abs(u[n])?'y':n
      let k=i*2
      for(const p of [a,b,c,d]){
        uv[k++]=(side==='x'?p.z:p.x)*(brick?1.735:1)
        uv[k++]=(side==='y'?p.z:p.y)*(brick?2.91:1)+(brick?.011:0)
      }
    }else if(material.name==='chestnut'){
      const p=b.distanceToSquared(a)>d.distanceToSquared(a)?b:d
      const axis=abs(p.x-a.x)>abs(p.y-a.y)?'x':'y'
      const along=abs(p.z-a.z)>abs(p[axis]-a[axis])?'z':axis
      let k=i*2
      for(const q of [a,b,c,d]){
        uv[k++]=along==='y'?(q.x+.83*q.z):along==='x'?(q.y+.7*q.z):(q.y+.66*q.x)
        uv[k++]=q[along]*.68
      }
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    return i
  }
  function bar(a, b, width, depth, color, sides = 4) {
    const axis = b.clone().sub(a).normalize()
    const ref = abs(axis.z) > .99 ? vec(1,0,0) : vec(0,0,1)
    const u = ref.cross(axis).normalize().multiplyScalar(width / 2)
    const v = axis.clone().cross(u).normalize().multiplyScalar(depth / 2)
    const offset = sides === 4 ? pi / 4 : 0
    const scale = sides === 4 ? Math.SQRT2 : 1
    const lo = [], hi = []
    for (let i = 0; i < sides; i++) {
      const t = offset + 2 * pi * i / sides
      const r = u.clone().multiplyScalar(cos(t) * scale).addScaledVector(v, sin(t) * scale)
      lo.push(a.clone().add(r))
      hi.push(b.clone().add(r))
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      const k=quad(lo[i], lo[j], hi[j], hi[i], color)
      if(sides>4){
        const previous=k+(i===0?sides-1:-1)*4
        smooth(k,previous+1)
        smooth(k+3,previous+2)
      }
    }
    for (const ring of [lo.reverse(),hi]) {
      const start = xyz.length / 3
      for(const p of ring){
        const k=vertex(p,color)
        if(material.name==='ashlar')uv[2*k]=p.z*1.735
        else if(material.name==='granite'||material.name==='chestnut'){
          uv[2*k]=p.dot(u)*2/width
          uv[2*k+1]=p.dot(v)*2/depth
        }
      }
      for (let i = 1; i < sides - 1; i++) indices.push(start,start+i,start+i+1)
    }
  }
  function rib(a,b,width,sign,tip=false){
    // Fired half-round cover tiles. The recessed throat shares the inner
    // edge of the rim so a view from below cannot see sky between layers.
    part=2
    const r=width*.5
    const tone=sin(a.x*22.73+3.1*sign)>.43?0x515657:0x474e52
    const profile=(p,j,k=1,d=0)=>vec(p.x-r*cos(j*pi/4)*k,p.y+r*sin(j*pi/4)*k,p.z+d*sign)
    for(let j=0;j<4;j++){
      quad(profile(a,j),profile(a,j+1),profile(b,j+1),profile(b,j),tone,.93,1.09)
    }
    part=1
    if(!tip)return
    part=3
    // The outer arris has lost a few millimetres of fired clay. A
    // separate inner wall returns into the darker recessed throat.
    const die=.68+.024*cos(b.x*37.05+sign)
    const bead=j=>profile(b,j,.895,.0028+.0007*cos(2.34*j+b.x*42.07))
    const throat=j=>profile(b,j,die,.0012)
    const mouth=j=>profile(b,j,die*.94,-.012)
    const stain=.94+.05*sin(71*b.x)
    for(let j=0;j<4;j++){
      quad(profile(b,j),profile(b,j+1),bead(j+1),bead(j),0x81817c,stain,1.02)
      quad(bead(j),bead(j+1),throat(j+1),throat(j),0x747974,stain,.78)
      quad(throat(j),throat(j+1),mouth(j+1),mouth(j),0x474e4e,stain,.51)
    }
    const i=xyz.length/3
    for(let j=0;j<5;j++){
      const p=mouth(j),k=vertex(p,0x222729,j===2?.81:.91)
      uv[2*k]=p.x
      uv[2*k+1]=p.y
    }
    indices.push(i,i+1,i+2,i,i+2,i+3,i,i+3,i+4)
    part=1
  }
  function drip(a,b,side,depth,backHeight=0){
    // A folded lip returns into the fascia instead of hovering beyond it.
    part=4
    const at=(v,h,d=0)=>vec(a.x+(b.x-a.x)*v,a.y+(b.y-a.y)*v+h,a.z+d*side)
    const tint=.93+.09*cos(a.x*37.36)
    const y=-.074-.005*sin(a.x*97.18)
    quad(at(0,backHeight,-depth),at(1,backHeight,-depth),at(1,0),at(0,0),0x484f51)
    quad(at(0,0),at(1,0),at(.98,-.014,.002),at(.02,-.014,.002),0x626966,.92,tint)
    quad(at(.02,-.014,.002),at(.98,-.014,.002),at(.94,-.024,.006),at(.06,-.024,.006),0x828582,tint,.91)
    quad(at(.06,-.024,.006),at(.94,-.024,.006),at(.69,-.058,.005),at(.31,-.058,.005),0x444b4b,.72,tint)
    quad(at(.31,-.058,.005),at(.69,-.058,.005),at(.56,y,.003),at(.44,y,.003),0x393f42,tint,.84)
    quad(at(.44,y,.003),at(.56,y,.003),at(.68,-.052,-.029),at(.32,-.052,-.029),0x2f383a)
    for(const k of [-1,1]){
      const x=(d,h,r)=>at(.5+k*d,h,r)
      quad(x(.44,-.024,.006),x(.19,-.058,.005),x(.18,-.052,-.029),x(.469,-.018,-.028),0x494e49,1.04,.61)
      const triangle=xyz.length/3
      for(const p of [x(.19,-.058,.005),x(.06,y,.003),x(.18,-.052,-.029)]){
        const j=vertex(p,0x333937,p.z*side-a.z*side<0?.55:.87)
        uv[2*j]=p.z
        uv[2*j+1]=p.y
      }
      indices.push(triangle,triangle+1,triangle+2)
    }
    part=1
  }
  function box(x, y, z, w, h, d, color) {
    bar(vec(x - w/2,y,z), vec(x + w/2,y,z), h, d, color)
  }
  function face(contour, holes, z, color) {
    const polygons = [contour, ...holes].map(list => list.map(([x,y]) => new T.Vector2(x,y)))
    const tris = T.ShapeUtils.triangulateShape(polygons[0], polygons.slice(1))
    const start = xyz.length / 3
    for (const {x,y} of polygons.flat()) vertex(vec(x,y,z),color, Math.min(1.05, .77 + y * .26))
    // The triangulator can return collinear points when several openings
    // share a symmetry axis. Test the actual Float32 positions on the GPU.
    const {fround}=Math
    for(const [a,b,c] of tris){
      const i=3*(start+a),j=3*(start+b),k=3*(start+c)
      const x=fround(xyz[i]),y=fround(xyz[i+1])
      const area=(fround(xyz[j])-x)*(fround(xyz[k+1])-y)-(fround(xyz[k])-x)*(fround(xyz[j+1])-y)
      if(abs(area)>2e-11)indices.push(a+start,(z>0?b:c)+start,(z>0?c:b)+start)
    }
  }
  function polygon(points,color,across){
    const loop=points.map(p=>new T.Vector2(across?p.z:p.x,p.y))
    const offset=xyz.length/3
    for(const p of points){
      const k=vertex(p,color)
      uv[2*k]=p.y
      uv[2*k+1]=across?p.z:p.x
    }
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(loop,[]))indices.push(a+offset,b+offset,c+offset)
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    // Smooth around the circumference without softening the arris between
    // steps. Separate UVs are retained either side of the wrapped seam.
    const normals=g.attributes.normal
    const a=new T.Vector3(),b=new T.Vector3()
    for(let k=0;k<pairs.length;k+=2){
      const i=pairs[k],j=pairs[k+1]
      a.fromBufferAttribute(normals,i).add(b.fromBufferAttribute(normals,j)).normalize()
      normals.setXYZ(i,a.x,a.y,a.z)
      normals.setXYZ(j,a.x,a.y,a.z)
    }
    // Keep world positions and UVs at full precision. Linear colours and
    // unit vectors only need 16 bits, except the lime highlights above 1.
    const n=normals.array
    const packed=new Int16Array(n.length)
    for(let i=0;i<n.length;i++)packed[i]=Math.round(n[i]*32767)
    g.setAttribute('normal',new T.BufferAttribute(packed,3,true))
    if(clay.length)g.setAttribute('clayPart',new T.Uint8BufferAttribute(clay,1))
    if(material.name==='lime')g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    else{
      const color=new Uint16Array(rgb.length)
      for(let i=0;i<rgb.length;i++)color[i]=Math.round(T.MathUtils.clamp(rgb[i],0,1)*65535)
      g.setAttribute('color',new T.BufferAttribute(color,3,true))
    }
    const mesh = new T.Mesh(g, material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return { box, bar, quad, face, finish, rib, drip, polygon, smooth, tiles }
}

function inscription(group,x){
  if(typeof document==='undefined')return
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=256
  const c=canvas.getContext('2d',{willReadFrequently:true})
  c.fillStyle='#484b48'
  c.fillRect(0,0,1024,256)
  c.strokeStyle='#a5a69a'
  c.lineWidth=4
  c.strokeRect(14,14,996,228)
  c.lineWidth=1.8
  c.strokeRect(24,24,976,208)
  c.textBaseline='alphabetic'
  c.font='172px KaiTi,STKaiti,"Kaiti SC",FangSong,"Noto Serif CJK SC",SimSun,serif'
  c.lineJoin='round'
  for(const [i,ch] of [...'天洞有别'].entries()){
    const m=c.measureText(ch)
    const u=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2
    const v=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2
    const phase=ch.codePointAt(0)*.27
    c.save()
    c.translate(194+i*212,129+1.65*cos(phase))
    c.rotate(.011*sin(phase))
    c.scale(1+.024*sin(phase),1.046)
    c.lineWidth=5.3
    c.strokeStyle='#222521'
    c.strokeText(ch,u-1,v-1.5)
    c.lineWidth=2.8
    c.fillStyle=c.strokeStyle='#dfdbc8'
    c.fillText(ch,u,v)
    c.strokeText(ch,u,v)
    c.restore()
  }
  // Mineral bloom and fine pitting continue over the pale incised strokes.
  const grain=c.getImageData(0,0,1024,256),rgb=grain.data
  let seed=561
  for(let i=0;i<1024;i++){
    const run=cos(i*.073)+.7*sin(i*.12)+.6*sin(i*.29)
    for(let j=0;j<256;j++){
      const k=4*(j*1024+i)
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const n=seed/4294967296
      const pore=(n-.5)*18+(n<.028?-24:n>.98?21:0)
      const edge=1-T.MathUtils.smoothstep(Math.min(i,1023-i,j,255-j),1,32)
      const stain=2.1*run+2.8*cos(i*.023+j*.051)+1.9*sin(i*.081-j*.062)
      const loss=rgb[k+1]>144&&n<.043?34:0
      const delta=pore+stain-loss-12*edge
      rgb[k]+=delta
      rgb[k+1]+=delta
      rgb[k+2]+=delta
    }
  }
  c.putImageData(grain,0,0)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  const mat=new T.MeshStandardMaterial({name:'门额 · 别有洞天',map,bumpMap:map,bumpScale:-.19,roughness:.91})
  const face=tabletFace(1.8,.45)
  for(const sign of [-1,1]){
    const label=new T.Mesh(face,mat)
    label.position.set(x,3.07,sign*.32)
    label.rotation.y=sign<0?pi:0
    label.castShadow=label.receiveShadow=true
    group.add(label)
  }
}

function opening(batch, shape, rimWidth) {
  const closed = shape.at(-1) === shape[0]
  const sections = shape.map(([x,y],i) => {
    const [prevX,prevY] = shape[i-1] || (closed ? shape.at(-2) : shape[i])
    const [nextX,nextY] = shape[i+1] || (closed ? shape[1] : shape[i])
    const len = Math.hypot(nextX-prevX,nextY-prevY)
    const point = (t,z) => vec(x-(nextY-prevY)*rimWidth*t/len, y+(nextX-prevX)*rimWidth*t/len,z)
    return point
  })
  // Stretch the UV strip out along the arch. Projecting every reveal
  // onto one fixed plane collapses the tangents on the sloping jambs.
  const field=[0x656965,0x626864,0x676d69,0x646a69,0x666b6e,0x5f6667,0x666c6e]
  let arc=0
  for (let i = 1; i < shape.length; i++) {
    const p=sections[i-1],q=sections[i],order=closed?-1:1
    const length=Math.hypot(shape[i][0]-shape[i-1][0],shape[i][1]-shape[i-1][1])
    const at=(u,r,z)=>p(r*order,z).lerp(q(r*order,z),u)
    const tone=field[(i*3+Math.floor(i/3))%field.length]
    const weather=.93+.07*cos(i*.686+shape[i][0])
    const split=Math.min(.054,(.0018+.00043*sin(i*1.07))/length)
    const chamfer=split+Math.min(.051,.0022/length)
    const s=arc+.43*sin(i*2.17),t=.54*cos(i*.673)
    const rectangle=(a,b,c,d)=>[a,c,b,c,b,d,a,d]
    const reveal=(u,v,z,w,lo,hi,c,k)=>{
      batch.quad(at(u,-.5+lo,z),at(v,-.5+hi,z),at(v,-.5+hi,w),at(u,-.5+lo,w),c,k,k,
        rectangle(s+u*length,s+v*length,t+z,t+w))
    }
    const cut=closed?.025:.017
    const mortar=0x84837b
    reveal(0,split,-.217,.217,cut,cut,mortar,.87)
    reveal(split,chamfer,-.217,.217,cut,0,tone,.75)
    reveal(chamfer,1-chamfer,-.217,.217,0,0,tone,.92*weather)
    reveal(1-chamfer,1-split,-.217,.217,0,cut,tone,.83)
    reveal(1-split,1,-.217,.217,cut,cut,mortar,.89)
    for (const sign of [-1,1]) {
      const course=(a,z,b,w,c,u=0,v=1,lo=0,hi=0,light=1)=>{
        const r=t+a*rimWidth+z,d=r+Math.hypot((b-a)*rimWidth,w-z)
        batch.quad(at(u,a,(z+lo)*sign),at(v,a,(z+hi)*sign),at(v,b,(w+hi)*sign),at(u,b,(w+lo)*sign),
          c,light,light,rectangle(s+u*length,s+v*length,r,d))
      }
      course(-.5,.217,-.437,.231,0x757a77)
      course(-.437,.231,-.371,.231,0x505756)
      course(-.371,.231,-.33,.226,0x494f4d)
      course(-.33,.226,.30,.226,tone,chamfer,1-chamfer,0,0,weather)
      course(-.33,.226,.30,.226,mortar,0,split,-.003,-.003)
      course(-.33,.226,.30,.226,mortar,1-split,1,-.003,-.003)
      course(-.33,.226,.30,.226,tone,split,chamfer,-.003,0,.72)
      course(-.33,.226,.30,.226,tone,1-chamfer,1-split,0,-.003,1.11)
      course(.30,.226,.345,.238,0x4d5351)
      course(.345,.238,.45,.238,0x7f8683)
      course(.45,.238,.5,.228,0x666c6a)
      course(.5,.228,.5,.174,0x444947)
    }
    arc+=length
  }
}

// Pierce one continuous fired-clay screen. Recesses on both faces follow
// the same apertures, so intersecting bars cannot leave overlapping end faces.
function insetCell(points,width){
  const direction=(a,b)=>{
    const x=b[0]-a[0],y=b[1]-a[1],n=Math.hypot(x,y)
    return [x/n,y/n]
  }
  return points.map(([x,y],i)=>{
    const p=points[i]
    const [a,b]=direction(points.at(i-1),p),[u,v]=direction(p,points[(i+1)%points.length])
    const m=width/Math.max(.285,1+a*u+b*v)
    return [x-(b+v)*m,y+(a+u)*m]
  })
}
function icePattern(x){
  // A fractured ice design. Cut near-equilateral shards and the occasional
  // quadrilateral to fit the eight sides, omitting small pieces at the rim.
  const edge=.697*cos(pi/8),cells=[]
  const phase=.147+.026*x
  const node=(i,j)=>{
    const u=.324*(i+.5*(j&1))+.043*sin(51.2*i+7*j+x)
    const v=.277*j+.072*sin(3.48*i+4.13*j+x)
    return [u*cos(phase)-v*sin(phase),v*cos(phase)+u*sin(phase)]
  }
  function clip(cell){
    for(let k=0;k<8;k++){
      const a=k*pi/4
      const dist=([u,v])=>edge-u*cos(a)-v*sin(a)
      const next=[]
      for(let j=0;j<cell.length;j++){
        const p=cell.at(j-1),q=cell[j]
        const s=dist(p),t=dist(q)
        if(s*t<0){
          const f=s/(s-t)
          next.push([p[0]+f*(q[0]-p[0]),p[1]+f*(q[1]-p[1])])
        }
        if(t>=0)next.push(q)
      }
      cell=next
    }
    cell=cell.filter(([u,v],i)=>Math.hypot(u-cell.at(i-1)[0],v-cell.at(i-1)[1])>.053)
    if(cell.length<3)return
    const area=cell.reduce((s,[u,v],i)=>s+v*cell.at(i-1)[0]-u*cell.at(i-1)[1],0)*.5
    if(area>.013)cells.push(cell)
  }
  for(let j=-3;j<3;j++)for(let i=-4;i<4;i++){
    const a=node(i,j),b=node(i+1,j),c=node(i+1,j+1),d=node(i,j+1)
    if(sin(5*i+3*j+x)>.35)clip([a,b,c,d])
    else if(j&1){clip([a,b,c]);clip([a,c,d])}
    else{clip([a,b,d]);clip([b,c,d])}
  }
  return cells
}
function flowerPattern(x,type){
  const petals=type===2?4:x<0?6:8
  const span=2*pi/petals
  const at=(r,t)=>[r*cos(t),r*sin(t)]
  const rosette=t=>type===2?.368+.173*cos(t*2)**2:.384+.168*sin(t*petals*.5)**2
  const rim=t=>type===2?.631+.079*cos(4*t):.676
  const curve=(start,size,n,f)=>Array.from({length:n+1},(_,k)=>{
    const t=start+size*k/n
    return at(f(t),t)
  })
  const count=type===2?14:petals===6?12:10
  const lobes=type===2?14:8
  const coreSteps=Math.ceil(30/petals)
  const offset=type===2?-span/2:0
  const core=()=>type===2?.184:.171
  const heart=curve(offset,2*pi,petals*coreSteps,core).slice(0,-1)
  const cells=[heart]
  for(let i=0;i<petals;i++){
    const u=i*span+offset,v=u-.5*span
    cells.push([...curve(u,span,count,rosette),...curve(u,span,coreSteps,core).reverse()])
    cells.push([...curve(v,span,lobes,rim),...curve(v,span,count,rosette).reverse()])
  }
  return cells
}

function tracery(batch,x,type){
  const y=1.56,radius=.74,shape=[]
  const count=[40,8,48][type]
  for(let i=0;i<count;i++){
    const a=2*pi*i/count+(type===1?pi/8:0)
    const r=type===2?radius*(.93+.11*cos(4*a)):radius
    shape.push([x+r*cos(a),y+r*sin(a)])
  }
  opening(batch,[...shape,shape[0]],.095)
  const cells=type===1?icePattern(x):flowerPattern(x,type)
  const distance=type===1?.018:type===2?.024:.021
  const holes=[]
  for(const cell of cells){
    const inner=insetCell(cell,distance),mouth=insetCell(cell,distance-.0055)
    const along=([u,v],z)=>vec(x+u,y+v,z)
    const contour=mouth.map(([u,v])=>[x+u,y+v])
    holes.push(contour)
    let length=0
    for(let i=0;i<cell.length;i++){
      const j=(i+1)%cell.length
      const a=inner[i],b=inner[j]
      const next=length+Math.hypot(a[0]-b[0],a[1]-b[1])
      batch.quad(along(a,-.046),along(b,-.046),along(b,.046),along(a,.046),0x686f69,.87,.93,
        [length,-.046,next,-.046,next,.046,length,.046])
      for(const s of [-1,1]){
        batch.quad(along(a,.046*s),along(b,.046*s),along(mouth[j],.053*s),along(mouth[i],.053*s),
          0x93978c,.86,.99)
      }
      length=next
    }
  }
  for(const side of [-1,1])batch.face(shape,holes,.053*side,0x797f78)
  return shape
}

// A strip has an invariant vertical profile. Raking short cuboids along
// a climbing eave leaves wedge-shaped openings at every change of pitch.
function strip(g,a,b,section,side=1,across=false,cap=false){
  const ring=p=>section.map(([d,h])=>across?
    vec(p.x+d*side,p.y+h,p.z):vec(p.x,p.y+h,p.z+d*side))
  const start=ring(a),end=ring(b)
  for(let i=0;i<section.length;i++){
    const j=(i+1)%section.length
    g.quad(start[i],end[i],end[j],start[j],section[i][2])
  }
  if(cap)g.polygon(end,ink,!across)
  if(cap==='both')g.polygon(start,ink,!across)
}
const capBase=[[-.275,-.055,0x38403f],[.275,-.055,tile],[.275,.054,tile],[-.275,.054,tile]]
const capRidge=[[-.06,-.042,ink],[.06,-.042,ink],[.06,.026,0x576062],[.043,.044,tile],
  [-.043,.044,0x515557],[-.06,.026,ink]]
const capTrim=[[-.239,-.027,0x505751],[.239,-.027,0x717774],[.239,.027,tile],[-.239,.027,0x717774]]
const capEdge=[[-.035,-.041,0x303839],[.021,-.041,0x4c5351],[.033,-.029,ink],
  [.033,.038,tile],[-.035,.038,ink]]
const plaqueHood=[[.156,-.049,0x4e5352],[.292,-.049,0x636863],[.309,-.036,0x80817b],
  [.309,-.026,0x444e4b],[.329,-.024,0x686d6a],[.342,-.014,0x7b807a],
  [.342,.024,0x97998f],[.336,.031,0x898b83],[.156,.04,ink]]
const plaqueSill=[[.157,-.027,0x4e5352],[.27,-.027,0x5b605c],[.282,-.016,0x696f6c],
  [.282,-.008,0x4c5351],[.304,-.005,0x777c76],[.304,.012,0x93948b],
  [.299,.017,0x777974],[.157,.017,0x646a65]]

// The outer walk only exposes the inboard row. A shallower, three-facet
// tile shares the masonry batch and catches light on the lip and trough.
function perimeterTiles(wall,start,end,side){
  const width=(end.x-start.x)/6
  const slope=(end.y-start.y)/(end.x-start.x)
  const at=(d,h,z)=>vec(start.x+d,start.y+d*slope+h,side*z)
  for(let i=0;i<6;i++){
    const s=i*width
    const shade=.94+.094*cos((start.x+s)*39)
    const high=.036+.0024*sin((start.x+s)*49)
    const shape=[[-.047,-.009],[-.022,high],[.022,high],[.047,-.009]]
    const front=shape.map(([x,y])=>at(s+x,y,.454))
    const back=shape.map(([x,y])=>at(s+x,y+.186,.052))
    for(let k=0;k<3;k++){
      wall.quad(back[k],back[k+1],front[k+1],front[k],k===1?0x515a5d:tile,shade,1.04)
    }
    wall.quad(front[0],front[3],front[2],front[1],0x777e7b,.121,shade)
    const p=(u,h,z)=>at(s+u*width,h,z)
    wall.quad(p(0,-.001,.415),p(1,-.001,.415),p(1,-.009,.454),p(0,-.009,.454),0x485055)
    wall.quad(p(0,-.009,.454),p(1,-.009,.454),p(.65,-.077,.432),p(.35,-.077,.432),0x565d5a,shade,.53)
  }
}

function enclosure(scene, world, panel, brick, lime, originX, originZ, alongZ, start, end, divider) {
  const group = new T.Group()
  group.position.set(originX,0,originZ)
  if (alongZ) group.rotation.y = -pi/2
  scene.add(group)
  const wall = batch(group,panel)
  const plinth = batch(group,brick)
  const peak = u => divider
    ? 2.93 + .20 * cos((u + 6) * .42) + .6 * Math.exp(-((u+6)**2) / 11)
    : 3.14 + .23 * sin(u * .28) + .08 * cos(u * .53)
  const wash = batch(group,lime)
  const cutouts = [], contour = [[start,-.08]]
  if (divider) {
    const f = Math.asin(1.08 / 1.56), gate = []
    for (let i = 0; i <= 72; i++) {
      const t = pi + f - i * (pi + 2*f) / 72
      gate.push([-6 + cos(t)*1.56, 1 + sin(t)*1.56])
    }
    contour.push(...gate)
    opening(wall,gate,.21)
    for (const side of [-1,1]) {
      wall.box(-6,3.07,.217*side,2.16,.63,.114,0x777d77)
      wall.box(-6,3.07,.272*side,1.88,.53,.092,ink)
      strip(wall,vec(-7.14,3.406,0),vec(-4.86,3.406,0),plaqueHood,side,false,'both')
      strip(wall,vec(-7.09,2.759,0),vec(-4.91,2.759,0),plaqueSill,side,false,'both')
      for(const s of [-1,1]){
        wall.box(-6+s*.97,3.07,.272*side,.023,.559,.054,0x969991)
        wall.box(-6,3.07+s*.282,.272*side,1.967,.02,.054,0x969991)
      }
    }
    inscription(group,-6)
    for (const [i,u] of [-32,-24,-18,-12,0,6,12,18,25,32].entries()) cutouts.push(tracery(wall,u,i % 3))
  }
  if(!divider&&end-start>=10&&Math.abs(originX)<120&&Math.abs(originZ)<105&&originZ!==-60&&originX!==184){
    const count=Math.min(4,Math.floor((end-start)/8.5))
    for(let i=1;i<=count;i++){
      const u=start+i*(end-start)/(count+1)
      if(peak(u)>2.76)cutouts.push(tracery(wall,u,Math.abs(Math.floor(u))%3))
    }
  }
  const runs = divider ? [[start,-7.47],[-4.53,end]] : [[start,end]]
  for (const [a,b] of runs) {
    const n = (a + b)/2
    if(divider){
      // Take each row to the arch. A vertical end under the springing
      // leaves two unpainted triangles of plaster below the arch stones.
      const endAt=(radius,y)=>Math.sqrt(radius*radius-(1-y)**2)
      const left=a===start
      const apron=(mesh,radius,y,h,d,color,k=1)=>{
        const row=(v,s)=>{
          const extent=endAt(radius,v)
          const u=left?[a,-6-extent]:[-6+extent,b]
          return u.map(x=>vec(x,v,d*s))
        }
        for(const sign of [-1,1]){
          const [u,v]=row(y,sign),[w,t]=row(h,sign)
          mesh.quad(u,v,t,w,color,k,k)
        }
      }
      const courses=[-.025,.034,.109,.207,.304,.371]
      for(let i=1;i<courses.length;i++)
        apron(plinth,1.584,courses[i-1],courses[i],.2185,0xc4c9c2)
      apron(wall,1.638,-.035,.057,.223,0x545953,.87)
      apron(wall,1.638,.057,.071,.222,0x646a63,.86)
      const u=left?a:-6+1.522,v=left?-6-1.522:b
      wall.box((u+v)/2,.381,0,v-u,.049,.455,0x434846)
      const count=Math.ceil((v-u)/1.06),span=(v-u)/count
      for(let i=0;i<count;i++){
        const x=u+(i+.5)*span
        const hue=[0x777e7b,0x707573,0x757977,0x6d7471,0x777973][i%5]
        wall.box(x,.404,0,span-.004,.049,.477,hue)
        wall.box(x,.431,0,span-.007,.011,.462,0x8c918b)
      }
    }else{
      plinth.box(n,.16,0,b-a,.42,.437,0xbfcbc9)
      wall.box(n,.381,0,b-a,.049,.455,0x424d4a)
      wall.box(n,.038,0,b-a,.076,.462,0x565d55)
      wall.box(n,.409,0,b-a,.065,.484,0x696d68)
    }
    if (divider) world.box(originX,n + (a === start ? .18 : -.18),.46,b-a+.36)
    else if (alongZ) world.box(originX,n,.46,b-a)
    else world.box(n,originZ,b-a,.46)
  }
  contour.push([end,-.08])
  wall.tiles()
  const steps = Math.ceil((end-start) / (divider ? .65 : 1.25))
  const dx = (end - start) / steps
  for (let i = steps; i >= 0; i--) {
    const x = start + i * dx, y = peak(x)
    contour.push([x,y])
    if (!i) break
    const x0 = x - dx, y0 = peak(x0)
    strip(wall,vec(x0,y0,0),vec(x,y,0),capBase)
    strip(wall,vec(x0,y0+.213,0),vec(x,y+.213,0),capRidge)
    if(divider)strip(wall,vec(x0,y0-.07,0),vec(x,y-.07,0),capTrim)
    for (const side of [-1,1]) {
      const lower = side * .4
      wall.quad(vec(x0,y0-.003,lower),vec(x,y-.003,lower),vec(x,y+.21,0),vec(x0,y0+.21,0),tile)
      strip(wall,vec(x0,y0-.035,lower),vec(x,y-.035,lower),capEdge,side)
      if(!divider&&side===(alongZ?Math.sign(originX):-Math.sign(originZ))){
        perimeterTiles(wall,vec(x0,y0,0),vec(x,y,0),side)
      }
      if (divider) for (let t=0;t<1;t+=.25) {
        const u = x0 + dx*t, h = y0*(1-t)+y*t
        const a=vec(u,h-.014,side*.444),b=vec(u+dx*.25,h-.014+(y-y0)*.25,side*.444)
        wall.rib(vec(u,h+.209,0),a,.092,side,true)
        wall.drip(a,b,side,.044,.011)
      }
    }
  }
  for (const s of [-1,1]) wash.face(contour,cutouts,s*.18,0xfffdf6)
  wash.finish()
  wall.finish()
  plinth.finish()
}

// Profile rings share a centre and edge heights. Only the end faces are
// capped, leaving no coincident discs at the transition between two courses.
function turned(g,x,z,rows,steps){
  const point=([y,r],a)=>vec(x+r*cos(a),y,z+r*sin(a))
  const phase=.235*sin(36.42*x+2.64*z),offset=.73*cos(x*.63+z*.41)
  for(let i=0;i<steps;i++){
    const a=i*2*pi/steps,b=(i+1)*2*pi/steps
    for(let j=1;j<rows.length;j++){
      const p=rows[j-1],q=rows[j],col=q[2]
      const s=i/steps+phase,t=(i+1)/steps+phase
      const w=p[0]+offset,h=q[0]+offset+(p[0]===q[0]?abs(q[1]-p[1]):0)
      const k=g.quad(point(p,a),point(q,a),point(q,b),point(p,b),col,q[3]??.94,1,
        [s,w,s,h,t,h,t,w])
      const prev=k+(i===0?steps-1:-1)*4*(rows.length-1)
      g.smooth(k,prev+3)
      g.smooth(k+1,prev+2)
    }
  }
  const p=rows.at(-1)
  const top=Array.from({length:steps},(_,i)=>point(p,i*2*pi/steps))
  for(let i=1;i<steps-1;i+=2)g.quad(top[0],top[i+2],top[i+1],top[i],p[2])
}
function post(g,stone,z,x,index){
  const grey=[0x737972,0x777b73,0x737978,0x747a76][index%4]
  turned(stone,z,x,[
    [-.014,.191],[.022,.202,0x515950],[.054,.202,0x676e66],
    [.066,.193,0x7a8177],[.073,.174,0x96988c],[.086,.169,0x545953],
    [.102,.176,grey],[.138,.18,grey],[.177,.174,grey],
    [.201,.164,0x777b74],[.211,.157,0x616960],[.218,.176,0x555c55],
    [.237,.179,grey],[.248,.17,0x9b9f91],[.257,.15,0x81877e],
    [.276,.145,0x5d655e],[.284,.155,grey],[.294,.147,0x94988d]
  ],20)
  const postHue=[0x723d30,0x67372d,0x703a2c,0x6b382b][index%4]
  turned(g,z,x,[
    [.289,.107],[.301,.119,0x3c3027],[.316,.119,0x463b31],
    [.321,.116,0x645546],[.347,.114,0x463732],[.352,.111,0x76604c],
    [.384,.111,0x563025],[1.12,.11,postHue],[2.276,.107,postHue],[2.71,.107,wood]
  ],28)
}

// Shallow, swept corner brackets beneath the tie beams. A narrow arris
// catches the light and the notch is cut through the entire thickness.
function shoulder(g,z,x,along,sign){
  const across=!along
  const points=across?
    [[.058,2.313],[.123,2.313],[.144,2.341],[.16,2.396],[.19,2.439],
     [.228,2.463],[.246,2.483],[.256,2.533],[.295,2.574],[.34,2.6],
     [.4,2.618],[.462,2.623],[.503,2.646],[.535,2.665],[.557,2.742],[.058,2.742]]:
    [[.061,2.23],[.129,2.23],[.147,2.266],[.153,2.306],[.174,2.343],
     [.215,2.369],[.256,2.379],[.27,2.419],[.29,2.448],[.328,2.472],
     [.375,2.479],[.407,2.491],[.421,2.511],[.454,2.526],
     [.557,2.531],[.589,2.566],[.604,2.583],[.061,2.583]]
  const half=across?.057:.048
  const inside=insetCell(points,.006)
  const p=([u,y],d)=>across?vec(z+d,y,x+sign*u):vec(z+sign*u,y,x+d)
  const shade=along?0x60362b:0x593124
  for(const s of [-1,1]){
    g.polygon(inside.map(v=>p(v,s*half)),shade,across)
    for(let k=0;k<inside.length;k++){
      const m=(k+1)%inside.length
      g.quad(p(inside[k],s*half),p(inside[m],s*half),
        p(points[m],s*(half-.006)),p(points[k],s*(half-.006)),0x714438)
      if(s>0)g.quad(p(points[k],half-.006),p(points[m],half-.006),
        p(points[m],.006-half),p(points[k],.006-half),0x49261c)
    }
  }
}

// The section of each rafter follows the same stations as the tiles.
// Sweep one piece through all four pitches, joining the bends at a shared
// cross-section so there are no open mitres when the player looks up.
function galleryRafter(g,path,x,sign){
  const section=[[-.03,0],[-.03,.057],[-.025,.062],[.025,.062],[.03,.057],[.03,0]]
  const ring=(p,extend=0)=>section.map(([u,v])=>vec(x+u,p.y-.093-v,p.z+extend*sign))
  const shades=[0x542c20,0x764537,0x552d22,0x714131,0x552b23]
  const phase=.76*sin(x*28)
  let last=ring(path(x,0)),len=0
  for(let j=1;j<=4;j++){
    const next=ring(path(x,j/4),j===4?.017:0)
    const end=len+last[0].distanceTo(next[0])
    for(let i=1;i<next.length;i++){
      const s=phase+i*.049,t=phase+(i-1)*.049
      g.quad(last[i-1],last[i],next[i],next[i-1],shades[i-1],.94,.99,
        [t,len,s,len,s,end,t,end])
    }
    last=next
    len=end
  }
  g.polygon(last,0x714536,false)
}

// Plane boards run along the walk. Narrow dark seams lie in the same
// surface and share their edges with the boards on either side.
function galleryBoards(g,path,start,end){
  const shades=[0x724232,0x693b2b,0x71402d,0x6a392a,0x683a2f,0x704031,0x6d3e30]
  for(let j=0;j<4;j++){
    const p=path(start,j/4),q=path(end,j/4),r=path(end,(j+1)/4),s=path(start,(j+1)/4)
    for(const v of [p,q,r,s])v.y-=.098
    const left=t=>p.clone().lerp(s,t),right=t=>q.clone().lerp(r,t)
    for(let k=0;k<3;k++){
      const a=k/3,b=(k+1)/3,c=b-.008
      const ix=j*3+k
      const shade=shades[ix*3%shades.length]
      const u=.43*sin(ix*45.2),v=u+.18,t=start*.54+u,w=end*.54+u
      g.quad(left(a),right(a),right(c),left(c),shade,.98,.88,[u,t,u,w,v,w,v,t])
      g.quad(left(c),right(c),right(b),left(b),0x38221b)
    }
  }
}

function galleryTie(g,x){
  const corners=[[-.071,2.715],[.071,2.715],[.078,2.723],[.078,2.92],
    [.067,2.931],[-.067,2.931],[-.078,2.92],[-.078,2.723]]
  const section=z=>corners.map(([u,y])=>vec(x+u,y,z))
  const a=section(-1.77),b=section(1.77)
  for(let i=0;i<corners.length;i++){
    const j=(i+1)%corners.length
    g.quad(a[i],a[j],b[j],b[i],i%2===0?wood:0x845040)
  }
  for(const end of [a,b])g.polygon(end,0x674132,false)
  g.box(x,3.177,0,.142,.568,.15,wood)
  g.box(x,3.41,0,.184,.061,.238,wood)
  g.box(x,3.372,0,.17,.018,.212,0x744336)
  g.box(x,3.063,0,.134,.109,1.673,lacquer)
  for(const s of [-1,1]){
    g.box(x,2.969,s*.554,.12,.101,.157,wood)
    g.box(x,2.99,s*.554,.144,.037,.203,0x764333)
  }
}

const galleryFascia=[[-.056,-.11,0x282a26],[.024,-.11,0x484d49],[.043,-.093,0x313739],
  [.043,-.078,0x555b58],[.037,-.072,0x373f42],[.037,0,tile],[-.056,.001,ink]]
const galleryRidge=[[-.09,-.056,ink],[.09,-.056,ink],[.09,.047,tile],[.065,.083,0x5e676a],
  [.035,.095,0x545c5e],[-.035,.095,0x5e676a],[-.065,.083,tile],[-.09,.047,ink]]
const galleryVerge=[[-.081,-.131,0x2b3030],[.057,-.131,0x464d4f],[.072,-.115,0x34383a],
  [.072,-.092,0x262f30],[.06,-.083,0x585f5e],[.06,.021,0x444b49],[.078,.031,0x676d69],
  [.078,.054,0x757a79],[.068,.063,0x363a3c],[.068,.09,0x51585b],[.044,.114,0x596162],
  [-.05,.114,0x464b4c],[-.081,.086,0x424949]]

function gallery(scene,world,panel,coping,sideWalk) {
  // Keep each bay, tie and line of rafters in real metres. Only the number
  // of clay channels changes with the length of a covered walk.
  const {name,axis=-34,mid=-5,count=200,columns}=sideWalk??{}
  const half=count*.095,left=-5-half,right=-5+half,offset=mid+5
  const span=2*half
  const group = new T.Group()
  group.userData.rainShelter = true
  if(name)group.name=name
  group.position.set(axis,0,offset)
  group.rotation.y = -pi / 2
  scene.add(group)
  const g = batch(group,panel)
  const roof = batch(group,coping)
  const posts = columns?.map(p=>p-offset)??[-23,-19,-15,-11,-8,-4,-2,2,5.5,8.5,11.65]
  for (const z of posts) {
    galleryTie(g,z)
    for (const side of [-1,1]) {
      const x = 1.38 * side
      world.circle(axis-x,z+offset,.198)
      post(g,roof,z,x,posts.indexOf(z)+(side>0?2:0))
      g.box(z,2.68,x,.339,.151,.338,wood)
      g.box(z,2.605,x,.312,.026,.296,0x754539)
      g.box(z,2.581,x,.26,.024,.261,0x502d23)
      g.box(z,2.56,x,.245,.023,.243,wood)
      g.box(z,2.592,x,.269,.008,.269,0x906c42)
      shoulder(g,z,x,false,-side)
      for(const s of [-1,1])shoulder(g,z,x,true,s)
    }
  }
  roof.tiles()
  g.bar(vec(left+.56,3.512,0),vec(right-.55,3.512,0),.17,.17,0x4b281e,14)
  for (const sign of [-1,1]) {
    const side = 1.38 * sign
    g.bar(vec(left+.55,3.158,.66*sign),vec(right-.55,3.158,.66*sign),.142,.142,0x4f281d,12)
    g.box(-5,2.89,side,span-1.09,.265,.204,wood)
    g.box(-5,2.563,side,span-1.57,.064,.112,wood)
    g.box(-5,2.528,side,span-1.58,.013,.128,0x744037)
    g.box(-5,2.753,side,span-1.17,.033,.155,0x502a20)
    g.box(-5,2.976,side,span-1.04,.022,.214,0x845138)
    g.box(-5,2.797,side,span-1.13,.013,.212,0x774131)
    // The hanging lattice is set out between posts, without a half piece
    // buried in the joint. The openings below remain free along both sides.
    const ends=[left+.8,...posts,right-.8]
    for(let k=1;k<ends.length;k++){
      const x0=ends[k-1]+.09,x1=ends[k]-.09
      const n=Math.round((x1-x0)/.494)
      if(n<1)continue
      for(let j=0;j<n;j++){
        const w=(x1-x0)/n,x=x0+w*(j+.5)
        const height=j%2===0?2.641:2.695
        for(const s of [-1,1])g.box(x+s*w*.202,2.663,side,.031,.162,.052,lacquer)
        g.box(x,height,side,w*.404-.028,.029,.047,wood)
        if(j<n-1){
          const opposite=height<2.66?2.695:2.641
          g.box(x+w*.5,opposite,side,w*.596-.028,.029,.043,lacquer)
        }
      }
    }
    const rafter = (u,v) => {
      const rise = Math.max(0, (abs(u+5)-(half-1.7)) / 1.7)
      return vec(u,2.99 + .76*(1-v)**1.8 + rise**2 * (.13 + .32*v**3), 1.95 * v * sign)
    }
    // In the straight bays the return boards span several rafters.
    // Match the tile spacing exactly where the eaves rise at either end.
    for(let i=0;i<count;){
      const j=i<10||i>=count-10?i+1:Math.min(count-10,i+15)
      const a=left+i*.19,b=left+j*.19
      galleryBoards(g,rafter,a,b)
      strip(roof,rafter(a,1),rafter(b,1),galleryFascia,sign)
      if(sign>0)strip(roof,rafter(a,0),rafter(b,0),galleryRidge)
      i=j
    }
    for (let i=0;i<count;i++) {
      const a = left + i * .19, b = a + .19
      if(i%2===1)galleryRafter(g,rafter,a,sign)
      for (let j=0;j<4;j++) {
        const p = rafter(a,j/4), q = rafter(b,j/4), r = rafter(b,(j+1)/4), s = rafter(a,(j+1)/4)
        roof.quad(p,q,r,s,i % 5 === 0 ? 0x4b5456 : tile)
        const tip=j===3
        const edge=tip?vec(s.x,s.y,s.z+.062*sign):s
        roof.rib(p,edge,.087,sign,tip)
        if(tip)roof.drip(edge,vec(r.x,r.y,r.z+.062*sign),sign,.062)
      }
    }
    for (const end of [left,right]) for(let j=0;j<16;j++){
      const p=rafter(end,j/16),q=rafter(end,(j+1)/16)
      if(j===15)q.z+=.058*sign
      strip(roof,p,q,galleryVerge,Math.sign(end),true,j===15)
    }
  }
  g.finish()
  roof.finish()
}

// Existing plaster and brick scans acquire a second, longer variation
// along the walk. Keep the lower splash zone fixed in physical height.
function finishWall(material,plaster){
  const prior=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+(plaster?'-lime-wash':'-bed-mortar')
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      #ifdef USE_MAP
      {
        vec3 base=sampledDiffuseColor.rgb;
        ${plaster?`
          float run=vMapUv.x*5.15;
          float elevation=.31+3.52*vMapUv.y;
          float shift=sin(run*.813+.43)+.66*sin(run*1.83-1.74);
          vec2 plasterUv=vMapUv*vec2(.736,.983)+vec2(.125,-.027);
          plasterUv.x+=.031*shift;
          plasterUv.y=clamp(plasterUv.y+.016*cos(run*.94)-.009*sin(run*3.24),.009,.987);
          vec3 salt=texture2D(map,plasterUv).rgb;
          vec3 fleck=texture2D(map,mat2(2.53,.71,-.91,2.34)*vMapUv+.32).rgb;
          float soil=1.-smoothstep(.39,1.52+.22*shift,elevation);
          float toe=1.-smoothstep(.424,.669+.048*shift,elevation);
          float eave=smoothstep(.41,.99,vMapUv.y);
          float envelope=smoothstep(-.91,.96,shift+.49*(salt.g-.55));
          vec3 slaked=mix(base,salt,.08+.82*envelope);
          vec3 flour=mix(vec3(.71,.701,.647),slaked,.81+.18*soil);
          float mottling=clamp(dot(fleck,vec3(.24,.62,.14))-.65,-.17,.19);
          flour*=1.+mottling*(.26+.33*soil);
          flour*=1.-.16*toe-.055*eave;
          flour*=vec3(1.-.061*soil,1.-.039*soil,1.-.071*soil);
          diffuseColor.rgb*=(flour+.001)/(base+.001);
        `:`
          float run=vMapUv.x*1.35/1.735;
          float height=(vMapUv.y*1.35-.011)/2.91;
          vec3 grain=texture2D(map,mat2(.52,.23,-.13,.47)*vMapUv+vec2(.316,.36)).rgb;
          float band=.108+.058*sin(2.13*run)+.049*cos(4.34*run+.7)+.31*(grain.g-.3);
          float damp=1.-smoothstep(band-.089,band+.125,height);
          float salt=1.-smoothstep(.005,.077,abs(height-band-.044));
          float baseShade=smoothstep(.315,.374,height);
          diffuseColor.rgb*=vec3(1.-.241*damp,1.-.139*damp,1.-.27*damp);
          diffuseColor.rgb*=1.+.13*salt-.24*baseShade+.307*(grain.g-.31);
        `}
      }
      #endif
    `)
  }
}

function ageChestnut(material){
  material.customProgramCacheKey=()=> 'gallery-chestnut'
  material.onBeforeCompile=shader=>{
    const link='varying vec3 vGallery;\n'
    shader.vertexShader=link+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vGallery=position;')
    shader.fragmentShader=link+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float columnHeight=vGallery.y;
      float outboard=smoothstep(1.22,1.95,abs(vGallery.z));
      float grainTone=texture2D(map,vMapUv*vec2(.69,.171)+vec2(.325,.437)).g;
      float wetBase=(1.-smoothstep(.29,.74,columnHeight+.28*(grainTone-.74)));
      float hands=smoothstep(.56,.91,columnHeight)*(1.-smoothstep(1.37,1.75,columnHeight));
      float overhead=smoothstep(2.3,3.24,columnHeight);
      float rubbed=smoothstep(.66,.942,sampledDiffuseColor.g+grainTone*.25-.17);
      float dapple=clamp(1.09+.76*(grainTone-.81)+.57*(sampledDiffuseColor.g-.786),.57,1.37);
      diffuseColor.rgb*=dapple*(1.-.116*overhead+.064*outboard);
      diffuseColor.rgb*=vec3(1.-.42*wetBase,1.-.23*wetBase,1.-.17*wetBase);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.11,1.42,1.24),.36*rubbed);
      diffuseColor.rgb*=1.+hands*.051;
      if(columnHeight>2.75){
        // Contact on the undersides of the boards around the three
        // longitudinal purlins and the 38 cm rafter spacing.
        float across=abs(vGallery.z);
        float slope=clamp(across/1.95,0.,1.);
        float upturn=max(0.,(abs(vGallery.x+5.)-17.3)/1.7);
        float lining=2.892+.76*pow(1.-slope,1.8)+upturn*upturn*(.13+.32*slope*slope*slope);
        float onBoard=smoothstep(-.037,-.004,columnHeight-lining);
        float joint=abs(mod(vGallery.x+24.,.38)-.19);
        float beam=min(across,min(abs(across-.66),abs(across-1.38)));
        float occlusion=.25*(1.-smoothstep(.028,.102,joint))+.21*(1.-smoothstep(.04,.196,beam));
        diffuseColor.rgb*=1.-occlusion*onBoard;
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.148*overhead+.062*wetBase-.136*hands+.18*(.74-grainTone),.29,.83);
    `)
  }
}

export function walls(scene, world) {
  const grain=timberGrain()
  const panel = new T.MeshStandardMaterial({name:'chestnut',map:grain,bumpMap:grain,bumpScale:.0041,
    roughness:.57,vertexColors:true,side:T.DoubleSide})
  ageChestnut(panel)
  const coping = surface('granite',0xffffff,T.DoubleSide)
  coping.color.setScalar(1.85)
  coping.normalScale.setScalar(.33)
  const brick = surface('ashlar',0xffffff,T.DoubleSide)
  const lime = surface('lime',0xffffff,T.DoubleSide)
  finishWall(lime,true)
  finishWall(brick,false)
  const [,top,,bottom]=bounds
  enclosure(scene,world,coping,brick,lime,-39,0,true,top,bottom,true)
  for(const [x,z,a,b] of partitions){
    const upright=x===a
    enclosure(scene,world,coping,brick,lime,upright?x:0,upright?0:z,upright,upright?z:x,upright?b:a,false)
  }
  for(const [i,[x,z,a,b]] of passages.entries()){
    const group=new T.Group(),upright=x===a
    group.position.set((x+a)/2,0,(z+b)/2)
    if(upright)group.rotation.y=-pi/2
    scene.add(group)
    const work=batch(group,coping),span=Math.hypot(x-a,z-b)*.5
    const height=3.34,w=Math.min(span-.22,i%3===0?1.5:1.39)
    const arch=[]
    for(let j=0;j<=32;j++){
      const t=j*pi/32
      arch.push([-w*cos(t),1.88+(i%3===0?.83:1.02)*sin(t)])
    }
    arch.unshift([-w,-.04]);arch.push([w,-.04])
    const outline=[[-span,-.04],...arch,[span,-.04],[span,height],[-span,height]]
    const fill=batch(group,lime)
    for(const side of [-1,1])fill.face(outline,[],side*.18,0xfffcf2)
    opening(work,arch,.187)
    for(const side of [-1,1]){
      const half=(span-w)*.5
      work.box(side*(span-half),.19,0,half*2,.38,.43,0x6a7171)
      work.box(side*(span-.055),1.62,0,.126,3.3,.44,0x797d76)
      if(upright)world.box(x,(z+b)/2+side*(span-half),.48,2*half+.17)
      else world.box((x+a)/2+side*(span-half),z,2*half+.17,.48)
    }
    work.tiles()
    const l=vec(-span-.16,height,0),r=vec(span+.16,height,0)
    strip(work,l,r,capBase)
    strip(work,vec(l.x,height+.21,0),vec(r.x,height+.21,0),capRidge)
    const n=Math.ceil((r.x-l.x)/.18)
    for(const side of [-1,1])for(let j=0;j<n;j++){
      const x0=l.x+(r.x-l.x)*j/n,x1=l.x+(r.x-l.x)*(j+1)/n
      const p=vec(x0,height,side*.437),q=vec(x1,height,side*.437)
      const h=vec(x0,height+.21,0),k=vec(x1,height+.21,0)
      work.quad(h,k,q,p,tile)
      work.rib(h,p,.092,side,true)
      work.drip(p,q,side,.045,.01)
    }
    work.finish()
    fill.finish()
  }
  gallery(scene,world,panel,coping)
  gallery(scene,world,panel,coping,{name:'听雨轩 · 东廊',axis:42.52,mid:59.51,count:116,
    columns:[49.61,53.22,56.81,60.22,63.32,66.37,69.45]})
  gallery(scene,world,panel,coping,{name:'听雨轩 · 西廊',axis:27.25,mid:55.65,count:66,
    columns:[50.46,53.82,57.38,60.78]})
  undulatingWalk(scene,world,panel,coping)
  return mineralFinish(lime,brick)
}

// Follow both offsets of the centreline to their true mitres. The ridge
// follows one slow wave across all the bays, including each turn.
function undulatingWalk(scene,world,panel,coping){
  const group=new T.Group()
  group.name='波形廊'
  group.userData.rainShelter=true
  scene.add(group)
  const wood=batch(group,panel),clay=batch(group,coping)
  const path=waveWay.map(([x,z])=>vec(x,0,z))
  path[0].lerp(path[1],.58)
  path.at(-1).lerp(path.at(-2),.3)
  const normals=path.slice(1).map((p,i)=>{
    const d=p.clone().sub(path[i]).normalize()
    return vec(-d.z,0,d.x)
  })
  const joins=path.map((p,i)=>{
    const a=normals[i-1]||normals[0],b=normals[i]||normals.at(-1)
    return a.clone().add(b).multiplyScalar(1/(1+a.dot(b)))
  })
  const bays=[]
  let length=0
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],span=a.distanceTo(b),n=Math.ceil(span/3.43)
    for(let j=0;j<n;j++)bays.push([a.clone().lerp(b,j/n),joins[i-1].clone().lerp(joins[i],j/n),length+span*j/n])
    length+=span
  }
  bays.push([path.at(-1),joins.at(-1),length])
  const point=([a,u,d],x,y,wave=true)=>{
    const p=a.clone().addScaledVector(u,x)
    p.y=y+(wave?.28*sin(d*.376)+.095*cos(d*.78):0)
    return p
  }
  const woodHue=0x643927
  // Plinths share the granite map, but stay outside the fired-clay pass.
  for(const bay of bays)for(const sign of [-1,1]){
    const x=sign*1.36,p=point(bay,x,0,false)
    world.circle(p.x,p.z,.155)
    clay.bar(p,point(bay,x,.255,false),.36,.36,0x848883,12)
  }
  clay.tiles()
  for(const [i,bay] of bays.entries()){
    const prev=bays[i-1]
    for(const sign of [-1,1]){
      const x=sign*1.36
      wood.bar(point(bay,x,.224,false),point(bay,x,3.29),.219,.219,woodHue,14)
      for(const [y,r] of [[2.74,.28],[2.935,.37],[3.07,.46]]){
        wood.bar(point(bay,x,y),point(bay,x,y+.094),r,r,0x5e311e,8)
      }
      if(!prev)continue
      for(const h of [2.84,3.075,3.27])
        wood.bar(point(prev,x,h),point(bay,x,h),.164,.126,woodHue)
      for(const end of [0,1]){
        const base=end?bay:prev,other=end?prev:bay
        wood.bar(point(base,x,2.36),point(base,x,2.85).lerp(point(other,x,2.85),.2),.074,.084,0x583023)
      }
      const sample=(t,x)=>point(prev,x,0).lerp(point(bay,x,0),t)
      const roof=(t,u)=>{
        const p=sample(t,sign*1.92*u)
        p.y+=4.16-.93*u+.179*u*u
        return p
      }
      const n=16
      for(let j=0;j<n;j++){
        const a=j/n,b=(j+1)/n
        for(let k=0;k<3;k++){
          const u=k/3,v=(k+1)/3
          const p=roof(a,u),q=roof(b,u),r=roof(b,v),t=roof(a,v)
          clay.quad(p,q,r,t,0x52585a)
          clay.bar(p,t,.098,.101,0x414a4a,6)
          const lower=h=>h.clone().add(vec(0,-.128,0))
          wood.quad(lower(p),lower(q),lower(r),lower(t),0x653b29)
          if(!(j%2))wood.bar(lower(p),lower(t),.083,.125,0x70442b)
        }
        const p=roof(a,1),q=roof(b,1),tip=p.clone().lerp(q,.5).add(vec(0,-.111,0))
        clay.quad(p,q,tip.clone().lerp(q,.15),tip.clone().lerp(p,.15),0x575a55)
      }
      wood.bar(roof(0,1).add(vec(0,-.117,0)),roof(1,1).add(vec(0,-.117,0)),.18,.13,woodHue)
    }
    wood.bar(point(bay,-1.89,3.19),point(bay,1.89,3.19),.16,.19,woodHue)
    if(prev)clay.bar(point(prev,0,4.18),point(bay,0,4.18),.238,.209,0x414745,8)
  }
  wood.finish()
  clay.finish()
}
