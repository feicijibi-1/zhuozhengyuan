// Compare two renders with exactly the same geometry, sun, wind and camera.
// Only replace the bound RedFormat contact field with zero for the control.
import {session} from './stability.mjs'
import {studyInputs} from './pinned.mjs'
import assert from 'node:assert/strict'

const {plugins,configure}=studyInputs('day',true)
const small=process.argv.includes('--limit')
if(small)plugins.push({name:'texture-size-test',enforce:'pre',async transform(text,id){
  if(id.endsWith('/src/main.js'))return text.replace('loadLight(renderer.capabilities.maxTextureSize)','loadLight(2048)')
}})
await session(process.argv[2]||'ground-light',async(page,files)=>{
  const frames=[]
  for(const [id,view] of [
    ['edge',[43.03,13.94,41.94,13.22,-.66]],
    ['threshold',[35.62,11.6,37.38,11.6,-.77]],
    ['room',[39.55,11.6,41.42,13.44,-.59]],
    ['hall',[1.55,20.88,1.55,19.16,-.76]],
    ['islet',[-11.68,-2,-10,-2,-.69]],
    ['stream',[9.03,-9.4,7.65,-10.13,-.88]],
    ['court',[-54,17,-57.5,12.2,-.45]],
  ]){
    const ok=await page.evaluate(view=>garden.walker.place(...garden.orientation(view)),view)
    assert(ok,'Standing position blocked '+id)
    await page.waitForTimeout(385)
    const record=await page.evaluate(()=>{
      const {scene,renderer,three:T,sky,camera}=garden
      const uniforms=new Set()
      scene.traverse(o=>{
        if(!o.material)return
        const shader=renderer.properties.get(o.material).uniforms
        if(shader?.floorShadow)uniforms.add(shader.floorShadow)
      })
      const original=[...uniforms][0].value
      if(original.format!==T.RedFormat||[...uniforms].some(u=>u.value!==original))throw Error('Mismatched atlas')
      const {width,height}=original.image,W=768,H=480
      const blank=new T.DataTexture(new Uint8Array(1),1,1,T.RedFormat)
      blank.needsUpdate=true
      const buffer=new T.WebGLRenderTarget(W,H,{colorSpace:T.SRGBColorSpace})
      const previous=renderer.getRenderTarget(),visible=sky.water.visible
      function render(texture){
        for(const u of uniforms)u.value=texture
        renderer.setRenderTarget(buffer)
        renderer.clear()
        renderer.render(scene,camera)
        const image=new Uint8Array(W*H*4)
        renderer.readRenderTargetPixels(buffer,0,0,W,H,image)
        return image
      }
      let count=0,peak=0,brightened=0,sum=0
      try{
        sky.water.visible=false
        const a=render(original),b=render(blank)
        for(let i=0;i<a.length;i+=4){
          const delta=(b[i]+b[i+1]+b[i+2]-a[i]-a[i+1]-a[i+2])/3
          if(delta<-2)brightened++
          if(delta>=2)count++
          peak=Math.max(peak,delta)
          sum+=delta
        }
      }finally{
        for(const u of uniforms)u.value=original
        renderer.setRenderTarget(previous)
        sky.water.visible=visible
        buffer.dispose()
        blank.dispose()
      }
      return {width,height,materials:uniforms.size,count,peak,brightened,sum,eye:camera.position.y-garden.walker.pos.y}
    })
    await page.waitForTimeout(115)
    await page.screenshot({path:files+'/'+id+'.jpg',quality:95})
    frames.push({id,...record})
    console.log(id,record.count,record.peak,record.brightened)
    assert.equal(record.width,small?1664:3328)
    assert.equal(record.height,small?1600:3200)
    assert(Math.abs(record.eye-1.65)<1e-6)
    if(['edge','threshold','room','hall'].includes(id)){
      assert(record.count>70&&record.peak>4,'Missing rendered shading '+id)
      assert(record.brightened===0,'Negative contact response '+id)
    }
  }
  return {frames}
},{plugins,configure,params:{light:'day'}})
