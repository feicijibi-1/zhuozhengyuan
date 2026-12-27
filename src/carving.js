import * as T from 'three'

// The original 2.70 × 3 m open bay in garden_joinery.py contains a scroll
// 91 mm deep. Seat the paired raised veins just inside its two faces. The
// decoration shares the same transform as the underlying carved timber.
export function bracketCarving(){
  const positions=[],colors=[],indices=[]
  const palette=new Map()
  function vertex(u,v,depth,paint){
    if(!palette.has(paint))palette.set(paint,new T.Color(paint))
    const {r,g,b}=palette.get(paint)
    colors.push(r,g,b)
    positions.push(u,v,depth)
    return colors.length/3-1
  }
  function face(a,b,c,out){
    const x=positions[a*3],y=positions[a*3+1]
    const area=(positions[b*3]-x)*(positions[c*3+1]-y)-(positions[b*3+1]-y)*(positions[c*3]-x)
    if(area*out>0)indices.push(a,b,c)
    else indices.push(c,b,a)
  }
  function connect(previous,row,out,closed){
    for(let j=closed?0:1;j<row.length;j++){
      const i=(j+row.length-1)%row.length
      face(previous[i],previous[j],row[j],out)
      face(previous[i],row[j],row[i],out)
    }
  }
  for(const sign of [-1,1]){
    const point=(u,v,d,color)=>vertex(sign*(1.35-u),3-v,d,color)
    function vein(points,out,accent){
      let previous
      for(const [i,[u,v,r]] of points.entries()){
        const a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)]
        const du=b[0]-a[0],dv=b[1]-a[1],k=r/Math.hypot(du,dv)
        const row=[
          point(u-k*dv,v+k*du,out*.044,0x311b14),
          point(u,v,out*(.046+r*.67),accent),
          point(u+k*dv,v-k*du,out*.044,0x3e2118)
        ]
        if(previous)connect(previous,row,out,false)
        previous=row
      }
    }
    const turn=[
      [.112,.548,.001],[.16,.493,.009],[.213,.425,.011],[.261,.359,.012],
      [.321,.31,.012],[.388,.281,.012],[.458,.266,.012],[.515,.272,.012],
      [.534,.303,.01],[.513,.325,.009],[.493,.327,.007],[.464,.312,.001]
    ]
    vein(turn,1,0x9d613b)
    vein(turn,-1,0x885033)
    vein([[.27,.335,.001],[.293,.303,.009],[.342,.268,.011],
      [.39,.251,.009],[.461,.242,.001]],1,0x875739)

    // A five-lobed boss sits on the existing tapered brass octagon. Its
    // stepped rim, recessed leaves and heart are modelled in millimetres.
    let last
    for(const [radius,rise,delta,high,low] of [
      [31,45,0,0x42271b,0x42271b],[31,50,0,0x966235,0x8d5c33],
      [27,52,0,0x674428,0x60351c],[16,54,10,0xa4753e,0x422115],
      [12,61,6,0xdaaa5e,0x5e3721],[7,58,0,0x704023,0x50311b]
    ]){
      const row=[]
      for(let i=0;i<20;i++){
        const a=i*Math.PI/10
        const lobe=(1+Math.cos(5*a))/2,r=(radius+lobe*delta)/1000
        row.push(point(.215+Math.sin(a)*r,.376-Math.cos(a)*r,
          (rise+lobe*delta*.33)/1000,lobe>.42?high:low))
      }
      if(last)connect(last,row,1,true)
      last=row
    }
    const center=point(.215,.376,.066,0xf1c47f)
    for(let i=0;i<20;i++)face(last[i],last[(i+1)%20],center,1)
  }
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}
