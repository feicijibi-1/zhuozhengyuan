import {session} from './stability.mjs'
import assert from 'node:assert/strict'
const label=process.argv[2]||'eaves'
const touch=process.argv.includes('--touch')
await session(label,async(page,files)=>{
  const report=await page.evaluate(async()=>{
    const {floorAt,waterY,inPond}=await import('/src/plan.js')
    const {roofAt}=await import('/src/shelter.js')
    const rain=garden.scene.getObjectByName('烟雨 · 檐滴')
    const {site,fall}=rain.geometry.attributes
    const errors=[]
    const counts={water:0,stone:0,grass:0,splashes:0,falling:0,aboveBridge:0,driftCorrection:0}
    let worst=0,source=-1
    for(let i=0;i<site.count;i++){
      const top=site.getY(i)
      if(top<0)continue
      const bottom=site.getW(i),span=top-bottom
      const x=site.getX(i),z=site.getZ(i)
      const u=x+span*.019,v=z+span*.007
      const height=floorAt(u,v)??waterY
      const error=Math.abs(height-bottom)
      if(fall.getX(i)<0){
        counts.splashes++
        if(source<0||fall.getY(i)!==fall.getY(source)||fall.getZ(i)!==fall.getZ(source)||
          fall.getW(i)!==fall.getW(source)||x!==site.getX(source)||z!==site.getZ(source)){
          errors.push({kind:'timing',i})
        }
        if(bottom<-.3&&!inPond(u,v))errors.push({kind:'outside water',i})
        const speed=.38+.39*((-fall.getX(i)*5.963)%1)
        if(2*speed/9.81>fall.getZ(i))errors.push({kind:'overlap',i})
        continue
      }
      source=i
      counts.falling++
      if(height<-.3)counts.water++
      else if(height>.08)counts.stone++
      else counts.grass++
      if(Math.abs((floorAt(x,z)??waterY)-height)>.04)counts.driftCorrection++
      if(Math.abs(x+10)<4.5&&Math.abs(z+2)<4.5)counts.aboveBridge++
      worst=Math.max(worst,error)
      if(error>.002||roofAt(x,z)>0||top<=bottom+1.7)errors.push({i,x,z,error,top,bottom})
    }
    return {stored:rain.userData,counts,worst,errors}
  })
  console.log(JSON.stringify({...report,errors:report.errors.slice(0,3)}))
  assert.equal(report.counts.falling,report.stored.drips)
  assert.equal(report.counts.splashes,report.stored.splashes)
  assert(report.counts.splashes>250)
  assert(report.counts.aboveBridge>15)
  assert.deepEqual(report.errors.slice(0,5),[])
  const shots=[]
  for(const [id,view] of [
    ['bridge',[-14.1,-2,-10,-2,-.628]],['beyond',[-17,-2,-10,-2,.24]],
    ['hall',[5,18.2,5,15,-.546]],['canal',[-34,-5,-28,-3,.07]],
    ['veranda',[-34,7,-34,-23,-.037]]
  ]){
    assert(await page.evaluate(view=>garden.walker.place(...garden.orientation(view)),view),id)
    await page.waitForTimeout(480)
    shots.push(await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>r(inspectGarden.sample())))))
    await page.screenshot({path:files+'/'+id+'.jpg',quality:95})
  }
  return {report,shots}
},{width:touch?390:1440,height:touch?844:810,touch,params:{light:'rain'}})
