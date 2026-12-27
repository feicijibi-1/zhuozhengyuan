import * as T from 'three'

// The close model's raised coping narrows to a 34 mm tip. The coarse
// sweep used the full 206 mm section right to the end, leaving square
// silhouettes against the sky. Reuse its existing four end rings and
// the same endpoint curve as garden_roofs.turned_corner().
const shaped=new WeakSet()
function turnCorners(g){
  if(shaped.has(g))return
  shaped.add(g)
  const index=g.index.array
  const {position:p,uv,normal}=g.attributes
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),bounds=new T.Box3()
  function fillet(start,n,lime){
    const rows=new Map()
    for(let j=start;j<start+3*n;j++){
      const k=index[j],u=uv.getX(k)
      if(!rows.has(u)){
        if(rows.size===4)continue
        rows.set(u,new Set())
      }
      rows.get(u).add(k)
    }
    const rings=[...rows.values()].slice(0,4)
    // The hipped roof has skewed quads. Blender can split additional
    // corner normals there while retaining the same four positions.
    if(rings.length!==4||rings.some(r=>r.size<12||r.size>16))return
    const mid=rings.map(r=>{
      bounds.makeEmpty()
      for(const i of r)bounds.expandByPoint(a.fromBufferAttribute(p,i))
      return bounds.getCenter(new T.Vector3())
    })
    const toe=mid[3]
    if(Math.abs(mid[0].y-toe.y-.41557)>.002)return
    const dir=b.subVectors(mid[0],toe).setY(0)
    const length=dir.length()/(1.45*1.12)
    if(length<.146||length>.211)return
    dir.normalize()
    const reach=1.19*length+.025,climb=.5+1.99*length
    for(let j=0;j<3;j++){
      const t=lime?[1,.7,.39][j]:[1.21,.9,.47][j]
      const dh=climb*(.14+.432*t),extent=Math.hypot(reach,dh)
      const width=lime?.026:[.017,.053,.078][j]
      const depth=lime?.018:[.017,.056,.075][j]
      const y=toe.y-(lime?.155:.082)+.092+climb*(.14*t+.216*t*t)
      for(const i of rings[j]){
        a.fromBufferAttribute(p,i).sub(mid[j])
        const lateral=Math.sign(a.x*dir.z-a.z*dir.x)*width
        const rise=Math.sign(a.y)*depth+(lime?.078-.031*t:0)
        const run=reach*t-dh/extent*rise
        p.setXYZ(i,toe.x+dir.x*run+dir.z*lateral,y+reach/extent*rise,
          toe.z+dir.z*run-dir.x*lateral)
      }
    }
    // End plate plus the first three sets of four flat quads.
    for(let i=start;i<start+3*26;i+=3){
      a.fromBufferAttribute(p,index[i])
      b.fromBufferAttribute(p,index[i+1]).sub(a)
      c.fromBufferAttribute(p,index[i+2]).sub(a)
      a.crossVectors(b,c).normalize()
      for(let j=0;j<3;j++)normal.setXYZ(index[i+j],a.x,a.y,a.z)
    }
  }
  // Reject gable bands and plastered walls. Hipped roofs use 12 rings,
  // polygonal pavilions 14, each in a pair of consecutive clay strips.
  let previous=0,start=0,tag=0
  for(let j=0;j<index.length;j+=3){
    const s=1-uv.getY(index[j])
    const next=s>.647&&s<.744?1:s>.82&&s<.868?2:0
    if(next===tag)continue
    const n=(j-start)/3
    if(tag===2&&(n===92||n===108)&&start-previous===n*3){
      fillet(previous,n,false)
      fillet(start,n,true)
    }
    previous=tag===1?start:j
    start=j
    tag=next
  }
  g.computeBoundingBox()
  g.computeBoundingSphere()
}

// The first full-width tie is shared by the two exports. In Assembly.grid()
// the joinery is built before this beam, the eaves after it. Find the exact
// end face by its profile above the column, not by slicing passing triangles.
function tie(geometry,h){
  const v=geometry.attributes.position,idx=geometry.index?.array
  if(!idx||v.itemSize!==3||!Number.isFinite(h))return
  let i=0,last=-1
  while(i<idx.length){
    const a=idx[i],b=idx[i+1],c=idx[i+2]
    const low=Math.min(v.getY(a),v.getY(b),v.getY(c))-h
    const high=Math.max(v.getY(a),v.getY(b),v.getY(c))-h
    if(high>.15){
      if(Math.abs(high-.162)>.0002||Math.abs(low+.01)>.0002)return
      // Both halves have separate vertex blocks in the E library. Reject
      // another exporter layout rather than breaking a board at the seam.
      for(let k=i;k<idx.length;k++)if(idx[k]<=last)return
      return {first:last+1,index:i}
    }
    last=Math.max(last,a,b,c)
    i+=3
  }
}

// Under both levels of a tower the rafter tips are viewed against the sky.
// Each of the E export's complete timbers is between two embossed tile runs.
// Recognise its own end-grain + two/three swept segments, or the square
// upper rafter with its two closed ends. Skip unknown profiles untouched.
function rafters(near,first){
  const idx=near.index.array,uv=near.attributes.uv,segments=[]
  let start=0,inside=false
  for(let i=first;i<idx.length;i+=3){
    const stamp=uv.getY(idx[i])<.132
    if(stamp===inside)continue
    if(!stamp)start=i
    else if(start){
      const n=(i-start)/3
      if(n===52||n===60||n===20||n===28){
        let lo=Infinity,hi=-1
        for(let j=start;j<i;j++){
          lo=Math.min(lo,idx[j])
          hi=Math.max(hi,idx[j])
        }
        if(hi-lo<240)segments.push([near,lo,hi+1,start,i])
      }
    }
    inside=stamp
  }
  return segments
}

// Keep the intricate tracery on the light roof model for the approach.
// Copy only the used vertex ranges, once, in their native packed types.
// There is no additional draw, material variant, GLB or per-frame upload.
export function joineryAtDistance(state){
  const [top,near,far]=state.pairs[0]
  const posts=state.pairs.find(([m])=>m.isInstancedMesh&&m.name!=='Balcony')
  if(!posts||!top||!near||!far)return far
  const h=posts[0].instanceMatrix.array[5]*3.35
  turnCorners(far)
  const a=tie(near,h),b=tie(far,h)
  if(!a||!b)return far
  const chunks=[[near,0,a.first,0,a.index],
    [far,b.first,far.attributes.position.count,b.index,far.index.count]]
  if(['tianquan','fucui','daoying'].includes(state.group.userData.estateId)){
    chunks.push(...rafters(near,a.index))
  }
  let n=0,count=0
  for(const [,lo,hi,begin,end] of chunks){n+=hi-lo;count+=end-begin}
  const result=new T.BufferGeometry()
  for(const [key,v] of Object.entries(near.attributes)){
    const w=far.attributes[key]
    if(!w||v.itemSize!==w.itemSize||v.normalized!==w.normalized||
       v.array.constructor!==w.array.constructor)return far
    const stride=v.data?.stride??v.itemSize
    if(stride!==(w.data?.stride??w.itemSize)||(v.offset??0)!==(w.offset??0))return far
    const both=new v.array.constructor(n*stride)
    let head=0
    for(const [g,lo,hi] of chunks){
      both.set(g.attributes[key].array.subarray(lo*stride,hi*stride),head)
      head+=(hi-lo)*stride
    }
    result.setAttribute(key,v.isInterleavedBufferAttribute?
      new T.InterleavedBufferAttribute(new T.InterleavedBuffer(both,stride),v.itemSize,v.offset,v.normalized):
      new T.BufferAttribute(both,v.itemSize,v.normalized))
  }
  const Typed=n<65535?Uint16Array:Uint32Array
  const idx=new Typed(count)
  let cursor=0,base=0
  for(const [g,lo,hi,begin,end] of chunks){
    const source=g.index.array
    for(let j=begin;j<end;j++)idx[cursor++]=source[j]+base-lo
    base+=hi-lo
  }
  result.setIndex(new T.BufferAttribute(idx,1))
  result.computeBoundingBox()
  result.computeBoundingSphere()
  return result
}
