import {planner} from './trails.js'

const separation=([x,z],[u,v])=>Math.hypot(x-u,z-v)

// Take a short look ahead along the route. Near the table and the gate,
// only guide round a bend if the same stride passes the walker's collision test.
export function bearing(world,points,here){
  let remaining=1.08,target=points[1]
  let p=here
  for(let i=1;i<points.length;i++){
    const q=points[i],size=separation(q,p)
    const t=Math.min(1,remaining/(size||1))
    const u=p[0]+(q[0]-p[0])*t,v=p[1]+(q[1]-p[1])*t
    const test={x:here[0],z:here[1]}
    world.move(test,u-test.x,v-test.z)
    if(Math.hypot(test.x-u,test.z-v)>.001)break
    target=[u,v]
    if((remaining-=size)<=0)break
    p=q
  }
  return {angle:Math.atan2(target[0]-here[0],here[1]-target[1]),reach:separation(target,here)}
}

export function directions(walker,toast){
  const plan=planner(walker.world)
  const box=document.getElementById('route')
  const arrow=box.querySelector('svg')
  const label=box.querySelector('span')
  const direct=document.getElementById('directWay')
  const walk=document.getElementById('walkWay')
  const note=document.getElementById('atlasNote')
  const layers=document.getElementById('routeOnly')
  const atlas=document.getElementById('atlas')
  const state={site:null,path:[],version:0,distance:0,angle:0}
  let enabled=false,stride=.29
  function outline(only){
    const available=enabled&&!!state.site
    layers.hidden=!available
    note.hidden=available
    atlas.classList.toggle('route-only',only&&available)
    layers.setAttribute('aria-pressed',String(only&&available))
    layers.querySelector('span').textContent=only&&available?'显示景名':'只看路线'
  }
  layers.onclick=()=>outline(!atlas.classList.contains('route-only'))
  atlas.addEventListener('close',()=>outline(false))
  function mode(on){
    enabled=on
    walk.setAttribute('aria-pressed',String(on))
    direct.setAttribute('aria-pressed',String(!on))
    note.textContent=on?'选景后沿红线步行':'点选景名直达'
    outline(false)
  }
  direct.onclick=()=>mode(false)
  walk.onclick=()=>mode(true)
  function stop(){
    if(!state.site)return
    state.site=null
    state.path=[]
    state.distance=0
    state.version++
    box.hidden=true
    outline(false)
  }
  document.getElementById('endWalk').onclick=stop
  function update(){
    const {site}=state
    if(!site)return
    const {x,z}=walker.pos,here=[x,z]
    const delta=state.path.length?separation(state.path[0],here):Infinity
    // Measure progress towards the visible target. The closest point on a
    // path can be immediately underfoot for hundreds of consecutive steps.
    if(delta>=stride){
      const points=plan(x,z,site)
      if(!points.length){
        toast('请移到附近的园路上，再选景点')
        stop()
        return
      }
      state.path=points
      state.version++
      state.distance=0
      for(let i=1;i<points.length;i++)state.distance+=separation(points[i-1],points[i])
      if(state.distance<1.16){
        toast('已到达'+site.name)
        stop()
        return
      }
      // Distances use physical metres, even when graph preferences keep a
      // visit inside the garden rather than taking a shortcut via the street.
      const text=site.name+' · '+Math.round(state.distance)+' 米'
      if(text!==label.textContent){
        label.textContent=text
        box.setAttribute('aria-label','步行至'+site.name+'，余下'+Math.round(state.distance)+'米')
      }
      const aim=bearing(walker.world,points,here)
      state.angle=aim.angle
      stride=Math.min(.39,Math.max(.012,aim.reach*.64))
    }
    arrow.style.transform='rotate('+(state.angle+walker.yaw)+'rad)'
  }
  function begin(site){
    if(!site||!enabled)return false
    state.site=site
    state.path=[]
    box.hidden=false
    outline(false)
    update()
    return true
  }
  return {begin,stop,update,state}
}
