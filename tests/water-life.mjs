import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {session} from './stability.mjs'
import {option,studyInputs} from './pinned.mjs'
import {waterY} from '../src/plan.js'

const label=process.argv[2]||'water-life'
const light=option('light')||'day'
const touch=process.argv.includes('--touch')
const {plugins,configure,versions}=studyInputs(light)
const points=[
  ['channel',[9,-9.4,9,-11,-.7],53],
  ['stalks',[-22.4,3.45,-22,1.2,-.69],30],
  ['lotus',[-20,3.45,-19.85,1.4,-.83],26],
  ['edge',[-24.4,4.65,-23.55,7.4,-.646],50],
  ['pond',[5,14.68,4.6,11.3,-.527],60],
  ['foot',[-12.77,-2.33,-13.38,-4.88,-.782],44],
  ['rocks',[-6.13,-2.67,-5.94,-5.42,-.801],42],
  ['lilies',[-54,11.04,-54,8.74,-.751],52]
]
await session(label,async(page,files)=>{
  const audit=await page.evaluate(async waterY=>{
    const {scene,three:T,sky}=garden
    const {shoreSample}=await import('/src/drift.js')
    scene.updateMatrixWorld(true)
    const field=sky.water.material.uniforms.footprint.value
    const collar=scene.getObjectByName('荷梗 · 弯月水线')
    const debris=scene.getObjectByName('浮叶')
    const m=new T.Matrix4(),p=new T.Vector3(),hits=[]
    // Independently project the real stalk edges through the horizontal plane.
    const centers=[]
    for(let i=0;i<collar.count;i++){
      collar.getMatrixAt(i,m)
      m.premultiply(collar.matrixWorld)
      centers.push({x:m.elements[12],z:m.elements[14],r:m.elements[0]})
    }
    scene.traverse(o=>{
      if(o.name!=='lotus-stem')return
      const geo=o.geometry,g=geo.attributes.position
      for(let k=0;k<o.count;k++){
        o.getMatrixAt(k,m)
        m.premultiply(o.matrixWorld)
        const vertices=Array.from({length:g.count},(_,i)=>new T.Vector3().fromBufferAttribute(g,i).applyMatrix4(m))
        const c=centers[hits.length]
        let inner=1e6,outer=-1,edges=0
        for(let i=0;i<geo.index.count;i+=3)for(let j=0;j<3;j++){
          const u=vertices[geo.index.getX(i+j)]
          const v=vertices[geo.index.getX(i+(j+1)%3)]
          if((u.y>waterY)===(v.y>waterY))continue
          p.lerpVectors(u,v,(waterY-u.y)/(v.y-u.y))
          const d=Math.hypot(p.x-c.x,p.z-c.z)/c.r
          inner=Math.min(inner,d)
          outer=Math.max(outer,d)
          edges++
        }
        hits.push({inner,outer,edges})
      }
    })
    let minGap=1e3,maxLow=-1e3,minHigh=1e3
    const dp=debris.geometry.attributes.position
    for(let i=0;i<debris.count;i++){
      debris.getMatrixAt(i,m)
      m.premultiply(debris.matrixWorld)
      const e=m.elements
      const radius=Math.hypot(e[0],e[2])
      minGap=Math.min(minGap,shoreSample(field,e[12],e[14])-radius*1.021)
      let bottom=1e3,top=-1e3
      for(let j=0;j<dp.count;j++){
        p.fromBufferAttribute(dp,j).applyMatrix4(m)
        bottom=Math.min(bottom,p.y-waterY)
        top=Math.max(top,p.y-waterY)
      }
      maxLow=Math.max(maxLow,bottom)
      minHigh=Math.min(minHigh,top)
    }
    return {sections:centers.length,matched:hits.length,miss:hits.filter(v=>!v.edges||v.inner<.57||v.outer>1.54).length,
      minR:Math.min(...centers.map(c=>c.r)),maxR:Math.max(...centers.map(c=>c.r)),
      leaves:debris.count,maxLow,minHigh,minGap}
  },waterY)
  console.log('Water contacts',audit)
  const report=[]
  for(const [id,at,fov] of points){
    const row=await page.evaluate(async({at,fov,waterY})=>{
      const {scene,sky,walker,orientation,camera,three:T}=garden
      const {shoreSample}=await import('/src/drift.js')
      if(!walker.place(...orientation(at)))throw Error('Invalid camera point '+at)
      camera.fov=fov
      camera.updateProjectionMatrix()
      const next=()=>new Promise(requestAnimationFrame)
      for(let i=0;i<20;i++)await next()
      const plant=scene.getObjectByName('背风水湾 · 浮萍')
      const m=new T.Matrix4(),p=new T.Vector3()
      let lowest=1e3,highest=-1e3,clearance=1e3,closest=1e3,target
      const verts=plant.geometry.attributes.position
      for(let i=0;i<plant.count;i++){
        plant.getMatrixAt(i,m)
        m.premultiply(plant.matrixWorld)
        const e=m.elements
        const scale=Math.hypot(e[0],e[2])
        const dx=e[12]-at[0],dz=e[14]-at[1]
        const dist=Math.hypot(dx,dz)
        if(dist>1.18&&dist<closest){closest=dist;target=[e[12],e[14]]}
        const d=shoreSample(sky.water.material.uniforms.footprint.value,e[12],e[14])
        for(let j=0;j<verts.count;j++){
          p.fromBufferAttribute(verts,j).applyMatrix4(m)
          lowest=Math.min(lowest,p.y-waterY)
          highest=Math.max(highest,p.y-waterY)
          clearance=Math.min(clearance,d-Math.hypot(p.x-e[12],p.z-e[14])-.014*scale)
        }
      }
      return {clusters:plant.userData.clusters,local:plant.count,lowest,highest,clearance,target,closest,screen:inspectGarden.sample()}
    },{at,fov,waterY})
    await page.screenshot({path:files+'/'+id+'.jpg',quality:96})
    if(row.target&&row.closest<5.2){
      await page.evaluate(async({at,row,waterY})=>{
        const {walker,camera,orientation}=garden
        const pitch=-Math.atan2(camera.position.y-waterY,row.closest)
        walker.place(...orientation([at[0],at[1],...row.target,pitch]))
        camera.fov=15
        camera.updateProjectionMatrix()
        for(let i=0;i<10;i++)await new Promise(requestAnimationFrame)
        inspectGarden.sample()
      },{at,row,waterY})
      await page.screenshot({path:files+'/'+id+'-close.jpg',quality:96})
    }
    console.log(id,row.local,row.clearance.toFixed(4))
    report.push({id,...row})
  }
  return {audit,report,versions,light}
},{width:touch?844:1312,height:touch?390:738,touch,params:{light},plugins,configure})
const {report,audit}=JSON.parse(readFileSync('screens/'+label+'/report.json'))
assert.equal(audit.matched,audit.sections)
assert(audit.matched>300&&audit.miss===0)
assert(audit.minGap>0&&audit.minHigh>0&&audit.maxLow<0)
assert(report.every(r=>!r.local||(r.lowest<=0&&r.highest>0&&r.clearance>0)))
