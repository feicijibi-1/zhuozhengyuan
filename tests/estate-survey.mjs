import {session} from './stability.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const args=process.argv.slice(2)
const id=args.shift()||'survey'
const opt=name=>args.find(a=>a.startsWith('--'+name+'='))?.split('=')[1]
const splat=Number(args.includes('--splat'))
const light=opt('light')||'day'
const only=opt('only')?.split(',')
await session(id,async(page,files)=>{
  const capture=name=>page.screenshot({path:files+'/'+name+'.jpg',quality:91})
  const result={}
  const wait=n=>page.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)},n)
  await wait(5)
  if(!args.includes('--quick')){
    const routes=await page.evaluate(async()=>(await import('/tests/garden-routes.mjs')).auditGardenRoutes(garden,{follow:true}))
    writeFileSync(files+'/routes.json',JSON.stringify(routes,null,2))
    console.log('Routes',routes.ok,routes.routes,routes.failures.length,routes.failures.slice(0,5))
    result.routes=routes
    await page.keyboard.press('v')
    await wait(8)
    await capture('welcome')
    await page.keyboard.press('v')
  }
  const sites=await page.evaluate(async()=>{
    const {lookout}=await import('/src/lookouts.js')
    const points=garden.sites.map(({id,view},i)=>[id||'core'+i,view])
    if(lookout('stone-lab'))points.push(['stone-lab',lookout('stone-lab')])
    return points
  })
  result.plantings=await page.evaluate(()=>garden.scene.userData.planting.length)
  result.samples={}
  for(const [name,p] of sites){
    if(only&&!only.includes(name))continue
    const valid=await page.evaluate(p=>garden.walker.place(...garden.orientation(p)),p)
    if(!valid){console.log('Blocked',name);result.samples[name]=null;continue}
    await wait(6)
    result.samples[name]=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const {scene,renderer,sky}=garden
      resolve({...inspectGarden.sample(),triangles:renderer.info.render.triangles,mode:sky.mode,
        splats:scene.getObjectByName('岫云 · TripoSplat')?.geometry.instanceCount||0})
    })))
    await capture(name)
  }
  console.log('Samples',Object.keys(result.samples).length,'tree beds',result.plantings,result.samples['stone-lab']||'')
  assert.equal(Object.keys(result.samples).length,only?.length??sites.length)
  if(result.samples['stone-lab'])assert.equal(result.samples['stone-lab'].splats,splat?32768:0)
  return result
},{width:1200,height:675,params:{light,splat,view:only?.[0]||'gate'}})
const {readFileSync}=await import('node:fs')
const result=JSON.parse(readFileSync('screens/'+id+'/report.json'))
assert(!result.routes||result.routes.ok)
assert(Object.values(result.samples).every(Boolean))
