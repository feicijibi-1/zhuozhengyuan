// Node 24. No browser or workers. Keep a single CPU thread for a full run.
// node --single-threaded tools/room-bounce.mjs --draft [--only=west,yuan]
// node --single-threaded tools/room-bounce.mjs --full
// The sole output root is screens/room20A. Encoded light is dimensionless.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {registerHooks} from 'node:module'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {constants,setPriority} from 'node:os'
import assert from 'node:assert/strict'

const {min,max,abs,sqrt,hypot,floor,cos,sin,PI}=Math
const {lerp:mix,clamp,smoothstep}=T.MathUtils
const round=(x,n=6)=>Number(x.toFixed(n))
const quantile=(arr,q)=>arr[floor(q*(arr.length-1))]
const average=arr=>arr.reduce((a,b)=>a+b,0)/max(1,arr.length)
const amberY=.2126+.7152*.375+.0722*.097
const amber=(r,g,b)=>(.2126*r+.7152*.375*g+.0722*.097*b)/amberY
const reportXYZ=p=>p.toArray().map(v=>round(v,4))
export const atlas={width:64,depth:48,layers:20,pitch:.25,scale:[1,.25,4,1]}
// Plate heights and column-grid dimensions from the actual local frames.
export const rooms=[
  {id:'west',name:'卅六鸳鸯馆',cx:-54,cz:17,w:13.91,d:9.64,floor:.12,top:3.735},
  {id:'yuan',name:'远香堂',cx:5,cz:22,w:13.98,d:8.5,floor:.12,top:3.70},
  {id:'tower',name:'见山楼',cx:-21,cz:-25,w:11.72,d:7.77,floor:.12,top:3.14},
  {id:'upper',name:'见山楼',cx:-21,cz:-25,w:10.61,d:6.66,floor:4.125,top:6.93},
  {id:'boat',name:'香洲',cx:-25,cz:13.225,w:4.24,d:8.65,floor:.12,top:3.05},
  {id:'cabin',name:'香洲',cx:-25,cz:16.19,w:4.24,d:2.94,floor:3.1745,top:7.56}
].map((r,tile)=>({...r,tile}))
const {width:W,depth:D,layers:H,pitch:step}=atlas
const plane=W*D,cells=plane*H
const emit=4,opaque=0,pitchEpsilon=.00036

export async function loadRooms(){
  globalThis.self=globalThis
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
  globalThis.ProgressEvent=class {constructor(_,opt){Object.assign(this,opt)}}
  globalThis.matchMedia=()=>({matches:false})
  globalThis.innerWidth=1280
  globalThis.location={search:'?bake=1'}
  const src=new URL('../src/',import.meta.url)
  const hooks=registerHooks({load(url,ctx,next){
    const mod=next(url,ctx)
    if(url.startsWith(src.href)&&url.endsWith('.js')){
      return {...mod,source:"import.meta.env={BASE_URL:'public/',DEV:true};\n"+mod.source.toString()}
    }
    return mod
  }})
  const {architecture,loadArchitecture}=await import('../src/architecture.js')
  const {lanterns}=await import('../src/lanterns.js')
  const {addAccents}=await import('../src/accents.js')
  const {decks}=await import('../src/plan.js')
  const {WalkWorld}=await import('../src/movement.js')
  hooks.deregister()
  const original=GLTFLoader.prototype.loadAsync
  GLTFLoader.prototype.loadAsync=function(url){
    assert.match(url,/^public\/models\/[\w-]+\.glb$/)
    const bytes=readFileSync(url)
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  }
  const scene=new T.Scene(),world=new WalkWorld()
  try{
    const sources=architecture(scene,world,await loadArchitecture())
    await addAccents(scene,world)
    const {field}=lanterns(scene,sources)
    // terrain.js builds these same 82 mm slabs. Use their support plane,
    // omitting only the millimetre paving bevels and dirt between the flags.
    for(const [x,z,w,d,h] of decks.slice(0,-1)){
      const deck=new T.Mesh(new T.BoxGeometry(w,.082,d),new T.MeshStandardMaterial({color:0xafaead}))
      deck.name='floor'
      deck.position.set(x,h-.041,z)
      scene.add(deck)
    }
    scene.updateMatrixWorld(true)
    return {scene,sources,field}
  }finally{GLTFLoader.prototype.loadAsync=original}
}

// Reproduce the four-channel garden atlas at a world-space sample.
export function legacy(field,x,y,z){
  const {data,width,height}=field.map.image,b=field.scale
  const u=clamp((x-b.x)*width/b.z-.5,0,width-1)
  const v=clamp((z-b.y)*height/b.w-.5,0,height-1)
  const i=floor(u),j=floor(v),fx=u-i,fz=v-j
  const a=(j*width+i)*4,dx=i<width-1?4:0,dz=j<height-1?4*width:0
  const channel=k=>mix(mix(data[a+k],data[a+dx+k],fx),mix(data[a+dz+k],data[a+dz+dx+k],fx),fz)/255
  const base=mix(channel(0),channel(1),smoothstep(y,0,2.55))
  const low=mix(base,channel(2),smoothstep(y,2.55,4.2))
  return mix(low,channel(3),smoothstep(y,4.2,6.5))*smoothstep(y,-.36,.11)*(1-smoothstep(y,6.6,7.6))
}

// Each record is a triangle origin, two edges, unit normal, amber-weighted
// linear diffuse albedo, surface type, glass tint and object index.
const stride=16
const albedo={timber:amber(.081,.025,.014),board:amber(.122,.044,.023),
  lime:amber(.774,.752,.662),stone:amber(.34,.352,.381),tile:amber(.049,.055,.061)}
const paneScale=[0,amber(.73,.81,.88),amber(.73,.81,.88),amber(.173,.29,1.26)]
const alpha=[0,.132,.47,.62]
function reflectance(part,section,r,g,b){
  let value=amber(r,g,b)
  const m=part.material
  if(m.map?.repeat.x===16){
    // Atlas ranges in garden_roofs.py and columns.py. Retain the actual
    // local paint (including the pale plaster under the blue windows).
    value*=section>.407&&section<.555?albedo.board:
      section>=.555&&section<.647?albedo.timber:
      section>=.744&&section<.825?albedo.stone:section>.824?albedo.lime:albedo.tile
  }else if(part.name.endsWith('_wood'))value*=.82
  else if(part.userData.furnishing)value*=.83
  return clamp(value,.016,.8)
}

export function collect(model,room){
  const {scene,sources}=model
  const root=scene.getObjectByName(room.name)
  assert(root)
  const items=[],lamps=[]
  const stats={opaque:0,clear:0,shell:0,blue:0,shade:0}
  const consider=o=>{
    if(!o.isMesh||!o.visible||o.material.isShaderMaterial)return
    const shade=sources.includes(o.material)
    if(o.material.transparent&&!o.name.endsWith('_glass'))return
    for(let i=0;i<(o.isInstancedMesh?o.count:1);i++){
      const matrix=new T.Matrix4()
      if(o.isInstancedMesh){
        o.getMatrixAt(i,matrix)
        matrix.premultiply(o.matrixWorld)
      }else matrix.copy(o.matrixWorld)
      const pos=new T.Vector3().setFromMatrixPosition(matrix)
      if(abs(pos.x-room.cx)>11||abs(pos.z-room.cz)>10.5)continue
      const color=o.material.color.clone()
      if(o.instanceColor){
        const tint=new T.Color()
        o.getColorAt(i,tint)
        color.multiply(tint)
      }
      const light=shade?{pos,inverse:matrix.clone().invert(),triangles:[],area:0,
        colour:o.material.emissive.toArray(),power:2.768}:null
      if(light)lamps.push(light)
      const isCeiling=['yuanxiang','ducks','jianshan','boat'].includes(o.name)||
        o.geometry.type==='BoxGeometry'&&o.name!=='floor'&&
        max(abs(matrix.elements[0]),abs(matrix.elements[2]),abs(matrix.elements[8]),abs(matrix.elements[10]))>.7
      items.push({o,matrix,color,light,isCeiling,instance:i,name:o.name||o.geometry.type})
    }
  }
  root.traverseVisible(consider)
  for(const o of scene.children)if(o.userData.furnishing||o.name==='floor')consider(o)
  const size=items.reduce((sum,{o})=>sum+(o.geometry.index?.count??o.geometry.attributes.position.count)/3,0)
  const data=new Float64Array(size*stride)
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3()
  let count=0
  items.forEach(({o,matrix,color,light},owner)=>{
    const {index,attributes}=o.geometry,{position,uv,color:tint}=attributes
    const len=index?.count??position.count
    const vcolor=o.material.vertexColors&&tint
    const pane=o.name.endsWith('_glass')
    for(let j=0;j<len;j+=3){
      const i0=index?index.getX(j):j,i1=index?index.getX(j+1):j+1,i2=index?index.getX(j+2):j+2
      a.fromBufferAttribute(position,i0).applyMatrix4(matrix)
      b.fromBufferAttribute(position,i1).applyMatrix4(matrix).sub(a)
      c.fromBufferAttribute(position,i2).applyMatrix4(matrix).sub(a)
      n.crossVectors(b,c)
      const length=n.length()
      if(length<1e-11)continue
      n.multiplyScalar(1/length)
      const off=count*stride
      a.toArray(data,off);b.toArray(data,off+3);c.toArray(data,off+6);n.toArray(data,off+9)
      let r=color.r,g=color.g,blue=color.b
      if(vcolor){
        r*=(tint.getX(i0)+tint.getX(i1)+tint.getX(i2))/3
        g*=(tint.getY(i0)+tint.getY(i1)+tint.getY(i2))/3
        blue*=(tint.getZ(i0)+tint.getZ(i1)+tint.getZ(i2))/3
      }
      const band=uv?1-(uv.getY(i0)+uv.getY(i1)+uv.getY(i2))/3:0
      const kind=light?emit:pane?(tint.getW(i0)>.69?3:tint.getW(i0)>.38?2:1):opaque
      if(light){
        light.triangles.push({a:a.clone(),b:b.clone(),c:c.clone(),n:n.clone(),area:length*.5})
        light.area+=length*.5
      }
      data[off+12]=reflectance(o,band,r,g,blue)
      data[off+13]=kind
      data[off+14]=kind===3?amber(.173*(r*1.23+.057),.29*(g*1.23+.057),1.26*(blue*1.23+.057)):
        pane?amber(.73*(r*1.23+.057),.81*(g*1.23+.057),.88*(blue*1.23+.057)):0
      data[off+15]=owner
      stats[['opaque','clear','shell','blue','shade'][kind]]++
      count++
    }
  })
  return {data:data.subarray(0,count*stride),count,items,lamps,stats}
}

// Compact, binned surface-area BVH. Triangle storage is rearranged into
// leaf order once so hundreds of millions of ray tests need no objects.
export function buildTree({data:faces,count,items}){
  const indices=Uint32Array.from({length:count},(_,i)=>i)
  const boxes=new Float64Array(count*9)
  for(let i=0;i<count;i++){
    const b=i*9,p=i*stride
    for(let k=0;k<3;k++){
      const a=faces[p+k],x=faces[p+k+3],y=faces[p+k+6]
      boxes[b+k]=a+min(0,x,y)
      boxes[b+3+k]=a+max(0,x,y)
      boxes[b+6+k]=a+(x+y)/3
    }
  }
  const limit=count*2,tree=new Float64Array(limit*6)
  const start=new Int32Array(limit),end=new Int32Array(limit)
  const bins=12,cnt=new Int32Array(bins),extent=new Float64Array(bins*6)
  const leftCost=new Float64Array(bins)
  const area=(x,y,z)=>x*y+x*z+y*z
  let next=0,maxDepth=0
  function cost(reverse){
    let x=Infinity,y=Infinity,z=Infinity,X=-Infinity,Y=-Infinity,Z=-Infinity
    let num=0,best=Infinity,pivot=0
    for(let i=0;i<bins-1;i++){
      const k=reverse?bins-i-1:i,o=k*6
      if(cnt[k]!==0){
        x=min(x,extent[o]);y=min(y,extent[o+1]);z=min(z,extent[o+2])
        X=max(X,extent[o+3]);Y=max(Y,extent[o+4]);Z=max(Z,extent[o+5])
        num+=cnt[k]
      }
      const a=num?area(X-x,Y-y,Z-z)*num:Infinity
      if(!reverse)leftCost[k]=a
      else if(a+leftCost[k-1]<best){best=a+leftCost[k-1];pivot=k}
    }
    return pivot
  }
  function build(lo,hi,depth){
    const id=next++,o=id*6
    maxDepth=max(maxDepth,depth)
    let x=Infinity,y=Infinity,z=Infinity,X=-Infinity,Y=-Infinity,Z=-Infinity
    let sx=Infinity,sy=Infinity,sz=Infinity,bx=-Infinity,by=-Infinity,bz=-Infinity
    for(let i=lo;i<hi;i++){
      const b=indices[i]*9
      x=min(x,boxes[b]);y=min(y,boxes[b+1]);z=min(z,boxes[b+2])
      X=max(X,boxes[b+3]);Y=max(Y,boxes[b+4]);Z=max(Z,boxes[b+5])
      sx=min(sx,boxes[b+6]);sy=min(sy,boxes[b+7]);sz=min(sz,boxes[b+8])
      bx=max(bx,boxes[b+6]);by=max(by,boxes[b+7]);bz=max(bz,boxes[b+8])
    }
    tree[o]=x-1e-7;tree[o+1]=y-1e-7;tree[o+2]=z-1e-7
    tree[o+3]=X+1e-7;tree[o+4]=Y+1e-7;tree[o+5]=Z+1e-7
    const span=max(bx-sx,by-sy,bz-sz)
    if(hi-lo<=5||span<1e-8||depth>=52){start[id]=lo;end[id]=hi;return id}
    const axis=span===bx-sx?0:span===by-sy?1:2
    const base=axis===0?sx:axis===1?sy:sz
    const scale=(bins-1e-7)/span
    cnt.fill(0)
    for(let i=lo;i<hi;i++){
      const b=indices[i]*9
      const k=((boxes[b+6+axis]-base)*scale)|0,t=k*6
      if(!cnt[k]++){
        for(let v=0;v<6;v++)extent[t+v]=boxes[b+v]
      }else{
        for(let v=0;v<3;v++){
          extent[t+v]=min(extent[t+v],boxes[b+v])
          extent[t+v+3]=max(extent[t+v+3],boxes[b+v+3])
        }
      }
    }
    cost(false)
    const position=base+cost(true)/scale
    let cut=lo
    for(let i=lo;i<hi;i++)if(boxes[indices[i]*9+6+axis]<position){
      const t=indices[cut];indices[cut++]=indices[i];indices[i]=t
    }
    if(cut===lo||cut===hi)cut=(lo+hi)>>1
    start[id]=-axis-1
    build(lo,cut,depth+1)
    end[id]=build(cut,hi,depth+1)
    return id
  }
  build(0,count,0)
  const data=new Float64Array(faces.length),structural=new Uint8Array(count)
  for(let i=0;i<count;i++){
    const t=i*stride,s=indices[i]*stride
    for(let j=0;j<stride;j++)data[t+j]=faces[s+j]
    structural[i]=Number(items[data[t+15]].isCeiling)
  }
  const stack=new Int32Array(maxDepth+3)
  // mode=0 nearest, 1 segment to lamp (any solid ends the test),
  // 2 upward test against beams, soffits and ceilings alone.
  function intersect(x,y,z,u,v,w,near,far,mode){
    const du=u===0?1e30:1/u,dv=v===0?1e30:1/v,dw=w===0?1e30:1/w
    const ku=u<0?3:0,kv=v<0?4:1,kw=w<0?5:2
    let head=1,result=-1
    stack[0]=0
    while(head>0){
      const id=stack[--head],p=id*6
      const t0=max(near,(tree[p+ku]-x)*du,(tree[p+kv]-y)*dv,(tree[p+kw]-z)*dw)
      const t1=min(far,(tree[p+3-ku]-x)*du,(tree[p+5-kv]-y)*dv,(tree[p+7-kw]-z)*dw)
      if(t0>t1)continue
      const a=start[id],b=end[id]
      if(a<0){
        const reverse=a===-1?ku===3:a===-2?kv===4:kw===5
        stack[head++]=reverse?id+1:b
        stack[head++]=reverse?b:id+1
        continue
      }
      for(let j=a;j<b;j++){
        if(mode===2&&!structural[j])continue
        const k=j*stride
        const fx=data[k+6],fy=data[k+7],fz=data[k+8]
        const px=v*fz-w*fy,py=w*fx-u*fz,pz=u*fy-v*fx
        const ex=data[k+3],ey=data[k+4],ez=data[k+5]
        const det=ex*px+ey*py+ez*pz
        if(abs(det)<1e-13)continue
        const dx=x-data[k],dy=y-data[k+1],dz=z-data[k+2]
        const s=(dx*px+dy*py+dz*pz)/det
        if(s< -1e-8||s>1.00000001)continue
        const qx=dy*ez-dz*ey,qy=dz*ex-dx*ez,qz=dx*ey-dy*ex
        const t=(u*qx+v*qy+w*qz)/det
        if(t< -1e-8||s+t>1.00000001)continue
        const r=(fx*qx+fy*qy+fz*qz)/det
        if(r<=near||r>=far)continue
        if(mode===1&&(data[k+13]===opaque||data[k+13]===emit))return -2
        far=r;result=k
      }
    }
    hit.distance=far
    return result
  }
  const hit={distance:0}
  return {intersect,hit,data,items,count,nodes:next,maxDepth}
}
