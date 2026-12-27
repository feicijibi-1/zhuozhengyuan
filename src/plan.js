import {bankHeight} from './relief.js'
import {worldBounds,extraPonds,extraSites,arrival,onNewBridge,isPlatform,routeDistance} from './estate.js'
export * from './estate.js'
export const bounds = [-72, -42, 46, 42]
export const waterY = -0.36
export const stoneSites=[[8.65,30.68,-.53],[-44.2,22.25,-2.88]]
export const central = [[-31,-6],[-30,-12],[-27,-16],[-28,-21],[-25,-24],[-20,-22],[-16,-23],[-12,-27],[-5,-29],[3,-28],[10,-29],[15,-26],[24,-26],[26,-22],[31,-19],[32,-13],[36,-9],[35,-3],[32,2],[32,7],[25,10],[19,11],[14,15],[6,16],[1,15],[-4,16],[-9,14],[-12,17],[-11,23],[-12,30],[-16,33],[-20,32],[-21,28],[-20,21],[-20,18],[-23,15],[-29,12],[-29,8],[-31,4],[-30,0]]
export const west = [[-68,-17],[-65,-25],[-56,-27],[-53,-24],[-54,-13],[-51,-8],[-46,-7],[-44,-2],[-45,4],[-48,10],[-54,12],[-60,11],[-63,6],[-68,3],[-66,-6],[-72,-8],[-76,-5],[-82,6],[-80,14],[-85,20],[-91,22],[-97,17],[-100,4],[-96,-3],[-98,-12],[-93,-24],[-81,-30],[-75,-24],[-74,-15]]
export const island = [[-1,-3],[1,-8],[0,-13],[4,-17],[8,-19],[13,-18],[17,-14],[19,-9],[17,-6],[16,-2],[12,1],[8,2],[5,1],[2,2],[-1,0]]
// The creek runs between two rocky islets. The north path follows its west
// bank, with a short stepped crossing to the smaller eastern summit.
export const islets=[
  [...island.slice(0,5),[8.82,-16.1],[8.55,-12.3],[8.52,-8.1],[8.77,-5.4],[8.24,-2.1],...island.slice(12)],
  [[10.56,-18.49],...island.slice(6,12),[9.47,1.63],[9.63,-2.7],[10.28,-6.2],[9.71,-9.3],[9.94,-12.9]]
]
export const hills=[
  {id:'xuexiang',name:'雪香云蔚亭',x:2.32,z:-9.4,high:1.69,sign:1,a:1.7,b:1.5,steps:10,end:6.48,low:.01},
  {id:'daishuang',name:'待霜亭',x:13.85,z:-9.4,high:2.06,sign:-1,a:1.95*Math.cos(Math.PI/6),b:1.95,steps:11,end:9.61,low:.12}
]
export function hillFloor(x,z){
  if(z< -11.36||z> -7.44||x<.6||x>15.55)return null
  const v=Math.abs(z+9.4)
  if(v<=.84&&x>=7.62&&x<=9.61)return .12
  for(const h of hills){
    const u=(x-h.x)*h.sign
    if(Math.abs(u)<=h.a&&(h.sign>0?v<=h.b:.5*Math.abs(u)+.866025404*v<=h.a))return h.high
    const d=(h.end-h.x)*h.sign
    if(u>h.a&&u<=d&&v<=(h.sign>0?.782:.706)){
      // Use the pitch line through the tread centres as the walking surface.
      return h.low+(h.high-h.low)*(d-u)/(d-h.a)
    }
  }
  return null
}
export const ponds = [central, west,...extraPonds]
export const bridge = [[-34,0],[-25,0],[-25,4],[-17,4],[-17,-2],[-10,-2],[4,-2]]
// The physical bridge axis goes through a stone table. Walk around it on deck.
export const bridgeWalk = [...bridge.slice(0,5),[-11.48,-2],[-11,-2.94],[-10,-2.94],[-9,-2.94],[-8.52,-2],bridge.at(-1)]
export const northBridge = [[7,-15],[7,-22],[10,-22],[10,-31]]
export const rainbow = [[-23,23],[-9,23]]
export const bridges = [[bridge,2.25],[northBridge,2.1],[rainbow,3.2]]
// Platform footprints. Final field is the walking surface height.
export const decks = [[5,21,18,14,.12],[-21,-25,15,10.5,.12],[-25,13,5.8,12,.12],[-54,17,17,13,.12],[-10,-2,6.6,6.6,.12]]
export const paths = [
  [[-34,15],[-34,-25],[-21,-25],[-21,-34],[-14,-31],[1,-34],[10,-31],[26,-31],[35,-24],[40,-8],[38,6],[33,13],[24,17],[15,22],[5,22],[-6,22],[-9,23]],
  [[-23,23],[-28,23],[-34,15],[-34,13],[-25,13]],
  [[-34,-6],[-42,-6],[-42,7],[-44,17],[-54,17]],
  [[-54,17],[-64,16],[-69,8],[-69,-4]],
  [[4,-2],[7,-6],[7,-15]],
  [[5,22],[5,34],[19,34],[24,17]],
]
export const eastCourt={name:'梧竹幽居',x:39.55,z:11.6,view:[40.55,11.6,20.55,8.46,.054]}
export const eastApproach=[[34,11.6],[eastCourt.x,eastCourt.z]]
export const eastBase=[
  [eastCourt.x,eastCourt.z,4.98,4.98,.12],
  [36.11,eastCourt.z,1.9,1.8,.12]
]
export function onTerrace(x,z,pad=0){
  return x>35-pad&&Math.abs(z-eastCourt.z)<2.6+pad&&
    eastBase.some(([u,v,w,d])=>x>=u-w*.5-pad&&x<=u+w*.5+pad&&z>=v-d*.5-pad&&z<=v+d*.5+pad)
}
export const originalSites = [
  {name:'远香堂',x:5,z:22,view:[5,34,5,22,.18]},
  {name:'小飞虹',x:-16,z:23,view:[-5.4,23,-16,23,.12]},
  {name:'香洲',x:-25,z:13,view:[-29,22,-25,13,.24]},
  {name:'荷风四面亭',x:-10,z:-2,visit:[-10,-2.94],view:[-17,-2,-10,-2,.2]},
  {name:'见山楼',x:-21,z:-25,view:[-29,-15,-21,-25,.22]},
  {name:'卅六鸳鸯馆',x:-54,z:17,view:[-42,7,-54,17,.15]},
  ...hills.map(h=>({name:h.name,x:h.x,z:h.z,view:[h.sign>0?9.03:6.93,h.z,h.x,h.z,h.sign>0?.307:.322]}))
]
export const sites=[...originalSites,eastCourt,...extraSites]
export const start=arrival
export const bridgeStart = [-24.7,4,-10,-3,.055]
export function orientation([x,z,tx,tz,pitch=0]) { return [x,z,Math.atan2(x-tx,z-tz),pitch] }
export function inside(poly,x,z){
  let odd=false
  for(let i=0,j=poly.length-1; i<poly.length; j=i++){
    const a=poly[i], b=poly[j]
    if((a[1]>z)!=(b[1]>z) && x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]) odd=!odd
  }
  return odd
}
const limits=extraPonds.map(p=>{const u=p.map(v=>v[0]),v=p.map(v=>v[1]);return [Math.min(...u),Math.max(...u),Math.min(...v),Math.max(...v),p]})
export function inPond(x,z){
  if(x< -39)return inside(west,x,z)
  if(x<37&&z<34&&inside(central,x,z)&&!islets.some(p=>inside(p,x,z)))return true
  for(const [l,r,t,b,p] of limits)if(x>=l&&x<=r&&z>=t&&z<=b&&inside(p,x,z))return true
  return false
}
export const spans = bridges.flatMap(([line,width])=>line.slice(1).map(([x,z],i)=>{
  const [a,b]=line[i]
  return [(x+a)/2,(z+b)/2,Math.abs(x-a)+width,Math.abs(z-b)+width,.12]
}))
export const surfaces = [...decks.slice(0,-1),...spans]
export const pavilion = Array.from({length:6},(_,i)=>[-10+3.7*Math.sin(i*Math.PI/3),-2+3.7*Math.cos(i*Math.PI/3)])
export function onDeck(x,z,pad=0){
  if((x< -38+pad||x>46-pad||z>34-pad)&&(isPlatform(x,z,pad)||onNewBridge(x,z,pad)))return true
  const dx=Math.abs(x+10),dz=Math.abs(z+2)
  if(dx<=3.7*.8660254+pad && .5*dx+.8660254*dz<=3.7*.8660254+pad)return true
  return surfaces.some(([a,b,w,d])=>Math.abs(a-x)<=w/2+pad&&Math.abs(b-z)<=d/2+pad)
}
export function floorAt(x,z) {
  if(x<worldBounds[0]||x>194||z<worldBounds[1]||z>122)return null
  const hill=hillFloor(x,z)
  if(hill!==null)return hill
  if(onDeck(x,z)||onTerrace(x,z)) return .12
  return inPond(x,z)?null:bankHeight(x,z)
}
export function pathDistance(x,z) {
  let best=routeDistance(x,z)
  for(const line of paths)for(let i=1;i<line.length;i++){
    const [a,b]=line[i-1], dx=line[i][0]-a, dz=line[i][1]-b
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)))
    best=Math.min(best,Math.hypot(x-a-dx*t,z-b-dz*t))
  }
  return best
}
