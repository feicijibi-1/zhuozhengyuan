import {chromium} from 'playwright-core'
import {existsSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {width,height,resolution,westEdge,northEdge} from '../src/shelter.js'

const executablePath=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,480))})
  await page.goto((process.env.URL||'http://127.0.0.1:5186')+'/?bake=1')
  await page.waitForFunction(()=>window.garden?.scene,null,{timeout:75000}).catch(error=>{console.error(errors);throw error})
  const packed=await page.evaluate(({width,height})=>{
    const {three:T,scene,renderer}=garden
    const top=new T.OrthographicCamera(-162,162,94,-94,.01,40)
    top.position.set(35,21,32)
    top.up.set(0,0,-1)
    top.lookAt(35,0,32)
    const out=new T.WebGLRenderTarget(width,height,{depthBuffer:true})
    const material=new T.ShaderMaterial({
      side:T.DoubleSide,
      vertexShader:`
        varying float above;
        void main(){
          vec4 p=vec4(position,1.);
          #ifdef USE_INSTANCING
            p=instanceMatrix*p;
          #endif
          vec4 w=modelMatrix*p;
          above=w.y;
          gl_Position=projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader:`
        varying float above;
        void main(){
          if(above<2.4)discard;
          gl_FragColor=vec4(above*16./255.,0.,0.,1.);
        }`
    })
    for(const o of scene.children)o.visible=!!(o.userData.historicBuilding||o.userData.rainShelter||
      o.name==='xuexiang'||o.name==='daishuang')
    renderer.shadowMap.enabled=false
    scene.onBeforeRender=()=>{}
    renderer.setClearColor(0)
    renderer.setRenderTarget(out)
    scene.overrideMaterial=material
    renderer.clear()
    renderer.render(scene,top)
    const bytes=new Uint8Array(width*height*4)
    renderer.readRenderTargetPixels(out,0,0,width,height,bytes)
    const raw=new Uint8Array(width*height)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)raw[y*width+x]=bytes[((height-1-y)*width+x)*4]
    const parts=[]
    for(let i=0;i<raw.length;i+=24576)parts.push(btoa(String.fromCharCode(...raw.subarray(i,i+24576))))
    return parts.join('')
  },{width,height})
  assert.deepEqual(errors,[])
  const data=Buffer.from(packed,'base64')
  assert.equal(data.length,width*height)
  const get=(x,z)=>data[Math.floor((z-northEdge)*resolution)*width+Math.floor((x-westEdge)*resolution)]/16
  const cover=[[5,22],[-10,-2],[-21,-25],[-25,13],[-54,17],[-16,23],[2.32,-9.4],[13.85,-9.4],[-34,-5]]
  cover.push([86,108],[20,108],[184,43],[86,79],[17,75],[77,-22],[-77,-32],[148,-9],[-84,23])
  const values=cover.map(([x,z])=>get(x,z))
  console.log('Roof height samples',values)
  assert(values.every(v=>v>2.8))
  for(const [x,z] of [[5,14],[-20,4],[-43.84,-6],[-17,-2],[9,-9.4]])assert.equal(get(x,z),0,x+','+z)
  const zipped=gzipSync(data,{level:9})
  writeFileSync('public/light/shelter.volume',zipped)
  console.log('Covered area',data.filter(v=>v>0).length/resolution**2,'m², compressed bytes',zipped.length)
}finally{await browser.close()}
