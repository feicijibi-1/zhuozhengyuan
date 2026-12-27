// Compare the complete scene including the second camera used by the pond.
// The hardware timer is preferred. If the driver hides it, force completion
// on sparse samples and report that cost separately from actual frame rate.
import assert from 'node:assert/strict'
import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import {option,studyInputs} from './pinned.mjs'

const label=process.argv[2]||'pass-cost'
const study=option('light')||'day'
const seconds=Number(option('seconds')||8)
assert(seconds>=3&&seconds<=120)
const touch=process.argv.includes('--touch')
const {versions,field,plugins,configure}=studyInputs(study)
const width=Number(option('width')||(touch?844:1536))
const requested=option('only')?.split(',')
const spots=[...views,['deciduous',[-34,7,-34,14,-.61]],['umbra',[-11.68,-2,-13.1,-.69,-.68]]]
const sceneList=spots.filter(([name])=>process.argv.includes('--all')||
  (requested||['bridge','flower','hall','boat','carving','framed','deciduous','umbra']).includes(name))
assert(sceneList.length)
plugins.push({
  name:'frame-duration',
  transform(code,id){
    if(!id.endsWith('/src/main.js'))return
    assert(code.includes('draw(scene,dt)'))
    return code.replace('draw(scene,dt)','window.perfPass?.begin()\n  draw(scene,dt)\n  window.perfPass?.end()')
  }
})
await session(label,async(page,files)=>{
  const api=await page.evaluate(()=>{
    const {renderer}=garden
    const gl=renderer.getContext()
    const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const pixel=new Uint8Array(4)
    const queued=[]
    let current
    const gather=()=>{
      if(!timer)return
      const failed=gl.getParameter(timer.GPU_DISJOINT_EXT)
      while(queued.length&&(failed||gl.getQueryParameter(queued[0].q,gl.QUERY_RESULT_AVAILABLE))){
        const {q,target}=queued.shift()
        if(!failed)target.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
        gl.deleteQuery(q)
      }
    }
    window.perfPass={
      enabled:false,
      begin(){
        gather()
        if(!this.enabled)return
        this.frames++
        if(timer){
          if(queued.length>=20)return
          current=gl.createQuery()
          gl.beginQuery(timer.TIME_ELAPSED_EXT,current)
        }else if(this.frames%13===1){
          current=performance.now()
        }
      },
      end(){
        if(!this.enabled||!current)return
        if(timer){
          gl.endQuery(timer.TIME_ELAPSED_EXT)
          queued.push({q:current,target:this.costs})
        }else{
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
          this.costs.push(performance.now()-current)
        }
        current=null
      }
    }
    return {timing:timer?'gpu':'synchronized sample',version:gl.getParameter(gl.VERSION)}
  })
  const report=[]
  for(const [name,v] of sceneList){
    const result=await page.evaluate(async({v,seconds})=>{
      const {walker,orientation,sky}=garden
      const [x,z,yaw,pitch]=orientation(v)
      if(!walker.place(x,z,yaw,pitch))throw Error('Unwalkable '+v)
      const next=()=>new Promise(requestAnimationFrame)
      for(let i=0;i<39;i++)await next()
      const begin=await next()
      let previous=begin,active=0
      const frames=[]
      const count=sky.water.userData.reflections
      const sampling=window.perfPass
      Object.assign(sampling,{frames:0,costs:[],enabled:true})
      while(active<seconds){
        const t=await next()
        const dt=t-previous
        active=(t-begin)/1000
        frames.push(dt)
        previous=t
        walker.pitch=pitch+.142*Math.sin(active*.82)
        walker.yaw=yaw+.41*Math.sin(active*.69)
      }
      sampling.enabled=false
      const stats=inspectGarden.sample()
      for(let i=0;i<4;i++)await next()
      const summary=all=>{
        const s=all.slice().sort((a,b)=>a-b)
        return {count:s.length,mean:s.reduce((a,b)=>a+b,0)/s.length,
          p10:s[Math.floor(s.length*.10)],median:s[Math.floor(s.length*.50)],
          p95:s[Math.floor(s.length*.95)],p99:s[Math.floor(s.length*.99)],max:s.at(-1)}
      }
      return {stats,elapsed:active,fps:frames.length/active,frame:summary(frames),cost:summary(sampling.costs),
        mirrors:sky.water.userData.reflections-count}
    },{v,seconds})
    report.push({name,...result})
    assert(result.cost.count>0)
    assert(result.mirrors>result.frame.count*.95)
    console.log(name,api.timing,result.fps.toFixed(2),'fps at',result.stats.scale,'ratio, draw p50',result.cost.median.toFixed(2),'ms')
    if(process.argv.includes('--photos'))await page.screenshot({path:files+'/'+name+'.jpg',quality:94})
  }
  return {api,report,versions,field,study}
},{width,height:touch?Math.round(width*.462):Math.round(width*9/16),touch,plugins,configure,params:{light:study}})
