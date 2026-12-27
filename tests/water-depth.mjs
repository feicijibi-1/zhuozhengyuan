// Compare the depth used by the water shader with independent ray hits on
// real stones and foundations. Isolate the masonry only for this test.
import {session} from './stability.mjs'
import {studyInputs} from './pinned.mjs'
import {views} from '../src/lookouts.js'
import {waterY} from '../src/plan.js'
import assert from 'node:assert/strict'

const label=process.argv[2]||'water-depth'
const {versions,plugins,configure}=studyInputs('day')
const touch=process.argv.includes('--touch')
const targets=views.filter(([id])=>['bridge','creek','flower','pool','ripples','lotus-water','roof'].includes(id))
await session(label,async(page,files)=>{
  await page.evaluate(()=>{
    const {three:T,renderer,sky}=garden
    const u=sky.water.material.uniforms
    const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{image:u.mirrorDepth,grid:{value:new T.Vector2(28,20)}},
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`uniform vec2 grid;
      uniform sampler2D image;
      void main(){
        // Avoid nearest-filter ties when a coarse cell centre lands on an
        // exact texel boundary, common with the 640 x 576 compact target.
        ivec2 i=ivec2(2.*gl_FragCoord.xy)*textureSize(image,0)/ivec2(2.*grid);
        float z=texelFetch(image,i,0).x;
        vec3 enc=fract(vec3(1.,255.,65025.)*min(z,.9999999));
        enc.xy-=enc.yz/255.;
        gl_FragColor=vec4(enc,z<.999999?1.:0.);
      }`
    }))
    const dst=new T.WebGLRenderTarget(28,20,{depthBuffer:false})
    const camera=new T.Camera()
    const pixels=new Uint8Array(dst.width*dst.height*4)
    const test=new T.Scene()
    test.add(mesh)
    window.readDepth=()=>{
      const prev=renderer.getRenderTarget()
      renderer.setRenderTarget(dst)
      renderer.render(test,camera)
      renderer.readRenderTargetPixels(dst,0,0,dst.width,dst.height,pixels)
      renderer.setRenderTarget(prev)
      return {pixels,w:dst.width,h:dst.height}
    }
  })
  const report=[]
  for(const [name,v] of targets){
    const result=await page.evaluate(async({v,waterY})=>{
      const {three:T,scene,sky,camera,walker,orientation,renderer}=garden
      const water=sky.water,u=water.material.uniforms
      if(!walker.place(...orientation(v)))throw Error('No position '+v)
      await new Promise(requestAnimationFrame)
      const objects=[],saved=[]
      for(const o of scene.children){
        if(!o.visible)continue
        if(o.isMesh&&(o.geometry.hasAttribute('stoneJoints')||['叠石与驳岸','岸脚碎石','太湖石'].includes(o.name)||
          (!o.name&&['ashlar','granite','hall','slab'].includes(o.material.name))))objects.push(o)
        else if((o!==water&&o.isMesh)||o.isGroup){saved.push(o);o.visible=false}
      }
      try{
        const t=sky.uniforms.time.value
        camera.updateMatrixWorld(true)
        // Advance only the reflection throttle for a forced recapture.
        sky.uniforms.time.value+=1
        water.onBeforeRender(renderer,scene,camera)
        sky.uniforms.time.value=t
        const {pixels,w,h}=readDepth()
        const inverse=u.textureMatrix.value.clone().invert()
        const mirror=u.mirrorSampler.value.renderTarget
        const ray=new T.Raycaster(),origin=camera.position.clone()
        const height=origin.y-waterY
        origin.y=waterY-height
        const samples=[],bins={pier:0,stone:0,ashlar:0,other:0}
        let misses=0
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
          const k=(i+j*w)*4
          if(!pixels[k+3])continue
          const z=(pixels[k]+(pixels[k+1]+pixels[k+2]/255)/255)/255
          const center=(n,total,size)=>(Math.floor((2*n+1)*size/(2*total))+.5)/size
          const dir=new T.Vector3(center(i,w,mirror.width),center(j,h,mirror.height),.5)
            .applyMatrix4(inverse).sub(origin).normalize()
          if(dir.y<.06)continue
          const dist=height/dir.y
          const waterPoint=origin.clone().addScaledVector(dir,dist)
          ray.set(waterPoint,dir)
          const hit=ray.intersectObjects(objects,false)[0]
          if(!hit){misses++;continue}
          const q=new T.Vector4(...waterPoint.toArray(),1).applyMatrix4(u.textureMatrix.value)
          const ratio=z*u.depthScale.value*q.w/height
          const travel=dist*ratio/(1-ratio)
          const delta=travel-hit.distance
          const kind=hit.object.geometry.hasAttribute('stoneJoints')?'pier':hit.object.isInstancedMesh?'stone':
            hit.object.material.name==='ashlar'?'ashlar':'other'
          bins[kind]++
          samples.push({truth:hit.distance,predicted:travel,absolute:Math.abs(delta),kind})
        }
        const d=samples.map(s=>s.absolute).sort((a,b)=>a-b)
        const percentile=q=>d[Math.floor(d.length*q)]
        return {count:d.length,misses,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),
          outliers:samples.filter(s=>s.absolute>.01),bins,scale:u.depthScale.value}
      }finally{for(const o of saved)o.visible=true}
    },{v,waterY})
    await page.evaluate(async()=>{await new Promise(requestAnimationFrame);inspectGarden.sample()})
    console.log(name,result.count,result.misses,'median, P95 (mm)',(result.p50*1000).toFixed(3),(result.p95*1000).toFixed(3),result.bins)
    report.push({name,...result})
  }
  return {report,versions}
},{width:touch?844:1280,height:touch?390:720,touch,plugins,configure})
const {readFileSync}=await import('node:fs')
const {report}=JSON.parse(readFileSync('screens/'+label+'/report.json'))
assert(report.reduce((s,r)=>s+r.count,0)>250)
assert(report.every(r=>r.count>=12&&r.p95<.006))
