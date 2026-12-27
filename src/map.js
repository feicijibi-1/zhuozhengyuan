import {bridges,paths,central,west,islets,sites,onDeck,inPond,pathDistance,
  worldBounds,gardenBounds,extraPonds,extraPaths,extraBridges,partitions} from './plan.js'
import {routeDistance,waveWay} from './estate.js'
import {rng} from './textures.js'

const TAU=Math.PI*2
const [left,top,right,bottom]=worldBounds
const [,,east,south]=gardenBounds
const width=right-left,depth=bottom-top,ink=7
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const portal=s=>s.kind==='gate'
export const gardenZone=(x,z)=>x>east||z>south?'东北街':x< -39?'西园':x>46?'东园':'中园'
const zone=s=>s.zone||gardenZone(s.x,s.z)
// Cache a high-resolution ink and mineral-pigment plan. Only the pointer moves.
function drawPlan(){
  const img=document.createElement('canvas'),c=img.getContext('2d')
  img.width=width*ink
  img.height=depth*ink
  c.scale(ink,ink)
  c.translate(-left,-top)
  const r=rng(203)
  function dot(x,z,radius,color){
    c.fillStyle=color
    c.beginPath()
    c.arc(x,z,radius,0,TAU)
    c.fill()
  }
  function line(points,color,w,fill){
    c.beginPath()
    for(const p of points)c.lineTo(...p)
    if(fill){
      c.closePath()
      c.fillStyle=fill
      c.fill()
    }
    c.lineWidth=w
    c.strokeStyle=color
    c.stroke()
  }
  c.fillStyle='#e5dfc3'
  c.fillRect(left,top,width,depth)
  c.fillStyle='#d7c9a6'
  c.fillRect(left,south,width,bottom-south)
  c.fillRect(east,top,right-east,south-top)
  c.lineJoin=c.lineCap='round'
  for(const p of [central,west,...extraPonds,...islets]){
    const land=islets.includes(p)
    line(p,'#a29b74',2,land?'#e0d7ad':'#8cb6ae')
    line([...p,p[0]],'#fffbdf',.93)
    line([...p,p[0]],'#6d745e',.25)
  }
  function point(){return [left+r()*(east-left),top+r()*(south-top)]}
  function built(x,z,pad){
    return onDeck(x,z,pad)||routeDistance(x,z)<1.25+pad||
      (x<50&&x> -74&&z> -45&&z<45&&pathDistance(x,z)<1.25+pad)
  }
  for(let i=0;i<14200;i++){
    const [x,z]=point()
    if(inPond(x,z)){
      c.fillStyle=r()<.5?'#3f938b4d':'#fcfee265'
      c.fillRect(x,z,r()*2,.18)
      continue
    }
    if(built(x,z,.1))continue
    dot(x,z,.28+r()*1.28,['#94a47158','#6073484f','#fdf2bb79','#7b96606b'][i%4])
  }
  for(const p of [...paths,...extraPaths]){
    line(p,'#918464',2.65)
    line(p,'#fff8d8',1.9)
  }
  for(const [p,w] of [...bridges,...extraBridges]){
    line(p,'#716147',w+.4)
    line(p,'#f9e9bf',w-.52)
  }
  for(let i=0;i<1130;i++){
    const [x,z]=point()
    if(inPond(x,z)||built(x,z,1.8))continue
    const s=1+r()*2.6
    dot(x+.45,z+.5,s,'#35433355')
    for(let j=0;j<13;j++){
      const a=j*2.4
      dot(x+Math.cos(a)*s*.55,z+Math.sin(a)*s*.57,s*(.28+r()*.38),['#4a644d88','#788c4ea6','#72875ccc','#435e4994'][i%4])
    }
    dot(x-.35,z-.52,s*.59,'#c4cc7777')
  }
  for(const [x,z,u,v] of [...partitions,[-39,-42,-39,-8],[-39,-4,-39,42]]){
    line([[x,z],[u,v]],'#665c46',.74)
  }
  function roof(x,z,w,h){
    c.save()
    c.translate(x,z)
    c.fillStyle='#45413457'
    c.fillRect(-w/2+.7,-h/2+1.2,w,h)
    c.fillStyle='#343e35'
    c.fillRect(-w/2,-h/2,w,h)
    c.fillStyle='#626963'
    c.fillRect(-w/2+.12,-h/2+.14,w-.26,h*.48)
    const u=Math.max(.1,(w-h)/2)
    for(const s of [1,-1])line([[s*w/2,-h/2],[s*u,0],[s*w/2,h/2]],'#ada88c',.26)
    line([[-u,0],[u,0]],'#ddd4ac',.36)
    c.restore()
  }
  line([[-34,-24],[-34,14]],'#454c42',3.2)
  line([[-34,-24],[-34,14]],'#d9cd9f',.42)
  roof(5,22,16,9)
  roof(-21,-25,13,8)
  roof(-54,17,15,10)
  roof(-16,23,12,3.5)
  line([[34,11.6],[39.55,11.6]],'#fff6d9',1.8)
  roof(39.55,11.6,5.8,5.8)
  line([[2.32,-9.4],[13.85,-9.4]],'#716147',2.1)
  line([[2.32,-9.4],[13.85,-9.4]],'#fff7de',1.45)
  roof(2.32,-9.4,5.1,4.4)
  line(Array.from({length:6},(_,i)=>[13.85+2.56*Math.sin(i*TAU/6),-9.4+2.56*Math.cos(i*TAU/6)]),'#eddebb',.36,'#343e35')
  for(const z of [9.7,13.1,16.5])roof(-25,z,5.8,3.4)
  line(Array.from({length:6},(_,i)=>[-10+4.35*Math.sin(i*TAU/6),-2+4.35*Math.cos(i*TAU/6)]),'#e6d4a7',.5,'#374638')
  dot(-10,-2,1.2,'#ead5a0')
  line(waveWay,'#48534a',3)
  line(waveWay,'#e8d7a7',.52)
  for(const [axis,a,b] of [[27.25,49.38,61.92],[42.52,48.49,70.53]]){
    line([[axis,a],[axis,b]],'#48534a',3.65)
    line([[axis,a],[axis,b]],'#e8d7a7',.41)
  }
  for(const {id,x,z,w,d,kind,yaw} of sites){
    if(!kind||kind==='walk')continue
    c.save()
    c.translate(x,z)
    c.rotate(-yaw)
    if(kind==='hex'||kind==='octagon'||id==='fucui'){
      const n=kind==='hex'?6:8
      line(Array.from({length:n},(_,i)=>[Math.sin((i+.5)*TAU/n)*w/2,Math.cos((i+.5)*TAU/n)*d/2]),'#ece4bc',.4,'#35453a')
      dot(0,0,.6,'#ede4bc')
    }else if(kind==='rock'){
      dot(-1,0,1.32,'#928d70')
      dot(0,.35,1.63,'#565e56')
      dot(-.4,-.2,.7,'#b7bd97')
    }else if(kind==='court'){
      line([[-w/2,-d/2],[-w/2,d/2],[w/2,d/2],[w/2,-d/2]],'#675b44',.56)
      dot(-w/4,d/4,w/6,'#738052')
      dot(w/4,-d/4,w/6,'#536d46')
    }else if(kind==='fan'){
      line([[-w/3,-d/2],[w/3,-d/2],[w/2,d/3],[0,d/2],[-w/2,d/3]],'#eee2bc',.4,'#434d40')
    }else{
      roof(0,0,w,d)
      if(kind==='gate')line([[-w/2,0],[w/2,0]],'#a83d28',1.55)
    }
    c.restore()
  }
  return img
}
function pointer(c,x,y,yaw,scale){
  c.save()
  c.translate(x,y)
  c.rotate(-yaw)
  c.scale(scale,scale)
  const fan=c.createRadialGradient(0,0,3,0,0,32)
  fan.addColorStop(0,'#c52d21c0')
  fan.addColorStop(1,'#c52d2100')
  c.beginPath()
  c.moveTo(0,0)
  c.arc(0,0,32,-2.29,-.85)
  c.fillStyle=fan
  c.fill()
  c.shadowColor='#32271896'
  c.shadowBlur=4
  c.fillStyle='#bd3322'
  c.strokeStyle='#fffaea'
  c.lineWidth=1.8
  c.beginPath()
  c.moveTo(0,-10)
  c.lineTo(7.1,7)
  c.lineTo(0,4.2)
  c.lineTo(-7.1,7)
  c.closePath()
  c.fill()
  c.stroke()
  c.restore()
}
function trail(c,path,X,Y,size){
  if(path.length<2)return
  c.save()
  c.beginPath()
  c.lineCap=c.lineJoin='round'
  for(const [x,z] of path)c.lineTo(X(x),Y(z))
  c.lineWidth=size+4
  c.strokeStyle='#fffae8ee'
  c.stroke()
  c.lineWidth=size
  c.strokeStyle=c.fillStyle='#b83624'
  c.stroke()
  const [x,z]=path.at(-1)
  c.beginPath()
  c.arc(X(x),Y(z),size*1.7,0,Math.PI*2)
  c.fill()
  c.lineWidth=3
  c.strokeStyle='#fff9e3'
  c.stroke()
  c.restore()
}
function paint(c,w,h,cx,cz,k,image,walker,route,mini){
  const X=x=>(x-cx)*k+w*.5,Y=z=>(z-cz)*k+h*.5
  c.fillStyle='#e5dfc3'
  c.fillRect(0,0,w,h)
  c.drawImage(image,X(left),Y(top),width*k,depth*k)
  if(route.site)trail(c,route.path,X,Y,mini?7:3)
  for(const s of sites)if(portal(s)){
    const x=X(s.x),z=Y(s.z),r=mini?10:4
    c.fillStyle='#a43a20'
    c.strokeStyle='#fff4cc'
    c.lineWidth=mini?3:1.3
    c.beginPath()
    c.arc(x,z,r,0,TAU)
    c.fill()
    c.stroke()
  }
  const px=X(walker.pos.x),py=Y(walker.pos.z)
  pointer(c,px,py,walker.yaw,mini?3.14:1.11)
  return {X,Y,px,py}
}

export function gardenMap(mini,large,walker,go,route){
  const image=drawPlan()
  const c=mini.getContext('2d'),d=large.getContext('2d')
  const el=id=>document.getElementById(id),atlas=el('atlas')
  const viewport=large.parentElement,scale=el('mapScale')
  const list=el('siteList'),areas=el('areas')
  const minus=el('mapOut'),plus=el('mapIn'),follow=el('mapTrail')
  const tabs=[],pins=[]
  let w=0,h=0,cx=0,cz=0,k=1,min=1,max=10,focus='全园',wide=true
  let miniKey='',fullKey='',opened=false,only=false,dirty=true
  mini.width=mini.height=480
  function closeup(on){
    wide=!on
    scale.textContent=wide?'＋':'−'
    scale.title=wide?'放大小地图':'还原小地图'
    scale.setAttribute('aria-label',scale.title)
  }
  scale.onclick=()=>closeup(wide)
  mini.addEventListener('wheel',e=>{
    e.preventDefault()
    closeup(e.deltaY<0)
  },{passive:false})

  // Redraw annotations at a constant screen size. Labels may yield to
  // neighbours at low zoom. Their buttons always remain in the directory.
  function annotate({X,Y,px,py}){
    const occupied=[[px-12,py-12,px+12,py+12],[w-34,0,w,33],[0,h-30,95,h]]
    const sorted=pins.slice().sort((a,b)=>rank(b.site)-rank(a.site))
    function rank(s){
      return (s===route.site?30:0)+(portal(s)?15:0)+(focus!=='全园'&&zone(s)===focus?8:0)+
        (s.name==='荷风四面亭'||s.name==='远香堂'||s.id==='lanxue'||s.name==='卅六鸳鸯馆'?4:0)
    }
    for(const {site,pin,size} of sorted){
      const x=X(site.x),y=Y(site.z)
      pin.style.visibility='hidden'
      if(x<0||y<0||x>w||y>h||!matches(site)&&site!==route.site)continue
      const a=size[0]/2,b=size[1]/2
      const dx=a+9,dy=b+8
      const offsets=[[0,-dy],[0,dy],[dx,0],[-dx,0],[dx,-dy],[-dx,-dy],[dx,dy],[-dx,dy]]
      for(const [u,v] of offsets){
        const ox=clamp(x+u,a+3,w-a-3),oy=clamp(y+v,b+3,h-b-3)
        const l=ox-a,t=oy-b,r=ox+a,f=oy+b
        if(occupied.some(([p,q,s,t2])=>l<s+3&&r>p-3&&t<t2+3&&f>q-3))continue
        if(x>l-3&&x<r+3&&y>t-3&&y<f+3)continue
        occupied.push([l,t,r,f])
        pin.style.left=ox+'px'
        pin.style.top=oy+'px'
        pin.style.visibility='visible'
        d.beginPath()
        d.moveTo(x,y)
        d.lineTo(ox,oy)
        d.lineWidth=1.25
        d.strokeStyle='#483921ad'
        d.stroke()
        if(!portal(site)){
          d.beginPath()
          d.arc(x,y,2.6,0,TAU)
          d.fillStyle='#fff5cf'
          d.fill()
          d.stroke()
        }
        break
      }
    }
  }
  function bar(){
    const n=[1,2,5,10,20,50,100].filter(v=>v*k<=68).at(-1)||1
    const length=n*k
    d.fillStyle='#fff6daea'
    d.fillRect(6,h-26,Math.max(length+12,42),21)
    d.fillStyle=d.strokeStyle='#38483a'
    d.lineWidth=1
    d.font='11px sans-serif'
    d.fillText(n+' 米',12,h-13)
    d.beginPath()
    d.moveTo(12,h-11)
    d.lineTo(12,h-8)
    d.lineTo(12+length,h-8)
    d.lineTo(12+length,h-11)
    d.stroke()
  }
  function constrain(){
    k=clamp(k,min,max)
    // Keep enough paper around a boundary gate for its full label.
    const dx=Math.max(0,(width-w/k)/2+20/k),dz=Math.max(0,(depth-h/k)/2+20/k)
    cx=clamp(cx,left+width/2-dx,left+width/2+dx)
    cz=clamp(cz,top+depth/2-dz,top+depth/2+dz)
    dirty=true
  }
  function fit(points){
    if(!points?.length){
      cx=(left+right)/2
      cz=(top+bottom)/2
      k=min
    }else{
      const X=points.map(p=>p[0]),Z=points.map(p=>p[1])
      const x=Math.min(...X),z=Math.min(...Z),u=Math.max(...X),v=Math.max(...Z)
      cx=(x+u)/2
      cz=(z+v)/2
      k=Math.min((w-48)/Math.max(42,u-x),(h-50)/Math.max(32,v-z))
    }
    constrain()
  }
  function matches(site){
    return focus==='全园'||(focus==='出入'?portal(site):zone(site)===focus)
  }
  function area(name){
    focus=name
    for(const b of tabs)b.setAttribute('aria-pressed',String(b.textContent===name))
    const points=[]
    for(const {button,site:s} of pins){
      button.hidden=!matches(s)
      if(!button.hidden)points.push([s.x,s.z],s.view)
    }
    list.scrollTop=0
    fit(name==='全园'?null:points)
  }
  for(const name of ['全园','东园','中园','西园','出入']){
    const b=document.createElement('button')
    b.textContent=name
    b.onclick=()=>area(name)
    if(name==='出入')b.setAttribute('aria-label','入口和出口')
    tabs.push(b)
    areas.append(b)
  }
  let dragged=false
  for(const site of sites){
    const button=document.createElement('button'),pin=document.createElement('button')
    const extra=portal(site)?' portal':''
    button.className='map-site'+extra
    pin.className='map-pin'+extra
    button.textContent=pin.textContent=site.name
    button.dataset.zone=zone(site)
    button.setAttribute('aria-label',site.name)
    button.title=zone(site)+' · '+site.name
    pin.tabIndex=-1
    pin.setAttribute('aria-hidden','true')
    pin.style.visibility='hidden'
    button.onclick=()=>go(site)
    pin.onclick=e=>{if(!dragged||e.detail===0)go(site)}
    list.append(button)
    viewport.append(pin)
    pins.push({site,button,pin,size:[0,0]})
  }
  function resize(){
    if(!atlas.open)return
    const factor=Math.min(2,window.devicePixelRatio||1),was=min
    w=viewport.clientWidth
    h=viewport.clientHeight
    if(!w||!h)return
    large.width=Math.round(w*factor)
    large.height=Math.round(h*factor)
    d.setTransform(large.width/w,0,0,large.height/h,0,0)
    min=Math.min((w-14)/width,(h-14)/depth)
    max=Math.max(10,min*7)
    k=k*min/was
    if(!only)for(const p of pins)p.size=[p.pin.offsetWidth,p.pin.offsetHeight]
    if(only)fit(route.path)
    else constrain()
  }
  new ResizeObserver(resize).observe(viewport)
  function zoom(next,x=w/2,y=h/2){
    next=clamp(next,min,max)
    cx+=(x-w/2)*(1/k-1/next)
    cz+=(y-h/2)*(1/k-1/next)
    k=next
    constrain()
  }
  minus.onclick=()=>zoom(k/1.5)
  plus.onclick=()=>zoom(k*1.5)
  el('mapAll').onclick=()=>area('全园')
  el('mapHere').onclick=()=>{
    area('全园')
    cx=walker.pos.x
    cz=walker.pos.z
    k=Math.min(w,h)/55
    constrain()
  }
  follow.onclick=()=>{
    area('全园')
    fit(route.path)
  }
  viewport.addEventListener('wheel',e=>{
    e.preventDefault()
    const b=viewport.getBoundingClientRect()
    zoom(k*Math.exp(clamp(-e.deltaY*(e.deltaMode ? .045 : .0018),-.5,.5)),e.clientX-b.left,e.clientY-b.top)
  },{passive:false})
  viewport.onkeydown=e=>{
    const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if(move){
      cx+=move[0]*w*.18/k
      cz+=move[1]*h*.18/k
      constrain()
    }else if(e.key==='+'||e.key==='=')plus.click()
    else if(e.key==='-')minus.click()
    else if(e.key==='Home')area('全园')
    else return
    e.preventDefault()
  }
  const contacts=new Map()
  function pose(){
    const [a,b]=contacts.values()
    return b?[(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(5,Math.hypot(a[0]-b[0],a[1]-b[1]))]:a
  }
  viewport.onpointerdown=e=>{
    if(e.button!==0||contacts.size>=2)return
    const p=[e.clientX,e.clientY,1]
    p.start=p.slice()
    contacts.set(e.pointerId,p)
    dragged=contacts.size>1
    e.target.setPointerCapture(e.pointerId)
  }
  viewport.onpointermove=e=>{
    const p=contacts.get(e.pointerId)
    if(!p)return
    if(!dragged&&Math.hypot(e.clientX-p.start[0],e.clientY-p.start[1])<6)return
    dragged=true
    const [x,y,distance]=pose()
    p[0]=e.clientX
    p[1]=e.clientY
    const [u,v,length]=pose()
    cx+=(x-u)/k
    cz+=(y-v)/k
    const b=viewport.getBoundingClientRect()
    zoom(k*length/distance,u-b.left,v-b.top)
  }
  viewport.onlostpointercapture=viewport.onpointerup=viewport.onpointercancel=e=>contacts.delete(e.pointerId)
  atlas.addEventListener('close',()=>{
    contacts.clear()
    opened=false
  })
  return function draw(full=false){
    const {x,z}=walker.pos
    const key=[x.toFixed(2),z.toFixed(2),walker.yaw.toFixed(3),wide,route.version].join()
    if(key!==miniKey){
      const span=wide?106:49,margin=span*.24
      paint(c,480,480,clamp(x,left+margin,right-margin),clamp(z,top+margin,bottom-margin),480/span,image,walker,route,true)
      miniKey=key
    }
    if(!full)return
    const routeOnly=atlas.classList.contains('route-only')
    if(!opened||only!==routeOnly){
      only=routeOnly
      resize()
      if(!opened)area('全园')
      if(only||!opened&&route.site)fit(route.path)
      opened=true
    }
    if(!dirty&&key===fullKey)return
    fullKey=key
    dirty=false
    follow.hidden=!route.site
    plus.disabled=k>=max
    minus.disabled=k<=min
    const screen=paint(d,w,h,cx,cz,k,image,walker,route,false)
    for(const {site,button,pin} of pins){
      for(const el of [button,pin]){
        if(site===route.site)el.setAttribute('aria-current','location')
        else el.removeAttribute('aria-current')
      }
    }
    if(!only)annotate(screen)
    bar()
  }
}
