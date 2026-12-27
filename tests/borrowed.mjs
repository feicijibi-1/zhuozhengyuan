import {session} from './stability.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'

await session('borrowed16',async(page,files)=>{
  await page.evaluate(async()=>{
    const {scene,three:T,camera,renderer,walker,world}=garden
    const {eastCourt}=await import('/src/plan.js')
    const tower=scene.getObjectByName('Beisi')
    const original=tower.material
    // Keep the real radial depth remapping in the vertex stage.
    // Colour is the sole change. The garden still writes its actual depth.
    const marker=original.clone()
    marker.fragmentShader='void main(){gl_FragColor=vec4(1.,0.,1.,1.);}'
    const W=1280,H=800
    const target=new T.WebGLRenderTarget(W,H)
    const pixels=new Uint8Array(W*H*4)
    window.borrowed={
      origin:eastCourt.view,centre:[eastCourt.x,eastCourt.z],
      inspect(){
        const saved=renderer.getRenderTarget(),before=tower.material
        try{
          tower.material=marker
          renderer.setRenderTarget(target)
          renderer.clear()
          renderer.render(scene,camera)
          renderer.readRenderTargetPixels(target,0,0,W,H,pixels)
        }finally{
          tower.material=before
          renderer.setRenderTarget(saved)
        }
        const canvas=document.createElement('canvas')
        canvas.width=W
        canvas.height=H
        const ctx=canvas.getContext('2d'),mask=ctx.createImageData(W,H)
        let count=0,x0=W,x1=0,y0=H,y1=0
        for(let j=0;j<W*H;j++){
          const i=j*4
          if(pixels[i]!==255||pixels[i+1]!==0||pixels[i+2]!==255)continue
          const x=j%W,y=H-1-Math.floor(j/W)
          mask.data.set([255,64,0,255],4*(x+y*W))
          count++
          x0=Math.min(x0,x); x1=Math.max(x1,x)
          y0=Math.min(y0,y); y1=Math.max(y1,y)
        }
        ctx.putImageData(mask,0,0)
        const p=camera.position
        const size=new T.Box3().setFromObject(tower,true)
        const d=Math.hypot(p.x-tower.position.x,p.z-tower.position.z)
        const angle=Math.atan2(size.max.y-p.y,d)*180/Math.PI
        return {count,rect:count?[x0,y0,x1,y1]:null,zoom:camera.zoom,eye:p.y-walker.pos.y,
          at:p.toArray(),angle,top:size.max.y,d,clear:world.can(p.x,p.z),
          restored:tower.material===original,gl:renderer.getContext().getError(),png:canvas.toDataURL()}
      },
      dispose(){marker.dispose();target.dispose()}
    }
  })
  const results={}
  async function capture(name,probe=false){
    await page.evaluate(async()=>{for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)})
    await page.screenshot({path:files+'/'+name+'.jpg',quality:93})
    if(probe){
      const {png,...data}=await page.evaluate(()=>borrowed.inspect())
      writeFileSync(files+'/'+name+'-mask.png',Buffer.from(png.split(',')[1],'base64'))
      results[name]=data
      console.log(name,JSON.stringify(data))
    }
  }
  await capture('west',true)
  await page.keyboard.down('z')
  await page.waitForFunction(()=>garden.camera.zoom>3.96)
  await capture('zoom',true)
  await page.keyboard.up('z')
  await page.waitForFunction(()=>garden.camera.zoom<1.015)
  await page.evaluate(()=>{const [x,z]=borrowed.origin;garden.walker.place(...garden.orientation([x,z-1.29,x-20,z-1.29-3.14,.054]))})
  await capture('shift',true)
  for(const [name,dx,dz] of [['north',0,-1],['east',1,0],['south',0,1]]){
    const ok=await page.evaluate(([a,b])=>{
      const [x,z]=borrowed.centre
      return garden.walker.place(...garden.orientation([x-a,z-b,x+a,z+b,-.065]))
    },[dx,dz])
    assert(ok)
    await capture(name)
  }
  await page.evaluate(()=>borrowed.dispose())
  for(const m of Object.values(results))assert(m.clear&&m.restored&&m.gl===0&&Math.abs(m.eye-1.65)<1e-6)
  assert(Math.abs(results.west.angle-4.6)<.12)
  assert(results.west.count>20)
  assert(results.zoom.count>results.west.count*5)
  assert.deepEqual(results.west.at,results.zoom.at)
  assert(results.shift.count<results.west.count*.3)
  return results
},{params:{view:'wuzhu'}})
