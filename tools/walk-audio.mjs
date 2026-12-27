// Render the garden soundscape on the same per-shot clock as the renderer.
// No hardware device is opened. There is no prerecorded soundtrack.
import assert from 'node:assert/strict'
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {pose,shots} from './film-shots.mjs'
const id=process.argv[2]
assert(/^[a-zA-Z0-9_-]+$/.test(id))
const dir='screens/'+id
const estimate=process.argv.includes('--preflight')
const timeline=estimate?{fps:30,items:shots.map(shot=>({shot,count:shot[3]*30}))}:
  JSON.parse(readFileSync(dir+'/timeline.json'))
if(estimate)mkdirSync(dir,{recursive:true})
else assert(timeline.render)
const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:5349,watch:null,hmr:false}})
const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio']})
const rate=48000
const header=Buffer.alloc(44)
const parts=[],summary=[]
try{
  await server.listen()
  const page=await browser.newPage(),errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('pageerror',e=>errors.push(e.message))
  const url=server.resolvedUrls.local[0]+'studio.html'
  await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>听雨</title>'}))
  await page.goto(url)
  await page.evaluate(async()=>{
    const {shelter}=await import('/src/shelter.js')
    const {tingyuPlants}=await import('/src/plantain.js')
    const {WalkWorld}=await import('/src/movement.js')
    await shelter()
    const world=new WalkWorld()
    tingyuPlants({userData:{planting:[]},add(mesh){mesh.geometry.dispose()}},world)
    window.canopy=world.rainLeaves
  })
  for(const [i,{shot,count,points}] of timeline.items.entries()){
    const [name,,profile]=shot
    const offset=estimate?19.42+17.1*i:JSON.parse(readFileSync(dir+'/'+name+'.json')).time
    const track=points||Array.from({length:count},(_,j)=>pose(shot,j/(count-1)))
    const data=await page.evaluate(async({rate,track,offset,fps,i,profile})=>{
      const {soundscape}=await import('/src/ambience.js')
      const {orientation,floorAt}=await import('/src/plan.js')
      let seed=90243+i*3931
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
      const n=track.length*rate/fps
      const engine=new OfflineAudioContext(2,n,rate)
      let clock=0
      const ctx={sampleRate:rate,destination:engine.destination,get currentTime(){return clock}}
      for(const key of ['createGain','createDelay','createBiquadFilter','createStereoPanner',
        'createOscillator','createPeriodicWave','createBuffer'])ctx[key]=engine[key].bind(engine)
      ctx.createBufferSource=()=>{
        const source=engine.createBufferSource(),start=source.start.bind(source)
        source.start=(at=clock)=>start(at)
        return source
      }
      const mode={night:profile==='night'||profile==='storm',rain:profile==='rain'||profile==='storm'}
      const grove=[[78,118],[100,118],[73,91],[61,36],[122,31],[142,9],[95,25],[84,32],
        [111,-11],[40,2],[-30,-14],[10,-3],[23,-28],[22,13],[-91,24],[-81,4],
        [-46,11],[-51,-25],[-37,2],[43,52],[26,45],[36,74],[17,61]]
      const mix=soundscape(ctx,grove,canopy)
      mix.master.gain.value=.87
      const walker={keys:new Set(['KeyW']),stick:{x:0,y:0},enabled:true}
      for(const [j,point] of track.entries()){
        clock=j/fps
        const [x,z,yaw]=orientation(point)
        walker.yaw=yaw
        mix.update(offset+(j+1)/fps,{x,z,y:floorAt(x,z)},mode,walker)
      }
      const out=await engine.startRendering(),left=out.getChannelData(0),right=out.getChannelData(1)
      const samples=new Int16Array(n*2)
      let peak=0,sum=0
      for(let j=0;j<n;j++){
        const f=Math.min(1,j/(.14*rate),(n-j-1)/(.22*rate))
        const gain=1.5*f*f*(3-2*f)
        const a=gain*left[j],b=gain*right[j]
        peak=Math.max(peak,Math.abs(a),Math.abs(b))
        sum+=a*a+b*b
        samples[j*2]=32767*a
        samples[j*2+1]=32767*b
      }
      const bytes=new Uint8Array(samples.buffer),encoded=[]
      for(let j=0;j<bytes.length;j+=24576)encoded.push(btoa(String.fromCharCode(...bytes.subarray(j,j+24576))))
      return {peak,rms:Math.sqrt(sum/(2*n)),clip:encoded.join('')}
    },{rate,track,offset,fps:timeline.fps,i,profile})
    assert(data.peak<.96&&data.rms>.0003,'Sound level '+name+' '+data.peak+' '+data.rms)
    const part=Buffer.from(data.clip,'base64')
    assert.equal(part.length,4*count*rate/timeline.fps)
    parts.push(part)
    summary.push({name,profile,peak:data.peak,rms:data.rms})
  }
  assert.deepEqual(errors,[])
  const size=parts.reduce((sum,p)=>sum+p.length,0)
  header.write('RIFF',0);header.writeUInt32LE(size+36,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*4,28)
  header.writeUInt16LE(4,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(size,40)
  writeFileSync(dir+'/garden.wav',Buffer.concat([header,...parts]))
  writeFileSync(dir+'/audio.json',JSON.stringify(summary,null,2))
  console.log('Stereo',size/(4*rate),'seconds',summary.length,'cuts. Peak',Math.max(...summary.map(s=>s.peak)))
}finally{await browser.close();await server.close()}
