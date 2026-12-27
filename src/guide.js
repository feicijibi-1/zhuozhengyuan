import {orientation,start,bridgeStart,sites,inside,island,onDeck,onNewBridge,gardenBounds} from './plan.js'
import {gardenMap,gardenZone} from './map.js'
import {directions} from './directions.js'
import {ambience} from './ambience.js'

const notes=[
  '堂名取自周敦颐《爱莲说》的“香远益清”。穿堂走到北面月台，隔着荷池就能望见山岛。',
  '三跨石梁托起八根朱柱，撑出三间廊屋。临水望去，朱栏与波中的倒影宛如一道飞虹。',
  '临水而筑的香洲是一座石舫。站在船头，向北看见山楼，转向东面可望远香堂。',
  '六角亭的飞檐向上收成攒尖。倚着亭边的吴王靠，四面都有水风送来荷香。',
  '楼名取意于陶渊明的“悠然见南山”。底层叫藕香榭，循外廊绕行，三面都可临水观荷。',
  '西园的鸳鸯厅一屋分南北。北厅面水，夏日纳凉听曲，南厅则因庭前的山茶得名。',
  '西山梅花盛开时，白花如雪，暗香浮动。登上石阶，向南隔着荷池望去，正对远香堂。',
  '六角小亭立在东山。亭名取自“洞庭须待满林霜”，说的是太湖洞庭山上经霜方甜的橘子。',
  '四面洞门，各框一景。向西隔着荷池看，廊檐上方露出北寺塔。塔在园外，却成了园中一景。'
]
const ranges=[10,7.4,7,7.8,9,10,3.9,4.8,5.9]
const profiles=sites.map((site,i)=>({
  story:site.story||notes[i],range:site.radius||ranges[i],
  // Rockeries and the street side of each exit have a distinct landing.
  targets:site.visit?[[site.x,site.z],site.visit]:[[site.x,site.z]]
}))
function district(x,z,region){
  if(region==='东北街')return x>gardenBounds[2]?'园东街巷':Math.abs(x-start[0])<12?'入口前街':'园南街巷'
  if(Math.hypot(x+39,z+6)<3.7)return '别有洞天'
  if(onNewBridge(x,z))return '曲桥'
  if(region==='西园')return z>45?'盆景庭院':z< -28?'西园北岸':'曲尺池畔'
  if(region==='东园')return z>72?'入园前庭':z>48?'园南水巷':z< -19?'东园北岸':x>119?'疏林草地':'芙蓉池畔'
  if(z>42)return z>84?'南门庭院':'南院'
  return inside(island,x,z)?'山岛':Math.abs(x+34)<2&&z<15&&z> -25?'西廊':
    onDeck(x,z)&&z<8?'曲桥':z< -24?'北岸':x>24?'东岸':'荷池畔'
}
const icons={
  sunrise:'<path d="M2 18h20M5 21h14M6 15a6 6 0 0 1 12 0M12 7V2m-3 3 3-3 3 3M3 8l2 2m14 0 2-2"/>',
  sunset:'<path d="M2 18h20M5 21h14M6 15a6 6 0 0 1 12 0M12 2v5m-3-3 3 3 3-3M3 8l2 2m14 0 2-2"/>',
  pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/>',
  sun:'<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  moon:'<path d="M20.9 14.2A9.2 9.2 0 0 1 9.8 3.1a9.3 9.3 0 1 0 11.1 11.1Z"/><path d="M17 3v5m-2.5-2.5h5"/>',
  rain:'<path d="M6 15a4 4 0 0 1 0-8 6.5 6.5 0 0 1 12.5 1.7A3.2 3.2 0 0 1 18 15H6Zm2 3-1 3m6-3-1 3m6-3-1 3"/>',
  drizzle:'<path d="M8 12A6.3 6.3 0 0 1 12 2a6.4 6.4 0 0 0 8 8 6.2 6.2 0 0 1-3.5 3.6M3 13h10M2 17h18M6 21h10"/>',
  full:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  shrink:'<path d="M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4"/>',
  expand:'<path d="M14 4h6v6M4 14v6h6M20 4l-6 6M4 20l6-6"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5"/>',
  volume:'<path d="M3 9h4l5-4v14l-5-4H3Zm13-.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/>',
  mouse:'<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  help:'<circle cx="12" cy="12" r="9.3"/><path d="M9 9a3 3 0 1 1 5 2.3c-1.5 1.2-2 1.3-2 2.7M12 17v.2"/>',
  up:'<path d="m6 15 6-6 6 6"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  home:'<path d="M3 11 12 3l9 8M6 9v11h12V9"/>'
}
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[k]+'</svg>'
const $=s=>document.querySelector(s)
const choices=[['晴昼','sun'],['夜色','moon'],['烟雨','rain'],['夜雨','drizzle'],['晨光','sunrise'],['薄暮','sunset']]
export function guide(walker,mode){
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
  // A tap directly after a drag may have no compatibility click, especially
  // when a second finger is still on the walking stick. Track each touch.
  const taps=new Map()
  document.addEventListener('touchstart',e=>{
    for(const t of e.changedTouches){
      const button=t.target.closest('button')
      // Allow the map to arbitrate pinches, drags and directory scrolling.
      if(button&&!button.closest('#atlas'))taps.set(t.identifier,{button,x:t.clientX,y:t.clientY})
    }
  },{passive:true})
  document.addEventListener('touchcancel',e=>{
    for(const t of e.changedTouches)taps.delete(t.identifier)
  })
  document.addEventListener('touchend',e=>{
    for(const t of e.changedTouches){
      const tap=taps.get(t.identifier)
      if(!tap)continue
      taps.delete(t.identifier)
      if(!e.cancelable)continue
      e.preventDefault()
      if(Math.hypot(tap.x-t.clientX,tap.y-t.clientY)<14 &&
         tap.button.contains(document.elementFromPoint(t.clientX,t.clientY)))tap.button.click()
    }
  },{passive:false})
  const atlas=$('#atlas'),help=$('#instructions'),story=$('#story'),modes=$('#modes')
  const sound=ambience(walker)
  let toastTimer,active=-1,dismissed=-1,selected=-1
  function toast(message){
    $('#toast').textContent=message
    $('#toast').hidden=false
    clearTimeout(toastTimer)
    toastTimer=setTimeout(()=>$('#toast').hidden=true,2200)
  }
  const route=directions(walker,toast)
  function go(site,view=start){
    if(route.begin(site)){
      if(atlas.open)atlas.close()
      walker.enabled=true
      return
    }
    if(!walker.place(...orientation(site?.view||view)))return toast('此处无法落脚，请选择另一处景点')
    route.stop()
    selected=sites.indexOf(site)
    dismissed=-1
    active=-1
    story.hidden=true
    if(atlas.open)atlas.close()
    if(help.open)help.close()
    walker.enabled=true
    where()
  }
  const map=gardenMap($('#mini'),$('#large'),walker,go,route.state)
  function showModes(on){
    modes.hidden=!on
    $('#weather').setAttribute('aria-expanded',String(on))
  }
  function dialog(target){
    showModes(false)
    if(target.open){
      target.close()
      walker.enabled=true
      return
    }
    if(atlas.open)atlas.close()
    if(help.open)help.close()
    walker.enabled=false
    target.showModal()
    map(atlas.open)
  }
  for(const modal of [atlas,help]){
    modal.querySelector('.close').onclick=()=>dialog(modal)
    modal.onclose=()=>walker.enabled=!(atlas.open||help.open)
    modal.onclick=e=>{
      if(e.target!==modal)return
      const rect=modal.getBoundingClientRect()
      if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog(modal)
    }
  }
  $('#map').onclick=()=>dialog(atlas)
  $('#home').onclick=$('#reset').onclick=()=>go(null)
  $('#bridgeHome').onclick=()=>go(null,bridgeStart)
  $('#help').onclick=()=>dialog(help)
  $('#story .close').onclick=()=>{dismissed=active; story.hidden=true}
  function setWeather(i){
    mode.night=i===1||i===3
    mode.rain=i===2||i===3
    mode.sun=i===4?'dawn':i===5?'dusk':'day'
    $('#weather').innerHTML=icon(choices[i][1])+choices[i][0]+icon('up')
    for(const [j,b] of Array.from(modes.children).entries())b.setAttribute('aria-pressed',String(i===j))
    showModes(false)
  }
  choices.forEach(([name,img],i)=>{
    const btn=document.createElement('button')
    btn.innerHTML=icon(img)+name
    btn.onclick=()=>setWeather(i)
    modes.append(btn)
  })
  const selectedLight=['day','night','rain','storm','dawn','dusk'].indexOf(new URLSearchParams(location.search).get('light'))
  setWeather(Math.max(0,selectedLight))
  $('#weather').onclick=()=>showModes(modes.hidden)
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#climate'))showModes(false)})
  $('#sound').onclick=async()=>{
    try{
      const on=await sound.toggle(),b=$('#sound')
      b.innerHTML=icon(on?'volume':'mute')
      b.title=on?'关闭环境声':'开启环境声'
      b.setAttribute('aria-label',b.title)
      b.setAttribute('aria-pressed',String(on))
    }catch{toast('浏览器未能开启环境声')}
  }
  $('#full').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{toast('当前窗口不支持全屏')}
  }
  document.addEventListener('fullscreenchange',()=>{
    const full=!!document.fullscreenElement
    $('#full').innerHTML=icon(full?'shrink':'full')
    $('#full').title=full?'退出全屏':'全屏（F）'
    $('#full').setAttribute('aria-label',$('#full').title)
  })
  if(!document.fullscreenEnabled)$('#full').hidden=true
  document.addEventListener('pointerlockchange',()=>{
    $('#dot').hidden=!document.pointerLockElement
    if(document.pointerLockElement)toast('移动鼠标环顾，按 Esc 释放')
  })
  const magnification=$('#magnification')
  magnification.onclick=()=>walker.lens.reset()
  const power=magnification.querySelector('span')
  let zoomLabel=''
  // The readout follows the projection in this event, including Escape,
  // gesture release or a map jump between two animation frames.
  walker.lens.observe(value=>{
    const label=value<=1.024?'':value.toFixed(1)+'×'
    if(label===zoomLabel)return
    zoomLabel=label
    magnification.hidden=!label
    power.textContent=label
  })
  const pace=$('#pace')
  pace.onclick=()=>{
    walker.strolling=!walker.strolling
    pace.setAttribute('aria-checked',String(walker.strolling))
    if(!help.open)toast(walker.strolling?'慢行':'常速行走')
  }
  const counter=$('#fps')
  $('#monitor').onclick=()=>{
    counter.hidden=!counter.hidden
    $('#monitor').textContent=counter.hidden?'显示帧率':'隐藏帧率'
  }
  document.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return
    if(e.code==='KeyM')dialog(atlas)
    if(e.code==='KeyH')dialog(help)
    if(e.code==='KeyF'&&!atlas.open&&!help.open)$('#full').click()
    if(e.code==='KeyC'&&!atlas.open)pace.click()
    if(e.code==='KeyP')$('#monitor').click()
    if(e.code==='KeyV'&&!atlas.open&&!help.open)$('#hud').hidden=!$('#hud').hidden
    if(['KeyM','KeyH','Escape'].includes(e.code))$('#hud').hidden=false
    if(e.key==='Escape')showModes(false)
  })
  const joy=$('#joystick'),thumb=joy.firstElementChild
  function stick(e){
    if(!joy.hasPointerCapture(e.pointerId))return
    const rect=joy.getBoundingClientRect()
    let x=(e.clientX-rect.x-rect.width/2)/(rect.width*.32)
    let y=(e.clientY-rect.y-rect.height/2)/(rect.height*.32)
    const size=Math.max(1,Math.hypot(x,y))
    x/=size
    y/=size
    walker.stick.x=x
    walker.stick.y=-y
    thumb.style.transform='translate('+x*80+'%,'+y*80+'%)'
  }
  joy.onpointerdown=e=>{joy.setPointerCapture(e.pointerId);stick(e)}
  joy.onpointermove=stick
  joy.onlostpointercapture=()=>{walker.stick.x=walker.stick.y=0;thumb.style.transform=''}
  const area=$('#place span'),label=$('#place span:last-child')
  function where(){
    const {x,z}=walker.pos
    const region=gardenZone(x,z)
    if(selected>=0){
      const [u,v]=sites[selected].view
      if(Math.hypot(u-x,v-z)>3)selected=-1
    }
    let near=selected,best=Infinity
    if(selected<0)for(let i=0;i<profiles.length;i++){
      const {targets,range}=profiles[i]
      for(const [u,v] of targets){
        const dist=(x-u)**2+(z-v)**2
        if(dist<range*range&&dist<best){near=i;best=dist}
      }
    }
    if(near!==active){
      active=near
      dismissed=-1
      story.hidden=near<0
      if(near>=0){
        $('#story h2').textContent=sites[near].name
        $('#story p').textContent=profiles[near].story
      }
    }
    if(dismissed===active)story.hidden=true
    const loc=near>=0?sites[near].name:district(x,z,region)
    if(area.textContent!==region)area.textContent=region
    if(label.textContent!==loc)label.textContent=loc
  }
  let last=0,frames=0,rate=0
  function update(now){
    frames++
    if(now-last>=1000){
      rate=Math.round(frames*1000/(now-last))
      frames=0
      last=now
      counter.textContent=rate+' FPS'
    }
    where()
    route.update()
    map(atlas.open)
    sound.update(now*.001,walker.pos,mode)
  }
  return {update,sound,get fps(){return rate},get route(){return route.state}}
}
