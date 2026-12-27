// Contact shadows on the walkable platforms. Project the existing meshes
// towards the 12 cm walking plane, uniformly sampling a cosine hemisphere.
import {contactAtlas} from '../src/contact-atlas.js'
import {gunzipSync,gzipSync} from 'node:zlib'
import {chromium} from 'playwright-core'
import {existsSync,writeFileSync} from 'node:fs'
const executablePath=process.env.CHROME_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome'
].find(existsSync)
const browser=await chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:970,height:700}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.type()!=='debug')console.log(m.text().slice(0,430))
  })
  await page.goto((process.env.URL||'http://127.0.0.1:5186')+'/?bake=1')
  await page.waitForFunction(()=>window.garden?.scene,null,{timeout:60000})
  const image=await page.evaluate(async atlas=>{
    const {three:T,scene,renderer}=window.garden
    scene.onBeforeRender=()=>{}
    scene.updateMatrixWorld(true)
    renderer.shadowMap.enabled=false
    renderer.autoClear=false
    const {width,height,scale,tiles}=atlas
    const W=width*scale,H=height*scale,samples=640
    if(Math.max(W,H)>renderer.capabilities.maxTextureSize)throw Error('Insufficient baking resolution')
    const options={depthBuffer:false,format:T.RedFormat,minFilter:T.NearestFilter,magFilter:T.NearestFilter}
    const shadow=new T.WebGLRenderTarget(W,H,options)
    // Eight-bit addition per direction would round a large share of faint
    // contact to zero. Quantise only once after integrating the hemisphere.
    const total=new T.WebGLRenderTarget(W,H,{...options,type:renderer.extensions.has("EXT_float_blend")?T.FloatType:T.HalfFloatType})
    const direction={value:new T.Vector3()}
    const project=new T.ShaderMaterial({
      uniforms:{direction},side:T.DoubleSide,forceSinglePass:true,
      blending:T.CustomBlending,blendEquation:T.MaxEquation,
      blendSrc:T.OneFactor,blendDst:T.OneFactor,depthTest:false,depthWrite:false,transparent:true,
      vertexShader:`
        attribute vec4 boundary;
        varying vec4 viewLimits;
        varying float height;
        uniform vec3 direction;
        void main(){
          viewLimits=boundary;
          height=(position.y-.12)/direction.y;
          vec2 p=position.xz-height*direction.xz;
          gl_Position=vec4(p/vec2(${width/2}.,${height/2}.)-1.,height-1.,1.);
        }`,
      fragmentShader:`
        varying vec4 viewLimits;
        varying float height;
        void main(){
          if(height<.003||any(lessThan(gl_FragCoord.xy,viewLimits.xy))||
             any(greaterThan(gl_FragCoord.xy,viewLimits.zw)))discard;
          float shade=exp(-.88*height)*(1.-smoothstep(1.19,2.,height));
          gl_FragColor=vec4(shade);
        }`
    })
    // Reduce the scene once, before sampling. A triangle near more than one
    // tile is copied to each with its own pixel clip. Even a grazing beam
    // crossing the patch boundary can never colour a neighbouring building.
    const casters=new T.Scene(),pos=[],limits=[]
    const p=[0,1,2].map(()=>new T.Vector3()),local=new T.Matrix4()
    let count=0
    scene.traverse(o=>{
      if(!o.isMesh||o.material.transparent)return
      const house=o.parent.userData.historicBuilding
      const furniture=/翘头案|茶具|瓶供/.test(o.name)
      const terrace=o.material.name==='granite'&&!o.isInstancedMesh
      if(!house&&!furniture&&!terrace)return
      count++
      const vertices=o.geometry.attributes.position,idx=o.geometry.index
      const n=idx?.count??vertices.count
      for(let j=0;j<(o.isInstancedMesh?o.count:1);j++){
        if(o.isInstancedMesh){
          o.getMatrixAt(j,local)
          local.premultiply(o.matrixWorld)
        }else local.copy(o.matrixWorld)
        for(let i=0;i<n;i+=3){
          for(let q=0;q<3;q++)p[q].fromBufferAttribute(vertices,idx?idx.getX(i+q):i+q).applyMatrix4(local)
          const [a,b,c]=p
          if(Math.min(a.y,b.y,c.y)>2.12||Math.max(a.y,b.y,c.y)<.12001)continue
          const x0=Math.min(a.x,b.x,c.x)-2,x1=Math.max(a.x,b.x,c.x)+2
          const z0=Math.min(a.z,b.z,c.z)-2,z1=Math.max(a.z,b.z,c.z)+2
          for(const [x,z,w,d,u,v] of tiles){
            if(x0>=x+w||z0>=z+d||x1<=x||z1<=z)continue
            for(const q of p){
              pos.push(q.x-x+u,q.y,q.z-z+v)
              limits.push(u*scale,v*scale,(u+w)*scale,(v+d)*scale)
            }
          }
        }
      }
    })
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geometry.setAttribute('boundary',new T.Float32BufferAttribute(limits,4))
    const collection=new T.Mesh(geometry,project)
    collection.frustumCulled=false
    casters.add(collection)
    console.log('Baking floor contact from',count,'batches',pos.length/9,'triangles')
    if(count<12)throw Error('No furniture or hall geometry')
    const sum=new T.ShaderMaterial({
      uniforms:{occluder:{value:shadow.texture},weight:{value:1/samples}},
      transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
      depthTest:false,depthWrite:false,
      vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'varying vec2 st; uniform sampler2D occluder; uniform float weight; void main(){gl_FragColor=vec4(texture2D(occluder,st).r*weight);}'
    })
    const pass=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,3)
    const quad=new T.Mesh(new T.PlaneGeometry(2,2),sum)
    quad.frustumCulled=false
    pass.add(quad)
    renderer.setClearColor(0,0)
    renderer.setRenderTarget(total)
    renderer.clear()
    for(let k=0;k<samples;k++){
      const a=2.399963*k,h=Math.sqrt((k+.5)/samples),r=Math.sqrt(1-h*h)
      direction.value.set(r*Math.cos(a),h,r*Math.sin(a))
      renderer.setRenderTarget(shadow)
      renderer.clear()
      renderer.render(casters,cam)
      renderer.setRenderTarget(total)
      renderer.render(pass,cam)
      if((k+1)%64===0)console.log('Platform visibility',k+1)
    }
    sum.uniforms.occluder.value=total.texture
    sum.uniforms.weight.value=1
    renderer.setRenderTarget(shadow)
    renderer.clear()
    renderer.render(pass,cam)
    const data=new Uint8Array(W*H)
    renderer.readRenderTargetPixels(shadow,0,0,W,H,data)
    const packed=data
    const stored=tiles.reduce((sum,t)=>sum+t[2]*t[3]*scale*scale,0)
    const sample=(x,z)=>{
      const [a,b,,,u,v]=tiles.find(([a,b,w,d])=>a<=x&&a+w>x&&b<=z&&b+d>z)
      return data[Math.floor((x-a+u)*scale)+W*Math.floor((z-b+v)*scale)]
    }
    const {eastCourt}=await import('/src/plan.js')
    const {x,z}=eastCourt
    const post=sample(x+1.93,z+1.93),centre=sample(x,z)
    console.log('Floor texels stored',stored,'east post',post,'east centre',centre)
    if(!(post>centre+32))throw Error('Wuzhu contact shadow missing')
    let mx=0,lit=0
    for(let i=0;i<W*H;i++){
      if(data[i]>mx)mx=data[i]
      if(data[i]>8)lit++
    }
    console.log('Strongest shadow',mx,'shaded pixels',lit,'under table',sample(1.55,19.21),'aisle',sample(5,22))
    if(mx<110||lit<40000||sample(1.55,19.21)<3)throw Error('Invalid contact field')
    const stream=new Blob([packed]).stream().pipeThrough(new CompressionStream('gzip'))
    return Array.from(new Uint8Array(await new Response(stream).arrayBuffer()))
  },contactAtlas)
  if(errors.length)throw Error(errors.join('\n'))
  const raw=gunzipSync(Buffer.from(image))
  if(raw.length!==contactAtlas.width*contactAtlas.height*contactAtlas.scale**2)throw Error('Short contact map')
  const bytes=gzipSync(raw,{level:9})
  writeFileSync('public/light/floor.volume',bytes)
  console.log('Baked contact map',bytes.length,'bytes')
}finally{await browser.close()}
