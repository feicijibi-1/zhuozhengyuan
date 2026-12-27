// Check the final H.264/AAC container, including frame accuracy at each cut.
// Serve only this recording and requested reference frames on a random loopback port.
import {chromium} from 'playwright-core'
import {createReadStream,readFileSync,statSync,writeFileSync,existsSync} from 'node:fs'
import {createServer} from 'node:http'
import assert from 'node:assert/strict'
const name=process.argv[2],compact=process.argv.includes('--compact')
const suffix=compact?'-compact':''
assert(/^[a-z0-9_-]+$/i.test(name))
const dir='screens/'+name
const timeline=JSON.parse(readFileSync(dir+'/timeline.json'))
const report=JSON.parse(readFileSync(dir+'/report.json'))
const audio=JSON.parse(readFileSync(dir+'/audio.json'))
const file=dir+'/garden'+suffix+'.mp4',size=statSync(file).size
const {width,height,fps,frames,items}=timeline
assert(timeline.render)
assert.equal(report.frames,frames)
assert.deepEqual(report.faults,[])
assert.equal(audio.length,items.length)
let progress=0,worst=0,location
const probes=[]
for(const [k,{shot,offset,count}] of items.entries()){
  const {logs,weather}=report.scenes[k]
  assert.equal(weather,shot[2])
  assert.equal(logs.length,count)
  assert.equal(progress,offset)
  assert.equal(audio[k].profile,weather)
  for(const [j,record] of logs.entries()){
    const [frame,mean,sigma,black,white,draws,,floor]=record
    assert.equal(frame,++progress)
    assert(record.every(Number.isFinite))
    assert(sigma>1.8&&black<.91&&white<.94&&draws>4)
    if(j){
      const d=Math.abs(mean-logs[j-1][1])
      if(d>worst){worst=d;location=[shot[0],j]}
      assert(Math.abs(floor-logs[j-1][7])<=.21)
    }
  }
  for(const n of [1,Math.ceil(count/2),count])probes.push(offset+n)
}
assert.equal(progress,frames)
const server=createServer((req,res)=>{
  if(req.url==='/'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    return res.end('<!doctype html><link rel="icon" href="data:,"><video src="/clip" preload="auto" playsinline></video>')
  }
  if(/^\/\d{5}\.jpg$/.test(req.url)){
    res.writeHead(200,{'Content-Type':'image/jpeg'})
    return createReadStream(dir+'/frames'+req.url).pipe(res)
  }
  if(req.url!=='/clip'){res.writeHead(404);return res.end()}
  const span=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  const a=span?Number(span[1]):0,b=span?.[2]?Math.min(size-1,Number(span[2])):size-1
  if(a>=size||a>b){res.writeHead(416);return res.end()}
  res.writeHead(span?206:200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':b-a+1,
    ...(span?{'Content-Range':'bytes '+a+'-'+b+'/'+size}:{})})
  const stream=createReadStream(file,{start:a,end:b})
  res.on('close',()=>stream.destroy())
  stream.pipe(res)
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
let browser
try{
  browser=await chromium.launch({headless:true,executablePath,args:['--autoplay-policy=no-user-gesture-required','--mute-audio']})
  const page=await browser.newPage(),errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto('http://127.0.0.1:'+server.address().port+'/')
  await page.waitForFunction(()=>document.querySelector('video').readyState>=2||document.querySelector('video').error)
  const media=await page.evaluate(async({probes,fps})=>{
    const video=document.querySelector('video')
    if(video.error)throw Error(video.error.message)
    const canvas=document.createElement('canvas')
    canvas.width=352
    canvas.height=198
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality='high'
    function raster(o){
      ctx.drawImage(o,0,0,352,198)
      return ctx.getImageData(0,0,352,198).data
    }
    const samples=[]
    for(const n of probes){
      const image=new Image()
      image.src='/'+String(n).padStart(5,'0')+'.jpg'
      const seek=new Promise((resolve,reject)=>{
        const fail=setTimeout(()=>reject(Error('Failed to seek '+n)),7000)
        video.onseeked=()=>{clearTimeout(fail);resolve()}
      })
      video.currentTime=(n-.55)/fps
      await Promise.all([seek,image.decode()])
      const a=raster(video),b=raster(image)
      let squares=0,absolute=0,bias=0
      for(let i=0;i<a.length;i+=4)for(let c=0;c<3;c++){
        const delta=a[i+c]-b[i+c]
        squares+=delta*delta;absolute+=Math.abs(delta);bias+=delta
      }
      const k=3*a.length/4
      samples.push({n,mae:absolute/k,rms:Math.sqrt(squares/k),bias:bias/k})
    }
    const audio=new AudioContext(),from=audio.createMediaElementSource(video)
    const analyser=audio.createAnalyser(),silence=audio.createGain()
    silence.gain.value=0
    from.connect(analyser).connect(silence).connect(audio.destination)
    await audio.resume()
    video.currentTime=.6
    await video.play()
    const pcm=new Float32Array(analyser.fftSize)
    let peak=0
    for(let i=0;i<18;i++){
      await new Promise(r=>setTimeout(r,50))
      analyser.getFloatTimeDomainData(pcm)
      for(const p of pcm)peak=Math.max(peak,Math.abs(p))
    }
    video.pause()
    await audio.close()
    return {w:video.videoWidth,h:video.videoHeight,duration:video.duration,samples,peak}
  },{probes,fps})
  const max=k=>Math.max(...media.samples.map(v=>v[k]))
  writeFileSync(dir+'/playback'+suffix+'.json',JSON.stringify({size,frames,fps,errors,worst,location,...media},null,2))
  console.log('Checked',media.w,media.h,media.duration,'s',media.samples.length,'references',size,'bytes',
    'peak',media.peak,'max MAE',max('mae'),'rms',max('rms'),'largest change',worst,location)
  assert.deepEqual(errors,[])
  assert.equal(media.w,compact?width/2:width)
  assert.equal(media.h,compact?height/2:height)
  assert(Math.abs(media.duration-frames/fps)<.06)
  assert(media.peak>.0003&&media.peak<1)
  assert(max('mae')<6&&max('rms')<14,'Frame/codec mismatch')
}finally{await browser?.close();server.closeAllConnections();server.close()}
