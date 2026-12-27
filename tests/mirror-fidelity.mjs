// Compare the same instant against the complete, uncropped tree set. Run
// both projections plus the paving mirror. A bright marker in an unused
// water target catches an incorrectly skipped reflection in the visible scene.
import assert from 'node:assert/strict'
import {session} from './stability.mjs'
import {stands} from './stands20.mjs'
import {option,studyInputs} from './pinned.mjs'
import {writeFileSync} from 'node:fs'

const label=process.argv[2]||'mirrors'
const touch=process.argv.includes('--touch')
const light=option('light')||'day'
const extra=option('only')?.split(',')
const views=Object.values(stands).flat().filter(v=>!extra||extra.includes(v[0]))
const ratios=option('ratios')?.split(',').map(Number)
const fixture=ratios?views.flatMap(([id,title,view])=>ratios.map(k=>[id+'-'+k,title,view,k])):views
assert(fixture.length)
const pinned=studyInputs(light,true)
const instrument={
  name:'independent-culling-reference',
  enforce:'pre',
  transform(src,id){
    if(id.endsWith('/tree-assets.js')){
      assert(src.includes('tree.active=shadow||')&&src.includes('frustum.planes,shadow)'))
      return src.replace('tree.active=shadow||','tree.active=window.submitAll||shadow||')
        .replace('frustum.planes,shadow)','frustum.planes,shadow||window.submitAll)')
    }
    if(id.endsWith('/atmosphere.js')){
      assert(src.includes('!seesPond(view)')&&src.includes('if(!dirtySky&&'))
      return src.replace('!seesPond(view)','!window.submitAll&&!seesPond(view)')
        .replace('if(!dirtySky&&','if(!window.probeNow&&!dirtySky&&')
    }
  }
}

await session(label,async(page,files)=>{
  await page.evaluate(async touch=>{
    const {three:T,renderer,sky,scene,camera,walker,orientation}=garden
    const {pavementMirror}=await import('/src/pavement-mirror.js')
    const water=sky.water
    const mirror=water.material.uniforms.mirrorSampler.value.renderTarget
    const pavement=pavementMirror(water,touch)
    const screen=new T.WebGLRenderTarget(innerWidth,innerHeight,{samples:4})
    const puddle=pavement.texture.value.renderTarget
    const trees=scene.children.filter(m=>m.name.startsWith('园树 · '))
    const prior=scene.onBeforeRender
    let batch
    let tick=0
    scene.onBeforeRender=function(...args){
      prior.apply(this,args)
      if(!window.probeNow)return
      const cam=args[2]
      if(!cam.isPerspectiveCamera)return
      const pass=cam===camera?'direct':cam.position.y+camera.position.y<-.3?'water':'paving'
      const submitted=trees.filter(m=>m.visible&&m.count>0)
      batch[pass]=submitted.reduce((total,m)=>total+m.count*m.geometry.index.count/3,0)
      if(pass==='direct')batch.saved=trees.map(m=>[m.count,m.geometry,m.instanceMatrix,m.instanceColor])
    }
    function read(rt){
      const type=rt.texture.type
      const A=type===T.HalfFloatType?Uint16Array:type===T.FloatType?Float32Array:Uint8Array
      const a=new A(rt.width*rt.height*4)
      renderer.readRenderTargetPixels(rt,0,0,rt.width,rt.height,a)
      if(type===T.HalfFloatType){
        for(let i=0;i<a.length;i++){
          if((a[i]&0x7c00)===0x7c00)
            throw Error('Invalid half-float in '+(rt===mirror?'pond':'paving')+' at '+i)
        }
      }
      return a
    }
    function diff(a,b){
      if(!a||!b)return null
      let max=0,changed=0,severe=0,total=0,invalid=0
      const from=a instanceof Uint16Array?T.DataUtils.fromHalfFloat:a instanceof Uint8Array?x=>x/255:x=>x
      const metric=x=>Math.min(1,Math.max(0,from(x)))
      for(let i=0;i<a.length;i+=4){
        if(a[i]===b[i]&&a[i+1]===b[i+1]&&a[i+2]===b[i+2])continue
        let d=0
        for(let k=i;k<i+3;k++)d=Math.max(d,Math.abs(metric(a[k])-metric(b[k])))
        if(!Number.isFinite(d))invalid++
        total+=d
        if(d>max)max=d
        if(d>2/255)changed++
        if(d>.05)severe++
      }
      if(invalid)throw Error('Invalid RGB in '+invalid+' pixels')
      return {max,changed,severe,mae:total*4/a.length,pixels:a.length/4}
    }
    function draw(all){
      const target=renderer.getRenderTarget()
      window.submitAll=all
      batch={}
      const bg=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
      renderer.setRenderTarget(mirror)
      renderer.setClearColor(0xff00ea,1)
      renderer.clear()
      renderer.setClearColor(bg,alpha)
      renderer.setRenderTarget(screen)
      renderer.render(scene,camera)
      pavement.update(renderer,scene,camera,{value:++tick},1)
      const direct=read(screen)
      const water=batch.water?read(mirror):null
      const paving=batch.paving?read(puddle):null
      renderer.setRenderTarget(target)
      for(const [i,[count,g,m,c]] of batch.saved.entries()){
        const mesh=trees[i]
        if(mesh.count!==count||mesh.geometry!==g||mesh.instanceMatrix!==m||mesh.instanceColor!==c)
          throw Error('Nested reflection changed direct instance state '+mesh.name)
      }
      delete batch.saved
      return {direct,water,paving,counts:batch}
    }
    window.checkPair=async ([id,title,view,zoom])=>{
      if(!walker.place(...orientation(view)))throw Error(id+' blocked')
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const eye=camera.position.y-walker.pos.y
      const old=camera.zoom
      camera.zoom=zoom
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld(true)
      window.probeNow=true
      try{
        const a=draw(true),b=draw(false)
        return {id,title,zoom,eye,reference:a.counts,visible:b.counts,
          direct:diff(a.direct,b.direct),water:diff(a.water,b.water),paving:diff(a.paving,b.paving),
          gl:renderer.getContext().getError()}
      }finally{
        window.probeNow=window.submitAll=false
        camera.zoom=old
        camera.updateProjectionMatrix()
      }
    }
  },touch)
  const results=[]
  for(const entry of fixture){
    results.push(await page.evaluate(entry=>window.checkPair(entry),entry))
    if(results.length%15===0){
      writeFileSync(files+'/progress.json',JSON.stringify(results))
      console.log('Checked',results.length,'of',fixture.length)
    }
  }
  const summary={}
  for(const kind of ['direct','water','paving']){
    const tested=results.filter(r=>r[kind])
    const total=key=>results.reduce((a,r)=>a+(r[key][kind]??0),0)
    const ref=total('reference'),count=total('visible')
    summary[kind]={tested:tested.length,ref,count,ratio:count/Math.max(ref,1),
      maxPixelCount:Math.max(0,...tested.map(r=>r[kind].changed)),
      maxSevere:Math.max(0,...tested.map(r=>r[kind].severe)),
      maxMAE:Math.max(0,...tested.map(r=>r[kind].mae))}
  }
  const invalid=results.filter(r=>r.gl!==0||Math.abs(r.eye-1.65)>1e-6)
  console.table(summary)
  writeFileSync(files+'/comparisons.json',JSON.stringify({summary,results},null,2))
  assert(!invalid.length)
  assert(summary.direct.tested===fixture.length)
  if(!extra){
    assert(summary.water.tested>5)
    assert(summary.paving.tested>5)
    assert(summary.water.tested<fixture.length)
  }
  for(const [kind,pass] of Object.entries(summary)){
    assert(pass.maxMAE<.00002&&pass.maxSevere<48,kind+' changed inspect '+files)
  }
  return {summary,results,light,versions:pinned.versions}
},{
  width:touch?390:960,height:touch?844:600,touch,
  configure:pinned.configure,plugins:[...pinned.plugins,instrument],params:{light}
})
