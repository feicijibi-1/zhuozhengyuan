import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {suns} from '../src/sun.js'

export const option=k=>process.argv.find(x=>x.startsWith('--'+k+'='))?.split('=')[1]

export function studyInputs(study,fixedPhase=false){
  const field=option('volume')
  const versions=option('versions')?.split(',')||[]
  for(const id of versions)assert(/^[a-z0-9_-]+$/i.test(id)&&existsSync('screens/loops/'+id+'/src'))
  function fileAt(path){
    for(const version of versions){
      const file='screens/loops/'+version+'/'+path
      if(existsSync(file))return file
    }
  }
  // Feed unmodified source into Vite so imports, shader strings and assets
  // still go through the same transform used by a normal dev-server visit.
  const plugins=[{name:'pinned-lighting-study',enforce:'pre',load(id){
    const source=id.match(/\/(src\/[\w-]+\.js)$/)?.[1]
    const file=source&&fileAt(source)
    if(file)return readFileSync(file,'utf8')
  }}]
  
  const configure=async page=>{
    if(versions.length)await page.route('**/light/vault-*.webp',route=>{
      const file=fileAt('public/light/'+new URL(route.request().url()).pathname.split('/').pop())
      return file?route.fulfill({path:file,contentType:'image/webp'}):route.continue()
    })
    const pond=fileAt('public/light/pond.volume')
    if(pond)await page.route('**/light/pond.volume',route=>route.fulfill({path:pond,contentType:'application/octet-stream'}))
    if(versions.length)await page.route('**/models/*.glb',route=>{
      const file=fileAt('public/models/'+new URL(route.request().url()).pathname.split('/').pop())
      return file?route.fulfill({path:file,contentType:'model/gltf-binary'}):route.continue()
    })
    if(field){
      assert(/^[a-z0-9_-]+$/i.test(field))
      const file=(suns[study]||suns.day).irradiance+'.volume'
      const path='screens/'+field+'/'+file
      assert(existsSync(path),'Missing study '+path)
      await page.route('**/light/'+file,route=>route.fulfill({path,contentType:'application/octet-stream'}))
      const sky='screens/'+field+'/sky.volume'
      if(existsSync(sky))await page.route('**/light/sky.volume',route=>route.fulfill({path:sky,contentType:'application/octet-stream'}))
    }
    if(!fixedPhase)return
    // Fix the wind and ripple phase so two lighting studies share silhouettes.
    await page.route('**/src/main.js',async route=>{
      const response=await route.fetch()
      const js=(await response.text()).replace(/sky\.update\(now\s*\*\s*\.001\s*,/,'sky.update(12.468,')
      await route.fulfill({response,body:js})
    })
  }
  return {versions,field,plugins,configure}
}
