import {WalkWorld} from '../src/movement.js'
import {partitions,extraSites,extraPaths,extraBridges,paths,inside,extraPonds,west,central,floorAt,routeDistance,passages,estateBuildings} from '../src/plan.js'
import assert from 'node:assert/strict'
const w=new WalkWorld()
for(const [x,z,a,b] of partitions)w.box((x+a)/2,(z+b)/2,Math.abs(a-x)||.46,Math.abs(b-z)||.46)
const errors=[]
const ok=(x,z)=>w.can(x,z)
for(const [id,route] of [...extraPaths,...extraBridges.map(b=>b[0]),...paths].entries())
 for(let j=1;j<route.length;j++){
  const [x,z]=route[j-1],[a,b]=route[j]
  const n=Math.ceil(Math.hypot(x-a,z-b)*20)
  for(let i=0;i<=n;i++){
   let u=x+(a-x)*i/n,v=z+(b-z)*i/n
   if(!ok(u,v)){errors.push([id,j,route[j-1],route[j],Math.round(u*10)/10,Math.round(v*10)/10,w.contact(u,v)?'wall':'water']);break}
  }
 }
for(const s of extraSites){
 for(const [key,p] of [['view',s.view],['visit',s.visit]])if(!ok(p[0],p[1]))errors.push([s.id,key,...p])
}
for(const p of [central,west,...extraPonds]){
 const [l,t]=p[0]
 for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
   const a=p[i],b=p[(i+1)%p.length],c=p[j],d=p[(j+1)%p.length]
   const area=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x)
   if(area(a,b,c)*area(a,b,d)<0&&area(c,d,a)*area(c,d,b)<0)errors.push(['crossed contour',l,t,a,b,c,d])
 }
}
console.log(JSON.stringify(errors))
console.log(extraSites.length,'new destinations',estateBuildings.length,'buildings',passages.length,'internal gates')
assert.equal(errors.length,0)
