// Rebuild the same application as a self-contained HTML document. Only this
// build has a local resource store. It needs no listener or special file flags.
import {build} from 'vite'
import {dirname,extname,resolve} from 'node:path'
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const output=process.argv.find(s=>s.startsWith('--out='))?.slice(6)||'拙政园漫游-荷风写实版.html'
assert(output.endsWith('.html')&&/^(?:screens\/loops\/[a-zA-Z0-9_-]+\.html|拙政园漫游-(?:荷风写实版|叶影版|林泉版|三园版|光庭版|写实精修版)\.html)$/.test(output))
const store='virtual:embedded-garden'
const moduleText=`
import {DefaultLoadingManager} from 'three'
const urls=new Map()
function bytes(value){
  if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(value)
  const decoded=atob(value)
  const data=new Uint8Array(decoded.length)
  for(let i=0;i<decoded.length;i++)data[i]=decoded.charCodeAt(i)
  return data
}
function unpack(path){
  const node=document.getElementById('garden-data:'+path)
  if(!node)throw Error('缺少离线资源 '+path)
  const file=new Blob([bytes(node.textContent)],{type:node.dataset.mime})
  node.remove()
  return file
}
export function resource(path){
  if(path.startsWith('blob:')||path.startsWith('data:'))return path
  if(!urls.has(path))urls.set(path,URL.createObjectURL(unpack(path)))
  return urls.get(path)
}
export function read(path){
  return globalThis.fetch(resource(path))
}
DefaultLoadingManager.setURLModifier(resource)
`

const changed=new Set()
const local={
  name:'embedded-garden',enforce:'pre',
  resolveId(id){if(id===store)return '\0'+store},
  load(id){if(id==='\0'+store)return moduleText},
  transform(text,id){
    const path=id.replaceAll('\\','/')
    if(!path.includes('/src/')||!path.endsWith('.js'))return
    const file=path.split('/').at(-1)
    if(file==='main.js')return "import '"+store+"'\n"+text
    if(file==='paving.js'||file==='lime.js'){
      const entry='./'+file.slice(0,-3)+'-worker.js'
      const worker="new Worker(new URL('"+entry+"',import.meta.url),{type:'module'})"
      assert(text.includes(worker),'Check worker construction before packing')
      changed.add(file)
      return "import PaintWorker from '"+entry+"?worker&inline'\n"+text.replace(worker,'new PaintWorker()')
    }
    if(file==='surfaces.js'){
      const line="import.meta.env.BASE_URL+'surfaces/'+name+suffix+'.webp'"
      assert(text.includes(line),'Review the material image loader')
      changed.add(file)
      return "import {resource} from '"+store+"'\n"+text.replace(line,'resource('+line+')')
    }
    if(/\bfetch\(/.test(text)){
      assert(['earshot.js','shelter.js','shore.js','skylight.js','scholar-splat.js'].includes(file),'Unexpected resource request in '+file)
      changed.add(file)
      // Import a module-local binding. Do not alter the platform fetch API.
      return "import {read as fetch} from '"+store+"'\n"+text
    }
  }
}
const bundle=await build({
  configFile:false,logLevel:'error',plugins:[local],base:'/',
  build:{write:false,target:'es2022',copyPublicDir:false,cssCodeSplit:false,
    modulePreload:false,assetsInlineLimit:4*1024*1024,
    rollupOptions:{input:resolve('index.html'),output:{inlineDynamicImports:true}}}
})
assert.equal(changed.size,8,'Check the complete offline source set')
const chunks=bundle.output
const page=chunks.find(f=>f.fileName==='index.html')
const css=chunks.filter(f=>f.fileName.endsWith('.css'))
const program=chunks.filter(f=>f.type==='chunk')
assert(page&&css.length===1&&program.length===1&&chunks.length===3,chunks.map(f=>f.fileName).join(' '))
assert(!program[0].imports.length&&!program[0].dynamicImports.length)
const style=String(css[0].source)
const code=program[0].code
assert(!/url\(\s*['"]?\//.test(style),'External CSS asset')
assert(!/<\/script\b/i.test(code)&&!/<\/style\b/i.test(style),'Unexpected embedded HTML')
const entry=readFileSync('public/pond-entry.jpg')
let html=String(page.source)
const linked=/<script\b[^>]*\bsrc="[^"]+"[^>]*>\s*<\/script>/i
const stylesheet=/<link\b[^>]*rel="stylesheet"[^>]*>/i
assert(linked.test(html)&&stylesheet.test(html)&&html.includes('src="/pond-entry.jpg"'))
html=html.replace(linked,'').replace(stylesheet,()=>'<style>'+style+'</style>')
  .replace('src="/pond-entry.jpg"',()=>'src="data:image/jpeg;base64,'+entry.toString('base64')+'"')
  .replace('请检查网络与 WebGL 2 支持','请检查文件完整性与 WebGL 2 支持')
const end=html.lastIndexOf('</body>')
assert(end>0&&!/<(?:script|link|img)\b[^>]*(?:src|href)="\//i.test(html))
const segments=[html.slice(0,end)]
const types={'.webp':'image/webp','.jpg':'image/jpeg','.hdr':'image/vnd.radiance',
  '.glb':'model/gltf-binary','.volume':'application/octet-stream','.splat':'application/octet-stream'}
let models=0,assets=0,licences=0,total=entry.length
function visit(dir){
  for(const ent of readdirSync('public'+dir,{withFileTypes:true})){
    const path=dir+'/'+ent.name
    if(ent.isDirectory()){visit(path);continue}
    if(path==='/pond-entry.jpg')continue
    assert(ent.isFile()&&/^\/[\w.\/-]+$/.test(path),path)
    const buffer=readFileSync('public'+path)
    const ext=extname(path)
    total+=buffer.length
    if(ext==='.txt'||ext==='.md'){
      const safe=buffer.toString('utf8').replaceAll('&','&amp;').replaceAll('<','&lt;')
      segments.push('<template data-notice="'+path+'"><pre>'+safe+'</pre></template>\n')
      licences++
    }else{
      assert(types[ext],'Unrecognised embedded file '+path)
      segments.push('<script type="application/octet-stream" id="garden-data:'+path+'" data-mime="'+types[ext]+'">'+buffer.toString('base64')+'</script>\n')
      if(ext==='.glb')models++
      assets++
    }
  }
}
visit('')
assert(models>=13&&assets>=47&&licences>=4)
segments.push('<script type="module">\n',code,'\n</script>\n',html.slice(end))
mkdirSync(dirname(output),{recursive:true})
let bytes=0
for(const [index,part] of segments.entries()){
  writeFileSync(output,part,{flag:index?'a':'w'})
  bytes+=Buffer.byteLength(part)
}
console.log(JSON.stringify({output,bytes,models,assets,licences,sourceBytes:total,js:code.length}))
