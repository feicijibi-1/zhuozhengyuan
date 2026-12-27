import * as T from 'three'
import {waterY,ponds,islets,partitions,worldBounds,gardenBounds} from './plan.js'

// The opaque skins in walls.js are 18 cm either side of the centre line.
// Use inscribed rectangles. The lowest point of a tracery opening is
// 1.56 - .74*1.04 = .7904. Even the lowest crest is above 2.7 m.
// Leave the actual passages, the moon gate and every grille open.
export function waterScreens(){
  const panels=[]
  function run(xWall,at,a,b,windows=[]){
    function put(min,max,top){
      if(min<max)for(const side of [-.18,.18])panels.push({xWall,at:at+side,min,max,top})
    }
    let left=a+.06
    const end=b-.06
    if(windows.length)put(left,end,.72)
    for(const centre of windows){
      put(left,centre-.84,2.64)
      left=centre+.84
    }
    put(left,end,2.64)
  }
  for(const [x,z,u,v] of partitions){
    const vertical=x===u,at=vertical?x:z,a=vertical?z:x,b=vertical?v:u
    const exterior=at===gardenBounds[vertical?0:1]||at===gardenBounds[vertical?2:3]
    const n=exterior||b-a<10?0:Math.min(4,Math.floor((b-a)/8.5))
    const windows=Array.from({length:n},(_,i)=>a+(i+1)*(b-a)/(n+1))
    run(vertical,at,a,b,windows)
  }
  run(true,-39,-42,-7.6,[-32,-24,-18,-12])
  run(true,-39,-4.4,42,[0,6,12,18,25,32])
  return panels
}

// Convex clip on the horizontal water plane. Coordinates use world metres.
// Small, reusable buffers also serve the recursive splits at apertures.
const polygon=()=>new Float64Array(128)
function clip(input,n,output,a,b,c){
  let x=input[n-2],z=input[n-1],d=a*x+b*z+c,k=0
  for(let i=0;i<n;i+=2){
    const u=input[i],v=input[i+1],e=a*u+b*v+c
    if((d<0)!==(e<0)){
      const t=d/(d-e)
      output[k++]=x+(u-x)*t
      output[k++]=z+(v-z)*t
    }
    if(e>=0){output[k++]=u;output[k++]=v}
    x=u;z=v;d=e
  }
  return k
}

// Expand by the square [-pad,pad]^2. This protects grazing rays and the
// Float32 terrain seam, without spikes at long, thin triangle tips.
const pad=.12
function triangle(points){
  const box=new T.Box2().setFromPoints(points).expandByScalar(pad)
  const {min:l,max:r}=box
  let p=new Float64Array([l.x,l.y,r.x,l.y,r.x,r.y,l.x,r.y])
  if(T.ShapeUtils.isClockWise(points))points.reverse()
  for(let j=0;j<3;j++){
    const u=points[j],v=points[(j+1)%3]
    const a=u.y-v.y,b=v.x-u.x
    const q=polygon()
    const n=clip(p,p.length,q,a,b,pad*(Math.abs(a)+Math.abs(b))-a*u.x-b*u.y)
    p=q.slice(0,n)
  }
  return {p,min:l,max:r}
}
function basin(points,index){
  const ring=loop=>loop.map(([x,z])=>new T.Vector2(x,z))
  const contour=ring(points),holes=index===0?islets.map(ring):[]
  const xy=[contour,...holes].flat()
  const triangles=T.ShapeUtils.triangulateShape(contour,holes).map(t=>triangle(t.map(j=>xy[j])))
  const {min,max}=new T.Box2().setFromPoints(contour).expandByScalar(pad)
  return {triangles,min,max}
}

// An interior point P on the horizontal water plane is visible only if
// Q = E + (P-E)*h/(h-waterY), the crossing of y=0, lies in the same pond.
// The dry ground is continuous and at or above y=0. Its shore is a closed
// brick ring down to -.84. Ignore bridges, buildings and raised ground:
// each can only cover extra water. The entire 264 x 116 water plane, and
// all Q even from the streets, are inside the dry ground's outer boundary.
export function makeWaterGate(){
  const lakes=ponds.map(basin),panels=waterScreens()
  const matrix=new T.Matrix4(),frustum=new T.Frustum(),box=new T.Box3()
  const corner=new T.Vector3()
  const spare=polygon(),stack=[polygon()],mouth=polygon(),slice=polygon()
  const shadows=panels.map(()=>new Float64Array(12))
  let x,z,h,t,near,active,budget

  // A rectangle at distance D along its wall normal intersects a water
  // ray at fraction D/W, W the signed depth of P along that normal.
  // Its two vertical edges and vertical range become four half-planes.
  // Discard an occluder whenever near clipping could cut into the wall.
  function project(){
    active=0
    for(const {xWall,at,min,max,top} of panels){
      const a=xWall?x:z,b=xWall?z:x
      const sign=at>a?1:-1,D=Math.abs(at-a)
      if(D<=near)continue
      const lo=D/t,hi=h>top?D*(h-waterY)/(h-top):Infinity
      const bound=sign>0?box.max:box.min
      if(lo>sign*((xWall?bound.x:bound.z)-a))continue
      const p=shadows[active]
      const i=xWall?0:1,j=1-i
      p[i]=sign;p[j]=0;p[2]=-sign*a-lo
      p[i+3]=-sign;p[j+3]=0;p[5]=sign*a+hi
      p[i+6]=sign*(b-min);p[j+6]=D;p[8]=-a*p[i+6]-D*b
      p[i+9]=sign*(max-b);p[j+9]=-D;p[11]=-a*p[i+9]+D*b
      let k=0
      for(;k<12;k+=3){
        const u=p[k],v=p[k+1]
        if(u*(u>0?box.max.x:box.min.x)+v*(v>0?box.max.z:box.min.z)+p[k+2]<=0)break
      }
      if(k===12)active++
    }
  }

  // Scale each surviving polygon about the eye to get all its y=0
  // crossings. Keep any overlap with a triangle at the pond mouth.
  function overlaps(p,n,lake){
    let l=Infinity,r=-Infinity,u=Infinity,v=-Infinity
    for(let j=0;j<n;j+=2){
      const a=mouth[j]=x+t*(p[j]-x),b=mouth[j+1]=z+t*(p[j+1]-z)
      l=Math.min(l,a);r=Math.max(r,a);u=Math.min(u,b);v=Math.max(v,b)
    }
    faces: for(const tri of lake.triangles){
      if(r<tri.min.x||l>tri.max.x||v<tri.min.y||u>tri.max.y)continue
      const edge=tri.p
      let count=n,input=mouth
      for(let i=0,j=edge.length-2;i<edge.length;j=i,i+=2){
        const a=edge[j+1]-edge[i+1],b=edge[i]-edge[j]
        const output=input===spare?slice:spare
        count=clip(input,count,output,a,b,-a*edge[j]-b*edge[j+1])
        if(!count)continue faces
        input=output
      }
      return true
    }
    return false
  }

  // The complement of a convex shadow is the UNION of its four outside
  // half-planes. Every potentially visible fragment must survive at least
  // one branch. Stop conservatively if an unusually complex view exceeds
  // the per-pond work or scratch budget. A clip adds at most one vertex.
  // Reserve ten vertices for the remaining pond-mouth clips.
  function visible(lake,n,depth=0,start=0){
    if(n>108||--budget<0)return true
    const p=stack[depth]
    walls: for(let k=start;k<active;k++){
      const shadow=shadows[k]
      let partial=0
      for(let j=0;j<12;j+=3){
        const a=shadow[j],b=shadow[j+1],c=shadow[j+2]-1e-6
        let inside=false,outside=false
        for(let i=0;i<n;i+=2){
          if(a*p[i]+b*p[i+1]+c>0)inside=true
          else outside=true
        }
        if(!inside)continue walls
        if(outside)partial|=1<<j
      }
      if(!partial)return false
      const q=stack[depth+1]??=polygon()
      for(let j=0;j<12;j+=3)if(partial&(1<<j)){
        const m=clip(p,n,q,-shadow[j],-shadow[j+1],1e-6-shadow[j+2])
        if(m&&visible(lake,m,depth+1,k+1))return true
      }
      return false
    }
    return overlaps(p,n,lake)
  }

  return function seesPond(camera){
    if(!camera.isPerspectiveCamera||camera.parent?.type==='CubeCamera'||camera.isArrayCamera)return true
    const e=camera.matrixWorld.elements
    x=e[12];h=e[13];z=e[14]
    if(!Number.isFinite(x+h+z)||h<1.5||h>3.8||x<worldBounds[0]||x>worldBounds[2]||z<worldBounds[1]||z>worldBounds[3])return true
    if(camera.coordinateSystem!==T.WebGLCoordinateSystem||camera.reversedDepth)return true
    // Clear the entire near rectangle, including asymmetric projections.
    near=0
    for(let i=0;i<4;i++){
      corner.set(i&1?1:-1,i&2?1:-1,-1).unproject(camera)
      near=Math.max(near,Math.hypot(corner.x-x,corner.y-h,corner.z-z)+.03)
    }
    // Above the highest lawn vertex (1.337 m), including near clipping.
    if(!(near<h-1.4))return true
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    t=h/(h-waterY)
    const d=-waterY/h
    for(const lake of lakes){
      const {min,max}=lake
      box.min.set(min.x+Math.max(0,(min.x-x)*d),waterY-pad,min.y+Math.max(0,(min.y-z)*d))
      box.max.set(max.x+Math.min(0,(max.x-x)*d),waterY+pad,max.y+Math.min(0,(max.y-z)*d))
      if(box.isEmpty()||!frustum.intersectsBox(box))continue
      project()
      budget=640
      for(const tri of lake.triangles){
        if(tri.max.x<box.min.x||tri.min.x>box.max.x||tri.max.y<box.min.z||tri.min.y>box.max.z)continue
        let input=tri.p,n=input.length
        for(const {normal:a,constant} of frustum.planes){
          const output=input===spare?stack[0]:spare
          n=clip(input,n,output,a.x,a.z,constant+a.y*waterY+.08)
          if(!n)break
          input=output
        }
        if(!n)continue
        if(input!==stack[0])stack[0].set(input)
        if(visible(lake,n))return true
      }
    }
    return false
  }
}
