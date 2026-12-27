import {session} from './stability.mjs'
import {studyInputs} from './pinned.mjs'
import assert from 'node:assert/strict'
const label=process.argv[2]||'lamplight'
const {versions,configure,plugins}=studyInputs('night',true)
const compact=process.argv.includes('--touch')
const scenes=[
  ['approach',[-17,-2,-10,-2,.15]],
  ['upper',[-11.68,-2,-10,-2,.837]],
  ['side',[-11,-2.94,-10,-2,.67]],
  ['below',[-10,-2.94,-10,-2,1.02]],
  ['east',[-8.52,-2,-10,-2,.767]],
  ['red',[-16,23,-18,23,.472]],
  ['hall',[5,22,1.55,19.55,.504]],
  ['tower',[-21,-25,-16,-22,.28]]
]
await session(label,async(page,files)=>{
  const report=[]
  for(const [name,view] of scenes){
    assert(await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),view),name)
    await page.waitForTimeout(455)
    const data=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const {three:T,camera,scene,lamps,sky}=garden
      const glow=scene.getObjectByName('灯纱余晕')
      const labels=new Set(lamps)
      const light=[],world=new T.Matrix4(),view=new T.Matrix4()
      const pos=new T.Vector3(),point=new T.Vector3(),proj=new T.Vector3()
      const center=new T.Vector3()
      const revised=glow.material.vertexShader.includes('float reach=')
      scene.traverseVisible(m=>{
        if(!m.isInstancedMesh||!labels.has(m.material))return
        for(let k=0;k<m.count;k++){
          m.getMatrixAt(k,world)
          world.premultiply(m.matrixWorld)
          center.setFromMatrixPosition(world)
          proj.copy(center).project(camera)
          if(proj.z>1||Math.abs(proj.x)>1.2||Math.abs(proj.y)>1.2)continue
          view.multiplyMatrices(camera.matrixWorldInverse,world)
          pos.setFromMatrixPosition(view)
          if(-pos.z<.38||-pos.z>40)continue
          const e=view.elements
          const radius=Math.hypot(world.elements[0],world.elements[1],world.elements[2])
          let reach=Math.hypot(e[2],e[10])+Math.abs(e[6])
          const tassels=glow.material.vertexShader.includes('pendant>.5')&&m.name==='八棱宫灯'
          const down=Math.max(0,-e[6]/Math.hypot(e[4],e[5],e[6]))
          const side=Math.sqrt(Math.max(0,1-down*down))
          if(tassels)reach=Math.max(reach,.24*side+.542*down,.04*side+.654*down)
          const front=revised?1-Math.min(.78,(reach+.046)/Math.max(.32,-pos.z)):1-radius*1.17/pos.length()
          let closest=-Infinity
          const p=m.geometry.attributes.position
          for(let j=0;j<p.count;j++){
            point.fromBufferAttribute(p,j).applyMatrix4(view)
            closest=Math.max(closest,point.z)
          }
          if(tassels)closest=Math.max(closest,pos.z+.232*side+.537*down,pos.z+.028*side+.642*down)
          light.push({name:m.name,depth:-pos.z,clearance:pos.z*front-closest})
        }
      })
      resolve({light,revised,visible:glow.visible&&sky.uniforms.night.value===1,stats:inspectGarden.sample()})
    })))
    assert(data.visible)
    report.push({name,...data})
    if(name==='upper')assert(data.light.length>0)
    await page.screenshot({path:files+'/'+name+'.jpg',quality:96})
  }
  const clearances=report.flatMap(d=>d.light.map(l=>l.clearance))
  const minimum=Math.min(...clearances)
  console.log('Tested',clearances.length,'visible lamps. Minimum gap in metres:',minimum)
  if(report[0].revised)assert(minimum>.006)
  return {versions,minimum,report}
},{width:compact?844:1536,height:compact?390:864,touch:compact,plugins,configure,params:{light:'night'}})
