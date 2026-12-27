import {session} from './stability.mjs'
import {studyInputs,option} from './pinned.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const label=process.argv[2]||'stone-study',touch=process.argv.includes('--touch')
const mode=option('light')||'day'
const {plugins,configure,versions}=studyInputs(mode,true)
const shots=[
  ['creek',[9,-9.4,9,-11,-.434]],
  ['grotto',[8.03,-9.4,11.63,-13.89,.094]],
  ['bank',[9,-9.4,10.12,-12.18,-.71]],
  ['shelf',[5,14.68,4.6,2.48,-.106]],
  ['east',[7.01,-5.88,12.41,-5.1,-.14]],
  ['reed',[9,-9.4,8.57,-11.27,-.862]],
  ['moss',[-6.05,-2.68,-7.66,-4.4,-.786]],
  ['west',[-34,-5.71,-36.91,-2.37,-.132]],
  ['alcove',[-34,-8.65,-36.74,-9.26,-.22]],
  ['base',[5,34.23,1.04,31.58,-.11]],
  ['shale',[32.86,10.5,33.64,6.18,-.17]],
  ['threshold',[-11.62,-3.7,-12.7,-5.09,-.887]],
  ['cove',[-18.15,-2.47,-11.04,-11,-.11]]
]
await session(label,async(page,files)=>{
  const survey=await page.evaluate(async()=>{
    const {scene,three:T,sky}=garden
    const {inPond,waterY}=await import('/src/plan.js')
    const {shoreRate,shoreWidth,shoreX,shoreZ}=await import('/src/shore.js')
    const field=sky.water.material.uniforms.footprint.value.image.data
    const mat=new T.Matrix4(),p=new T.Vector3()
    const ground=[],rockVertices=new Set(),ray=new T.Raycaster()
    const hash=(x,y,z)=>[x,y,z].map(f=>Math.round(f*2500)).join(',')
    const anchors=[],support={hills:0,soil:0,maxSink:0,fronds:0,miss:0}
    scene.traverse(o=>{
      if(o.name==='双山 · 溪桥与石磴'&&o.material.name==='meadow')ground.push(o)
      if(o.isInstancedMesh&&o.name.startsWith('石隙 · ')){
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,mat)
          anchors.push([mat.elements[12],mat.elements[13]+.014,mat.elements[14]])
        }
      }
    })
    const down=new T.Vector3(0,-1,0)
    const groups={},miss=[],list=[]
    let total=0,tris=0,embedded=0,water=0,shelf=0,beds=0
    const bed=(x,z)=>{
      const i=Math.floor((x-shoreX)*shoreRate)
      const j=Math.floor((z-shoreZ)*shoreRate)
      const m=field[4*(j*shoreWidth+i)+1]/255
      return waterY-1.68*(1-m)
    }
    scene.updateMatrixWorld(true)
    scene.traverse(o=>{
      if(!o.isInstancedMesh||!['太湖石','叠石与驳岸','岸脚碎石','临水菖蒲'].includes(o.name))return
      const geo=o.geometry
      const at=geo.attributes.position
      const name=geo.name||o.name
      const g=groups[name]??={pieces:0,triangles:0,dry:0,wet:0,air:0}
      const count=(geo.index?.count??at.count)/3
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,mat)
        mat.premultiply(o.matrixWorld)
        const e=mat.elements
        const hill=o.userData.hills?.[i]
        if(hill){
          support.hills++
          support.maxSink=Math.max(support.maxSink,hill.settle)
        }
        let low=1e3,hi=-1e3,contact=false,rootX,rootZ,base=false
        for(let k=0;k<at.count;k++){
          p.fromBufferAttribute(at,k).applyMatrix4(mat)
          if(p.y<low){low=p.y;rootX=p.x;rootZ=p.z}
          if(p.y>hi)hi=p.y
          if(hill){
            rockVertices.add(hash(p.x,p.y,p.z))
            if(!contact&&p.y<e[13]&&support.soil<support.hills){
              ray.set(new T.Vector3(p.x,6,p.z),down)
              const hit=ray.intersectObjects(ground,false)[0]
              if(hit&&p.y<hit.point.y-.001){
                support.soil++
                contact=true
              }
            }
          }
          if(p.y>-.0001)continue
          if(!contact&&p.y<=0&&!inPond(p.x,p.z))contact=true
          if(!base&&p.y<=waterY&&p.y<=bed(p.x,p.z))base=true
        }
        const evidence={name,i,x:e[12],z:e[14],y:e[13],rootX,rootZ,low,hi,base,contact}
        list.push(evidence)
        total++
        tris+=count
        g.pieces++
        g.triangles+=count
        if(contact){g.dry++;embedded++}
        else if(low<waterY){
          g.wet++;water++
          if(base)beds++
          else shelf++
        }else{g.air++;miss.push(evidence)}
      }
    })
    for(const [x,y,z] of anchors){
      support.fronds++
      if(!rockVertices.has(hash(x,y,z)))support.miss++
    }
    return {total,tris,groups,embedded,water,beds,shelf,miss,list,support}
  })
  console.log('Bodies',survey.total,'faces',survey.tris,'ground',survey.embedded,
    'submerged',survey.water,'bed hits',survey.beds,'shelf',survey.shelf,'air',survey.miss.length)
  console.log('Hills',survey.support)
  const report=[]
  for(const [name,view] of shots){
    const data=await page.evaluate(async view=>{
      const {walker,orientation,world}=garden
      const [a,b]=view
      if(!world.can(a,b)){
        let best=1000
        for(let i=-27;i<=27;i++)for(let j=-27;j<=27;j++){
          const d=i*i+j*j,x=a+i*.08,z=b+j*.08
          if(d<best&&world.can(x,z)){best=d;view[0]=x;view[1]=z}
        }
      }
      if(!walker.place(...orientation(view)))throw Error('Invalid view '+view)
      for(let i=0;i<12;i++)await new Promise(requestAnimationFrame)
      return {sample:inspectGarden.sample(),view}
    },view)
    report.push({name,...data})
    await page.screenshot({path:files+'/'+name+'.jpg',quality:96})
  }
  return {versions,survey,report}
},{width:touch?844:1384,height:touch?390:778,touch,plugins,configure,params:{light:mode}})
const {survey}=JSON.parse(readFileSync('screens/'+label+'/report.json'))
assert(survey.total>700&&survey.tris>150000)
assert.equal(survey.miss.length,0)
assert.equal(survey.shelf,0)
if(survey.support.hills)assert.equal(survey.support.miss,0)
