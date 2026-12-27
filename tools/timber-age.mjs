// node tools/timber-age.mjs timber20-example --pair
// --versions=ageA20,baseline20 pins the surroundings. --finish=current
// selects the workspace wood, --finish=saved the pinned wood, --finish=none
// omits the extra program completely when comparing run time.
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {studyInputs,option} from '../tests/pinned.mjs'
import {session} from '../tests/stability.mjs'
import {stands} from '../tests/stands20.mjs'

const label=process.argv[2],light=option('light')||'day'
assert(/^timber20-[a-z0-9_-]+$/i.test(label))
const finish=option('finish')||'current'
assert(['current','saved','none'].includes(finish))
const pair=process.argv.includes('--pair')&&finish!=='none'
const touch=process.argv.includes('--touch')
const seconds=Number(option('seconds')||0)
const level=(option('level')||'1,1,1').split(',').map(Number)
assert(level.length===3&&level.every(x=>Number.isFinite(x)&&x>=0&&x<=1.6))
const width=Number(option('width')||(touch?390:1536))
const height=touch?844:Math.round(width*9/16)
const pinned=studyInputs(light,true)
const plugins=[{name:'timber-study',enforce:'pre',load(id){
  if(!/\/src\/timber-age\.js$/.test(id.replaceAll('\\','/')))return
  if(finish==='none')return 'export function timberAge() {return {counts:{}}}'
  if(finish==='current')return readFileSync('src/timber-age.js','utf8')
}},...pinned.plugins]
const configure=async page=>{
  await pinned.configure(page)
  if(pinned.versions.length&&!pinned.field){
    await page.route('**/light/*',route=>{
      const name=new URL(route.request().url()).pathname.split('/').pop()
      for(const v of pinned.versions){
        const path='screens/loops/'+v+'/public/light/'+name
        if(existsSync(path))return route.fulfill({path,
          contentType:name.endsWith('.webp')?'image/webp':'application/octet-stream'})
      }
      return route.fallback()
    })
  }
}
const details=[
  ['handrail','吴王靠横木',[-9.65,-1.27,-8.86,-.046,-.435],2.32],
  ['pavilion','独柱顺纹',[-11.68,-2,-12.04,-.82,-.29],2.64],
  ['redRail','廊桥扶手',[-16,23.37,-16.95,24.36,-.54],2.12],
  ['redPost','廊桥朱柱',[-16,23,-18,21.654,-.233],2.61],
  ['galleryPost','西廊圆柱',[-34.65,-4.7,-35.38,-4,-.45],2],
  ['bow','香洲靠背',[-24.68,8.7,-24.2,7.2,-.41],2.17],
  ['gallerySeat','见山楼靠背',[-18.66,-22.22,-18.66,-20.98,-.612],2.24],
  ['sash','远香堂槅扇',[2.45,18.48,2.45,17.75,-.898],1.72],
  ['handle','西馆门框',[-57.12,13.55,-56.77,12.18,-.28],2.15],
  ['skirt','西馆裙板',[-57.12,13.55,-56.55,12.18,-.665],2.64],
  ['lining','西馆轩板',[-53,16.44,-51.2,12.18,.36],1.83],
  ['vault','鸳鸯馆满轩',[-53,16.44,-51.2,12.18,.953],1.83],
  ['eastPost','梧竹檐柱',[42.18,11.6,41.48,9.67,-.15],2.19],
  ['snow','雪香云蔚柱',[2.32,-9.4,3.79,-8.17,-.2],2.22],
  ['frost','待霜亭柱',[13.85,-9.4,13.85,-7.81,-.29],2.22],
  ['frostSeam','待霜亭背柱',[13.85,-9.4,13.842,-10.99,-.29],3.21]
]
const common=['post','inside','rafter','chestnut','cord','vermilion','window','door']
// Fixed 1536×864 daylight crops shared between the pinned before/after
// frames. Compare the post, rail and foot separately: averaging over the
// landscape would hide a bright seam around a 12 cm diameter member.
const crops={
  post:[['shaft',734,50,113,772],['rail',957,420,453,26]],
  chestnut:[['shaft',788,56,74,610],['foot',784,661,79,35]],
  vermilion:[['red',804,115,65,422]],cord:[['tie',255,183,993,63]],
  window:[['frame',1135,215,39,506]],door:[['opening',419,450,20,247]],
  redRail:[['west',530,548,80,21],['glint',688,450,56,23]],
  skirt:[['panel',670,280,265,215]],
  handrail:[['crest',210,437,1024,60]]
}
async function compareCrops({pair,rectangles}){
  const canvas=document.createElement('canvas')
  canvas.width=1536
  canvas.height=864
  const context=canvas.getContext('2d',{willReadFrequently:true})
  const images=[]
  for(const encoded of pair){
    const img=new Image()
    img.src='data:image/jpeg;base64,'+encoded
    await img.decode()
    if(img.naturalWidth!==canvas.width||img.naturalHeight!==canvas.height)throw Error('Different crop scale')
    context.drawImage(img,0,0)
    images.push(context.getImageData(0,0,canvas.width,canvas.height).data)
  }
  const [old,next]=images
  return rectangles.map(([label,x0,y0,w,h])=>{
    let count=0,signed=0,absolute=0,amber=0,bright=0,dark=0,peak=0,start=0,end=0
    for(let y=y0;y<y0+h;y+=2)for(let x=x0;x<x0+w;x+=2){
      const i=4*(y*canvas.width+x)
      const r=next[i]-old[i],g=next[i+1]-old[i+1],b=next[i+2]-old[i+2]
      const d=.213*r+.715*g+.072*b
      count++;signed+=d;absolute+=Math.abs(d);amber+=r-b
      if(d>8)bright++
      if(d< -8)dark++
      peak=Math.max(peak,Math.abs(d))
      start+=Math.abs(old[i+1]-old[i+5]);end+=Math.abs(next[i+1]-next[i+5])
    }
    const mean=x=>+(x/count).toFixed(2)
    return {label,count,luma:mean(signed),absolute:mean(absolute),redMinusBlue:mean(amber),
      brightPercent:mean(100*bright),darkPercent:mean(100*dark),peak:+peak.toFixed(1),
      acrossBefore:mean(start),acrossAfter:mean(end)}
  })
}
const options=[...stands.built,...details]
const items=(option('only')?.split(',')??common.concat(details.map(d=>d[0])))
  .map(key=>options.find(v=>v[0]===key))
assert(items.length&&items.every(Boolean))

await session(label,async(page,files)=>{
  const report=[]
  const info=await page.evaluate(async touch=>{
    const {renderer,scene}=garden
    renderer.setPixelRatio(touch?1:1.3)
    renderer.setPixelRatio=()=>{}
    const {timberAge}=await import('/src/timber-age.js')
    const controls=timberAge(scene)
    window.setTimberLevel=values=>controls.level?.value.set(...values)
    const gl=renderer.getContext()
    return {groups:controls.counts,limit:gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)}
  },touch)
  if(finish!=='none')assert(info.groups.pavilion&&info.groups.column)
  for(const [id,name,view,zoom] of items){
    const state=await page.evaluate(async({view,zoom})=>{
      const {walker,orientation,camera,sky}=garden
      if(!walker.place(...orientation(view)))return null
      walker.lens.setMagnification(zoom)
      for(let i=0;i<50;i++){
        await new Promise(requestAnimationFrame)
        if(i>=12&&Math.abs(camera.zoom-zoom)<.0001)break
      }
      return {eye:camera.position.y-walker.pos.y,zoom:camera.zoom,time:sky.uniforms.time.value,
        mode:sky.mode,yaw:walker.yaw,pitch:walker.pitch}
    },{view,zoom})
    assert(state,id+' could not be reached')
    assert(Math.abs(state.eye-1.65)<1e-6&&Math.abs(state.zoom-zoom)<.003)
    assert(Math.abs(state.time-12.468)<.0001)
    const shots=[]
    for(const off of pair?[true,false]:[false]){
      const metrics=await page.evaluate(async({off,level,seconds})=>{
        const {renderer}=garden
        const wait=()=>new Promise(requestAnimationFrame)
        window.setTimberLevel(off?[0,1,1]:level)
        for(let n=0;n<4;n++)await wait()
        const frame={...inspectGarden.sample(),tri:renderer.info.render.triangles}
        const gl=renderer.getContext()
        const types=[gl.SAMPLER_2D,gl.SAMPLER_3D,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_CUBE,gl.SAMPLER_2D_ARRAY]
        const units={}
        for(const program of renderer.info.programs){
          const key=program.cacheKey?.match(/-timber-([a-z]+)/)?.[1]
          if(!key)continue
          const raw=program.program
          const count=gl.getProgramParameter(raw,gl.ACTIVE_UNIFORMS)
          let samplers=0
          for(let i=0;i<count;i++){
            const u=gl.getActiveUniform(raw,i)
            if(types.includes(u.type))samplers+=u.size
          }
          units[key]=Math.max(units[key]||0,samplers)
        }
        let timing
        if(seconds){
          const frames=[]
          const start=await wait()
          let last=start
          do{
            const t=await wait()
            frames.push(t-last)
            last=t
          }while(last-start<seconds*1000)
          frames.sort((a,b)=>a-b)
          timing={fps:1000*frames.length/(last-start),p95:frames[Math.floor(frames.length*.95)]}
        }
        return {frame,units,timing}
      },{off,level,seconds})
      assert(Object.values(metrics.units).every(n=>n<=16&&n<=info.limit))
      if(finish!=='none')assert(Object.keys(metrics.units).length>0)
      const key=id+(off?'-off':'')
      if(!seconds){
        const image=await page.screenshot({path:files+'/'+key+'.jpg',quality:96})
        if(pair&&crops[id]&&width===1536&&!touch){
          shots.push(image.toString('base64'))
          if(!off)metrics.crops=await page.evaluate(compareCrops,{pair:shots,rectangles:crops[id]})
        }
      }
      report.push({id:key,name,view,state,...metrics})
      console.log(key,metrics.frame.draws,metrics.frame.tri,metrics.timing||'')
    }
  }
  console.log(info,report.at(-1).units)
  return {report,info,finish,level,light,versions:pinned.versions}
},{width,height,touch,plugins,configure,params:{light}})
