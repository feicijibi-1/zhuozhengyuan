// Replay a short interval either side of each large brightness change,
// using the same navigator and controller angles as foot-tour.mjs.
import {session} from './stability.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const name=process.argv[2],src=process.argv[3]||'stride22day'
assert(/^[a-zA-Z0-9_-]+$/.test(src))
const {width,height,light,rate,records}=JSON.parse(readFileSync('screens/'+src+'/report.json'))
const configure=page=>page.route('**/src/main.js',async route=>{
  const response=await route.fetch()
  const text=await response.text()
  const body=text.replace(/requestAnimationFrame\(frame\)/g,'window.holdCorner ? window.replay=frame : requestAnimationFrame(frame)')
  assert.notEqual(body,text)
  await route.fulfill({response,body})
})
await session(name,async(page,dir)=>{
  const poses=await page.evaluate(async({records,rate})=>{
    window.holdCorner=true
    while(!window.replay)await new Promise(requestAnimationFrame)
    const {planner}=await import('/src/trails.js')
    const {world,renderer,walker,start,sites,orientation}=garden
    renderer.setPixelRatio(1)
    renderer.setPixelRatio=()=>{}
    walker.enabled=false
    const route=planner(world)
    let [x,z,yaw,pitch]=orientation(start)
    const dt=1/rate,step=2.55*dt
    let distance=0,total=0
    const result=[]
    for(const [index,row] of records.entries()){
      const waypoint=Number.isInteger(row.id)?sites[row.id]:sites.find(s=>s.id===row.id)
      const path=route(x,z,waypoint)
      const sequence=[]
      function move(X,Z,heading){
        const diff=heading-yaw
        yaw+=Math.max(-2.36*dt,Math.min(2.36*dt,Math.atan2(Math.sin(diff),Math.cos(diff))))
        pitch+=(.066+.066*Math.sin((distance+9)/8.25)-pitch)*Math.min(1,3*dt)
        distance+=Math.hypot(x-X,z-Z)
        x=X;z=Z
        sequence.push({pose:[x,z,yaw,pitch],frame:total++})
      }
      for(let n=1;n<path.length;n++){
        const [a,b]=path[n-1],[X,Z]=path[n]
        const dx=X-a,dz=Z-b,count=Math.ceil(Math.hypot(dx,dz)/step)
        for(let j=1;j<=count;j++)move(a+dx*j/count,b+dz*j/count,Math.atan2(-dx,-dz))
      }
      for(let k=0;k<Math.ceil(rate*.42);k++)move(x,z,yaw)
      if(sequence.length!==row.frames)throw Error('Frame mismatch '+index)
      if(row.worst<10&&![4,5,6,25].includes(index))continue
      const [a,b,c]=row.at
      const match=sequence.findIndex(({pose:[x,z,t]})=>Math.hypot(x-a,z-b,Math.sin(t-c),1-Math.cos(t-c))<1e-4)
      if(match<0)throw Error('Cannot recover corner '+index)
      result.push({index,target:row.name,worst:row.worst,sequence:sequence.slice(Math.max(0,match-3),match+3)})
    }
    window.cornerClock=performance.now()
    return result
  },{records,rate})
  for(const row of poses){
    for(const [i,point] of row.sequence.entries()){
      const {jpeg,measures}=await page.evaluate(({pose,i,rate})=>{
        const {walker,renderer}=garden
        if(!walker.place(...pose))throw Error('Viewer inside a wall')
        if(i===0)for(let k=0;k<8;k++)replay(cornerClock+=100)
        replay(cornerClock+=1000/rate)
        const measures=inspectGarden.sample()
        const jpeg=renderer.domElement.toDataURL('image/jpeg',.955).split(',')[1]
        return {jpeg,measures}
      },{pose:point.pose,i,rate})
      point.measures=measures
      writeFileSync(dir+'/'+row.index+'-'+i+'.jpg',Buffer.from(jpeg,'base64'))
    }
    console.log(row.index,row.target,row.sequence.map(s=>s.measures.mean.toFixed(1)).join(' '))
  }
  return {src,poses}
},{configure,width,height,params:{light}})
