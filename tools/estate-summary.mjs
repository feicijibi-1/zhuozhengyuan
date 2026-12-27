// A short, local acceptance report. Keep screenshots and per-site traces on disk.
import {readFileSync,readdirSync} from 'node:fs'
import {sites} from '../src/plan.js'
import assert from 'node:assert/strict'

const load=name=>JSON.parse(readFileSync('screens/'+name+'/report.json','utf8'))
const survey=load('estate-test'),release=load('estate-release'),offline=load('estate-offline')
const {routes,samples}=survey
const n=sites.length
assert.equal(n,30)
assert(routes?.ok&&routes.sites===n&&routes.routes===2*n*(n+1),JSON.stringify(routes?.failures?.slice(0,4)))
assert.equal(Object.keys(samples).length,n+1)
assert.deepEqual(survey.faults,[])
assert(offline.ok&&offline.runs.length===2)
for(const r of offline.runs){
  assert(r.ok&&r.places.length===n&&r.weather.length===6&&r.routes.length===3)
  assert.deepEqual(r.external,[])
  assert.deepEqual(r.faults,[])
  assert(r.frames.every(f=>f.error===0&&f.dev>3))
}
assert.deepEqual(release.faults,[])
assert.deepEqual(release.results.map(r=>r.splat),[0,0,1])
const files=readdirSync('public',{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
for(const e of files){
  const name=e.parentPath+'/'+e.name
  assert(readFileSync(name).equals(readFileSync(name.replace(/^public/,'dist'))),name)
}
console.log(n+' 点，'+routes.routes+' 组通行，连续步行 '+routes.walkMetres+' m，指路跟随 '+routes.pointerMetres+' m')
console.log('桌面与触屏离线各 '+offline.runs[0].frames.length+' 帧，六种天气，零外部资源，零错误')
console.log('正式预览 '+release.base+'，'+files.length+' 份静态资源与源码一致，高斯试样按需加载')
