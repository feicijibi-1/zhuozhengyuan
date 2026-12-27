import {spans,outerCount,probeCount,gridShader} from './light-layout.js'
import {contactAtlas,contactUV} from './contact-atlas.js'
import {receiveShadow,labelShadows} from './penumbra.js'
import * as T from 'three'
import {suns,direction,primaryLight} from './sun.js'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'

// The solar disc in the original 2K equirectangular capture is at (1218,239).
// Split the direct component off as a single directional source with shadows.
export const sunlight=primaryLight()
export const skyYaw=.595-sunlight.azimuth
export const fromSun=direction(sunlight)

const base=import.meta.env.BASE_URL+'light/'
async function lightVolume(){
  if(import.meta.env.DEV && new URLSearchParams(location.search).has('bake'))return null
  const res=await fetch(base+'sky.volume')
  if(!res.ok)throw Error('天光数据加载失败')
  const stream=res.body.pipeThrough(new DecompressionStream('gzip'))
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
  const expanded=bytes.length===outerCount+2*probeCount
  const size=expanded?outerCount:512*360*48
  if(!expanded&&bytes.length!==size&&bytes.length!==size+2*256*180*24)throw Error('天光采样尺寸异常')
  const map=new T.Data3DTexture(bytes.subarray(0,size),...(expanded?spans:[512,360,48]))
  map.format=T.RedFormat
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return {map,side:bytes.subarray(size)}
}
// Horizontal projected solid angles are common to every hour. Reuse the
// two spare alpha channels, without consuming another texture or sampler.
function attachSky(pair,side){
  if(!pair)return
  const n=pair[0].image.data.length/4
  if(side?.length&&side.length!==2*n)throw Error('天光与间接光体积不匹配')
  for(let part=0;part<2;part++){
    const data=pair[part].image.data
    for(let i=0;i<n;i++)data[i*4+3]=side?.[part*n+i]??128
  }
}
// A lossless R8 atlas. The original RGBA rectangle spent most of its
// memory on water and lawn and did not reach the east-bank platform.
async function platformField(limit){
  const response=await fetch(base+'floor.volume')
  if(!response.ok)throw Error('地坪光照数据加载失败')
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'))
  const {width,height,scale}=contactAtlas
  let pixels=new Uint8Array(await new Response(stream).arrayBuffer())
  let w=width*scale,h=height*scale
  // Older exports cover only the eight central tiles at the same offsets.
  if(pixels.length===52*50*scale*scale&&width!==52){
    const old=pixels
    pixels=new Uint8Array(w*h)
    for(const [,,span,d,u,v] of contactAtlas.tiles.slice(0,8)){
      for(let k=v*scale;k<(v+d)*scale;k++){
        const a=(52*k+u)*scale
        pixels.set(old.subarray(a,a+span*scale),k*w+u*scale)
      }
    }
  }
  if(pixels.length!==w*h)throw Error('地坪光照数据尺寸异常')
  while(w>limit||h>limit){
    const reduced=new Uint8Array(w*h/4)
    for(let j=0,k=0;j<h;j+=2){
      for(let i=j*w;i<(j+1)*w;i+=2){
        reduced[k++]=(pixels[i]+pixels[i+1]+pixels[i+w]+pixels[i+w+1]+2)>>2
      }
    }
    pixels=reduced
    w/=2;h/=2
  }
  const floor=new T.DataTexture(pixels,w,h,T.RedFormat)
  floor.name='地坪接触阴影'
  floor.generateMipmaps=true
  floor.magFilter=T.LinearFilter
  floor.minFilter=T.LinearMipmapLinearFilter
  floor.anisotropy=4
  floor.needsUpdate=true
  return floor
}
async function diffuseField(name='bounce'){
  const options=new URLSearchParams(location.search)
  if(import.meta.env.DEV&&(options.has('bake')||options.get('indirect')==='0'))return null
  const response=await fetch(base+name+'.volume')
  if(!response.ok)throw Error('间接光数据加载失败')
  const bytes=new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const expanded=bytes.length===probeCount*6
  const n=expanded?probeCount:256*180*24
  if(bytes.length!==n*6)throw Error('间接光数据尺寸异常')
  if(expanded)for(let i=0;i<n*3;i+=3){
    bytes[i]+=bytes[i+1]
    bytes[i+2]+=bytes[i+1]
  }
  const textures=[]
  for(const offset of [0,n*3]){
    const data=new Uint8Array(n*4)
    for(let i=0,j=offset;i<n*4;i+=4,j+=3){
      data[i]=bytes[j];data[i+1]=bytes[j+1];data[i+2]=bytes[j+2];data[i+3]=255
    }
    const t=new T.Data3DTexture(data,...(expanded?spans.map(k=>k/2):[256,180,24]))
    t.minFilter=t.magFilter=T.LinearFilter
    t.needsUpdate=true
    textures.push(t)
  }
  return textures
}
// Only one texture pair is resident on the GPU. Keep a CPU copy of each
// light study after its first use, and reuse the original textures.
function alternateLight(diffuse,side){
  const cache=new Map(),pending=new Map()
  if(diffuse)cache.set('day',diffuse.slice(0,2).map(t=>t.image.data))
  return {
    prepare(id){
      if(!this.ready(id))return pending.get(id)
    },
    ready(id){
      if(!diffuse||cache.has(id))return true
      if(!pending.has(id)){
        const task=diffuseField(suns[id].irradiance).then(pair=>{
          attachSky(pair,side)
          cache.set(id,pair.map(t=>t.image.data))
        }).catch(()=>{
          // Keep the garden navigable if a secondary study is unavailable.
          cache.set(id,cache.get('day'))
        }).finally(()=>pending.delete(id))
        pending.set(id,task)
      }
      return false
    },
    apply(id){
      if(!diffuse)return
      const pair=cache.get(id)
      for(let i=0;i<2;i++){
        if(diffuse[i].image.data===pair[i])continue
        diffuse[i].image.data=pair[i]
        diffuse[i].needsUpdate=true
      }
    }
  }
}
export async function loadLight(limit=4096){
  const opts=new URLSearchParams(location.search)
  const skip=import.meta.env.DEV&&(opts.has('bake')||opts.get('indirect')==='0')
  const [hdr,sky,diffuse,floor]=await Promise.all([
    new HDRLoader().loadAsync(base+'kloofendal_48d_partly_cloudy_puresky_2k.hdr'),
    lightVolume(),diffuseField(),skip?null:platformField(limit)
  ])
  if(diffuse)diffuse.push(floor)
  const {data,width,height}=hdr.image
  const cap=T.DataUtils.toHalfFloat(12.)
  for(let i=0;i<data.length;i+=4){
    // Replace the panorama's mirrored ground with a dim green-grey bounce.
    if(i>=2*width*height){
      data[i]=T.DataUtils.toHalfFloat(.105)
      data[i+1]=T.DataUtils.toHalfFloat(.117)
      data[i+2]=T.DataUtils.toHalfFloat(.092)
    }else{
      for(let j=0;j<3;j++)data[i+j]=Math.min(cap,data[i+j])
    }
  }
  hdr.wrapS=T.RepeatWrapping
  hdr.mapping=T.EquirectangularReflectionMapping
  hdr.needsUpdate=true
  attachSky(diffuse,sky?.side)
  return {hdr,mask:sky?.map,diffuse,fields:alternateLight(diffuse,sky?.side)}
}

// Inject after the lantern and foliage shaders. Ambient light can be lost to
// intervening trees, slabs and roofs, but indoor lights are kept independent.
export function ambientVisibility(scene,mask,rain,diffuse,night,roofMap,film=rain){
  if(!mask)return
  const expanded=mask.image.width===spans[0]
  const coordinates=expanded?gridShader:'vec3 gardenGrid(vec3 p){return (p+vec3(77.,45.,.75))/vec3(128.,90.,12.);}'
  const seen=new Set()
  const soft=!matchMedia('(pointer: coarse)').matches&&innerWidth>=760
  const sunClip=soft?labelShadows(scene):null
  scene.traverse(o=>{
    const m=o.material
    if(!o.isMesh||!m||seen.has(m)||(!m.isMeshStandardMaterial&&!m.isMeshLambertMaterial))return
    seen.add(m)
    const prior=m.onBeforeCompile
    const previousKey=m.customProgramCacheKey()
    const stone=m.isMeshStandardMaterial&&!m.transparent
    const penumbra=stone&&soft
    const path=stone&&['paving','granite','slab','hall'].includes(m.name)
    m.customProgramCacheKey=()=>previousKey+'-soft-'+penumbra+'-sky-grid-'+stone+'-rain-'+path+'-indirect-'+Boolean(diffuse)+'-cover-'+Boolean(roofMap&&path)
    m.onBeforeCompile=function(shader,renderer){
      prior.call(this,shader,renderer)
      if(penumbra)receiveShadow(shader,sunClip,fromSun)
      shader.uniforms.skyAccess={value:mask}
      shader.uniforms.wetness=film
      shader.uniforms.cloudCover=rain
      if(roofMap&&path)shader.uniforms.rainRoof={value:roofMap}
      if(diffuse){
        shader.uniforms.bounceField={value:diffuse[0]}
        shader.uniforms.bounceDirection={value:diffuse[1]}
        shader.uniforms.duskFactor=night
        if(path)shader.uniforms.floorShadow={value:diffuse[2]}
      }
      shader.vertexShader='varying vec3 vGridWorld;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',`
        #include <project_vertex>
        vec4 location=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          location=instanceMatrix*location;
        #endif
        vGridWorld=(modelMatrix*location).xyz;`)
      shader.fragmentShader=`
        ${coordinates}
        uniform highp sampler3D skyAccess;
        uniform float wetness,cloudCover;
        ${roofMap&&path?'uniform sampler2D rainRoof;':''}
        ${diffuse?`
        uniform highp sampler3D bounceField,bounceDirection;
        uniform float duskFactor;`:''}
        ${diffuse&&path?'uniform sampler2D floorShadow;\n'+contactUV:''}
        varying vec3 vGridWorld;
      `+shader.fragmentShader.replace('#include <lights_fragment_begin>',`
        vec3 outwards=inverseTransformDirection(normal,viewMatrix);
        vec3 cell=(vGridWorld+outwards*.151).xzy;
        vec3 skyCoord=gardenGrid(cell);
        vec2 edgeDistance=min(skyCoord.xy,1.-skyCoord.xy)*${expanded?'vec2(450.,276.)':'vec2(128.,90.)'};
        float localField=smoothstep(.05,1.36,min(edgeDistance.x,edgeDistance.y));
        float openSky=mix(.777,texture(skyAccess,skyCoord).r,localField);
        openSky=mix(openSky,1.,smoothstep(10.7,14.,vGridWorld.y));
        float exposureToSky=clamp(1.19*openSky,0.,1.);
        ${roofMap&&path?`
          float roofLevel=texture2D(rainRoof,(vGridWorld.xz+vec2(127.,62.))/vec2(324.,188.)).r*(255./16.);
          float shelterFactor=1.-smoothstep(.12,.29,roofLevel-vGridWorld.y);
        `:'float shelterFactor=1.;'}
        ${stone?`
          float retained=wetness;
          ${path?`
            // Raised faces lose their film first. The open, rough joints
            // retain water after the sky clears and the eaves stop dripping.
            vec2 bed=vGridWorld.xz;
            float textureHeight=texture2D(map,bed*.372).g;
            float mottling=texture2D(map,bed*1.82).g;
            vec2 pathWarp=bed+vec2(.061*textureHeight,.047*mottling);
            float groove=.469+.137*sin(pathWarp.x*2.3+1.72*cos(pathWarp.y*1.57))+.114*sin(6.4*pathWarp.y+pathWarp.x*3.7);
            float bedWater=groove+textureHeight*.721-mottling*.56-.185*material.diffuseColor.g;
            float pool=smoothstep(.424,.593,bedWater);
            float drying=(1.-wetness)*(.19+1.56*(1.-pool))*(.52+.48*openSky);
            retained=max(cloudCover,wetness-drying);
          `:''}
          float exposed=retained*exposureToSky*shelterFactor;
          material.roughness=mix(material.roughness,.285,exposed*.68);
          material.diffuseColor*=1.-.337*exposed;`:''}
        #include <lights_fragment_begin>
      `).replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        float daylight=.49+.57*pow(exposureToSky,.63);
        reflectedLight.indirectDiffuse*=mix(vec3(1.07,1.0,.92),vec3(1.),exposureToSky)*daylight;
        ${diffuse?`
          // Multi-bounce diffuse reconstruction. The RGB terms carry the
          // directional radiance; alpha holds horizontal sky visibility.
          vec3 probePoint=gardenGrid(cell+outwards.xzy*.215);
          vec4 irradianceProbe=texture(bounceField,probePoint);
          vec4 momentProbe=texture(bounceDirection,probePoint);
          vec3 energy=irradianceProbe.rgb;
          energy*=energy*.5;
          vec3 moment=(momentProbe.rgb-.5)*.1875;
          float intensity=dot(energy,vec3(.2126,.7152,.0722));
          float directional=clamp(1.+2.*dot(moment,outwards.xzy)/(.003+intensity),.08,2.56);
          float skyFade=localField*(1.-smoothstep(9.1,11.4,vGridWorld.y));
          vec2 skyDirection=vec2(irradianceProbe.a,momentProbe.a)-.5;
          float lateralLight=dot(skyDirection,outwards.xz)*skyFade;
          reflectedLight.indirectDiffuse*=clamp(1.+1.56*lateralLight,.49,1.61);
          reflectedLight.indirectSpecular*=clamp(1.+.87*lateralLight,.68,1.31);
          float diffuseStrength=(1.-.67*cloudCover)*(1.-.94*duskFactor)*skyFade;
          vec3 bounce=energy*directional*diffuseStrength;
          // Remove part of the uniform hemisphere fill now represented by
          // the probes. Direct sun, specular highlights and lamps stay separate.
          reflectedLight.indirectDiffuse*=1.-diffuseStrength*(.137+.197*(1.-exposureToSky));
          reflectedLight.indirectDiffuse+=material.diffuseColor.rgb*bounce*(1.39+.53*(1.-exposureToSky));
          ${path?`
            if(abs(vGridWorld.y-.12)<.012&&outwards.y>.61){
              vec2 tile=platformUV(vGridWorld.xz);
              float blocked=texture2D(floorShadow,tile).r;
              float reach=exp(-3.2*blocked);
              reflectedLight.indirectDiffuse*=reach;
              reflectedLight.indirectSpecular*=reach;
              totalEmissiveRadiance*=mix(.25,1.,reach);
            }`:''}
        `:''}
        reflectedLight.indirectSpecular*=.25+.75*exposureToSky;
      `)
      if(path)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        #include <opaque_fragment>
        // Write the water film only on upward, exposed paving. It is read
        // after the mirror pass, never while filling the reflection target.
        float deck=smoothstep(.91,.997,outwards.y)*(1.-smoothstep(.14,.29,vGridWorld.y));
        float wetStone=deck*shelterFactor*smoothstep(.11,.71,exposureToSky)*retained;
        gl_FragColor.a=1.-wetStone*(.035+.941*pool);
      `)
    }
    m.needsUpdate=true
  })
}
