// Equal-solid-angle views of the actual buildings and plants. Each MRT
// surface holds four heights, and three surfaces store the X,Z,Y integral.
import {chromium} from 'playwright-core'
import {existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {createServer} from 'vite'
const label=process.argv[2]
if(label&&!/^[a-z0-9_-]+$/i.test(label))throw Error('Invalid label')
const folder=label?'screens/'+label:'public/light'
const samples=Number(process.argv[3]||256)
if(!Number.isInteger(samples)||samples<64||samples>1024)throw Error('Invalid ray count')
mkdirSync(folder,{recursive:true})
const server=label?await createServer({logLevel:'error',server:{host:'127.0.0.1',port:5302,watch:null,hmr:false,open:false}}):null
const started=performance.now()
const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:900,height:640}})
const faults=[]
page.on('pageerror',e=>faults.push(e.message))
page.on('console',m=>{
  if(m.type()==='error')faults.push(m.text())
  if(m.type()!=='debug')console.log(m.text().slice(0,500))
})
try{
  await server?.listen()
  const url=new URL(server?.resolvedUrls.local[0]||process.env.URL||'http://127.0.0.1:5186')
  url.search='bake=1'
  await page.goto(url.href)
  await page.waitForFunction(()=>window.garden?.scene!=null,null,{timeout:60000})
  const out=await page.evaluate(async samples=>{
    const T=window.garden.three
    const {scene,renderer,camera}=window.garden
    renderer.shadowMap.needsUpdate=true
    scene.onBeforeRender(renderer,scene,camera)
    scene.onBeforeRender=()=>{}
    renderer.shadowMap.enabled=false
    renderer.shadowMap.needsUpdate=false
    scene.background=null
    const depth=new T.WebGLRenderTarget(2048,2048,{depthTexture:new T.DepthTexture(2048,2048)})
    const w=512,h=360
    if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('Sky bake requires floating point render targets')
    const target=new T.WebGLRenderTarget(4*w,3*h,{depthBuffer:false,type:T.HalfFloatType,count:3})
    const shaders=new Map()
    scene.traverse(o=>{
      if(!o.isMesh && !o.isLine)return
      if(!o.castShadow || !o.isMesh || o.material.transparent){
        o.visible=false
        return
      }
      const key=o.material.alphaTest>0?o.material:null
      if(!shaders.has(key)){
        const m=new T.MeshDepthMaterial({side:T.DoubleSide})
        m.colorWrite=false
        if(key){m.map=key.map;m.alphaTest=key.alphaTest}
        shaders.set(key,m)
      }
      o.material=shaders.get(key)
    })
    const light=new T.OrthographicCamera(-82,82,82,-82,1,224)
    const plane=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,2)
    const matrix=new T.Matrix4()
    const bake=new T.ShaderMaterial({
      transparent:true,depthTest:false,depthWrite:false,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
      uniforms:{z:{value:depth.depthTexture},lightClip:{value:matrix},omega:{value:new T.Vector3()}},
      glslVersion:T.GLSL3,
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`
        uniform sampler2D z;
        uniform mat4 lightClip;
        uniform vec3 omega;
        layout(location=0) out vec4 overhead;
        layout(location=1) out vec4 across;
        layout(location=2) out vec4 along;
        float visible(vec3 uv){
          float first=textureLod(z,uv.xy,0.).r;
          return (uv.z<first+.00023)?1.:0.;
        }
        void main(){
          vec2 cell=vec2(512.,360.);
          vec2 tile=floor(gl_FragCoord.xy/cell);
          vec2 xz=mod(gl_FragCoord.xy,cell)*.25-vec2(77.,45.);
          vec3 p=vec3(xz.x,tile.x+tile.y*4.-.625,xz.y);
          vec3 uv=(lightClip*vec4(p,1.)).xyz*.5+.5;
          vec3 dh=lightClip[1].xyz*.125;
          vec4 sky=vec4(visible(uv),visible(uv+dh),visible(uv+2.*dh),visible(uv+3.*dh));
          overhead=sky*omega.y;
          across=sky*omega.x;
          along=sky*omega.z;
        }`
    })
    const quad=new T.Mesh(new T.PlaneGeometry(2,2),bake)
    quad.frustumCulled=false
    plane.add(quad)
    renderer.autoClear=false
    renderer.setRenderTarget(target)
    renderer.setClearColor(0,0)
    renderer.clear(true,false,false)
    const size=w*h*48
    const data=new Uint16Array(size)
    const half=size/8
    const volume=new Uint8Array(size+2*half)
    for(let i=0;i<samples;i++){
      const theta=i*2.39996323
      const y=(i+.5)/samples,r=Math.sqrt(1-y*y)
      bake.uniforms.omega.value.set(r*Math.cos(theta),y,r*Math.sin(theta)).multiplyScalar(2/samples)
      light.position.set(-13+106*r*Math.cos(theta),3+106*y,106*r*Math.sin(theta))
      light.lookAt(-13,3,0)
      light.updateMatrixWorld()
      matrix.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
      renderer.setRenderTarget(depth)
      renderer.clear(false,true,false)
      renderer.render(scene,light)
      renderer.setRenderTarget(target)
      renderer.render(plane,flat)
      if((i+1)%32===0)console.log('Sky samples',i+1)
    }
    const decode=Float32Array.from({length:65536},(_,i)=>T.DataUtils.fromHalfFloat(i))
    const quantise=value=>Math.max(0,Math.min(255,Math.round(value*255)))
    const bent=new Float32Array(half)
    for(let part=0;part<3;part++){
      renderer.readRenderTargetPixels(target,0,0,4*w,3*h,data,undefined,part)
      bent.fill(0)
      for(let s=0;s<48;s++){
        const y0=Math.floor(s/16)*h,x0=(Math.floor(s/4)%4)*w,c=s%4
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const value=decode[data[4*((y+y0)*4*w+x0+x)+c]]
          if(part===0)volume[(s*h+y)*w+x]=quantise(value)
          else bent[(((s>>1)*h/2+(y>>1))*w/2+(x>>1))]+=value/8
        }
      }
      // The projected solid angle in one horizontal direction is in
      // [-0.5,+0.5]. Both channels fit the spare alpha bytes of the probes.
      if(part!==0)for(let i=0;i<half;i++)volume[size+(part-1)*half+i]=quantise(.5+bent[i])
    }
    function sample(x,y,z){
      return volume[(Math.floor((y+.75)*4)*h+Math.floor((z+45)*4))*w+Math.floor((x+77)*4)]
    }
    const probes=[[5,1.6,22],[-10,1.6,-2],[5,1.6,9],[-54,1.6,17],[-20,1.6,4]]
    const readings=probes.map(p=>sample(...p))
    console.log('Hall / pavilion / open water / paired hall / bridge',JSON.stringify(readings))
    const oriented=probes.map(([x,y,z])=>{
      const index=(Math.floor((y+.75)*2)*h/2+Math.floor((z+45)*2))*w/2+Math.floor((x+77)*2)
      return [volume[size+index],volume[size+half+index]]
    })
    console.log('Horizontal sky moments',JSON.stringify(oriented))
    if(oriented.every(v=>v.every(n=>Math.abs(n-127.5)<2)))throw Error('Empty directional sky grid')
    if(readings[2]<140||readings[0]>=readings[2]||readings[1]>=readings[2])throw Error('Unexpected skylight range')
    const encoded=[]
    for(let i=0;i<volume.length;i+=24576)encoded.push(btoa(String.fromCharCode(...volume.subarray(i,i+24576))))
    return encoded.join('')
  },samples)
  if(faults.length)throw Error(faults.join('\n'))
  const raw=Buffer.from(out,'base64')
  if(raw.length!==512*360*48+2*256*180*24)throw Error('Unexpected byte count')
  const bytes=gzipSync(raw,{level:8})
  writeFileSync(folder+'/sky.volume',bytes)
  console.log('Sky visibility',raw.length,'bytes, gzipped',bytes.length)
  console.log('Bake seconds',((performance.now()-started)/1000).toFixed(1))
}finally{
  await browser.close()
  await server?.close()
}
