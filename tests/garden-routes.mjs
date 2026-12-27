// In an open dev page: (await import('/tests/garden-routes.mjs')).auditGardenRoutes(window.garden)
// The synchronous audit calls production navigation and collision code. It
// never changes the visitor, the active destination, or the renderer.
import {planner,walkLines} from '../src/trails.js'
import {bearing} from '../src/directions.js'
import {sites,start,bridgeStart,passages,extraPaths,extraBridges,partitions,
  floorAt,bounds,gardenBounds} from '../src/plan.js'

const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const goal=s=>s.visit??[s.x,s.z]
const xy=p=>[p.x,p.z]
const point=a=>a.slice(0,2)
const approx=n=>Math.round(n*1000)/1000

export function auditGardenRoutes(garden=window.garden,{follow=false,fps=25}={}){
  const {world,walker}=garden
  const state=()=>[walker.pos.x,walker.pos.y,walker.pos.z,walker.yaw,walker.pitch]
  const before=state(),plan=planner(world),t=performance.now()
  const failures=[],legs=new Map(),seams=new Set(),times=[]
  const entrances=sites.filter(s=>s.kind==='gate')
  let routes=0,centres=0,steps=0,metres=0,walkMetres=0,portals=0,probes=0
  const fail=(reason,context,details={})=>{
    failures.push({reason,context,...details})
    return false
  }
  function can(a,context){
    const [x,z]=a
    return world.can(x,z)||fail('blocked point',context,{at:[x,z],floor:floorAt(x,z),contact:world.contact(x,z)})
  }
  function segment(a,b,context){
    const key=a+'>'+b
    if(legs.has(key))return legs.get(key)
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz)
    const p={x:a[0],z:a[1]}
    const bad=reason=>fail(reason,context,{a,b,at:xy(p),contact:world.contact(p.x+dx*.0001,p.z+dz*.0001)})
    legs.set(key,false)
    if(!Number.isFinite(length)||length<1e-7)return bad('degenerate segment')
    if(!world.can(...a))return bad('invalid origin')
    world.move(p,dx,dz)
    if(gap(xy(p),b)>1e-6)return bad('blocked or deflected')
    p.x=a[0]
    p.z=a[1]
    const n=Math.ceil(length/.051)
    for(let i=1;i<=n;i++){
      const y=floorAt(p.x,p.z)
      world.move(p,dx/n,dz/n)
      const h=floorAt(p.x,p.z)
      steps++
      if(h===null||!world.can(p.x,p.z)||Math.abs(h-y)>=.21)return bad('unsafe height or footprint')
      if(Math.hypot(p.x-a[0]-dx*i/n,p.z-a[1]-dz*i/n)>1e-6)return bad('frame-dependent slide')
    }
    metres+=length
    legs.set(key,true)
    return true
  }
  function traverse(a,b,context){
    const direct=segment(a,b,context),reverse=segment(b,a,context)
    return direct&&reverse
  }
  // Record the actual crossings of the old map rectangle. Include paths
  // ending exactly on an old boundary as well as long diagonal segments.
  const borders=[[0,bounds[0]],[0,bounds[2]],[1,bounds[1]],[1,bounds[3]]]
  for(const line of [...extraPaths,...extraBridges.map(b=>b[0])])for(let j=1;j<line.length;j++){
    const a=line[j-1],b=line[j]
    for(const [axis,boundary] of borders){
      if(a[axis]===b[axis])continue
      const fraction=(boundary-a[axis])/(b[axis]-a[axis])
      if(fraction<0||fraction>1)continue
      const p=a.map((v,i)=>v+(b[i]-v)*fraction)
      if(p[1-axis]<bounds[1-axis]||p[1-axis]>bounds[3-axis])continue
      const tag=p.map(approx).join(',')
      if(!seams.has(tag))can(p,'original boundary '+tag)
      seams.add(tag)
    }
  }
  for(const [i,line] of walkLines().entries()){
    for(let j=1;j<line.length;j++){
      centres++
      traverse(line[j-1],line[j],'walkLine '+i+'.'+j)
    }
  }
  // Test door clearances across the walls independently of chosen shortcuts.
  const gates=entrances.map(s=>s.x===gardenBounds[2]?[s.x,s.z-1,s.x,s.z+1]:[s.x-1,s.z,s.x+1,s.z])
  for(const [x,z,u,v] of [...passages,...gates,[-39,-7,-39,-5]]){
    const cx=(x+u)/2,cz=(z+v)/2,dx=x===u?1:0,dz=z===v?1:0
    if(traverse([cx-dx,cz-dz],[cx+dx,cz+dz],'gateway '+[cx,cz]))portals++
  }
  for(const [x,z,u,v] of partitions){
    const cx=(x+u)/2,cz=(z+v)/2
    if(Math.hypot(x-u,z-v)<.8||floorAt(cx,cz)===null)continue
    probes++
    if(world.can(cx,cz))fail('walkable solid wall','partition',{at:[cx,cz]})
  }
  const starts=[['entrance',point(start)],['old bridge',point(bridgeStart)]]
  for(const site of sites){
    can(goal(site),site.name+' visit')
    can(site.view,site.name+' view')
    starts.push([site.name,goal(site)],[site.name+' view',point(site.view)])
  }
  const entry=sites.find(s=>s.id==='gate')
  for(const [label,a] of starts)for(const to of sites){
    const b=goal(to),context=label+' → '+to.name
    const begin=performance.now(),path=plan(...a,to)
    times.push(performance.now()-begin)
    routes++
    if(!path.length||gap(a,path[0])>1e-6||gap(path.at(-1),b)>1e-6){
      fail('unreachable or wrong endpoint',context,{from:a,to:b})
      continue
    }
    if(label==='entrance'&&entry&&!path.some(p=>gap(p,goal(entry))<1e-6)){
      fail('did not use the main entrance',context,{path})
    }
    for(let i=1;i<path.length;i++)if(!segment(path[i-1],path[i],context))break
  }
  // Continue from the previous physical position for the full three-garden
  // visitor walk, through both exit doors. No teleport between landmarks.
  const byId=id=>sites.find(s=>s.id===id)
  const tour=[entry,byId('lanxue'),byId('furong'),byId('tingyu'),sites[0],sites[1],sites[2],
    byId('yiliang'),sites[5],byId('daoying'),sites[4],sites[3],sites[6],sites[7],sites[8],
    byId('shuxiang'),byId('tianquan'),byId('exit-east'),entry,byId('pipa'),byId('exit-south'),entry]
  const p={x:start[0],z:start[1]}
  for(const to of tour){
    if(!to){fail('missing itinerary stop','tour');break}
    const path=plan(p.x,p.z,to)
    if(!path.length){fail('lost itinerary',to.name,{at:xy(p)});break}
    for(const [x,z] of path.slice(1)){
      const dx=x-p.x,dz=z-p.z,length=Math.hypot(dx,dz)
      const n=Math.ceil(length/.18)
      for(let j=0;j<n;j++)world.move(p,dx/n,dz/n)
      walkMetres+=length
    }
    if(gap(xy(p),goal(to))>1e-6){fail('tour deflected',to.name,{at:xy(p)});break}
  }
  // Optional pointer-only replay. Use the game's look-ahead and step
  // threshold instead of steering along the already verified waypoints.
  let pointerMetres=0,turns=0
  if(follow){
    const p={x:start[0],z:start[1]},step=4.5/fps
    for(const to of tour){
      let last=null,aim,limit=0,arrived=false
      for(let tick=0;tick===0||tick<limit;tick++){
        if(!last||gap(last,xy(p))>=Math.min(.39,Math.max(.012,aim.reach*.64))){
          last=xy(p)
          const path=plan(...last,to)
          if(!path.length)break
          const distance=path.reduce((d,v,i)=>i?d+gap(v,path[i-1]):0,0)
          if(!tick)limit=Math.ceil((distance*1.75+15)/step)
          if(distance<1.16){arrived=true;break}
          aim=bearing(world,path,last)
          turns++
        }
        const a=xy(p)
        world.move(p,Math.sin(aim.angle)*step,-Math.cos(aim.angle)*step)
        pointerMetres+=gap(a,xy(p))
      }
      if(!arrived||gap(xy(p),goal(to))>1.16001){fail('lost pointer',to.name,{at:xy(p),aim});break}
    }
  }
  if(before.some((v,i)=>v!==state()[i]))fail('changed live walker','audit')
  times.sort((a,b)=>a-b)
  return {ok:!failures.length,failures,sites:sites.length,routes,centres,portals,probes,seams:[...seams],
    bridges:extraBridges.length,uniqueLegs:legs.size,steps,metres:approx(metres),walkMetres:approx(walkMetres),
    turns,pointerMetres:approx(pointerMetres),planMs:{p95:approx(times[Math.floor(.95*times.length)]),
      max:approx(times.at(-1))},elapsedMs:Math.round(performance.now()-t)}
}
