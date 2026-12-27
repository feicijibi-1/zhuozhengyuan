// Minimal local viewer for an extracted copy. No npm packages required.
import {createServer} from 'node:http'
import {createReadStream,existsSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'

const content={
  html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',
  jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',png:'image/png',svg:'image/svg+xml',
  glb:'model/gltf-binary',woff2:'font/woff2',txt:'text/plain; charset=utf-8',md:'text/plain; charset=utf-8',
  hdr:'image/vnd.radiance',volume:'application/octet-stream'
}

export async function localViewer(port=4173){
  const root=fileURLToPath(new URL('../dist/',import.meta.url))
  if(!existsSync(join(root,'index.html')))throw Error('未找到 dist/index.html，请先完整解压漫游包。')
  // Only expose files that were present in the production directory on startup.
  const routes=new Map()
  function index(path,prefix){
    for(const entry of readdirSync(path,{withFileTypes:true})){
      const url=prefix+'/'+entry.name,file=join(path,entry.name)
      if(entry.isDirectory())index(file,url)
      if(entry.isFile())routes.set(url,file)
    }
  }
  index(root,'')
  routes.set('/',routes.get('/index.html'))
  const server=createServer((req,res)=>{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
    let file
    try{file=routes.get(decodeURIComponent(req.url.split('?')[0]))}catch{}
    if(!file){res.writeHead(404).end();return}
    res.setHeader('Content-Type',content[file.split('.').at(-1)]||'application/octet-stream')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-cache')
    if(req.method==='HEAD'){res.end();return}
    const stream=createReadStream(file)
    stream.once('error',()=>res.destroy())
    res.once('close',()=>stream.destroy())
    stream.pipe(res)
  })
  await new Promise((resolve,reject)=>{
    const onError=e=>{
      if(e.code==='EADDRINUSE'&&port!==0){
        port=0
        server.listen(port,'127.0.0.1')
      }else reject(e)
    }
    server.on('error',onError)
    server.once('listening',()=>{server.off('error',onError);resolve()})
    server.listen(port,'127.0.0.1')
  })
  const url='http://127.0.0.1:'+server.address().port
  return {server,url,routes}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {url}=await localViewer()
  console.log('\n  拙政园 · 光庭版\n')
  console.log('  自由漫游  '+url+'/')
  if(routes.has('/journal.html'))console.log('  同景对照  '+url+'/journal.html')
  console.log('  晨昏对照  '+url+'/seasons.html')
  console.log('  荷风写实  '+url+'/realism.html')
  console.log('\n  漫游时请保留此窗口。按 Ctrl+C 关闭本地服务。\n')
  if(process.platform==='win32'&&process.argv.includes('--open')){
    const tab=spawn('explorer.exe',[url+'/'],{stdio:'ignore',windowsHide:true,detached:true})
    tab.on('error',()=>console.log('请在浏览器中打开上方自由漫游链接。'))
    tab.unref()
  }
}
