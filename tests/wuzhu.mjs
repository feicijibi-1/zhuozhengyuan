// Run with node tests/wuzhu.mjs against the installed meshes and colliders.
// The exported review callback permits optional viewport inspection in memory.
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

export async function review(observe){
  const server=await createServer({logLevel:'error',server:{
    host:'127.0.0.1',port:5299,hmr:false,watch:null,open:false,
  }})
  const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome']
    .find(file=>file&&existsSync(file))
  let browser
  const faults=[]
  try{
    await server.listen()
    browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
    const page=await browser.newPage({viewport:{width:1280,height:800}})
    page.on('pageerror',e=>faults.push(e.message))
    page.on('console',msg=>{if(msg.type()==='error')faults.push(msg.text())})
    page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+r.url())})
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForSelector('body.ready',{timeout:90000})
    const results=await page.evaluate(async()=>{
      const {three:T,scene,camera,world,walker,renderer}=window.garden
      const {eastCourt,orientation,floorAt,sites}=await import('/src/plan.js')
      const {planner}=await import('/src/trails.js')
      const route=planner(world)
      const {x,z}=eastCourt
      const group=scene.getObjectByName('梧竹幽居')
      if(!group)throw Error('Missing 梧竹幽居')
      const body=group.getObjectByName('wuzhu')
      const y=group.position.y
      const failures=[]
      const check=(ok,reason,data)=>{if(!ok)failures.push({reason,data})}
      group.updateWorldMatrix(true,true)
      const size=new T.Box3().setFromObject(body,true)
      const dimensions=size.getSize(new T.Vector3())
      check(group.userData.historicBuilding&&group.userData.rainShelter,'shelter flags')
      check(body.castShadow&&body.receiveShadow,'shadow flags')
      check(body.material.map.repeat.x===16,'stone and timber atlas')
      check(Math.abs(size.min.y-y)<.0001&&y===floorAt(x,z),'foundation',size.min.y)
      check(dimensions.x<6.32&&dimensions.x>5.75&&Math.abs(dimensions.z-dimensions.x)<.01,'eaves',dimensions)
      const texts=group.children.filter(o=>o.material?.map?.isCanvasTexture)
      check(texts.length===3&&texts.every(o=>o.rotation.y===-Math.PI/2),'plaque or couplets')
      const ray=new T.Raycaster()
      const axis=new T.Vector3(0,1,0)
      const dxz=(i,u,d)=>[x+Math.cos(i)*d-Math.sin(i)*u,z+Math.sin(i)*d+Math.cos(i)*u]
      const trace=(sx,sy,sz,dir,far)=>{
        ray.set(new T.Vector3(sx,sy,sz),dir)
        ray.far=far
        return ray.intersectObject(group,true)
      }
      let minHeight=Infinity,maxEyeError=0,steps=0,metres=0
      const frames=[]
      for(let quadrant=0;quadrant<4;quadrant++){
        const i=quadrant*Math.PI/2,dir=new T.Vector3(Math.cos(i),0,Math.sin(i))
        const sight=trace(x,y+1.65,z,dir,2.5)
        check(!sight.length,'blocked central frame',quadrant)
        for(const u of [-.52,0,.52]){
          const [a,b]=dxz(i,u,1.77)
          const hit=trace(a,y,b,axis,3)[0]
          check(hit?.distance>2.0,'low lintel',[quadrant,u,hit?.distance])
          if(hit)minHeight=Math.min(minHeight,hit.distance)
          const near=dxz(i,u,0),far=dxz(i,u,2.413)
          for(const [from,to] of [[near,far],[far,near]]){
            if(!walker.place(...orientation([...from,...to]))){
              failures.push({reason:'invalid threshold approach',from})
              continue
            }
            walker.keys.add('KeyW')
            const n=48
            for(let j=1;j<=n;j++){
              walker.update(2.413/(2.55*n))
              const p=walker.pos
              const error=Math.hypot(p.x-from[0]-(to[0]-from[0])*j/n,p.z-from[1]-(to[1]-from[1])*j/n)
              maxEyeError=Math.max(maxEyeError,Math.abs(camera.position.y-y-1.65))
              if(!world.can(p.x,p.z)||error>1e-5){
                failures.push({reason:'door deflection',from,to,at:[p.x,p.z]})
                break
              }
              steps++
              metres+=2.413/n
            }
          }
        }
        for(const sign of [-1,1]){
          const [a,b]=dxz(i,sign*.56,1.77)
          check(!world.can(a,b),'arch foot bypass',[a,b])
          const [sx,sz]=dxz(i,sign*1.3,0)
          const p={x:sx,z:sz}
          world.move(p,dir.x*2.45,dir.z*2.45)
          const travel=Math.hypot(p.x-sx,p.z-sz)
          check(travel>1.30&&travel<1.40,'pier bypass',[quadrant,sign,travel])
        }
        frames.push({quadrant,clear:!sight.length})
      }
      walker.clear()
      check(maxEyeError<1e-6,'eye height',maxEyeError)
      check(walker.place(...orientation(eastCourt.view)),'west lookout')
      const view=trace(...camera.position.toArray(),camera.getWorldDirection(new T.Vector3()),4.2)
      check(!view.length,'west frame occluded',view[0]?.object.name)
      for(const site of sites){
        const start=site.visit??[site.x,site.z]
        const line=route(...start,eastCourt)
        if(!line.length){failures.push({reason:'no route',name:site.name});continue}
        const p={x:start[0],z:start[1]}
        for(const [u,v] of line){
          world.move(p,u-p.x,v-p.z)
          check(Math.hypot(p.x-u,p.z-v)<1e-5,'route obstruction',[site.name,u,v])
        }
      }
      const gl=renderer.getContext()
      check(gl.getError()===0,'WebGL')
      return {failures,triangles:body.geometry.index.count/3,vertices:body.geometry.attributes.position.count,
        size:dimensions.toArray(),base:size.min.y,roofs:scene.children.filter(o=>o.name==='梧竹幽居').length,
        frames,minHeight,maxEyeError,steps,metres,sites:sites.length,
        texts:texts.map(o=>o.material.map.name)}
    })
    if(observe)await observe(page,results)
    assert.deepEqual(faults,[])
    assert.deepEqual(results.failures,[])
    assert.equal(results.roofs,1)
    return results
  }finally{
    await browser?.close()
    await server.close()
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify(await review(),null,2))
}
