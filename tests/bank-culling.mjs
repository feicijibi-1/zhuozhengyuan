// Hold a real frame and compare full and compacted bank batches in the
// same browser. The tiny yaw change forces a fresh mirror pass in each pair.
import assert from 'node:assert/strict'
import {views} from '../src/lookouts.js'
import {studyInputs,option} from './pinned.mjs'
import {session} from './stability.mjs'
import {readFileSync} from 'node:fs'

const id=process.argv[2]||'bank-culling'
const mode=option('light')||'day'
const touch=process.argv.includes('--touch')
const {versions,plugins,configure}=studyInputs(mode,true)
plugins.push({name:'bank-visibility',transform(code,id){
  if(!id.endsWith('/src/rocks.js'))return
  const key='if(active||!camera.isPerspectiveCamera'
  assert(code.includes(key))
  return code.replace(key,'if(window.showFullBank||active||!camera.isPerspectiveCamera')
}})
const targets=views.concat([
  ['back',[-10,-2.95,-18,1,-.36]],['speck',[-17.12,-2.12,-17,5,-.2]],
  ['bridge-west',[7,-21.1,7,-12,-.16]],['cross',[6.5,-9.4,9,-9.4,-.22]]
])
await session(id,async(page,files)=>{
  const report=[]
  await page.emulateMedia({reducedMotion:'reduce'})
  for(const [name,pose] of targets){
    const record=await page.evaluate(async pose=>{
      const {walker,orientation,renderer,sky}=garden
      const [x,z,yaw,pitch]=orientation(pose)
      if(!walker.place(x,z,yaw,pitch))throw Error('Invalid pose '+pose)
      const frame=()=>new Promise(requestAnimationFrame)
      const cv=document.createElement('canvas')
      cv.width=renderer.domElement.width
      cv.height=renderer.domElement.height
      const ctx=cv.getContext('2d',{willReadFrequently:true})
      for(let i=0;i<25;i++)await frame()
      let spin=0
      async function render(enabled){
        window.showFullBank=!enabled
        walker.yaw=yaw+(++spin)*1e-10
        walker.sync()
        const count=sky.water.userData.reflections
        await frame()
        const {calls,triangles}=renderer.info.render
        const mirror=sky.water.userData.reflections-count
        ctx.drawImage(renderer.domElement,0,0)
        const image=ctx.getImageData(0,0,cv.width,cv.height).data
        return {image,meta:{mirror,calls,triangles}}
      }
      const a=await render(false)
      const b=await render(true)
      const c=await render(false)
      const d=await render(true)
      let max=0,ink=0,delta=0,base=0
      for(let i=0;i<b.image.length;i+=4){
        for(let j=i;j<i+3;j++){
          const diff=Math.abs(b.image[j]-c.image[j])
          const sameSet=Math.max(Math.abs(c.image[j]-a.image[j]),Math.abs(b.image[j]-d.image[j]))
          max=Math.max(max,diff)
          ink+=diff>sameSet+3
          delta+=diff
          base+=sameSet
        }
      }
      const rgb=cv.width*cv.height*3
      return {a:a.meta,b:b.meta,c:c.meta,d:d.meta,diff:delta/rgb,background:base/rgb,max,ink,rgb,
        saved:c.meta.triangles-d.meta.triangles,stats:inspectGarden.sample()}
    },pose)
    console.log(name,record.saved,'fewer triangles,',record.ink,'deltas, max',record.max)
    if(record.ink>24)await page.screenshot({path:files+'/'+name+'.jpg',quality:95})
    report.push({name,...record})
  }
  return {report,versions,mode}
},{width:touch?844:1260,height:touch?390:708,touch,plugins,configure,params:{light:mode}})
const {report}=JSON.parse(readFileSync('screens/'+id+'/report.json'))
assert(report.every(r=>r.ink<r.rgb*.000015&&r.saved>=0))
console.log('Mean reduction',Math.round(report.reduce((s,r)=>s+r.saved,0)/report.length))
