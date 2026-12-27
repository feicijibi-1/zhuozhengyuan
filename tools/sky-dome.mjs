// Generate the visible upper hemisphere only. The 2K HDR remains separate
// for the diffuse/environment convolution. Source is the CC0 8K radiance
// file at https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky .
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {DataUtils} from 'three'
import {chromium} from 'playwright-core'
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const input=process.argv[2]
if(!input)throw Error('node tools/sky-dome.mjs <kloofendal_48d_partly_cloudy_puresky_8k.hdr> [directory]')
const dir=process.argv[3]||'public/light'
const file=readFileSync(input)
assert.equal(createHash('sha256').update(file).digest('hex'),'30ff6bb1eec58c11b52254e89b5dc39aaf756dd332c9a14a4976d68f23feaa71')
const {data,width,height}=new HDRLoader().parse(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength))
assert.equal(width,8192)
assert.equal(height,4096)
const h=height/2
const linear=Float32Array.from({length:65536},(_,i)=>Math.min(12,DataUtils.fromHalfFloat(i)))
const lookup=Uint8ClampedArray.from(linear,v=>255*Math.log2(1+16*v)/7.6)
const output=Buffer.alloc(width*h*4)
for(let i=0;i<output.length;i+=4){
  output[i]=lookup[data[i]]
  output[i+1]=lookup[data[i+1]]
  output[i+2]=lookup[data[i+2]]
  output[i+3]=255
}
mkdirSync(dir,{recursive:true})
const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true})
try{
  const page=await browser.newPage()
  await page.route('http://localhost/upper-sky',r=>r.fulfill({body:output,contentType:'application/octet-stream'}))
  await page.route('http://localhost/dome',r=>r.fulfill({body:'<title>Cloud deck</title>',contentType:'text/html'}))
  await page.goto('http://localhost/dome')
  const result=await page.evaluate(async([W,H])=>{
    const rgba=new Uint8ClampedArray(await (await fetch('/upper-sky')).arrayBuffer())
    const src=new OffscreenCanvas(W,H)
    src.getContext('2d').putImageData(new ImageData(rgba,W,H),0,0)
    const files=[]
    for(const divisor of [1,2]){
      const w=W/divisor,h=H/divisor
      const copy=new OffscreenCanvas(w,h)
      const ctx=copy.getContext('2d',{willReadFrequently:true})
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(src,0,0,w,h)
      const pixels=ctx.getImageData(0,0,w,h).data
      const blob=await copy.convertToBlob({type:'image/webp',quality:divisor===1?.963:.977})
      const bitmap=await createImageBitmap(blob)
      ctx.drawImage(bitmap,0,0)
      const values=ctx.getImageData(0,0,w,h).data
      const linear=Float32Array.from({length:256},(_,i)=>(2**(7.6*i/255)-1)/16)
      let sum=0,total=0,squared=0,n=0,clipped=0
      for(let i=0;i<pixels.length;i+=4){
        const a=linear[pixels[i+1]],b=linear[values[i+1]]
        const d=Math.abs(a-b)/(.16+a)
        total+=d;sum+=a;squared+=d*d;n++;clipped+=b>11.7
      }
      files.push({w,h,mean:sum/n,error:total/n,rms:Math.sqrt(squared/n),clipped,
        image:await new Promise(resolve=>{
          const reader=new FileReader()
          reader.onload=()=>resolve(reader.result.split(',')[1])
          reader.readAsDataURL(blob)
        })})
    }
    return files
  },[width,h])
  for(const {image,...stats} of result){
    const bytes=Buffer.from(image,'base64')
    assert.equal(bytes.toString('ascii',8,12),'WEBP')
    assert(stats.rms<.038&&stats.mean>.045)
    writeFileSync(dir+'/vault-'+stats.w+'.webp',bytes)
    console.log(stats,'bytes',bytes.length)
  }
}finally{await browser.close()}
