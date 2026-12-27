// 1440p user-view captures. No extra lights, free camera or render overrides.
// The only changes after walking to each stand are in-game lens and weather.
import assert from 'node:assert/strict'
import {session} from './stability.mjs'
import {lookout} from '../src/lookouts.js'
import {eastCourt,sites} from '../src/plan.js'
const stops=[
  ['day',[
    ['bridge',lookout('bridge'),1],
    ['lily',[-22.4,3.67,-11,-3,.035],1.46],
    ['pavilion',[-24.7,4,-10,-2.6,.034],1.42],
    ['courtyard',[32.1,11.64,eastCourt.x,eastCourt.z,.122],1.25],
    ['borrowed',eastCourt.view,1],['pagoda',eastCourt.view,4],
    ['rafter',lookout('carving'),1.22],['screen',lookout('passage'),1.35],
    ['tea',lookout('tea'),1.23],['water',lookout('lotus'),1.27]
  ]],
  ['dawn',[
    ['silk',[-24.7,4,-11,-3,.032],1.35],
    ['lotus',[-22.4,3.67,-22,1,-.256],1.34],
    ['west',lookout('borrowed-view'),1.45],
    ['temple',eastCourt.view,4]
  ]],
  ['dusk',[
    ['memorial',sites[3].view,1.03],['passage',lookout('passage'),1.1],
    ['study',lookout('hall'),1.14],['door',[32.1,11.64,eastCourt.x,eastCourt.z,.122],1.25]
  ]],
  ['rain',[
    ['mist',[-24.7,4,-11,-3,.032],1.45],['gate',lookout('passage'),1.05],
    ['mountain',lookout('tower'),1.14]
  ]],
  ['storm',[['rainbow',sites[1].view,1.06]]],
  ['night',[['lantern',lookout('bridge'),1.16],['bouquet',lookout('tea'),1.05]]]
]

await session(process.argv[2]||'vistas',async(page,files)=>{
  const frames=[]
  const middle={x:1280,y:720}
  await page.mouse.move(middle.x,middle.y)
  for(const [light,shots] of stops){
    await page.evaluate(id=>{
      Object.assign(garden.sky.mode,{night:id==='night'||id==='storm',rain:id==='storm'||id==='rain',
        sun:id==='dusk'||id==='dawn'?id:'day'})
    },light)
    await page.waitForFunction(id=>garden.glass.current===id&&garden.glass.resident===1,light,{timeout:20000})
    await page.waitForTimeout(650)
    for(const [id,view,zoom] of shots){
      const ok=await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),view)
      assert(ok,'Inaccessible view '+id)
      if(zoom===4)await page.keyboard.down('z')
      else if(zoom>1)await page.mouse.wheel(0,-Math.log(zoom)/.00204)
      await page.waitForTimeout(730)
      const data=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
        const {renderer:r,camera:c,walker:w}=garden
        resolve({zoom:c.zoom,yaw:w.yaw,pitch:w.pitch,eye:c.position.y-w.pos.y,
          buffer:[r.domElement.width,r.domElement.height],...inspectGarden.sample()})
      })))
      assert(Math.abs(data.zoom-zoom)<.008,'Unexpected zoom '+id+' '+data.zoom)
      assert(Math.abs(data.eye-1.65)<1e-6)
      frames.push({id,view,light,...data})
      await page.screenshot({path:files+'/'+id+'.jpg',quality:97})
      if(zoom===4)await page.keyboard.up('z')
    }
    console.log(light,shots.length,frames.at(-1).buffer)
  }
  return {frames}
},{width:2560,height:1440})
