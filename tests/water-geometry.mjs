// Shared, CPU-only water oracle. Never calls the visibility gate. Inspect
// live geometry before using screens to prove full angular coverage.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {waterScreens} from '../src/water-gate.js'
import {waterY,ponds,islets,gardenBounds,worldBounds} from '../src/plan.js'

const panels=waterScreens()
const rings=[...ponds,...islets]
const [west,north,east,south]=gardenBounds
const [x0,z0,x1,z1]=worldBounds
const usable=o=>o.visible&&o.material.visible&&!o.material.transparent&&o.material.depthWrite&&!o.material.alphaTest
const source=readFileSync(new URL('../src/atmosphere.js',import.meta.url),'utf8')
assert.match(source,/new Water\(new T\.PlaneGeometry\(264,116\)/)
assert.match(source,/water\.position\.set\(28,waterY,16\)/)
assert.match(source,/water\.rotation\.x=-Math\.PI\/2/)
export const waterPlane={x:28,z:16,width:264,depth:116}
const {x:cx,z:cz,width,depth}=waterPlane
export const waterRectangle=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[cx+.5*width*u,cz+.5*depth*v])
export const waterSphere=new T.Sphere(new T.Vector3(cx,waterY,cz),.5*Math.hypot(width,depth))
function proveBounds(){
  // The crossing is affine in both XZ positions, and interpolates between
  // these endpoint heights. Extremes are at the corners, including streets.
  let inset=Infinity
  for(const x of [x0,x1])for(const z of [z0,z1]){
    for(const [u,v] of waterRectangle){
      for(const t of [1,1.5/(1.5-waterY),3.8/(3.8-waterY)]){
        const a=x+t*(u-x),b=z+t*(v-z)
        inset=Math.min(inset,a-west,east-a,b-north,south-b)
      }
    }
  }
  assert(inset>1)
  for(const [x,z] of ponds.flat())assert(Math.abs(x-cx)<width*.5&&Math.abs(z-cz)<depth*.5)
  return inset
}

function proveGround(terrain){
  const grass=terrain.find(o=>o.material?.name==='meadow')
  assert(usable(grass)&&!grass.geometry.index)
  const p=grass.geometry.attributes.position
  const outer=[[west,north],[west,south],[east,south],[east,north]]
  const borders=[...rings,outer].flatMap(r=>r.map(([x,z],i)=>{
    const [u,v]=r.at(i-1)
    return {x,z,dx:u-x,dz:v-z,len:Math.hypot(x-u,z-v),spans:[]}
  }))
  // Each triangle has upward winding. Opposite interior edges must cancel
  // in plan. T-junctions on rectangular lawn boundaries cancel per line.
  const edges=new Map(),axes=new Map()
  function add(table,key,n){
    const m=(table.get(key)||0)+n
    if(m)table.set(key,m)
    else table.delete(key)
  }
  let area=0,highest=0,seams=0
  for(let i=0;i<p.count;i+=3){
    const points=[]
    for(let k=i;k<i+3;k++){
      const y=p.getY(k)
      assert(y>=-1e-6)
      highest=Math.max(highest,y)
      points.push([p.getX(k),p.getZ(k)].join(','))
    }
    const dx=p.getX(i+1)-p.getX(i),dz=p.getZ(i+1)-p.getZ(i)
    const s=dz*(p.getX(i+2)-p.getX(i))-dx*(p.getZ(i+2)-p.getZ(i))
    assert(s>=-1e-10)
    area+=s/2
    for(let k=0;k<3;k++){
      const a=points.at(k-1),b=points[k]
      if(a!==b)add(edges,a<b?a+';'+b:b+';'+a,a<b?1:-1)
    }
  }
  for(const [key,count] of edges){
    const [[x,z],[u,v]]=key.split(';').map(a=>a.split(',').map(Number))
    const border=borders.find(e=>[[x,z],[u,v]].every(([a,b])=>{
      const d=Math.max(0,Math.min(1,((a-e.x)*e.dx+(b-e.z)*e.dz)/e.len**2))
      return Math.hypot(a-e.x-d*e.dx,b-e.z-d*e.dz)<.00002
    }))
    if(border){
      const t=(x,z)=>((x-border.x)*border.dx+(z-border.z)*border.dz)/border.len
      const a=t(x,z),b=t(u,v)
      border.spans.push([Math.min(a,b),Math.max(a,b)])
    }else{
      assert(x===u||z===v,'Open interior edge '+key)
      const line=x===u?'x'+x:'z'+z
      add(axes,line+':'+(x===u?z:x),count)
      add(axes,line+':'+(x===u?v:u),-count)
      seams++
    }
  }
  assert.equal(axes.size,0,'Unmatched lawn boundary')
  for(const {len,spans} of borders){
    let end=0
    for(const [a,b] of spans.sort((a,b)=>a[0]-b[0])){
      assert(Math.abs(a-end)<.00005)
      end=b
    }
    assert(Math.abs(end-len)<.00005)
  }
  const size=r=>Math.abs(T.ShapeUtils.area(r.map(p=>new T.Vector2(...p))))
  const expected=size(outer)-ponds.reduce((n,p)=>n+size(p),0)+islets.reduce((n,p)=>n+size(p),0)
  assert(Math.abs(area-expected)<.001&&highest<1.4)
  return {triangles:p.count/3,seams,area,highest}
}

function proveBanks(terrain){
  const brick=terrain.find(o=>o.material?.name==='ashlar')
  assert(usable(brick)&&!brick.geometry.index)
  const p=brick.geometry.attributes.position
  let offset=0
  for(const ring of rings)for(const [j,[x,z]] of ring.entries()){
    const [u,v]=ring[(j+1)%ring.length],L=Math.hypot(u-x,v-z)
    const a=(u-x)/L,b=(v-z)/L,edges=new Set()
    // The first boxes in the ashlar batch are the continuous bank cores.
    // Verify closure, outward winding and 8 interior corners, including
    // overlap beyond each end of every edge. No reliance on loose stones.
    for(let i=0;i<36;i+=3){
      const tri=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,offset+i+k))
      const face=new T.Plane().setFromCoplanarPoints(...tri)
      for(const along of [-.024,L+.024])for(const across of [-.095,.095]){
        for(const y of [-.0001,waterY-.1]){
          const vertex=new T.Vector3(x+a*along-b*across,y,z+b*along+a*across)
          assert(face.distanceToPoint(vertex)<0,'Missing brick core at '+[x,z])
        }
      }
      for(let j=0;j<3;j++){
        const a=tri[j].toArray().join(','),b=tri.at(j-1).toArray().join(',')
        if(!edges.delete(b+';'+a))edges.add(a+';'+b)
      }
    }
    assert.equal(edges.size,0)
    offset+=36
  }
  return offset/36
}

function proveWalls(walls){
  // A panel must lie in a single, opaque wash face. Cancel paired
  // triangle edges, reject any boundary in a slightly larger rectangle,
  // then verify one interior point. This detects windows anywhere in a
  // panel, even tiny ones that a ray lattice could fail to visit.
  const sides=[]
  for(const group of walls)group.traverse(mesh=>{
    if(!mesh.isMesh||mesh.material.name!=='lime'||!usable(mesh))return
    if(mesh.material.side!==T.DoubleSide)return
    const {index,attributes:{position:p}}=mesh.geometry
    if(!index)return
    const xWall=Math.abs(mesh.parent.rotation.y)>1
    for(const s of [-1,1]){
      const triangles=[],edges=new Map(),points=new Map()
      const at=xWall?mesh.parent.position.x-s*.18:mesh.parent.position.z+s*.18
      for(let i=0;i<index.count;i+=3){
        const ids=[0,1,2].map(k=>index.getX(i+k))
        if(ids.some(k=>Math.abs(p.getZ(k)-s*.18)>1e-6))continue
        const tri=ids.map(k=>{
          const v=new T.Vector3().fromBufferAttribute(p,k).applyMatrix4(mesh.matrixWorld)
          assert(Math.abs((xWall?v.x:v.z)-at)<1e-6)
          const q=new T.Vector3(xWall?v.z:v.x,v.y,0)
          points.set(k,q)
          return q
        })
        triangles.push(new T.Triangle(...tri))
        for(let j=0;j<3;j++){
          const a=ids.at(j-1),b=ids[j]
          if(!edges.delete(b+','+a))edges.set(a+','+b,[a,b])
        }
      }
      const boundary=[],rows=new Map()
      for(const [a,b] of edges.values()){
        const u=points.get(a),v=points.get(b)
        // Some grilles share one horizontal chord. Remove an exactly
        // collinear split edge by summing its oriented line intervals.
        if(u.y!==v.y){boundary.push(new T.Line3(u,v));continue}
        if(!rows.has(u.y))rows.set(u.y,[])
        rows.get(u.y).push([u,1],[v,-1])
      }
      for(const row of rows.values()){
        let count=0,prev
        for(const [p,d] of row.sort(([u],[v])=>u.x-v.x)){
          if(count&&prev.x<p.x)boundary.push(new T.Line3(prev,p))
          prev=p
          count+=d
        }
        assert.equal(count,0)
      }
      sides.push({xWall,at,triangles,boundary})
    }
  })
  for(const p of panels){
    const point=new T.Vector3((p.min+p.max)*.5,p.top*.5,0)
    const box=new T.Box3(new T.Vector3(p.min-.015,-.015,-.01),new T.Vector3(p.max+.015,p.top+.015,.01))
    const solid=sides.some(face=>{
      if(face.xWall!==p.xWall||Math.abs(face.at-p.at)>1e-6)return false
      if(!face.triangles.some(t=>t.containsPoint(point)))return false
      for(const {start,end} of face.boundary){
        const ray=new T.Ray(start,end.clone().sub(start).normalize())
        const hit=ray.intersectBox(box,new T.Vector3())
        if(box.containsPoint(start)||hit&&hit.distanceTo(start)<=start.distanceTo(end))return false
      }
      return true
    })
    assert(solid,'Lost opaque coverage at '+JSON.stringify(p))
  }
  return panels.length
}
export function proveWaterGeometry(terrain,walls){
  return {inset:proveBounds(),grass:proveGround(terrain),banks:proveBanks(terrain),screens:proveWalls(walls)}
}

// Independent geometry oracle. Start at the y=0 ground crossing Q. For
// each pair of mouth and water triangles, clip to their common rays. Then
// subtract the camera cones through the *3D corners* of verified screens,
// one half-plane at a time. This tests the continuum of rays, not a pixel
// grid. It ignores houses, bridges, rocks, leaves and additional hill cover.
const box=new T.Box3()
const basins=ponds.map((ring,i)=>{
  const contour=p=>p.map(([x,z])=>new T.Vector2(x,-z))
  const shape=new T.Shape(contour(ring))
  if(!i)shape.holes=islets.map(p=>new T.Path(contour(p)))
  const g=new T.ShapeGeometry(shape),attr=g.attributes.position
  const triangles=[]
  for(let j=0;j<g.index.count;j+=3){
    const tri=[0,1,2].map(k=>{
      const index=g.index.getX(j+k)
      return new T.Vector2(attr.getX(index),-attr.getY(index))
    })
    if(T.ShapeUtils.isClockWise(tri))tri.reverse()
    triangles.push({tri,rect:new T.Box2().setFromPoints(tri)})
  }
  return {triangles,rect:new T.Box2().setFromPoints(ring.map(v=>new T.Vector2(...v)))}
})
const sheets=panels.map(({at,xWall,min,max,top})=>{
  const corner=(u,h)=>xWall?new T.Vector3(at,h,u):new T.Vector3(u,h,at)
  const centre=corner((min+max)*.5,top*.5)
  return {at,xWall,centre,vertices:[corner(min,0),corner(max,0),corner(max,top),corner(min,top)]}
})
function cones(camera){
  const eye=camera.position
  const result=[]
  const m=camera.projectionMatrix.elements
  const clearance=camera.near*Math.hypot(1,(1+Math.abs(m[8]))/m[0],(1+Math.abs(m[9]))/m[5])
  for(const {at,xWall,centre,vertices} of sheets){
    if(Math.abs(at-(xWall?eye.x:eye.z))<clearance+.005)continue
    const planes=vertices.map((a,i)=>{
      const p=new T.Plane().setFromCoplanarPoints(eye,a,vertices.at(i-1))
      if(p.distanceToPoint(centre)<0)p.negate()
      return p
    })
    result.push(planes)
  }
  return result
}
function trim(points,distance){
  const out=[]
  let prev=points.at(-1),d=distance(prev)
  for(const p of points){
    const e=distance(p)
    if(d*e<0)out.push(prev.clone().lerp(p,d/(d-e)))
    if(e>=0)out.push(p)
    prev=p;d=e
  }
  return out
}
function inView(frustum,points,height,bias=0){
  for(const {normal:n,constant:c} of frustum.planes){
    points=trim(points,p=>n.x*p.x+n.z*p.y+n.y*height+c+bias)
    if(!points.length)break
  }
  return points
}
function through(points,cone){
  for(const {normal,constant} of cone){
    if(points.every(p=>normal.x*p.x+normal.z*p.y+constant<0))return [points]
  }
  const open=[]
  for(const {normal,constant} of cone){
    const distance=p=>normal.x*p.x+normal.z*p.y+constant
    const outside=trim(points,p=>-distance(p))
    if(outside.length)open.push(outside)
    points=trim(points,distance)
    if(!points.length)break
  }
  return open
}
export function waterWitness(camera,frustum){
  const eye=camera.position
  const t=eye.y/(eye.y-waterY)
  let occluders,required=false
  for(const {triangles} of basins)for(const {tri} of triangles){
    const q=inView(frustum,tri,waterY,1e-9).map(v=>new T.Vector2(eye.x,eye.z).lerp(v,t))
    if(!q.length)continue
    const rect=new T.Box2().setFromPoints(q)
    for(const other of triangles){
      if(!rect.intersectsBox(other.rect))continue
      let patch=q
      const edge=other.tri
      for(let k=0;k<3;k++){
        const a=edge.at(k-1),b=edge[k]
        patch=trim(patch,p=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x))
        if(!patch.length)break
      }
      if(!patch.length)continue
      required=true
      occluders??=cones(camera)
      let remaining=[patch]
      for(const cone of occluders){
        remaining=remaining.flatMap(poly=>through(poly,cone))
        if(!remaining.length)break
      }
      if(remaining.length)return {point:remaining[0][0].toArray(),required}
    }
  }
  return {required}
}

// Reproduce the previous broad test for cost comparison only. It returned
// true unconditionally on the streets, and checked the two heights separately.
export function previousWaterGate(camera,frustum){
  const {x,y:h,z}=camera.position
  const inset=Math.min(x-west,east-x,z-north,south-z)
  if(h<1.5||h>3.8||inset<.3||(h>2.7&&inset<2.5))return true
  const d=-waterY/h,pad=.08
  return basins.some(({triangles,rect:{min,max}})=>{
    box.min.set(min.x+Math.max(0,(min.x-x)*d)-pad,waterY-pad,min.y+Math.max(0,(min.y-z)*d)-pad)
    box.max.set(max.x+Math.min(0,(max.x-x)*d)+pad,waterY+pad,max.y+Math.min(0,(max.y-z)*d)+pad)
    return !box.isEmpty()&&frustum.intersectsBox(box)&&
      [waterY,0].every(y=>triangles.some(({tri})=>inView(frustum,tri,y,pad).length>0))
  })
}
