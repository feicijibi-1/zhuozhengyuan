// Read occlusion from the actual garden in a narrow strip above the west wall.
// This is a survey aid. A direction must clear real vegetation and roof edges.
import {session} from './stability.mjs'
import {studyInputs,option} from './pinned.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const name=process.argv[2]||'horizon'
const {plugins,configure,versions}=studyInputs('day')
const simulation=process.argv.includes('--nomargin')
const options={x:+(option('x')||38),from:+(option('from')||.25),to:+(option('to')||13.9),step:+(option('step')||.25),simulation}
await session(name,async(page,files)=>{
  const {samples,results,top,skipped,trees}=await page.evaluate(async({x,from,to,step,simulation})=>{
    const {three:T,scene,camera,world,walker,renderer,sky}=garden
    const {paths}=await import('/src/plan.js')
    const W=640,H=176
    const rt=new T.WebGLRenderTarget(W,H,{depthTexture:new T.DepthTexture(W,H)})
    const dst=new T.WebGLRenderTarget(W,H,{depthBuffer:false})
    const read=new Uint8Array(W*H*4)
    const cam=new T.PerspectiveCamera(9,W/H,.18,240)
    cam.setViewOffset(W,H,0,-H*.5,W,H)
    const sheet=new T.Scene()
    const flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
    sheet.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{zMap:{value:rt.depthTexture}},depthWrite:false,depthTest:false,
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'uniform sampler2D zMap;void main(){float z=texelFetch(zMap,ivec2(gl_FragCoord.xy),0).x;float d=(240.*.18)/(240.-z*(240.-.18));gl_FragColor=vec4(vec3(d/180.),1.);}'
    })))
    const restore=[],trees=[]
    sky.water.visible=false
    const saved=renderer.getRenderTarget()
    const samples=[],results=[],top=[],skipped=[]
    const pixelY=H/(2*Math.tan(Math.PI/40))
    let culled=false
    for(let z=from;z<=to;z+=step){
      const X=x===0?(z<6?38+(6-z)/7:38-(z-6)*5/7):x
      const floor=garden.floorAt(X,z)
      if(!world.can(X,z)){skipped.push([X,z]);continue}
      cam.position.set(X,1.65+floor,z)
      cam.lookAt(X-1,1.65+floor,z)
      cam.updateMatrixWorld()
      if(!culled){
        // Use the live camera once to install the same cluster LODs.
        scene.onBeforeRender(renderer,scene,cam)
        scene.traverse(o=>{
          if(!o.isInstancedMesh||!o.name.startsWith('园树')||!o.name.endsWith('Bark'))return
          for(let i=0;i<o.count;i++){
            const m=new T.Matrix4()
            o.getMatrixAt(i,m)
            const [x,y,z]=m.elements.slice(12)
            if(Math.abs(z)<33)trees.push({name:o.name,x,y,z,height:new T.Vector3().setFromMatrixScale(m).y})
          }
        })
        culled=true
      }
      renderer.setRenderTarget(rt)
      renderer.render(scene,cam)
      renderer.setRenderTarget(dst)
      renderer.render(sheet,flat)
      renderer.readRenderTargetPixels(dst,0,0,W,H,read)
      let best=null
      const row=[]
      // One-pixel neighbourhood for the narrow finial, then 1.15 degrees
      // across the octagonal roofs. Distant tree groups can be separated out.
      const offset=(col,x,y)=>((Math.round(Math.tan(y*Math.PI/180)*Math.hypot(pixelY,col-W/2))*W)+col+x)*4
      for(let col=55;col<W-55;col+=2){
        const angle=-Math.atan((col-W*.5)/pixelY)*180/Math.PI
        let count=0,visible=0,open=0,min=5,deep=255,ridge=0,garden=0
        for(let y=4.58;y>=1.96;y-=.095){
          const w=y>4.04?1:11
          for(let dx=-w;dx<=w;dx++){
            const d=read[offset(col,dx,y)]
            count++
            if(d===255){visible++;min=Math.min(y,min);if(y>=4.04)open++}
            if(d*180/255>X+72)garden++
            if(y>3.17)deep=Math.min(deep,d)
            if(y<=4.04&&y>3.18&&d===255)ridge++
          }
        }
        const score=(simulation?garden:visible)/count
        const s={x:X,z,angle,score,treeFree:garden/count,sky:visible/count,open,min,deep:deep*180/255,ridge}
        if(!best||best.score<score)best=s
        if(score>.005)row.push(s)
      }
      row.sort((a,b)=>b.score-a.score)
      top.push(...row.slice(0,8))
      results.push(best)
      if(z===from||Math.abs(z-Math.round(z))<.1||best.score>.45){
        const canvas=document.createElement('canvas')
        canvas.width=W
        canvas.height=H
        const ctx=canvas.getContext('2d'),out=ctx.createImageData(W,H)
        for(let j=0;j<H;j++)for(let i=0;i<W;i++){
          const d=read[(j*W+i)*4],p=4*((H-1-j)*W+i)
          const rgb=d===255?[238,246,255]:d*180/255>X+72?[80,143,92]:[d*.6,d*.45,d*.5]
          out.data.set([...rgb,255],p)
        }
        ctx.putImageData(out,0,0)
        ctx.strokeStyle='#fc631c'
        ctx.strokeRect(W/2-Math.tan(best.angle*Math.PI/180)*pixelY-12,H-91,24,51)
        ctx.fillStyle='#ed8'
        ctx.font='14px sans-serif'
        ctx.fillText([X,z,best.angle,best.score,best.treeFree].map(x=>x.toFixed(2)).join(' / '),6,20)
        samples.push(canvas.toDataURL('image/png').split(',')[1])
      }
    }
    renderer.setRenderTarget(saved)
    sky.water.visible=true
    rt.dispose();dst.dispose()
    return {results,top:top.sort((a,b)=>b.score-a.score).slice(0,50),samples,trees,skipped}
  },options)
  samples.forEach((file,i)=>writeFileSync(files+'/depth-'+i+'.png',Buffer.from(file,'base64')))
  console.table(results.sort((a,b)=>b.score-a.score).slice(0,10).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Number(v.toFixed(3))]))))
  console.log('Solid',skipped)
  assert(results.length)
  return {results,top,skipped,trees,versions,options}
},{plugins,configure,width:820,height:510})
