import {inPond} from '../src/plan.js'
import {fromSun,sunlight} from '../src/skylight.js'

// The irradiance probes use 50 cm spacing. Rasterise their surroundings at
// twice the resolution, merging the thin canopy into partially porous cells.
// Arrange X,Z,Y in memory to match the sky visibility texture.
const W=512,H=360,D=64,L=W*H
const texSize=192
const maps=new Map()
function pixels(map){
  if(!map?.image)return null
  if(maps.has(map))return maps.get(map)
  const img=map.image
  if(img.data)return null
  const c=document.createElement('canvas')
  c.width=c.height=texSize
  const ctx=c.getContext('2d')
  ctx.drawImage(img,0,0,texSize,texSize)
  map.updateMatrix()
  const data=ctx.getImageData(0,0,texSize,texSize).data
  maps.set(map,data)
  return data
}

function rasterize({scene,renderer,camera,three:T},{left=-77,top=-45,sun=fromSun,up=0}={}){
  const box=new T.Box3()
  camera.position.set(left+64,2,top+45)
  const volume=new Uint8Array(L*D*4)
  const facing=new Uint8Array(L*D*4)
  const sunCos=new Uint8Array(L*D)
  const placed=new T.Matrix4(),transform=new T.Matrix4()
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),edge=a.clone(),rise=a.clone(),normal=a.clone()
  const uv=new T.Vector2(),hue=new T.Color(),palette=new T.Color()
  let triangles=0
  renderer.shadowMap.needsUpdate=true
  scene.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)
  scene.onBeforeRender(renderer,scene,camera)
  for(let z=0;z<H;z++)for(let x=0;x<W;x++){
    if(!inPond((x+.5)*.25+left,(z+.5)*.25+top))continue
    const j=4*(x+z*W+Math.floor((.75-.36-up)*4)*L)
    volume[j]=13;volume[j+1]=33;volume[j+2]=24;volume[j+3]=255
    facing.set([128,128,255,255],j)
    sunCos[j/4]=Math.round(255*sun.y)
  }
  scene.traverseVisible(o=>{
    if(!o.isMesh||o.material.transparent||o.material.isShaderMaterial||o.material.isMeshBasicMaterial)return
    const g=o.geometry,m=o.material
    if(!g.boundingBox)g.computeBoundingBox()
    const {position:p,uv:t,color:v}=g.attributes
    const index=g.index?.array
    const foliage=m.alphaTest>0||o.name.startsWith('庭蕉')||o.name.includes('林下')||o.name.includes('lotus-')
    const material=pixels(m.map)
    const length=index?index.length:p.count
    const instances=o.isInstancedMesh?o.count:1
    for(let i=0;i<instances;i++){
      transform.copy(o.matrixWorld)
      if(o.isInstancedMesh){o.getMatrixAt(i,placed);transform.multiply(placed)}
      box.copy(g.boundingBox).applyMatrix4(transform)
      if(box.max.x<left||box.min.x>=left+128||box.max.z<top||box.min.z>=top+90||box.max.y<-.75||box.min.y>=15.25)continue
      palette.set(0xffffff)
      if(o.instanceColor)o.getColorAt(i,palette)
      if(m.color)palette.multiply(m.color)
      for(let tri=0;tri<length;tri+=3){
        const u=index?index[tri]:tri,j=index?index[tri+1]:tri+1,k=index?index[tri+2]:tri+2
        a.fromBufferAttribute(p,u).applyMatrix4(transform)
        if(a.y>16.8||a.y< -2.)continue
        b.fromBufferAttribute(p,j).applyMatrix4(transform)
        c.fromBufferAttribute(p,k).applyMatrix4(transform)
        if(Math.max(a.x,b.x,c.x)<left||Math.min(a.x,b.x,c.x)>=left+128||
          Math.max(a.z,b.z,c.z)<top||Math.min(a.z,b.z,c.z)>=top+90)continue
        edge.subVectors(b,a)
        rise.subVectors(c,a)
        normal.crossVectors(edge,rise)
        if(normal.lengthSq()<.00000005)continue
        normal.normalize()
        hue.copy(palette)
        if(v&&m.vertexColors){
          hue.r*=(v.getX(u)+v.getX(j)+v.getX(k))/3
          hue.g*=(v.getY(u)+v.getY(j)+v.getY(k))/3
          hue.b*=(v.getZ(u)+v.getZ(j)+v.getZ(k))/3
        }
        const coarse=material&&t&&(edge.lengthSq()>1||rise.lengthSq()>1)
        if(material&&t&&!coarse){
          uv.set((t.getX(u)+t.getX(j)+t.getX(k))/3,(t.getY(u)+t.getY(j)+t.getY(k))/3)
          m.map.transformUv(uv)
          const x=Math.min(texSize-1,Math.floor(uv.x*texSize))
          const y=Math.min(texSize-1,Math.floor(uv.y*texSize)),offset=(y*texSize+x)*4
          if(material[offset+3]<m.alphaTest*130)continue
          hue.r*=(material[offset]/255)**2.2
          hue.g*=(material[offset+1]/255)**2.2
          hue.b*=(material[offset+2]/255)**2.2
        }
        const r=Math.min(237,Math.round(hue.r*255)),green=Math.min(237,Math.round(hue.g*255))
        const blue=Math.min(237,Math.round(hue.b*255))
        const side=normal.dot(sun)
        if(side<0)normal.negate()
        const dir=Math.round(255*Math.abs(side))
        const nx=Math.round((normal.x+1)*127.5)
        const nz=Math.round((normal.z+1)*127.5)
        const ny=Math.round((normal.y+1)*127.5)
        const weight=foliage?78:255
        const n=Math.ceil(Math.max(edge.length(),rise.length(),b.distanceTo(c))*6.35)
        const steps=n<2?0:n
        triangles++
        for(let q=0;q<=steps;q++)for(let w=0;w<=steps-q;w++){
          const v=steps?q/steps:1/3,l=steps?w/steps:1/3
          const ix=Math.floor((a.x-left+edge.x*v+rise.x*l)*4)
          const iz=Math.floor((a.z-top+edge.z*v+rise.z*l)*4)
          const iy=Math.floor((.75-up+a.y+edge.y*v+rise.y*l)*4)
          if(ix<0||iy<0||iz<0||ix>=W||iz>=H||iy>=D)continue
          const cell=ix+iz*W+iy*L,h=4*cell
          if(volume[h+3]>weight)continue
          if(volume[h+3]===weight&&sunCos[cell]>dir)continue
          if(coarse){
            uv.set(t.getX(u)*(1-v-l)+t.getX(j)*v+t.getX(k)*l,
              t.getY(u)*(1-v-l)+t.getY(j)*v+t.getY(k)*l)
            m.map.transformUv(uv)
            const px=Math.min(texSize-1,Math.max(0,Math.floor(uv.x*texSize)))
            const py=Math.min(texSize-1,Math.max(0,Math.floor(uv.y*texSize)))
            const offset=(py*texSize+px)*4
            if(material[offset+3]<m.alphaTest*130)continue
            volume[h]=Math.round(r*(material[offset]/255)**2.2)
            volume[h+1]=Math.round(green*(material[offset+1]/255)**2.2)
            volume[h+2]=Math.round(blue*(material[offset+2]/255)**2.2)
          }else{
            volume[h]=r;volume[h+1]=green;volume[h+2]=blue
          }
          volume[h+3]=weight
          facing[h]=nx;facing[h+1]=nz;facing[h+2]=ny;facing[h+3]=weight
          sunCos[cell]=dir
        }
      }
    }
  })
  console.log('Rasterized',triangles,'triangles into 25 cm cells')
  return {volume,facing,sunCos}
}

// Store two independent outgoing radiances for each occupied cell. The
// normal points towards the sun, so the sun cannot brighten a roof soffit
// through the tiles. Thin foliage transmits a fraction of the direct light.
function lightSurfaces({volume,facing,sunCos},sky,profile=sunlight,sun=fromSun,shift=[0,0,0]){
  let active=0,lit=0
  const {x:dx,y:dy,z:dz}=sun
  const front=new Uint8Array(volume.length),back=new Uint8Array(volume.length)
  const encode=(a,l)=>Math.min(255,Math.round(Math.sqrt(a*255*l)))
  const sample=(x,z,y)=>{
    x+=shift[0];z+=shift[1];y+=shift[2]
    if(y<0)return 0
    if(x<0||z<0||x>=W||z>=H||y>=48)return 1
    return sky[Math.floor(x)+W*Math.floor(z)+L*Math.floor(y)]/255
  }
  const sideLight=(x,z,y,nx,nz)=>{
    x+=shift[0];z+=shift[1];y+=shift[2]
    if(sky.length===L*48||x<0||x>=W||z<0||z>=H||y<0||y>=48)return 0
    const k=L*48+((y>>1)*H/2+(z>>1))*W/2+(x>>1)
    return (sky[k]/255-.5)*nx+(sky[k+L*6]/255-.5)*nz
  }
  for(let i=0;i<L*D;i++){
    const j=i*4
    if(!volume[j+3])continue
    active++
    const x=i%W+.5,y=Math.floor(i/L)+.5,z=Math.floor(i/W)%H+.5
    const nx=facing[j]/127.5-1,nz=facing[j+1]/127.5-1,ny=facing[j+2]/127.5-1
    let transmission=1
    for(let d=1.83;d<154;d+=.949){
      const ix=Math.floor(x+d*dx),iz=Math.floor(z+d*dz),iy=Math.floor(y+d*dy)
      if(ix<0||ix>=W||iz<0||iz>=H||iy>=D)break
      transmission*=1-volume[4*(ix+W*iz+L*iy)+3]/255
      if(transmission<.025)break
    }
    if(transmission>.56)lit++
    const direct=transmission*sunCos[i]/255
    const leaves=facing[j+3]<128
    const positive=sample(x+1.15*nx,z+1.15*nz,y+1.15*ny)
    const negative=sample(x-1.15*nx,z-1.15*nz,y-1.15*ny)
    const toward=sideLight(x+1.15*nx,z+1.15*nz,y+1.15*ny,nx,nz)
    const away=sideLight(x-1.15*nx,z-1.15*nz,y-1.15*ny,-nx,-nz)
    const ambientFront=profile.sky*(.023+Math.max(0,(.192+.126*ny)*positive+.177*toward))
    const ambientBack=profile.sky*(.023+Math.max(0,(.192-.126*ny)*negative+.177*away))
    for(let c=0;c<3;c++){
      const scatter=[.91,1,1.095][c]
      const sun=profile.light[c]*direct
      front[j+c]=encode(volume[j+c],scatter*ambientFront+sun)
      back[j+c]=encode(volume[j+c],scatter*ambientBack+(leaves?.41*sun:0))
    }
  }
  console.log('Occupied cells',active,'with direct sun',lit)
  if(lit<35000||active<140000)throw Error('Invalid bounce sources')
  return [front,back]
}

// Light enters from the positive hemisphere of the receiver. At the hit
// we query the side facing the ray origin, attenuating through foliage.
const tracing=`
uniform highp sampler3D shape,frontLight,backLight;
uniform float height;
uniform vec3 subcell;
uniform vec3 rays[RAY_COUNT];
layout(location=0) out vec4 colour;
layout(location=1) out vec4 moment;
const vec3 extent=vec3(512.,360.,64.);
vec3 radiance(vec3 point,vec3 dir){
  vec3 ray=vec3(0.);
  float trans=1.;
  // Advance to the nearest grid face. A short intersection through a
  // canopy attenuates proportionally, without counting a thin cell twice.
  vec3 stride=1./max(abs(dir),vec3(.000001));
  vec3 cell=floor(point),stepAxis=sign(dir);
  vec3 nextHit=(.5+(.5-fract(point))*stepAxis)*stride;
  float travelled=0.;
  for(int n=0;n<104;n++){
    if(any(lessThan(cell,vec3(0.)))||any(greaterThanEqual(cell,extent))||travelled>57.16)break;
    float edge=min(nextHit.x,min(nextHit.y,nextHit.z));
    ivec3 p=ivec3(cell);
    vec4 surface=texelFetch(shape,p,0);
    if(surface.a>0.&&edge>travelled+.0005){
      float falloff=1.-smoothstep(35.,57.16,travelled);
      vec3 light=dot(surface.rgb-.5,dir)<0.?texelFetch(frontLight,p,0).rgb:texelFetch(backLight,p,0).rgb;
      float coverage=surface.a>.98?1.:1.-pow(1.-surface.a,edge-travelled);
      ray+=light*light*trans*coverage*falloff;
      trans*=1.-coverage;
      if(trans<.04)break;
    }
    travelled=edge;
    vec3 axes=step(nextHit,vec3(edge));
    cell+=stepAxis*axes;
    nextHit+=stride*axes;
  }
  return ray;
}
`

// For every occupied voxel integrate incoming light from the previous
// bounce against its normal. Multiplication by the material albedo gives
// the next order, separately for the two faces. No direct term is re-added.
const scatter=tracing+`
uniform highp sampler3D albedo;
void main(){
  vec3 start=vec3(gl_FragCoord.xy,height);
  ivec3 index=ivec3(start);
  vec4 surface=texelFetch(shape,index,0);
  if(surface.a==0.){
    colour=moment=vec4(0.);
    return;
  }
  vec3 normal=normalize(surface.rgb*2.-1.);
  vec3 positive=vec3(0.),negative=vec3(0.);
  for(int i=0;i<RAY_COUNT;i++){
    vec3 dir=rays[i];
    float cosine=dot(normal,dir);
    if(abs(cosine)<.045)continue;
    vec3 origin=start+.91*dir+.72*normal*sign(cosine);
    vec3 incoming=radiance(origin,dir);
    positive+=max(cosine,0.)*incoming;
    negative+=max(-cosine,0.)*incoming;
  }
  vec3 albedoOverPi=texelFetch(albedo,index,0).rgb*(4./float(RAY_COUNT));
  colour=vec4(sqrt(positive*albedoOverPi),1.);
  moment=vec4(sqrt(negative*albedoOverPi),1.);
}`

// Integrate the full sphere per probe. Store both the mean reflected radiance
// and the first angular moment of luminance. A layer per dispatch keeps the
// render time of each draw bounded, including on integrated GPUs.
const gather=tracing+`
void main(){
  vec3 start=vec3(gl_FragCoord.xy*2.,height)-subcell;
  vec3 sum=vec3(0.),first=vec3(0.);
  for(int i=0;i<RAY_COUNT;i++){
    vec3 dir=rays[i];
    vec3 ray=radiance(start+dir*1.08,dir);
    sum+=ray;
    first+=dir*dot(ray,vec3(.2126,.7152,.0722));
  }
  colour=vec4(sqrt(sum*(2./float(RAY_COUNT))),1.);
  moment=vec4(clamp(first*(16./(3.*float(RAY_COUNT)))+.5,0.,1.),1.);
}`

function transfer(garden,voxel,first,passes,{rays=192,scatterRays=96,phase=0,shift=[0,0,0]}={}){
  const {renderer,three:T}=garden
  function grid(data){
    const f=new T.Data3DTexture(data,W,H,D)
    f.minFilter=f.magFilter=T.NearestFilter
    f.needsUpdate=true
    return {value:f}
  }
  const u={shape:grid(voxel.facing),albedo:grid(voxel.volume),frontLight:grid(first[0]),
    backLight:grid(first[1]),height:{value:0},subcell:{value:new T.Vector3(...shift)},rays:{value:[]}}
  const pass=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,.1,3)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2))
  quad.frustumCulled=false
  pass.add(quad)
  const target=(w,h)=>new T.WebGLRenderTarget(w,h,{depthBuffer:false,count:2})
  const init=(fragmentShader,count,rotation)=>{
    quad.material.dispose()
    quad.material=new T.ShaderMaterial({uniforms:u,glslVersion:T.GLSL3,defines:{RAY_COUNT:count},
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader})
    u.rays.value=Array.from({length:count},(_,i)=>{
      const y=(i+.5)*2/count-1,a=i*2.3999632297+rotation+phase*1.941611038,h=Math.sqrt(1-y*y)
      return new T.Vector3(Math.cos(a)*h,Math.sin(a)*h,y)
    })
  }
  function source(pair){
    for(const [index,key] of ['frontLight','backLight'].entries()){
      u[key].value.image.data=pair[index]
      u[key].value.needsUpdate=true
    }
  }
  function integrate(rt,layers,scale,visit){
    const {width:w,height:h}=rt
    const slice=new Uint8Array(w*h*4)
    renderer.setRenderTarget(rt)
    for(let s=0;s<layers;s++){
      u.height.value=(s+.5)*scale
      renderer.render(pass,flat)
      for(let part=0;part<2;part++){
        renderer.readRenderTargetPixels(rt,0,0,w,h,slice,undefined,part)
        visit(s,part,slice)
      }
    }
    renderer.setRenderTarget(null)
  }

  const reflected=target(W,H)
  const cumulative=first
  const next=passes>1?first.map(x=>new Uint8Array(x.length)):null
  for(let order=2;order<=passes;order++){
    init(scatter,scatterRays,order*1.893)
    let energy=0,gain=0
    integrate(reflected,D,1,(s,part,slice)=>{
      const out=next[part],sum=cumulative[part],offset=s*L*4
      for(let i=0;i<slice.length;i+=4){
        if(!slice[i+3])continue
        for(let c=0;c<3;c++){
          const k=offset+i+c,v=slice[i+c]
          out[k]=v
          energy+=sum[k]*sum[k]
          gain+=v*v
          sum[k]=Math.min(255,Math.round(Math.sqrt(sum[k]*sum[k]+v*v)))
        }
      }
    })
    if(!(gain>0&&gain<energy))throw Error('Nonphysical diffuse order '+order)
    console.log('Reflected order',order,'energy relative to accumulated',gain/energy)
    source(next)
  }
  reflected.dispose()
  source(cumulative)
  const w=W/2,h=H/2,layer=w*h,values=new Uint8Array(6*layer*24)
  init(gather,rays,.067)
  const probes=target(w,h)
  integrate(probes,24,2,(s,part,slice)=>{
    let target=(part*24+s)*layer*3
    for(let i=0;i<slice.length;i+=4){
      values[target++]=slice[i];values[target++]=slice[i+1];values[target++]=slice[i+2]
    }
    if(part===1&&(s+1)%6===0)console.log('Irradiance layer',s+1)
  })
  probes.dispose()
  for(const key of ['shape','albedo','frontLight','backLight'])u[key].value.dispose()
  quad.material.dispose()
  quad.geometry.dispose()
  return values
}
export function bouncePatch(garden,access,{left,top,profile,sun,passes,rays,scatterRays,phase=0}){
  // Two complementary tetrahedra sample the eight octants of a voxel.
  // Both sets are balanced. The output probes stay in fixed world positions.
  const shifts=[[0,0,0],[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1],
    [-1,-1,-1],[-1,1,1],[1,-1,1],[1,1,-1]]
  const shift=shifts[phase].map(v=>v*.25)
  const voxel=rasterize(garden,{left:left+shift[0]/4,top:top+shift[1]/4,up:shift[2]/4,sun})
  const first=lightSurfaces(voxel,access,profile,sun,shift)
  garden.renderer.shadowMap.enabled=false
  const result=transfer(garden,voxel,first,passes,{rays,scatterRays,phase,shift})
  const error=garden.renderer.getContext().getError()
  if(error)throw Error('Indirect WebGL '+error)
  return result
}
export async function bakeIrradiance(garden,passes=3){
  const sky=await fetch('/light/sky.volume')
  const access=new Uint8Array(await new Response(sky.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  if(![L*48,L*60].includes(access.length))throw Error('Bake sky visibility first')
  const voxel=rasterize(garden)
  const first=lightSurfaces(voxel,access)
  garden.renderer.shadowMap.enabled=false
  const values=transfer(garden,voxel,first,passes)
  const w=W/2,layer=w*H/2
  const corners=[[5,1.5,22],[-10,1.5,-2],[-20,1.5,4],[5,1.5,10],[-30,1.5,18]]
  const report=corners.map(([x,y,z])=>{
    const i=(Math.floor((x+77)*2)+w*Math.floor((z+45)*2)+layer*Math.floor((y+.75)*2))*3
    return Array.from(values.slice(i,i+3)).concat([...values.slice(i+layer*72,i+layer*72+3)])
  })
  console.log('Probe RGB and moments',JSON.stringify(report))
  if(report.every(v=>v[0]===0)||report.every(v=>v[3]===0))throw Error('Empty irradiance field')
  return values
}
