// Reproduce the first colour frame of a static shadow refresh. Run on a
// fixed clock, including vegetation, water, exposure and camera transforms.
import {session} from './stability.mjs'
import assert from 'node:assert/strict'
import {writeFileSync,readFileSync,existsSync} from 'node:fs'
import {option} from './pinned.mjs'
const id=process.argv[2],baseline=process.argv.includes('--baseline')
const light=option('light')||'day'
const configure=async page=>{
  await page.route('**/src/main.js',async route=>{
    const response=await route.fetch()
    const js=await response.text()
    const frozen=js.replace(/requestAnimationFrame\(frame\)/g,'window.stillHold ? window.stationary=frame : requestAnimationFrame(frame)')
    assert.notEqual(frozen,js)
    await route.fulfill({response,body:frozen})
  })
}
const poses=[[60.375,-17.542,-.405],[99.439,-39.661,-1.62],[34,66,0],
  [40.55,11.6,1.42],[-24.7,4,-1.12],[160,39,.96],[86,118.8,0],[-109,-1.7,0],
  [-99.83,9,-Math.PI/2],[34,72.52,0],[-77,-29.8,0]]
if(existsSync('screens/strideBaseDay/ongoing.json')){
  const data=JSON.parse(readFileSync('screens/strideBaseDay/ongoing.json'))
  for(const row of data.records)if(row.at&&row.worst>9)poses.push(row.at.slice(0,3))
}
await session(id,async(page,dir)=>{
  await page.evaluate(async()=>{
    window.stillHold=true
    while(!window.stationary)await new Promise(requestAnimationFrame)
    const {walker,renderer}=garden
    walker.enabled=false
    renderer.setPixelRatio(1)
    renderer.setPixelRatio=()=>{}
    window.stationClock=performance.now()
  })
  const trials=[]
  for(let j=0;j<poses.length;j++){
    const [x,z,yaw]=poses[j]
    const row=await page.evaluate(({x,z,yaw,j})=>{
      const {walker,renderer,sky}=garden
      if(!walker.place(x,z,yaw,.082))throw Error('Inaccessible reference camera '+[x,z])
      const gl=renderer.getContext(),source=gl.canvas
      const c=document.createElement('canvas')
      c.width=512;c.height=288
      const ctx=c.getContext('2d',{willReadFrequently:true})
      for(let i=0;i<6;i++)stationary(stationClock+=80)
      function read(update){
        if(update)renderer.shadowMap.needsUpdate=true
        stationary(stationClock)
        const s=inspectGarden.sample()
        ctx.drawImage(source,0,0,c.width,c.height)
        const rgb=ctx.getImageData(0,0,c.width,c.height).data
        const jpeg=j<2?source.toDataURL('image/jpeg',.96).split(',')[1]:null
        return {s,rgb,jpeg}
      }
      const a=read(false),b=read(true),c1=read(false),c2=read(false)
      function difference(u,v){
        let sum=0,absolute=0,max=0,large=0
        for(let i=0;i<u.rgb.length;i+=4){
          let n=0
          for(let k=0;k<3;k++){
            const d=Math.abs(u.rgb[i+k]-v.rgb[i+k])
            n+=d
            absolute+=d;max=Math.max(max,d);sum+=d*d
          }
          if(n/3>12)large++
        }
        const pixels=u.rgb.length/4
        return {mean:Math.abs(u.s.mean-v.s.mean),mae:absolute/(pixels*3),rms:Math.sqrt(sum/(pixels*3)),max,large:large/pixels}
      }
      return {x,z,yaw,normal:a.s.draws,redraw:b.s.draws,mode:sky.mode.sun,
        before:difference(a,b),next:difference(b,c1),control:difference(c1,c2),
        photos:[a.jpeg,b.jpeg,c1.jpeg]}
    },{x,z,yaw,j})
    if(j<2)row.photos.forEach((v,i)=>writeFileSync(dir+'/solar'+j+'-'+i+'.jpg',Buffer.from(v,'base64')))
    delete row.photos
    trials.push(row)
    console.log(j,x.toFixed(2),z.toFixed(2),row.before.mae.toFixed(2),row.next.mae.toFixed(2),
      row.control.mae.toFixed(2),Math.round(row.next.large*100)+'%')
  }
  return {light,trials}
},{width:1280,height:720,params:{light},configure})
const {trials}=JSON.parse(readFileSync('screens/'+id+'/report.json'))
const peak=Math.max(...trials.map(r=>r.next.mae)),loss=Math.max(...trials.map(r=>r.next.large))
console.log('peak per-channel MAE',peak,'worst fraction above 12/255',loss)
if(!baseline){
  assert(peak<1,'Shadow pass differs from colour frame')
  assert(loss<.02,'Visible temporal change in a stationary scene')
}
