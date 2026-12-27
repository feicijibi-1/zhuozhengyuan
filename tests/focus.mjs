import {session} from './stability.mjs'
import assert from 'node:assert/strict'
import {views} from '../src/lookouts.js'
const points=[
  ['culm',[-34,3,-37.3,3,-.015]],['branch',[-34,-11,-37.3,-11,.65]],
  ['shade',[-34,11,-37.5,13,.04]],['gallery',[-34,7,-34,-23,0]],
  ['reeds',[-42,-6,-42,-10,.3]],['eaves',[-34,-5,-28,-3,.07]],
  ['shore',[-29,-15,-10,4,.02]],['lattice',[5,18,0,18.16,.035]]
]
const name=process.argv[2]||'fragments'
const more=process.argv.slice(3)
const route=more.length?more.map(id=>[...points,...views].find(([key])=>key===id)):points
await session(name,async(page,files)=>{
  const stats=[]
  for(const [key,position] of route){
    const ok=await page.evaluate(view=>garden.walker.place(...garden.orientation(view)),position)
    assert(ok,key+' unreachable')
    await page.waitForTimeout(710)
    stats.push(await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>r(inspectGarden.sample())))))
    await page.screenshot({path:files+'/'+key+'.jpg',quality:96})
  }
  const bamboo=await page.evaluate(()=>{
    let cane=0,triangles=0,draws=0
    garden.scene.traverse(m=>{
      if(!m.isMesh||!m.name.startsWith('林木 · cane'))return
      cane+=m.count
      triangles+=m.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3
      draws++
    })
    return {cane,triangles,draws}
  })
  console.log(route.length,'views',bamboo)
  return {route,stats,bamboo}
},{width:1440,height:900})
