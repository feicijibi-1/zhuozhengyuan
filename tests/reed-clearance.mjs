import {session} from './stability.mjs'
import {studyInputs} from './pinned.mjs'
import assert from 'node:assert/strict'

const label=process.argv[2]||'reed-clearance'
const {plugins,configure,versions}=studyInputs('rain',true)
await session(label,async page=>{
  const survey=await page.evaluate(async()=>{
    const {central,west,islets,waterY}=await import('/src/plan.js')
    const {three:T,scene}=garden
    const reeds=scene.getObjectByName('临水菖蒲')
    const banks=[central,west,...islets].flatMap(line=>line.map(([x,z],i)=>{
      const [a,b]=line[(i+1)%line.length]
      const L=Math.hypot(a-x,b-z)
      return {x,z,L,c:(a-x)/L,s:(b-z)/L}
    }))
    const cut=(poly,plane)=>{
      if(!poly.length)return poly
      let a=poly.at(-1),u=plane(a)
      const out=[]
      for(const b of poly){
        const v=plane(b)
        if((v>=0)!==(u>=0))out.push(a.map((x,j)=>x+(b[j]-x)*u/(u-v)))
        if(v>=0)out.push(b)
        u=v;a=b
      }
      return out
    }
    const g=reeds.geometry,p=g.attributes.position,idx=g.index.array
    const mat=new T.Matrix4(),pos=new T.Vector3(),contacts=[]
    // gustAt runs at no more than unit strength even in rain. The radial
    // amplitude is bounded by hypot(.043*1.33+.0058*.94,.062*.31+.0058*.51).
    // Interpolate its bound along with each edge during clipping.
    const bound=Math.hypot(.043*1.33+.0058*.94,.062*.31+.0058*.51)
    let tested=0,possible=0
    scene.updateMatrixWorld(true)
    for(let i=0;i<reeds.count;i++){
      reeds.getMatrixAt(i,mat)
      mat.premultiply(reeds.matrixWorld)
      const world=Array.from({length:p.count},(_,k)=>{
        const {x,y,z}=pos.fromBufferAttribute(p,k).applyMatrix4(mat)
        const h=Math.max(0,Math.min(1.4,y-waterY))
        const r=bound*T.MathUtils.smoothstep(h,.053,1.42)
        return {x,y,z,r,dip:r*r/Math.max(.14,1.6*h)}
      })
      const e=mat.elements
      const radius=Math.max(...world.map(v=>Math.hypot(v.x-e[12],v.z-e[14])+v.r))+.58
      for(const {x,z,c,s,L} of banks){
        const u=e[12]-x,v=e[14]-z
        if(Math.abs(u*s-v*c)>radius||u*c+v*s < -radius||u*c+v*s>L+radius)continue
        possible++
        const projected=world.map(p=>[(p.x-x)*c+(p.z-z)*s,(p.z-z)*c-(p.x-x)*s,p.y,p.r,p.dip])
        // Enclose every randomised coping block in the full, unbroken prism
        // of its run. The blade must clear it for every possible wind phase.
        const planes=[a=>a[0]+a[3],a=>L-a[0]+a[3],a=>.245+a[1]+a[3],
          a=>.245-a[1]+a[3],a=>a[2]+.40,a=>.071-a[2]+a[4]]
        for(let k=0;k<idx.length;k+=3){
          let face=[projected[idx[k]],projected[idx[k+1]],projected[idx[k+2]]]
          tested++
          for(const plane of planes){
            face=cut(face,plane)
            if(!face.length)break
          }
          if(face.length)contacts.push({i,k,x,z,face})
        }
      }
    }
    return {fans:reeds.count,triangles:reeds.count*idx.length/3,banks:banks.length,possible,tested,contacts,bound}
  })
  const {contacts,...stats}=survey
  console.log(stats,'possible contacts',contacts.length,contacts.slice(0,1))
  assert(stats.fans>300&&stats.tested>30000)
  assert.equal(contacts.length,0)
  return {survey,versions,sample:await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(inspectGarden.sample()))))}
},{plugins,configure,params:{light:'rain'}})
