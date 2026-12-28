import * as T from 'three'
import {paintPaving} from './paving-pixels.js'

// Only these local copies are changed. The original maps still serve the roofs,
// stairs, screens and rockery. No extra sampler or render pass is needed.
function sheet(original) {
  const canvas=document.createElement('canvas')
  const {width,height}=original.image
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(original.image,0,0)
  return {ctx,pixels:ctx.getImageData(0,0,width,height),original}
}

function texture({ctx,original}){
  const output=new T.CanvasTexture(ctx.canvas)
  output.name=original.name
  output.wrapS=original.wrapS
  output.wrapT=original.wrapT
  output.colorSpace=original.colorSpace
  output.repeat.copy(original.repeat)
  output.anisotropy=original.anisotropy
  return output
}

// Joint distance is measured in the real stone's half planes. A diagonal
// turn and a square joint therefore have the same scale of grit and wear.
// The shared weather and bounced light passes still shade this material.
function bridgeFinish(material){
  const prior=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-bridge-cuts'
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    const vary='varying vec4 vCutStone, vStoneFace;\n'
    shader.vertexShader=vary+'attribute vec4 stoneJoints;\nattribute vec2 stoneShade;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vCutStone=stoneJoints/2048.;
        vStoneFace=vec4(stoneShade,position.y,normal.y);
      `)
    shader.fragmentShader=vary+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      #ifdef USE_MAP
      {
        float faceUp=smoothstep(.71,.99,vStoneFace.w);
        float walking=faceUp*(1.-smoothstep(.002,.007,abs(vStoneFace.z-.12)));
        float travelled=walking*smoothstep(.13,.57,vStoneFace.x);
        float edgeWet=walking*(1.-smoothstep(.08,.39,vStoneFace.x));
        float coarse=texture2D(map,vMapUv*.45+vec2(vStoneFace.y,.33)).g;
        float trail=texture2D(map,vMapUv*vec2(1.24,.19)+vec2(.17,vStoneFace.y)).g;
        float grain=sampledDiffuseColor.g;
        float pool=clamp(.46+(.43-coarse)*6.3+(.42-grain)*2.55,0.,1.);
        float wash=clamp(.51+(.416-trail)*5.2+.8*(.411-grain),0.,1.);
        vec2 ends=min(vCutStone.xy,vCutStone.zw);
        float cut=min(ends.x,ends.y);
        float silt=1.-smoothstep(.003,.016+.029*pool,cut);
        float bed=1.-smoothstep(.01,.073+.072*pool,cut);
        float toe=1.-smoothstep(.002,.057+.067*pool,ends.y);
        float room=1.-smoothstep(.012,.092,min(ends.x,ends.y));
        float height=vStoneFace.z+.052*(grain-.45)+.04*(pool-.5);
        float foot=1.-smoothstep(-.246,.09,height);
        float splash=1.-smoothstep(-.016,.108,height-.049*(wash-.5));
        float streak=(1.-faceUp)*wash*(.42+toe*.43+.25*foot);
        float lime=(1.-pool)*(silt*faceUp+.52*streak);
        float algae=clamp(edgeWet*.48+bed*faceUp*.68+toe*.36+.61*streak+.38*foot+.36*splash,0.,1.);
        algae*=smoothstep(.43,.9,pool)*(1.-.7*travelled);
        float soil=faceUp*(.22*silt+.086*bed+.115*edgeWet)*(1.-.44*travelled);
        soil+=(1.-faceUp)*(.115*toe+.26*streak+.092*foot+.045*pool+.069*splash);
        float rim=1.-smoothstep(.003,.022,abs(height+.28-.033*(wash-.5)));
        diffuseColor.rgb*=1.-soil+.17*lime+(.24+.57*wash)*rim;
        diffuseColor.rgb*=vec3(1.)-algae*vec3(.54,.31,.71);
        roughnessFactor=clamp(roughnessFactor+.052*room+.067*algae-.109*travelled,.34,.97);
      }
      #endif
    `)
  }
}

// Origin-clean pixels are read on the original 2D canvas in all cases.
// The worker receives only their transferable buffers, without decoding
// a second copy of the source WebP or touching the scene and its materials.
const dressed=new WeakMap()
let pending

// Start before terrain(). Wait for this promise after building geometry but
// before uploading the first texture. Tools can continue using dressPaving()
// synchronously without starting any worker.
export function preparePaving(){
  if(pending)return pending.ready
  if(typeof document==='undefined'||typeof Worker==='undefined')return Promise.resolve(false)
  let worker
  try{
    worker=new Worker(new URL('./paving-worker.js',import.meta.url),{type:'module'})
  }catch{
    return Promise.resolve(false)
  }
  let complete,reject
  const ready=new Promise((ok,fail)=>{complete=ok;reject=fail})
  const job={worker,ready}
  pending=job
  const timer=setTimeout(()=>settle(),12000)
  function settle(data){
    if(pending!==job)return
    pending=null
    clearTimeout(timer)
    worker.terminate()
    try{
      if(job.apply)job.apply(data)
      complete(!!data)
    }catch(error){
      reject(error)
    }
  }
  worker.onmessage=event=>settle(event.data)
  worker.onmessageerror=()=>settle()
  worker.onerror=event=>{
    event.preventDefault()
    settle()
  }
  job.cancel=()=>settle()
  return ready
}

function paint(originals){
  const sheets=originals.map(sheet)
  const buffers=sheets.map(s=>s.pixels.data)
  const outputs=sheets.slice(0,4)
  function apply(result){
    // After a failed transfer the typed arrays can be detached. Re-read
    // the untouched source canvases rather than retaining a second copy.
    if(!result)result=paintPaving(sheets.map(({ctx})=>
      ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data))
    for(let i=0;i<outputs.length;i++){
      const {ctx}=outputs[i]
      ctx.putImageData(new ImageData(result[i],ctx.canvas.width,ctx.canvas.height),0,0)
    }
  }
  const job=pending
  if(!job||job.apply)apply(paintPaving(buffers))
  else{
    job.apply=apply
    try{
      job.worker.postMessage(buffers,buffers.map(view=>view.buffer))
    }catch{
      job.cancel()
    }
  }
  const [path,relief,flag,skin]=outputs.map(texture)
  return {path,relief,flag,skin}
}

export function dressPaving(paving,slab,stone) {
  if(!paving.map||typeof document==='undefined')return
  bridgeFinish(slab)
  const key=paving.map
  let cached=dressed.get(key)
  if(!cached){
    cached=paint([key,paving.normalMap,slab.map,slab.normalMap,stone.map])
    dressed.set(key,cached)
  }else if(pending&&!pending.apply)pending.cancel()
  paving.map=cached.path
  paving.normalMap=cached.relief
  slab.map=cached.flag
  slab.normalMap=cached.skin
}

// Split only the horizontal triangles at existing grout lines. Intersections
// are clipped to the source face, including the hexagonal pavilion corners.
// This keeps all original footprints, elevations, tile sizes and seam positions.
function clippedTop(source,xcuts,zcuts,paint) {
  const geo=source.index?source.toNonIndexed():source
  const {position:p,normal:n}=geo.attributes
  const position=[],normal=[],uv=[],color=[]
  function clip(poly,axis,at,side){
    const result=[]
    let a=poly.at(-1)
    for(const b of poly){
      const da=side*(a[axis]-at),db=side*(b[axis]-at)
      if(da*db<0){
        const t=da/(da-db)
        const k=1-axis,v=a[k]+t*(b[k]-a[k])
        result.push(axis?[v,at]:[at,v])
      }
      if(db>=0)result.push(b)
      a=b
    }
    return result
  }
  function slices(face,cuts,axis,emit){
    const a=Math.min(...face.map(p=>p[axis]))
    const b=Math.max(...face.map(p=>p[axis]))
    let start=a
    for(const end of cuts){
      if(end<=start)continue
      if(end>=b)break
      const first=clip(face,axis,end,-1)
      if(first.length>=3)emit(first)
      face=clip(face,axis,end,1)
      start=end
    }
    if(face.length>=3)emit(face)
  }
  for(let i=0;i<p.count;i+=3){
    if(n.getY(i)<.99){
      for(let k=i;k<i+3;k++){
        const x=p.getX(k),y=p.getY(k),z=p.getZ(k)
        position.push(x,y,z)
        normal.push(n.getX(k),n.getY(k),n.getZ(k))
        if(n.getY(k)<-.6)uv.push(x,z)
        else uv.push(Math.abs(n.getZ(k))>.6?x:z,y)
        color.push(1,1,1)
      }
      continue
    }
    const face=[i,i+1,i+2].map(k=>[p.getX(k),p.getZ(k)])
    slices(face,xcuts,0,column=>slices(column,zcuts,1,cell=>{
      const [x,z]=cell[0]
      for(let j=2;j<cell.length;j++){
        const [u,v]=cell[j-1],[a,b]=cell[j]
        if(Math.abs((u-x)*(b-z)-(a-x)*(v-z))<1e-12)continue
        const cx=(x+u+a)/3,cz=(z+v+b)/3
        for(const [X,Z] of [cell[0],cell[j-1],cell[j]]){
          position.push(X,p.getY(i),Z)
          normal.push(0,1,0)
          paint(X,Z,cx,cz,uv,color)
        }
      }
    }))
  }
  const out=new T.BufferGeometry()
  out.setAttribute('position',new T.Float32BufferAttribute(position,3))
  out.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
  out.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  out.setAttribute('color',new T.Float32BufferAttribute(color,3))
  return out
}

function divisions(start,end,step){
  const values=[]
  for(let j=Math.ceil(start/step);j*step<end;j++)values.push(j*step)
  return values
}

// Turn and shuffle individual square tiles within the original 4 × 4 atlas.
// Both tangent normals and the mineral pattern follow the same orientation.
export function floorTiles(geometry,random) {
  const size=.545
  geometry.computeBoundingBox()
  const {min,max}=geometry.boundingBox
  const cells=new Map()
  return clippedTop(geometry,divisions(min.x,max.x,size),divisions(min.z,max.z,size),
    (x,z,cx,cz,uv,color)=>{
      const i=Math.floor(cx/size),j=Math.floor(cz/size),key=i*1024+j
      if(!cells.has(key))cells.set(key,{
        tile:Math.floor(random()*16),flip:random()<.5,turn:random()<.5,mirror:random()<.5,
        warm:random()*.086-.043,light:.80+.34*random()
      })
      const {tile,flip,turn,mirror,warm,light}=cells.get(key)
      const u=x/size-i,v=z/size-j
      let a=flip?1-u:u,b=mirror?1-v:v
      if(turn)[a,b]=[b,a]
      uv.push((a+(tile%4))*size,(b+(tile>>2))*size)
      color.push(light+warm,light,light-warm*.69)
    })
}

// Shade the narrow, damp strip at the foot of each garden wall and break up
// long stretches of identical grass. All values are baked into terrain vertices.
function paintGrass([l,t,r,b]){
  return (x,z,cx,cz,uv,rgb)=>{
    const d=Math.min(x-l,r-x,z-t,b-z,Math.abs(x+39))
    const shelter=1-T.MathUtils.smoothstep(d,.23,.78+.18*Math.sin(z*2.4+x*1.3))
    const moisture=.072*Math.cos(.74*x-.46*z)+.061*Math.sin(.72*z+.19*x)
    uv.push(x,z)
    rgb.push(.94+1.3*moisture-.5*shelter,.96+moisture-.39*shelter,.98+.67*moisture-.47*shelter)
  }
}

export function rollingLawn({left,top,cols,rows,grid,y},bounds){
  const p=[],uv=[],rgb=[],index=[],paint=paintGrass(bounds)
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const k=i+j*cols,x=left+i/grid,z=top+j/grid
    p.push(x,y[k],z)
    paint(x,z,x,z,uv,rgb)
    if(i&&j)index.push(k-cols-1,k-1,k-cols,k-1,k,k-cols)
  }
  const g=new T.BufferGeometry()
  for(const [name,data,n] of [['position',p,3],['uv',uv,2],['color',rgb,3]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,n))
  g.setIndex(index)
  g.computeVertexNormals()
  return g.toNonIndexed()
}

export function shadyLawn(geometry,bounds) {
  const [l,t,r,b]=bounds,edges=[.19,.32,.58,1.08]
  const xs=divisions(l,r,2.4),zs=divisions(t,b,2.4)
  for(const width of edges){
    xs.push(l+width,r-width,-39-width,-39+width)
    zs.push(t+width,b-width)
  }
  return clippedTop(geometry,xs.sort((a,b)=>a-b),zs.sort((a,b)=>a-b),paintGrass(bounds))
}
