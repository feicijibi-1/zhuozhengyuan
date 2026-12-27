// Unrotated Blender metres. Each bay is a supporting line of the column
// polygon, with a positive distance outside. Co-linear bays share a plane.
// Each upper floor in this library is a parallel setback of the first.
function planes(points){
  const result=[]
  for(let i=0;i<points.length;i++){
    const [x,z]=points[i],[u,v]=points[(i+1)%points.length]
    const side=Math.hypot(u-x,v-z)
    if(!(side>.01))throw Error('Degenerate column bay')
    const a=(z-v)/side,b=(u-x)/side,c=x*a+z*b
    if(points.some(([px,pz])=>px*a+pz*b>c+1e-5))throw Error('Non-convex column grid')
    if(!result.some(([s,t])=>Math.hypot(s-a,t-b)<1e-5))result.push([a,b,c])
  }
  if(result.length<3||result.length>8)throw Error('Unexpected number of facade planes')
  return result
}
export function eaveGrid(levels){
  if(!levels.length||levels.length>2)throw Error('Unexpected number of storeys')
  const lower=planes(levels[0].points),upper=levels[1]?planes(levels[1].points):lower
  const grid=new Float32Array(8*4)
  for(let i=0;i<8;i++){
    const [a,b,c]=lower[i%lower.length]
    const other=upper.find(([s,t])=>Math.hypot(s-a,t-b)<1e-5)
    if(!other)throw Error('Upper grid orientation differs from lower storey')
    grid.set([a,b,c,other[2]],4*i)
  }
  return {grid,height:levels[1]?.base??100}
}
