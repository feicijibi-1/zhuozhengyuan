import {paths,bridgeWalk,northBridge,rainbow,hills,sites,floorAt,eastApproach,
  extraPaths,extraBridges,gardenBounds} from './plan.js'

const goalOf=site=>site.visit??[site.x,site.z]
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const same=(a,b)=>distance(a,b)<1e-7
const [,,east,south]=gardenBounds
const outside=([x,z])=>x>east||z>south
const precinct=([x,z])=>outside([x,z])?3:x< -39?0:x>46?2:1

export function walkLines(){
  const [snow,frost]=hills
  const stairs=[[snow.x,snow.z],[northBridge[0][0],snow.z],[frost.x,frost.z]]
  return [...paths,bridgeWalk,northBridge,rainbow,stairs,eastApproach,
    ...extraPaths,...extraBridges.map(([line])=>line)]
}

// Keep the walker on the same centre lines that generate the paving. Split
// at landings and T-junctions even where only the shorter path has a vertex.
// The bridge centre includes the stone table, so take its northern aisle.
function buildNetwork(){
  const routes=walkLines()
  const nodes=[],edges=[]
  for(const p of [...routes.flat(),...sites.map(goalOf)]){
    if(!nodes.some(n=>same(n.p,p)))nodes.push({id:nodes.length,p,links:[]})
  }
  for(const route of routes){
    for(let i=1;i<route.length;i++){
      const p=route[i-1],q=route[i],span=distance(p,q)
      const onLine=nodes.filter(n=>distance(p,n.p)+distance(n.p,q)<span+1e-7)
        .sort((a,b)=>distance(a.p,p)-distance(b.p,p))
      for(let j=1;j<onLine.length;j++){
        const a=onLine[j-1],b=onLine[j]
        if(a.links.some(link=>link.to===b))continue
        const length=distance(a.p,b.p)
        // Keep garden visits inside the walls. The pavement along the street
        // remains available from both exits, without inviting a detour out.
        // Even with the short south passage obstructed, walking between
        // gates through the park should win over the 66 m street segment.
        const weight=outside(a.p)&&outside(b.p)?8:1
        const edge={a,b,length,weight,dx:(b.p[0]-a.p[0])/length,dz:(b.p[1]-a.p[1])/length}
        edges.push(edge)
        a.links.push({to:b,edge})
        b.links.push({to:a,edge})
      }
    }
  }
  // Restrict only the short approach. Routes across gates and courtyards
  // always use the complete graph. Both ends of a gateway share its edge.
  const access=[0,1,2,3].map(zone=>edges.filter(({a,b})=>
    precinct(a.p)===zone||precinct(b.p)===zone))
  return {nodes,access}
}

// Dijkstra from the destination. Walking off the marked route only changes
// the short approach to this tree. It does not require solving the park again.
function tree(nodes,goal){
  const cost=nodes.map(()=>Infinity),next=[],done=[]
  cost[goal.id]=0
  for(;;){
    let here,best=Infinity
    for(const node of nodes){
      if(!done[node.id]&&cost[node.id]<best){
        best=cost[node.id]
        here=node
      }
    }
    if(!here)return {cost,next}
    done[here.id]=true
    for(const link of here.links){
      const {edge,to}=link,total=best+edge.length*edge.weight
      if(edge.clear===false||total>=cost[to.id])continue
      cost[to.id]=total
      next[to.id]={edge,to:here}
    }
  }
}

function project([x,z],edge){
  const {a,dx,dz,length}=edge
  const t=(x-a.p[0])*dx+(z-a.p[1])*dz
  return Math.max(0,Math.min(length,t))
}

function at(edge,t){
  return [edge.a.p[0]+t*edge.dx,edge.a.p[1]+t*edge.dz]
}

// Leave some hand room beside posts and rails. Fade that extra margin near
// a player who is already touching a wall. Never shrink the real collider.
function clear(world,p,q,margin=.12){
  const dx=q[0]-p[0],dz=q[1]-p[1],length=distance(p,q)
  // Reject long blocked sight lines cheaply before checking the full footprint.
  if(length>1.1){
    const n=Math.ceil(length/.16),pad=margin/length
    for(let i=1;i<n;i++){
      const t=i/n,x=p[0]+t*dx,z=p[1]+t*dz,k=Math.min(pad,.45*t)
      if(world.contact(x,z)||floorAt(x,z)===null)return false
      if(k&&(world.contact(x+dz*k,z-dx*k)||world.contact(x-dz*k,z+dx*k)))return false
    }
  }
  const count=Math.ceil(length/(margin ? .039 : .015))
  let h=floorAt(...p)
  for(let i=1;i<=count;i++){
    const t=i/count,x=p[0]+dx*t,z=p[1]+dz*t
    const height=floorAt(x,z)
    if(height===null||Math.abs(height-h)>=.21||!world.can(x,z))return false
    h=height
    if(margin){
      const pad=Math.min(margin/length,.45*t)
      if(world.contact(x+dz*pad,z-dx*pad)||world.contact(x-dz*pad,z+dx*pad))return false
    }
  }
  return true
}

function join(world,start,edges,cost,margin=.12){
  const options=[]
  for(const edge of edges){
    if(edge.clear===false)continue
    const t=project(start,edge)
    const d=distance(start,at(edge,t))
    const left=cost[edge.a.id]+t*edge.weight,right=cost[edge.b.id]+(edge.length-t)*edge.weight
    const tail=Math.min(left,right)
    if(Number.isFinite(tail))options.push({edge,t,d,tail,toA:left<=right})
  }
  if(!options.length)return null
  options.sort((a,b)=>a.d-b.d||a.tail-b.tail)
  const best=options[0].d
  // Nearby paths can be on the other side of a courtyard wall. Limit the
  // candidates, then search round it instead of shortcutting across a lawn.
  for(const {edge,t,d,toA} of options){
    if(d>best+2.3)break
    const to=toA?edge.a:edge.b
    const advance=Math.min(d,1.7)
    const ahead=toA?Math.max(0,t-advance):Math.min(edge.length,t+advance)
    for(const u of ahead===t?[t]:[ahead,t]){
      const point=at(edge,u)
      if(clear(world,start,point,margin))return {point,to,edge}
    }
  }
  return null
}

// A small bias toward the destination helps choose which end of a long pond
// to go around, but getting back on a paved path remains the priority.
function estimate(p,edges,cost){
  let h=Infinity,rank=Infinity
  for(const edge of edges){
    if(edge.clear===false)continue
    const t=project(p,edge)
    const x=p[0]-edge.a.p[0]-edge.dx*t,z=p[1]-edge.a.p[1]-edge.dz*t
    const d=Math.sqrt(x*x+z*z)
    const tail=Math.min(cost[edge.a.id]+t*edge.weight,cost[edge.b.id]+(edge.length-t)*edge.weight)
    h=Math.min(h,d)
    rank=Math.min(rank,d+tail*.11)
  }
  return {h,rank}
}

function shorten(world,node,link){
  const chain=[link.point]
  for(let n=node;n;n=n.prev)chain.push(n.p)
  const points=[chain.at(-1)]
  let index=chain.length-1
  while(index){
    let k=0
    while(k<index&&!clear(world,chain[index],chain[k],.09))k++
    if(k===index){
      k=index-1
      if(!clear(world,chain[index],chain[k],0))return null
    }
    points.push(chain[k])
    index=k
  }
  return {points,link}
}

// Only an off-road position hidden by furniture, vegetation or a building
// needs a grid. Explore outwards from the actual feet, never a snapped tile.
// A coarse search is followed by dense segment checks on the chosen path.
function approach(world,start,edges,cost,step){
  const open=[],visited=new Map(),blocked=new Set()
  const fine=step<.3
  const add=(i,j,p,g,prev)=>{
    const {h,rank}=estimate(p,edges,cost)
    const node={i,j,p,g,prev,h,key:i*2048+j,score:g+rank*1.45}
    visited.set(node.key,node)
    open.push(node)
  }
  add(0,0,start,0,null)
  while(open.length&&visited.size<4400){
    let first=0
    for(let k=1;k<open.length;k++)if(open[k].score<open[first].score)first=k
    const node=open[first]
    open[first]=open[open.length-1]
    open.pop()
    if(node!==visited.get(node.key))continue
    const {i,j,p,h,g}=node
    if(h<1.2){
      const link=join(world,p,edges,cost,fine ? .025 : .12)
      if(link)return shorten(world,node,link)
    }
    for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
      if(!u&&!v)continue
      const a=i+u,b=j+v,key=a*2048+b
      if(blocked.has(key))continue
      const width=step*(u&&v?Math.SQRT2:1),ng=g+width
      const known=visited.get(key)
      if(known&&known.g<=ng+1e-8)continue
      const x=start[0]+step*a,z=start[1]+step*b
      if(!known&&!world.can(x,z)){
        blocked.add(key)
        continue
      }
      const n=Math.ceil(width/(fine ? .079 : .145))
      let hit=false,height=floorAt(...p)
      for(let l=1;l<=n;l++){
        const U=p[0]+u*step*l/n,V=p[1]+v*step*l/n
        const level=floorAt(U,V)
        if(level===null||Math.abs(level-height)>=.21||(l<n&&(fine ? !world.can(U,V) : world.contact(U,V)))){
          hit=true
          break
        }
        height=level
      }
      if(hit)continue
      const narrow=world.contact(x+.14,z)||world.contact(x-.14,z)||
        world.contact(x,z+.14)||world.contact(x,z-.14)
      const price=ng+(narrow?step:0)
      if(known&&known.g<=price+1e-8)continue
      add(a,b,[x,z],price,node)
    }
  }
  return null
}

function entry(world,start,edges,cost){
  const link=join(world,start,edges,cost)
  if(link)return {points:[start,link.point],link}
  // A second pitch on a distant lawn avoids filling the whole approach
  // with fine cells. The smallest pitch is only for backing out of a tight
  // space, for example between the western wall and a bamboo stem.
  const {h}=estimate(start,edges,cost)
  const steps=h>9?[Math.min(.96,.48+h*.027),.54,.21,.069]:[.48+h*.027,.21,.069]
  for(const step of steps){
    const route=approach(world,start,edges,cost,step)
    if(route)return route
  }
  // A tangent slide can stop on the tip of a wedge with no straight
  // exit on the original lattice. Move only the search origin one normal
  // walking frame away. Keep the verified connecting leg in the result.
  // A pinch point can also be far from a paved route. Test the cardinal
  // directions first, then the gaps between them for angled culm contacts.
  // The eastern pine grove has some narrow, oblique openings. Test a
  // longer, finer fan only after the short fan has completely failed.
  // Each candidate is a first segment of the route, never a teleport.
  for(const [radius,directions] of [[.04,16],[.25,32]]){
    for(let j=0;j<directions;j++){
      const i=directions===16?[0,4,8,12,2,6,10,14,1,3,5,7,9,11,13,15][j]:j
      const angle=2*Math.PI*i/directions
      const offset=[start[0]+radius*Math.cos(angle),start[1]+radius*Math.sin(angle)]
      if(!clear(world,start,offset,0))continue
      const route=approach(world,offset,edges,cost,.21)
      if(route){
        route.points.unshift(start)
        return route
      }
    }
  }
  return null
}

// A route is guidance only. Never alter the live walker, camera or plan data.
// Static road edges are checked with the real stepping code on first use.
export function planner(world){
  let network
  const trees=new Map()
  return (x,z,site)=>{
    if(!site||!world.can(x,z))return []
    const start=[x,z],goal=goalOf(site)
    if(same(start,goal))return [start]
    network??=buildNetwork()
    const {nodes}=network
    const edges=network.access[precinct(start)]
    const end=nodes.find(n=>same(n.p,goal))
    if(!end||!world.can(...goal))return []
    for(;;){
      if(!trees.has(end))trees.set(end,tree(nodes,end))
      const {cost,next}=trees.get(end)
      const route=entry(world,start,edges,cost)
      if(!route)return []
      const {points}=route
      let leg=route.link
      while(leg){
        const {to,edge}=leg
        if(edge.clear===undefined){
          const p={x:edge.a.p[0],z:edge.a.p[1]}
          const q={x:edge.b.p[0],z:edge.b.p[1]}
          world.move(p,edge.b.p[0]-p.x,edge.b.p[1]-p.z)
          world.move(q,edge.a.p[0]-q.x,edge.a.p[1]-q.z)
          edge.clear=same([p.x,p.z],edge.b.p)&&same([q.x,q.z],edge.a.p)
        }
        if(!edge.clear)break
        points.push(to.p)
        leg=next[to.id]
      }
      if(!leg){
        const path=points.filter((p,i)=>!i||!same(points[i-1],p)).map(p=>[...p])
        path[path.length-1]=[...goal]
        return path
      }
      trees.clear()
    }
  }
}
