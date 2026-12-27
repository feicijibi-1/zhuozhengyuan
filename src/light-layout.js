// Shared X,Z,Y storage for the calibrated estate fields. One GPU lookup
// covers the core and the extension, with no overlapping texture samplers.
export const layouts=[
  [-128,-76,50,196],
  [-62,-44,44,126],
  [-.75,-.75,7.25,11.25]
]
export const spans=layouts.map(([a,b,c,d])=>2*(d-a+c-b))
export const outerCount=spans.reduce((n,d)=>n*d,1)
export const probeCount=outerCount/8

// Each patch has a 128 x 90 m footprint. The overlap permits the core of
// each sample neighbourhood to see beyond the eventual stitching line.
export const patches=Array.from({length:9},(_,i)=>({
  id:i,left:[-136,-30,76][i%3],top:[-70,-14,42][Math.floor(i/3)]
}))
export function axisSamples(dim,scale=1){
  const [a,b,c]=layouts[dim]
  return Array.from({length:spans[dim]/scale},(_,i)=>{
    const n=(i+.5)*scale
    const start=2*(b-a),stop=start+4*(c-b)
    if(n<start)return [a+n/2,2]
    if(n<stop)return [b+(n-start)/4,1]
    return [c+(n-stop)/2,2]
  })
}
export function toGrid(value,dim){
  const [a,b,c]=layouts[dim]
  return 2*(value-a+Math.min(c-b,Math.max(0,value-b)))
}
export const gridShader=`
  vec3 gardenGrid(vec3 p) {
    vec3 fine=clamp(p-vec3(-76.,-44.,-.75),vec3(0.),vec3(126.,88.,8.));
    return 2.*(p+vec3(128.,62.,.75)+fine)/vec3(${spans.map(n=>n+'.').join(',')});
  }
`
