import {leaves} from './book-scenes.mjs'
import {studies} from '../src/studies.js'
import {orientation} from '../src/plan.js'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const data=dir=>'screens/'+dir+'/'
const before=data('gardenBook21'),after=data('gardenBook22')
const report=dir=>JSON.parse(readFileSync(dir+'report.json'))
if(process.argv.includes('--optional')&&(!existsSync(before+'report.json')||!existsSync(after+'report.json'))){
  console.log('No local photo pairs. Use npm run book:capture to make a comparison.')
  process.exit(0)
}
const old=report(before),fresh=report(after)
for(const r of [old,fresh]){
  assert.deepEqual(r.faults,[])
  assert.equal(r.light,'day')
  assert.equal(r.width*9,r.height*16)
}
for(const key of ['width','height','dpr'])assert.equal(old[key],fresh[key])
assert.deepEqual(old.versions,['estate21'])
assert.deepEqual(fresh.versions,[])
const embed=(mime,path)=>'data:'+mime+';base64,'+readFileSync(path).toString('base64')
function picture(s,label,key){
  const item=s.report.find(v=>v.id===key)
  assert(item,'Missing pose '+key)
  const [, ,coords,zoom]=studies.find(v=>v[0]===key)
  assert.deepEqual(item.view,coords)
  const [x,z,yaw,pitch]=orientation(coords)
  const c=item.camera
  for(const [name,value] of Object.entries({eye:1.65,yaw,pitch,zoom,time:12.468})){
    assert(Math.abs(c[name]-value)<1e-5,key+' '+name)
  }
  assert(Math.hypot(item.frame.position[0]-x,item.frame.position[2]-z)<1e-5)
  return embed('image/jpeg',label+key+'.jpg')
}
const pages=leaves.map(([key,zone,title,detail])=>{
  const pair={key,zone,title,detail,before:picture(old,before,key),after:picture(fresh,after,key)}
  const position=r=>r.report.find(v=>v.id===key).frame.position
  assert.deepEqual(position(old),position(fresh),key+' needs a common point on both floors')
  return pair
})
const fonts=readFileSync('src/style.css','utf8').split('\n').filter(row=>row.startsWith('@font-face{font-family:Title;')).join('\n')
  .replace(/\.\.\/(node_modules\/[^']+.woff2)/g,(_,f)=>embed('font/woff2',f))
assert(fonts.includes('data:font/woff2'))
const html=readFileSync('tools/tour-book.html','utf8')
  .replace('/* titleFont */',()=>fonts)
  .replace('/*data*/[]',()=>JSON.stringify(pages))
writeFileSync('拙政园漫游-光庭对照.html',html)
if(existsSync('dist/index.html'))writeFileSync('dist/journal.html',html)
console.log(pages.length,'pairs',fresh.width,'px',Buffer.byteLength(html),'bytes')
