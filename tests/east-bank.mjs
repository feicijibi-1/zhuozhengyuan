import {session} from './stability.mjs'
import {option,studyInputs} from './pinned.mjs'
const {plugins,configure}=studyInputs('day')
const label=process.argv[2]||'east-bank'
const x=Number(option('x')||40.55),z=Number(option('z')||11.6),angle=+(option('angle')||-8.84)
const light=option('light')||'day'
await session(label,async(page,files)=>{
  const survey=await page.evaluate(({x,z})=>{
    const {world,scene,three:T}=garden
    const objs=[...new Set([...world.cells.values()].flat())].filter(o=>Math.abs(x-o.x)<7&&Math.abs(z-o.z)<8)
    const rows=[]
    for(let v=-7;v<7;v+=.2){
      let row=''
      for(let u=-8;u<7;u+=.125){
        row+=world.can(x+u,z+v)?(Math.abs(u)<2.2&&Math.abs(v)<2.2?'+':'.'):'#'
      }
      rows.push((v+z).toFixed(1).padStart(5)+' '+row)
    }
    return {objs,rows}
  },{x,z})
  console.log(survey.objs.slice(0,14))
  const a=angle*Math.PI/180
  for(const [id,X,Z,dx,dz,tilt,F] of [
    ['beisi',x,z,-Math.cos(a),Math.sin(a),.044,60],
    ['zoom',x,z,-Math.cos(a),Math.sin(a),.054,12],
    ['shore',33+(13-z)*5/7,z,-Math.cos(a),Math.sin(a),.054,21],
    ['east',33,13,x-33,z-13,.197,57],
    ['back',x,z,1,0,.07,60],
    ['sun',38,6,x-38,z-6,.294,60],
    ['pond',25,16,x-25,z-16,.225,51],
    ['across',-10,-2.94,x+10,z+2.94,.041,26],
  ]){
    const spot=await page.evaluate(({X,Z,dx,dz,tilt,F})=>{
      const {walker,camera}=garden
      camera.fov=F
      camera.updateProjectionMatrix()
      return walker.place(X,Z,Math.atan2(-dx,-dz),tilt)
    },{X,Z,dx,dz,tilt,F})
    if(!spot){console.log('Blocked',id);continue}
    await page.waitForTimeout(560)
    await page.screenshot({path:files+'/'+id+'.jpg',quality:95})
  }
  return {x,z,angle,light,...survey}
},{width:1450,height:830,plugins,configure,params:{light}})
