// Offline file integrity, independent of the browser smoke test. Decode each
// resource again and compare the bytes against the local sources.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {dirname,resolve,relative} from 'node:path'
import {createHash} from 'node:crypto'

const name=process.argv[2]||'拙政园漫游-荷风写实版.html'
const html=readFileSync(name,'utf8')
const root=resolve('public')
function list(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
    const path=resolve(dir,e.name)
    return e.isDirectory()?list(path):[relative(root,path).replaceAll('\\','/')]
  })
}
const expected=list(root).sort()
const checked=new Set()
let bytes=0
function match(file,data){
  assert(expected.includes(file),'Unexpected embedded resource '+file)
  assert(!checked.has(file),'Duplicate resource '+file)
  const original=readFileSync(resolve(root,file))
  assert(data.equals(original),'Changed content '+file)
  checked.add(file)
  bytes+=original.length
}
let offset=0
const block=/<script type="application\/octet-stream" id="garden-data:\/([\w.\/-]+)" data-mime="([^"]+)">/g
for(;;){
  const start=block.exec(html)
  if(!start)break
  const end=html.indexOf('</script>',block.lastIndex)
  assert(end>block.lastIndex)
  match(start[1],Buffer.from(html.slice(block.lastIndex,end),'base64'))
  block.lastIndex=offset=end+9
}
const head=html.slice(0,html.indexOf('<script type="application/octet-stream"'))
const photo=head.match(/<img src="data:image\/jpeg;base64,([^"]+)"/)
assert(photo)
match('pond-entry.jpg',Buffer.from(photo[1],'base64'))
for(const entry of html.matchAll(/<template data-notice="\/([^"]+)"><pre>([\s\S]*?)<\/pre><\/template>/g)){
  match(entry[1],Buffer.from(entry[2].replaceAll('&lt;','<').replaceAll('&amp;','&')))
}
assert.deepEqual([...checked].sort(),expected)
const fontCount=[...head.matchAll(/data:font\/woff2;base64,/g)].length
assert(fontCount>=2,'Missing title fonts')
assert.equal((html.match(/<script type="module">/g)||[]).length,1)
assert(!/<script [^>]*\bsrc=/.test(html))
assert(!/<link [^>]*rel="stylesheet"/.test(head))
const tail=html.slice(offset)
assert(tail.includes('createObjectURL')&&tail.includes('new Worker(')&&tail.includes('setURLModifier'))
assert(tail.includes('WebGL')&&tail.includes('AudioContext'))
const digest=createHash('sha256').update(html,'utf8').digest('hex')
console.log('Embedded resources match',checked.size,'files',bytes,'bytes and',fontCount,'fonts')
console.log('Checked',relative(dirname(resolve(name)),resolve(name)),'SHA256',digest)
