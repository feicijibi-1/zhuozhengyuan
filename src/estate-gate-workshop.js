import * as T from 'three'
import { surface } from './surfaces.js'
import { rng } from './textures.js'
import { dressedBrick } from './estate-carving.js'

const pi=Math.PI, {sin,cos,abs}=Math
export const pair=[-1,1]
const up=new T.Vector3(0,1,0)
const eye=new T.Quaternion()
const xyz=(...p)=>new T.Vector3(...p)
const point=new T.Matrix4(),size=new T.Vector3(),color=new T.Color()

// Fired pan and cover courses for the inaccessible upper slopes. The actual
// eaves of each gateway have individual hollow caps and a second shadow lip.
function panTiles(){
  const n=512,r=rng(13206),data=new Uint8Array(n*n*4)
  const normal=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=i/64,y=j/64,t=x-Math.floor(x)-.5
    const phase=Math.floor(x)*1.49+Math.floor(y)*4.59
    const s=y-Math.floor(y),k=(j*n+i)*4
    const radius=.217,roll=abs(t)<radius
    const d=roll?t/radius:t>0?(.5-t)*1.8:(-.5-t)*1.8
    const h=Math.sqrt(1-d*d),edge=T.MathUtils.smoothstep(s,0,.095)
    const grime=.43*cos(phase)+.34*sin(4*x+2*y)+.23*sin(y*5-x)
    const clay=((roll?72:61)+8*grime+12*(r()-.5)+5*h)*(.65+.35*edge)
    data.set([clay*.951,clay,clay*1.019,255],k)
    normal.set([128+99*d,129+61*(1-edge),128+123*h,255],k)
  }
  function image(pixels){
    const map=new T.DataTexture(pixels,n,n)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.magFilter=T.LinearFilter
    map.minFilter=T.LinearMipmapLinearFilter
    map.generateMipmaps=map.needsUpdate=true
    map.anisotropy=4
    map.userData.stoneFinish=true
    return map
  }
  const map=image(data)
  map.colorSpace=T.SRGBColorSpace
  return new T.MeshStandardMaterial({name:'小青瓦 · 铺地瓦与筒瓦',map,normalMap:image(normal),
    normalScale:new T.Vector2(.7,.68),vertexColors:true,roughness:.85,side:T.DoubleSide})
}

// Four backing types and three perforated front lattices share the
// existing sign atlas. The air gap to the sash is modelled in metres.
function casement(c,key,bg,ink,kind){
  if(kind===10){
    c.clearRect(0,0,256,128)
    c.save()
    c.translate(128,64)
    c.scale(2,1)
    c.fillStyle=bg
    c.beginPath()
    c.rect(-63,-63,126,126)
    c.moveTo(41.6,0)
    c.arc(0,0,41.6,0,2*pi)
    c.fill('evenodd')
    c.strokeStyle=ink
    c.lineWidth=1.55
    c.strokeRect(-59,-59,118,118)
    c.beginPath()
    c.arc(0,0,43.6,0,2*pi)
    c.stroke()
    for(let i=0;i<4;i++){
      c.rotate(pi*.5)
      c.clearRect(-.6,41,1.2,22)
      for(let j=-11;j<=11;j++)if(j){
        const x=j*4.89
        const y=Math.max(Math.abs(x)+1.6,Math.sqrt(Math.max(0,45.7**2-x*x)))
        c.clearRect(x-1.21,y,2.42,57-y)
      }
    }
    c.restore()
    return
  }
  if(kind>=7){
    c.clearRect(0,0,256,128)
    const k=kind===7?8:kind===8?4:6,step=248/k
    function line(x0,y0,x1,y1){
      for(const [dz,col] of [[1.02,'#201b18'],[-.642,'#745541'],[0,ink]]){
        c.beginPath()
        c.moveTo(x0,y0+dz)
        c.lineTo(x1,y1+dz)
        c.lineWidth=1.47
        c.strokeStyle=col
        c.stroke()
      }
    }
    c.fillStyle=ink
    for(let i=0;i<=k;i++){
      const x=4+i*step
      c.fillStyle='#715446'
      c.fillRect(x-3,0,6,128)
      c.fillStyle=ink
      c.fillRect(x-2,0,5,128)
    }
    if(kind===7){
      for(const y of [19,24,98,103])line(0,y,256,y)
      for(let i=0;i<k;i++)for(const y of [4,103]){
        const x=4+i*step
        line(x,y+15,x+step,y)
      }
    }else if(kind===8){
      for(let j=0;j<=5;j++){
        const y=4+j*24
        line(0,y,256,y)
        if(j===5)continue
        for(let i=0;i<k;i++){
          const x=4+i*step
          c.fillRect(x+9,y+4,3,16)
          c.fillRect(x+step-12,y+4,3,16)
          c.fillRect(x+9,y+3.3,step-18,1.32)
          c.fillRect(x+9,y+19.3,step-18,1.32)
        }
      }
    }else{
      for(const y of [4,28,52,76,100,124])line(0,y,256,y)
    }
    return
  }
  const paper=kind===4
  const panel=c.createLinearGradient(0,0,0,128)
  for(const [p,col] of [[0,'#3e3127'],[.17,bg],[.54,paper?'#d2bf9c':'#878d83'],
                          [.76,bg],[1,ink]])panel.addColorStop(p,col)
  c.fillStyle=panel
  c.fillRect(0,0,256,128)
  if(paper){
    const r=rng(332)
    for(let j=0;j<246;j++){
      c.fillStyle=j%2?'#5f4b3421':'#f3eee125'
      c.fillRect(r()*256,0,r()+.17,128)
    }
    c.fillStyle='#38221841'
    for(let y=9;y<=128;y+=4)c.fillRect(0,y,256,.93)
    return
  }
  // A dark recess under the upper rail, with a sliver of light caught
  // on the cloth blind and a thin, uneven shadow at each fold.
  const r=rng(key==='前窗'?2093:556)
  for(let j=0;j<14;j++){
    const x=j*20-9
    const fold=c.createLinearGradient(x,0,x+20,0)
    fold.addColorStop(0,'#120d072b')
    fold.addColorStop(.48,'#2721170c')
    fold.addColorStop(.63,'#f3e9cd0b')
    fold.addColorStop(1,'#251e1933')
    c.fillStyle=fold
    c.fillRect(x,0,20,128)
  }
  if(key==='格架'){
    for(const y of [44,93]){
      for(let j=0;j<9;j++){
        const x=5+j*29+r()*5,k=11+r()*14
        c.fillStyle=['#876348','#432d1d','#607576','#968863','#6b4438'][Math.floor(5*r())]
        c.fillRect(x,y-k,17,k)
        c.fillRect(x+1,y-k-2,15,2)
        c.fillStyle='#dcc59a9b'
        c.fillRect(x+5,y-k+3,7,4.5)
      }
      c.fillStyle='#34241c'
      c.fillRect(0,y,256,6)
      c.fillStyle='#654839'
      c.fillRect(0,y+1,256,1)
    }
  }
  const side=c.createLinearGradient(0,0,256,0)
  for(const [p,col] of [[0,'#1a171587'],[.21,'#34241800'],[.79,'#33281900'],[1,'#201a1371']])side.addColorStop(p,col)
  c.fillStyle=side
  c.fillRect(0,0,256,128)
}

// A single mipmapped sheet for repeated enamel signs, merchants' boards,
// brick-cut round-door names and the paper or smoked-glass lattice panels.
function signShop(){
  const layout=new Map()
  const canvas=typeof document!=='undefined'&&document.createElement('canvas')
  if(canvas)canvas.width=canvas.height=1024
  const c=canvas&&canvas.getContext('2d')
  const columns=4,w=256,h=128
  function print(key,bg,ink,label=key,kind=0){
    const row=Math.floor(layout.size/columns),x=layout.size%columns*w,y=row*h
    const a=(x+4)/1024,b=1-(y+h-4)/1024,u=(x+w-4)/1024,v=1-(y+4)/1024
    layout.set(key,[a,b,u,b,u,v,a,v])
    if(!c)return
    c.save()
    c.translate(x,y)
    c.beginPath()
    c.rect(0,0,w,h)
    c.clip()
    c.fillStyle=bg
    c.fillRect(0,0,w,h)
    c.strokeStyle=ink
    if(kind===5){
      // The display reads as matte glass even at the closest legal stop.
      const glass=c.createLinearGradient(0,0,110,h)
      for(const [p,colour] of [[0,'#657d76'],[.37,'#395351'],[.41,'#2a403e'],[1,'#132b29']])
        glass.addColorStop(p,colour)
      c.fillStyle=glass
      c.fillRect(6,5,w-12,h-10)
      c.lineWidth=3
      c.globalAlpha=.85
      for(const sx of pair)for(const sy of pair){
        const a=128+sx*40,b=64+sy*36
        c.beginPath()
        c.moveTo(a-sx*18,b)
        c.lineTo(a,b)
        c.lineTo(a,b-sy*18)
        c.stroke()
      }
      c.fillStyle=ink
      c.fillRect(87,63,82,2)
      c.restore()
      return
    }
    if(kind===6){
      c.beginPath()
      c.rect(4,4,248,120)
      c.clip()
      c.textBaseline='middle'
      c.textAlign='center'
      c.fillStyle=ink
      c.font='bold 27px KaiTi, STKaiti, FangSong, serif'
      c.fillText('拙政园',72,41)
      c.fillStyle='#a84931'
      c.fillRect(107,56,9,10)
      for(const [a,b,w,h,r,t] of [
        [161,88,39,21,-.19,'#7c9a88'],[202,106,52,31,.22,'#375749'],
        [121,118,53,26,-.31,'#496757'],[253,73,32,25,.58,'#738973']
      ]){
        c.fillStyle=t
        c.beginPath()
        c.ellipse(a,b,w,h,r,.27,6)
        c.lineTo(a,b)
        c.fill()
      }
      c.beginPath()
      c.moveTo(192,130)
      c.quadraticCurveTo(193,84,204,60)
      c.stroke()
      for(let j=-3;j<=3;j++){
        c.fillStyle=j%2?'#bd776f':'#e6b59e'
        c.beginPath()
        c.ellipse(204+j*4,54,5,13,-j*.36,0,pi*2)
        c.fill()
      }
      c.restore()
      return
    }
    if(kind>=3){
      casement(c,key,bg,ink,kind)
      c.restore()
      return
    }
    c.lineWidth=2
    c.strokeRect(10,11,236,106)
    if(!kind)c.strokeRect(14,15,228,98)
    c.textBaseline='middle'
    c.textAlign='center'
    c.font=kind===1?'bold 56px "Microsoft Yahei", sans-serif':'bold 72px KaiTi, STKaiti, FangSong, serif'
    c.fillStyle=ink
    c.shadowBlur=1.6
    c.shadowColor=kind===2?'#e0d9c8':'#160f0b'
    c.shadowOffsetY=2.6
    c.fillText(label,128,67,205)
    c.restore()
  }
  for(const text of ['茶坊','蘇繡','書畫','香鋪','糕團','扇莊'])print(text,'#362922','#deb97b',[...text].reverse().join(''))
  print('入胜','#9b9a90','#363634','勝入',2)
  print('检票面','#121a1b','#93cfb4','',5)
  print('导览折页','#e3dbc5','#2a443b','',6)
  print('通幽','#9b9a90','#363634','幽通',2)
  for(const text of ['东北街','178号'])print(text,'#214452','#ebeee6',text,1)
  for(const text of ['南出口','东出口','入口','检票','↑ 兰雪堂','← 南出口','正门 →','东出口 →','← 正门','↓ 东北街'])
    print(text,'#243f39','#eee9cd',text,1)
  print('前窗','#65716e','#3a3229','',3)
  print('纱窗','#b1a38b','#49382d','',4)
  print('楼窗','#aaa083','#342922','',4)
  print('格架','#473e35','#322c22','',3)
  print('直棂','#423027','#39251c','',7)
  print('回纹','#432d1e','#442a20','',8)
  print('方格','#422c25','#372720','',9)
  print('树篦','#454842','#717263','',10)
  const map=canvas?new T.CanvasTexture(canvas):null
  if(map){
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=6
    map.name='东北街 · 牌额与格扇'
  }
  const material=new T.MeshStandardMaterial({name:'门庭 · 指引与商号',map,vertexColors:true,side:T.DoubleSide,roughness:.76})
  const openings=new Set(['直棂','回纹','方格','树篦'])
  const slats=new T.MeshStandardMaterial({name:'街坊 · 透雕格扇',map,vertexColors:true,side:T.DoubleSide,
      alphaTest:.341,roughness:.823})
  return {material,layout,openings,slats}
}

export function workshop(scene,world,lamps){
  const plaster=surface('lime',0xffffff,T.DoubleSide)
  const stone=surface('granite',0xffffff,T.DoubleSide)
  stone.name='门庭石作'
  const tiles=panTiles()
  const bricks=dressedBrick(surface('granite'))
  const signs=signShop()
  const board=new T.BoxGeometry()
  const timber=new T.MeshStandardMaterial({name:'朱漆与栗木',roughness:.78})
  const antiqueBrass=new T.MeshStandardMaterial({name:'仿古黄铜五金',metalness:.82,roughness:.33})
  const brassTints=new Set([0xaa783d,0xa38654,0x836334,0x927549,0xaa8247,0x9d773a,0xbe8b42,0xc18c3b])
  const sheet=new T.MeshStandardMaterial({name:'案面与五金',vertexColors:true,roughness:.576,side:T.DoubleSide})
  const herb=new T.MeshLambertMaterial({name:'门庭草木',vertexColors:true,side:T.DoubleSide})
  const bead=new T.IcosahedronGeometry(1,0)
  const disk=new T.CylinderGeometry(1,1,1,12)
  const hex=new T.CylinderGeometry(1,1,2,8)
  const shell=new T.SphereGeometry(1,20,12)
  const dragon=new T.TorusGeometry(1,.119,6,22)
  const fallback=new T.MeshStandardMaterial({color:0xd25632,roughness:.79,emissive:0x802000})
  function batch(name,x,z,yaw=0){
    const g=new T.Group(),joinery=new T.Group()
    g.name=name
    g.userData.rainShelter=true
    joinery.userData.historicBuilding=joinery.userData.rainShelter=true
    joinery.name=name+' · 木作'
    for(const group of [g,joinery]){
      group.position.set(x,0,z)
      group.rotation.y=yaw
      scene.add(group)
    }
    const faces=new Map(),parts=new Map()
    const s=sin(yaw),c=cos(yaw)
    function stop(u,v,w,d){world.box(x+u*c+v*s,z-u*s+v*c,w,d,yaw)}
    function item(geo,tint,u,y,v,w,h,d,q=eye,mat=timber){
      const key=mat.uuid+'|'+geo.uuid
      if(!parts.has(key))parts.set(key,{geo,list:[],mat})
      point.compose(size.set(u,y,v),q,new T.Vector3(w,h,d))
      parts.get(key).list.push([point.clone(),tint])
    }
    function wood(u,y,v,w,h,d,tint,turn=0){
      item(board,tint,u,y,v,w,h,d,turn?new T.Quaternion().setFromAxisAngle(up,turn):eye)
    }
    function bar(a,b,w,d,tint){
      const base=xyz(...a),tip=xyz(...b),line=tip.clone().sub(base)
      const p=base.lerp(tip,.5)
      item(board,tint,p.x,p.y,p.z,w,line.length()+.004,d,new T.Quaternion().setFromUnitVectors(up,line.normalize()))
    }
    function round(u,y,v,r,h,tint,axis=0){
      const q=axis===0?eye:new T.Quaternion().setFromAxisAngle(xyz(1,0,0),axis)
      item(disk,tint,u,y,v,r,h,r,q,brassTints.has(tint)?antiqueBrass:timber)
    }
    function ring(u,y,v,r,tint,yaw=0){
      item(dragon,tint,u,y,v,r,r,r,yaw?new T.Quaternion().setFromAxisAngle(up,yaw):eye,antiqueBrass)
    }
    function sphere(u,y,v,w,h,d,tint){item(bead,tint,u,y,v,w,h,d,eye,brassTints.has(tint)?antiqueBrass:timber)}
    function lamp(u,y,v,k=1,red=true){
      const r=k*(red?.254:.158),h=k*(red?.22:.264)
      round(u,y-.152*k,v,.012*k,.334*k,0x433028)
      const mid=y-.311*k-h
      item(red?shell:hex,0xffffff,u,mid,v,r,h,r,eye,lamps?.[red?0:2]??fallback)
      for(const a of pair){
        round(u,mid+a*h*.965,v,r*.594,.07*k,0x482f22)
        round(u,mid+a*h*.914,v,r*.603,.014*k,0xbe8b42)
      }
      const low=mid-h-.02*k
      round(u,low-.148*k,v,.032*k,.281*k,0x9b321d)
      round(u,low-.108*k,v,.034*k,.046*k,0xc18c3b)
      if(red){
        for(let i=0;i<10;i++){
          const t=i*pi/5
          const rib=a=>[u+cos(a)*r*1.002*cos(t),mid+h*sin(a),v+cos(a)*r*1.002*sin(t)]
          for(let j=-3;j<3;j++)bar(rib(j*.372),rib((j+1)*.372),.009*k,.009*k,0x9b3a22)
        }
      }
    }
    // Vertices use local metre coordinates, so neighbouring quads share a
    // stable projected material even at a jamb, mitre or sloped surface.
    function face(mat,p,tint,uv,shade=1){
      if(!faces.has(mat))faces.set(mat,{pos:[],rgb:[],uv:[],index:[]})
      const out=faces.get(mat),n=out.pos.length/3
      color.set(tint).multiplyScalar(shade)
      const a=p[0],b=p[1],d=p[2]
      const det=(i,j)=>(b[i]-a[i])*(d[j]-a[j])-(b[j]-a[j])*(d[i]-a[i])
      const nx=abs(det(1,2)),ny=abs(det(2,0)),nz=abs(det(0,1))
      const a0=nx>nz&&nx>ny?2:0,a1=ny>nx&&ny>nz?2:1
      for(let j=0;j<p.length;j++){
        const v=p[j]
        const rate=mat===plaster?.25:1
        out.pos.push(...v)
        out.uv.push(uv?uv[2*j]:v[a0]*rate,uv?uv[2*j+1]:v[a1]*rate)
        const k=mat===plaster?.76+.235*T.MathUtils.smoothstep(v[1],.08,1.34):1
        out.rgb.push(color.r*k,color.g*k,color.b*k)
      }
      out.index.push(n,n+1,n+2)
      if(p.length===4)out.index.push(n,n+2,n+3)
    }
    // Eroded limestone keeps the normals shared across each continuous
    // outcrop while living in the same draw as the dressed planter stones.
    function outcrop(vertices,indices){
      if(!faces.has(stone))faces.set(stone,{pos:[],rgb:[],uv:[],index:[]})
      const out=faces.get(stone),n=out.pos.length/3
      for(const [x,y,z,tint,shade] of vertices){
        const t=color.set(tint).multiplyScalar(shade)
        out.pos.push(x,y,z)
        out.uv.push(x*1.719+z*.92,y*1.899-z*.518)
        out.rgb.push(t.r,t.g,t.b)
      }
      for(const k of indices)out.index.push(n+k)
    }
    function box(u,y,v,w,h,d,tint,mat=stone){
      const a=u-w/2,b=u+w/2,l=y-h/2,t=y+h/2,m=v-d/2,n=v+d/2
      const A=[a,l,m],B=[b,l,m],C=[b,l,n],D=[a,l,n]
      const E=[a,t,m],F=[b,t,m],G=[b,t,n],H=[a,t,n]
      face(mat,[D,C,G,H],tint)
      face(mat,[B,A,E,F],tint)
      face(mat,[A,D,H,E],tint)
      face(mat,[C,B,F,G],tint)
      face(mat,[H,G,F,E],tint)
      face(mat,[A,B,C,D],tint,null,.79)
    }
    function paint(word,points,shade=1){
      if(!signs.layout.has(word))throw Error('缺少街牌 '+word)
      face(signs.openings.has(word)?signs.slats:signs.material,points,0xffffff,signs.layout.get(word),shade)
    }
    function print(u,y,v,w,h,word,back=false,shade=1){
      const a=back?u+w/2:u-w/2,b=2*u-a,k=y-h/2,l=y+h/2
      paint(word,[[a,k,v],[b,k,v],[b,l,v],[a,l,v]],shade)
    }
    function flush(){
      function mount(owner,o,label){
        o.name=name+' · '+label
        o.castShadow=o.receiveShadow=true
        owner.add(o)
      }
      for(const [m,data] of faces){
        const geo=new T.BufferGeometry()
        geo.setAttribute('position',new T.Float32BufferAttribute(data.pos,3))
        geo.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2))
        geo.setAttribute('color',new T.Float32BufferAttribute(data.rgb,3))
        geo.setIndex(data.index)
        geo.computeVertexNormals()
        mount(g,new T.Mesh(geo,m),m.name)
      }
      for(const {geo,list,mat} of parts.values()){
        const mesh=new T.InstancedMesh(geo,mat,list.length)
        for(const [i,[matrix,tint]] of list.entries()){
          mesh.setMatrixAt(i,matrix)
          mesh.setColorAt(i,color.set(tint))
        }
        mount(joinery,mesh,mat===timber?'榫接与线脚':mat===antiqueBrass?'黄铜五金':'灯纱')
      }
    }
    return {joinery,bricks,stop,wood,bar,round,ring,sphere,lamp,face,outcrop,box,paint,print,flush,plaster,stone,tiles,sheet,herb}
  }
  return batch
}
