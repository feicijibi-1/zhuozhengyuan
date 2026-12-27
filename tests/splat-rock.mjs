// Compare a TripoSplat single-view inference against held-out Blender views.
// Estimate orientation from the input silhouette only. Each projected mask
// is independently centred and scaled by height, preserving aspect.
import {chromium} from 'playwright-core'
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const root='screens/splat-rock'
const run=readdirSync(root).filter(s=>s.startsWith('view0-'+(process.argv[2]||32768)+'-')&&existsSync(root+'/'+s+'/log.json')).sort().at(-1)
assert(run,'Run tools/local-splat.py with view0.png first')
const dir=root+'/'+run
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try{
  const page=await browser.newPage({viewport:{width:690,height:690}})
  const faults=[]
  page.on('pageerror',e=>faults.push(e.message))
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text())})
  await page.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort())
  await page.goto(pathToFileURL(resolve(dir,'viewer.html')).href)
  await page.waitForFunction(()=>typeof model==='object'&&model&&model.n>0)
  const refs=Array.from({length:4},(_,i)=>'data:image/png;base64,'+readFileSync(root+'/view'+i+'.png').toString('base64'))
  const result=await page.evaluate(async refs=>{
    const make=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
    const images=await Promise.all(refs.map(async src=>{
      const img=new Image();img.src=src;await img.decode();return img
    }))
    const side=300,c=make(side,side),ctx=c.getContext('2d',{willReadFrequently:true})
    function sample(img){
      ctx.clearRect(0,0,side,side)
      ctx.drawImage(img,0,0,side,side)
      const data=ctx.getImageData(0,0,side,side).data
      let l=side,t=side,r=0,b=0
      for(let i=0;i<side*side;i++){
        if(data[4*i+3]<128)continue
        const x=i%side,y=Math.floor(i/side)
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
      }
      if(b-t<20)throw Error('Empty view')
      const norm=make(240,240),g=norm.getContext('2d')
      const s=211/(b-t)
      g.drawImage(c,120-(r+l)*s*.5,120-(b+t)*s*.5,side*s,side*s)
      return {norm,data:g.getImageData(0,0,240,240).data}
    }
    const ref=images.map(sample)
    function score(a,b){
      let same=0,either=0
      for(let i=3;i<a.data.length;i+=4){
        const x=a.data[i]>=128,y=b.data[i]>=128
        same+=x&&y;either+=x||y
      }
      return +(same/either).toFixed(4)
    }
    function capture(yaw,pitch){
      Object.assign(camera,{yaw,pitch,up:'-y',zoom:.86,x:0,y:0})
      render()
      return sample(canvas)
    }
    let best={similarity:0}
    function fit(yaw,pitch){
      const similarity=score(ref[0],capture(yaw,pitch))
      if(similarity>best.similarity)best={yaw,pitch,similarity}
    }
    for(let yaw=0;yaw<360;yaw+=30)for(const pitch of [0,12,24])fit(yaw,pitch)
    const a=best.yaw,b=best.pitch
    for(let i=-12;i<=12;i+=4)for(let j=-6;j<=6;j+=3)fit(a+i,b+j)
    const sheet=make(1000,568),out=sheet.getContext('2d')
    out.fillStyle='#eceae1';out.fillRect(0,0,1000,568)
    const scores=[]
    for(let i=0;i<4;i++){
      const shot=capture(best.yaw+90*i,best.pitch)
      scores.push(score(ref[i],shot))
      out.fillStyle='#244337';out.font='bold 16px Microsoft Yahei'
      out.fillText(['正面 · 输入图','侧面 · 90°','背面 · 180°','侧面 · 270°'][i],17+i*250,26)
      out.drawImage(ref[i].norm,5+i*250,31)
      out.drawImage(shot.norm,5+i*250,291)
      out.font='14px Microsoft Yahei'
      out.fillText('轮廓交并比  '+(100*scores[i]).toFixed(1)+'%',18+i*250,548)
    }
    out.fillStyle='#d5d8cc';out.fillRect(0,271,1000,23)
    out.fillStyle='#284339';out.font='14px Microsoft Yahei'
    out.fillText('上排为 Blender 原模型       下排为 TripoSplat 单图重建       仅以正面估计朝向，每幅独立居中并按高度对齐',17,288)
    return {best,scores,points:model.n,error:gl.getError(),sheet:sheet.toDataURL('image/png').split(',')[1]}
  },refs)
  writeFileSync(dir+'/comparison.png',Buffer.from(result.sheet,'base64'))
  delete result.sheet
  result.faults=faults
  result.bytes=readFileSync('public/models/scholar_rock.glb').length
  writeFileSync(dir+'/scores.json',JSON.stringify(result,null,2))
  console.log(dir,JSON.stringify(result))
  assert.equal(result.error,0)
  assert.deepEqual(faults,[])
}finally{await browser.close()}
