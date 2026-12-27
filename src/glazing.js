import * as T from 'three'

const profiles=['day','dawn','dusk','night','rain','storm']
const lightName=mode=>mode.rain?(mode.night?'storm':'rain'):mode.night?'night':mode.sun

// The four photographs in each atlas are in-game cube captures. Keep
// only the visible study plus its cross-fade partner in GPU memory.
export async function captureMap(){
  if(import.meta.env.DEV&&/[?&](bake|probes)=/.test(location.search))return null
  const name=new URLSearchParams(location.search).get('light')
  const loader=new T.ImageLoader(),images=new Map(),loading=new Map(),failed=new Map()
  function request(id){
    if(images.has(id))return images.get(id)
    if(loading.has(id))return loading.get(id)
    const path='light/garden'+(id==='day'?'':'-'+id)+'.webp'
    const task=loader.loadAsync(import.meta.env.BASE_URL+path).then(async image=>{
      // An Image retains the compressed WebP, but the browser can drop its
      // decoded pixels between visits. Do not decode a 3072 px panorama in
      // the draw that starts the next cross-fade. A bitmap owns the pixels.
      await image.decode()
      let pixels=image
      if(typeof createImageBitmap==='function'){
        try{
          pixels=await createImageBitmap(image,{
            imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'
          })
        }catch{
          // Engines without bitmap colour control can still use the image.
          pixels=image
        }
      }
      failed.delete(id)
      images.set(id,pixels)
      return pixels
    }).catch(()=>{
      failed.set(id,performance.now()+12000)
      return null
    }).finally(()=>loading.delete(id))
    loading.set(id,task)
    return task
  }
  function texture(id){
    const tex=new T.Texture(images.get(id))
    tex.colorSpace=T.SRGBColorSpace
    tex.flipY=false
    tex.anisotropy=4
    tex.needsUpdate=true
    tex.name='园窗 · '+id
    return tex
  }
  let current=profiles.includes(name)?name:'day',next=null
  if(!await request(current)){
    if(current==='day'||!await request('day'))return null
    current='day'
  }
  const source={value:texture(current)},target={value:source.value},blend={value:0}
  const reduced={value:0}
  return {source,target,blend,reduced,get current(){return current},get resident(){return 1+Number(next!==null)},
    ready(mode){
      const id=lightName(mode)
      if(images.has(id))return true
      if(!loading.has(id)&&performance.now()>=(failed.get(id)||0))request(id)
      return failed.has(id)
    },
    update(mode,dt){
      const id=lightName(mode)
      const loss=failed.has(id)?1:0
      reduced.value=T.MathUtils.clamp(reduced.value+(loss?1:-1)*dt*1.35,0,1)
      if(id===current&&!next)return
      if(!next&&images.has(id)){
        next=id
        target.value=texture(id)
      }
      if(!next)return
      // A fast second click reverses an unfinished transition. An earlier
      // network response must never replace the newly selected study.
      blend.value=T.MathUtils.clamp(blend.value+dt*(id===next?1.3:-3.12),0,1)
      if(blend.value===1){
        source.value.dispose()
        current=next
        source.value=target.value
        blend.value=0
        next=null
      }else if(blend.value===0&&id!==next){
        target.value.dispose()
        target.value=source.value
        next=null
      }
    }
  }
}
