import {panes,layout} from '../src/window-layout.js'
// Snapshot the four local surroundings as a two-by-two equirectangular atlas.
// Capturing from the building centre with that building hidden avoids recursive
// glazing, while retaining distant roofs, water, tree silhouettes and walls.
import {chromium} from 'playwright-core'
import {existsSync,writeFileSync} from 'node:fs'
const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1152,height:720}})
  const faults=[]
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text())})
  page.on('pageerror',e=>faults.push(e.message))
  const ids=['day','dawn','dusk','night','rain','storm']
  const report={}
  const chosen=process.argv.slice(2).find(id=>!id.startsWith('--'))
  for(const profile of chosen?[chosen]:ids){
    if(!ids.includes(profile))throw Error('Unknown sky profile')
    await page.goto((process.env.URL||'http://127.0.0.1:5186')+'/?probes=1&light='+profile)
    await page.waitForSelector('body.ready',{timeout:60000})
    const {atlasBytes,statistics}=await page.evaluate(({profile,panes,layout:[cols,rows]})=>{
      const {sky}=garden
      if(sky.source!==(['night','storm'].includes(profile)?'moon':profile==='rain'?'day':profile))throw Error('Wrong capture lighting')
      const {three:T,renderer,scene,camera}=window.garden
      const atlas=document.createElement('canvas')
      const w=profile==='day'?1280:1024,h=w/2,statistics=[]
      atlas.width=w*cols
      atlas.height=h*rows
      const c=atlas.getContext('2d')
      renderer.shadowMap.needsUpdate=true
      scene.onBeforeRender(renderer,scene,camera)
      renderer.shadowMap.needsUpdate=false
      const prepare=scene.onBeforeRender.bind(scene)
      scene.onBeforeRender=()=>{}
      // The view-dependent glow is a separate batch. Do not capture it
      // after hiding the host building and its light fixtures.
      const halo=scene.getObjectByName('灯纱余晕')
      const wasVisible=halo.visible
      halo.visible=false
      const capture=new T.WebGLCubeRenderTarget(512,{type:T.HalfFloatType})
      const cube=new T.CubeCamera(.17,230,capture)
      const projection=new T.WebGLRenderTarget(w,h)
      const flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
      const pass=new T.Scene()
      const shader=new T.ShaderMaterial({
        uniforms:{circumference:{value:capture.texture}},
        vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:`
          varying vec2 st;
          uniform samplerCube circumference;
          void main(){
            float a=(st.x-.5)*6.2831853;
            float e=(.5-st.y)*3.1415926;
            vec3 dir=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e));
            vec3 captured=textureCube(circumference,dir).rgb;
            gl_FragColor=sRGBTransferOETF(vec4(max(captured,vec3(0.)),1.));
          }`
      })
      const quad=new T.Mesh(new T.PlaneGeometry(2,2),shader)
      quad.frustumCulled=false
      pass.add(quad)
      for(const [i,[name,x,z,y]] of panes.entries()){
        const house=scene.getObjectByName(name)
        if(!house||Math.hypot(house.position.x-x,house.position.z-z)>.02)throw Error('Mismatched optical centre '+name)
        camera.position.set(x,y,z)
        camera.updateMatrixWorld(true)
        renderer.shadowMap.needsUpdate=true
        prepare(renderer,scene,camera)
        renderer.shadowMap.needsUpdate=false
        const hide=[house,...scene.children.filter(o=>o.userData.furnishing)]
        hide.forEach(o=>o.visible=false)
        cube.position.copy(house.position)
        cube.position.y=y
        cube.update(renderer,scene)
        renderer.setRenderTarget(projection)
        renderer.render(pass,flat)
        const bytes=new Uint8Array(w*h*4)
        renderer.readRenderTargetPixels(projection,0,0,w,h,bytes)
        // Independent samples at each cardinal heading plus the two poles.
        // This catches a planar reflection pass accidentally writing the
        // whole cube's sky and water into one and the same render target.
        const bands=[]
        for(const [u,v] of [[.5,.5],[.75,.5],[0,.5],[.25,.5],[.5,.09],[.5,.91]]){
          let a=0,b=0,n=0
          for(let x=-86;x<=86;x+=3)for(let y=-52;y<=52;y+=3){
            const row=Math.round(v*h)+y
            if(row<0||row>=h)continue
            const off=4*(row*w+((Math.round(u*w)+w+x)%w))
            const l=.2126*bytes[off]+.7152*bytes[off+1]+.0722*bytes[off+2]
            a+=l
            b+=l*l
            n++
          }
          const mean=a/n,sigma=Math.sqrt(Math.max(0,b/n-mean*mean))
          if(!Number.isFinite(mean+sigma)||mean<3||(v===.5&&sigma<.7))throw Error(name+' blank direction '+[u,v,mean,sigma])
          bands.push([Math.round(mean),+sigma.toFixed(1)])
        }
        statistics.push([name,bands])
        const img=new ImageData(new Uint8ClampedArray(bytes.buffer),w,h)
        c.putImageData(img,(i%cols)*w,Math.floor(i/cols)*h)
        renderer.setRenderTarget(null)
        hide.forEach(o=>o.visible=true)
      }
      halo.visible=wasVisible
      return {atlasBytes:atlas.toDataURL('image/webp',.92).split(',')[1],statistics}
    },{profile,panes,layout})
    if(faults.length)throw Error(faults.join('\n'))
    report[profile]=statistics
    console.log(profile,'12 panoramas, 72 direction checks',JSON.stringify(statistics.map(([_,row])=>row.map(([mean])=>mean))))
    const file=Buffer.from(atlasBytes,'base64')
    if(file.length<25000)throw Error('Empty probe atlas')
    writeFileSync('public/light/garden'+(profile==='day'?'':'-'+profile)+'.webp',file)
    console.log('Twelve house reflections captured',file.length)
  }
  if(!chosen&&existsSync('screens'))writeFileSync('screens/window-probes.json',JSON.stringify(report,null,2))
}finally{await browser.close()}
