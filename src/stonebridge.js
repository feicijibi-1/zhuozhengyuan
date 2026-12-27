// Water bridges are built between sections normal to the path. At each turn
// the section follows the angle bisector, including the cap below the joint.
import * as T from 'three'
import {bridge,northBridge,rainbow,waterY} from './plan.js'
import {rng} from './textures.js'

const {abs,cos,sin,hypot,PI}=Math
const {smoothstep}=T.MathUtils
const pavilionHalf=3.7*cos(PI/6),edgeWidth=.218
export const pavilionTileRadius=(pavilionHalf-edgeWidth)/cos(PI/6)
const vector=(a,b)=>{
  const x=b[0]-a[0],z=b[1]-a[1],d=hypot(x,z)
  return [x/d,z/d]
}
const shift=(a,v,t)=>[a[0]+v[0]*t,a[1]+v[1]*t]
const right=([x,z])=>[-z,x]
const product=(a,b)=>a[0]*b[0]+a[1]*b[1]
const mix=(a,b,f)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]
function bisector(u,v){
  const k=1/(1+product(u,v))
  return [-(u[1]+v[1])*k,(u[0]+v[0])*k]
}
function rectangle(c,u,l,w){
  const n=right(u),a=shift(c,u,-l*.5),b=shift(c,u,l*.5)
  return [shift(a,n,-w*.5),shift(b,n,-w*.5),shift(b,n,w*.5),shift(a,n,w*.5)]
}
function cap(c,u,length,width){
  // Rounded ends of the transverse stone project beyond both slab edges.
  const p=[],r=width*.5,steps=11
  for(let k=0;k<2;k++)for(let j=0;j<=steps;j++){
    const a=(k-.5+j/steps)*PI
    const x=(k?-1:1)*(length*.5-r)+r*cos(a)
    p.push(shift(shift(c,u,x),right(u),r*sin(a)))
  }
  return p
}
function sections(line){
  const axes=line.slice(1).map((b,i)=>vector(line[i],b))
  return line.map((center,i)=>{
    const a=axes[Math.max(0,i-1)],b=axes[Math.min(axes.length-1,i)]
    return {center,axis:b,cross:bisector(a,b),bend:abs(product(a,b))<.99}
  })
}
function strip(a,b,from,to){
  return [shift(a.center,a.cross,from),shift(b.center,b.cross,from),
    shift(b.center,b.cross,to),shift(a.center,a.cross,to)]
}

function batch(){
  const xyz=[],normal=[],uv=[],colors=[],clearances=[],weather=[],indices=[]
  const p=new T.Vector3(),q=new T.Vector3(),n=new T.Vector3()
  const plain=[1,1,1,1]
  const value=x=>Math.max(0,Math.min(255,Math.round(x*255)))
  function triangle(a,b,c){
    p.subVectors(b.point,a.point)
    q.subVectors(c.point,a.point)
    n.crossVectors(p,q)
    if(n.lengthSq()<1e-18)return
    n.normalize()
    for(const v of [a,b,c]){
      // Reuse vertices within the same tangent plane. At a dressed arris
      // both faces retain their own normals, UVs and specular response.
      if(v.last!==undefined){
        const j=3*v.last
        const align=n.x*normal[j]+n.y*normal[j+1]+n.z*normal[j+2]
        if(align>32765){
          indices.push(v.last)
          continue
        }
      }
      v.last=xyz.length/3
      indices.push(v.last)
      xyz.push(v.point.x,v.point.y,v.point.z)
      normal.push(Math.round(n.x*32767),Math.round(n.y*32767),Math.round(n.z*32767))
      uv.push(v.u,v.v)
      colors.push(value(v.r),value(v.g),value(v.b))
      for(const d of v.clearances??plain)clearances.push(Math.max(0,Math.round(d*2048)))
      weather.push(value(v.shoulder??1),Math.round((v.seed??0)*31))
    }
  }
  function finish(){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geo.setAttribute('normal',new T.Int16BufferAttribute(normal,3,true))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setAttribute('color',new T.Uint8BufferAttribute(colors,3,true))
    geo.setAttribute('stoneJoints',new T.Uint16BufferAttribute(clearances,4))
    geo.setAttribute('stoneShade',new T.Uint8BufferAttribute(weather,2,true))
    geo.setIndex(indices)
    return geo
  }
  return {triangle,finish}
}

export function stoneBridges(){
  const blocks=batch(),flags=batch(),seats=[],landings=[]
  const random=rng(328726)
  const deck=.12,soffit=-.048
  const pick=(a,b)=>a+(b-a)*random()
  const colour=(hex,light=1)=>new T.Color(hex).multiplyScalar(light)

  function stone(corners,top,bottom,tint,kind,bevel=.006,gap=.002,lane=null){
    const flag=kind==='slab'
    const segments=corners.map((p,i)=>vector(p,corners[(i+1)%corners.length]))
    const joins=segments.map((v,i)=>bisector(segments.at(i-1),v))
    const rim=[]
    const axis=segments[corners.length>4?corners.length/2-1:0],span=right(axis)
    const ends=kind==='cap'?corners.map(p=>product(p,axis)):null
    const near=ends?Math.min(...ends):0,far=ends?Math.max(...ends):0
    const seed=random()*8,flip=random()<.5,mirror=random()<.5
    const scale=1/(1.93+.36*random())
    const limits=segments.map((u,i)=>({axis:right(u),c:corners[i]}))
    const line=lane?product(lane.origin,span):0
    const rail=kind==='rail',upright=kind==='pier'
    const detail=rng(Math.floor(seed*0x10000000))
    const gauge=detail()*.0015-.00075
    const cut=corners.map(()=>.004+.006*detail()+.018*detail()**6)
    // Only a shared edge needs mortar. Flush the outer flank with the
    // standing footprint so no thin strip of bedding projects into space.
    const margins=corners.map((p,i)=>{
      const q=corners[(i+1)%corners.length]
      const edge=abs(product(mix(p,q,.5),span)-line)
      return lane&&abs(edge-lane.width*.5)<1e-6?0:gap+gauge*.58
    })
    const faces=corners.map((p,i)=>{
      const a=segments.at(i-1),b=segments[i],u=margins.at(i-1),v=margins[i]
      if(u===v)return shift(p,joins[i],u)
      const det=a[0]*b[1]-a[1]*b[0]
      return [p[0]+(b[0]*u-a[0]*v)/det,p[1]+(b[1]*u-a[1]*v)/det]
    })
    const streak=(x,z)=>.012*sin(x*6.3+z*8.9)+.006*sin(x*18.6-z*14.3)+.003*cos(x*51.3+z*44.8)
    function vertex(p,y,run,shade){
      const [x,z]=p
      const side=run!==null
      // Work in metres, aligned with the saw cut. Mitering a flag changes
      // neither the size of the stone grains nor the direction of abrasion.
      const u=((run??product(p,axis))+seed)*scale*(flip?1:-1)
      const v=((side?y:product(p,span))+seed*1.45)*scale*(mirror?1:-1)
      const clearances=corners.length===4?limits.map(({axis:n,c})=>(x-c[0])*n[0]+(z-c[1])*n[1]):null
      const shoulder=lane?Math.min(1,lane.width*.5-Math.abs(product(p,span)-line)):1
      const tide=y-waterY-streak(x,z)
      const damp=1-smoothstep(tide,.012,.216)
      const patina=.53+.26*cos(x*2.1+z*3.2+seed)+.2*sin(x*9.4-z*5.3+seed)
      const algae=(1-smoothstep(tide,.026,.083))*(.2+.8*patina)
      const stain=.52*damp+(side?.079*patina:.03)+(flag&&side?.062*(1-smoothstep(y,bottom,top)):0)
      let light=shade
      if(kind==='post')light*=.49+.51*sin(PI*(y-bottom)/(top-bottom))
      if(rail)light*=.75+.25*smoothstep(y,bottom,top)
      if(flag&&side)light*=.81
      if(ends&&!side&&y===top){
        const t=product(p,axis)
        light*=1-.32*smoothstep(Math.min(t-near,far-t),.028,.152)
      }
      return {point:new T.Vector3(x,y,z),u,v,clearances,seed,shoulder,
        r:tint.r*light*(1-.92*stain-.21*algae),g:tint.g*light*(1-.84*stain-.105*algae),
        b:tint.b*light*(1-.96*stain-.265*algae)}
    }
    function edgeAt(i,t,chip=0){
      const next=(i+1)%segments.length
      const face=mix(faces[i],faces[next],t)
      const n=mix(joins[i],joins[next],t)
      const worn=bevel*(.49+detail()*.93)+chip
      return {lip:shift(face,n,worn),face,worn}
    }
    for(let i=0;i<corners.length;i++){
      const a=corners[i],b=corners[(i+1)%corners.length]
      const length=hypot(b[0]-a[0],b[1]-a[1])
      const count=Math.max(1,Math.ceil(length/(upright?.28:rail?.46:flag?.62:.7)))
      // A short diagonal closes each arris. Work on the already inset edge
      // so joints at 45-degree bends cannot fold across the adjacent stone.
      const soft=corners.length===4
      const first=edgeAt(i,0),last=edgeAt(i,1)
      const start=soft?cut[i]/length:0
      const end=1-(soft?cut[(i+1)%corners.length]/length:0)
      function clipped(t){
        return {lip:mix(first.lip,last.lip,t),
          face:mix(first.face,last.face,t),worn:first.worn*(1-t)+last.worn*t}
      }
      rim.push(clipped(start))
      for(let j=1;j<count;j++){
        const t=(j+.24*detail()-.12)/count
        if((flag||rail)&&detail()<.215){
          // Part of the bevel has flaked away. The cut stays inside the
          // solid and opens back onto the joint, with no separate shard.
          rim.push(edgeAt(i,t-(.016+.067*detail())/length))
          rim.push(edgeAt(i,t,.005+.01*detail()))
          rim.push(edgeAt(i,t+(.022+.039*detail())/length))
        }else rim.push(edgeAt(i,t))
      }
      if(soft)rim.push(clipped(end))
    }
    const lid=flag?flags:blocks
    function profile(r,edge){
      const face=(y,shade)=>vertex(r.face,y,edge,shade)
      const points=[vertex(r.lip,bottom,edge,.48),face(bottom+bevel,.69)]
      if(upright){
        // A darker submerged zone, broken algae band and pale mineral rim.
        // No transparent decal or coplanar sheet is needed at the waterline.
        const h=waterY+streak(...r.face)
        points.push(face(h+.018,.72),face(h+.053,.84),
          face(h+.066,1.13),face(h+.109,.92))
      }else if(kind==='post'){
        points.push(face(bottom+.045,.92),face((top+bottom)*.5,1),face(top-.044,.92))
      }else if(rail)points.push(face(top-.035,1))
      // A chip can be wide but the bed below its bevel is never exposed
      // across the face. Keep clearance even on the lowest settled stone.
      const depth=flag?Math.min(r.worn,.00725):r.worn
      points.push(face(top-depth,.89))
      if(flag||rail){
        // A second facet catches raking light along the hand-worn edge.
        const arc=1-Math.SQRT1_2
        points.push(vertex(mix(r.face,r.lip,arc),top-depth*arc,edge,1.045))
      }
      points.push(vertex(r.lip,top,edge,1))
      return points
    }
    // Unroll the perimeter as a continuous strip, including the circular
    // end of the projecting cap. Each face keeps its own geometric normal.
    let run=0,q=profile(rim[0],0)
    for(let i=0;i<rim.length;i++){
      const a=rim[i],b=rim[(i+1)%rim.length]
      run+=hypot(b.face[0]-a.face[0],b.face[1]-a.face[1])
      const s=profile(b,run)
      for(let j=0;j<q.length-1;j++){
        blocks.triangle(q[j],q[j+1],s[j+1])
        blocks.triangle(q[j],s[j+1],s[j])
      }
      q=s
    }
    // Long, narrow caps can have tiny non-convex nicks. Tessellate these
    // explicitly rather than forming a fan across a chipped edge.
    const shape=rim.map(({lip})=>new T.Vector2(...lip))
    const triangles=T.ShapeUtils.triangulateShape(shape,[])
    const upper=rim.map(r=>vertex(r.lip,top,null,.973))
    const lower=rim.map(r=>vertex(r.lip,bottom,null,.47))
    for(const [a,b,c] of triangles){
      lid.triangle(upper[a],upper[c],upper[b])
      blocks.triangle(lower[a],lower[b],lower[c])
    }
    if(flag){
      seats.push({top,accept(x,z){
        return limits.every(({axis,c})=>(x-c[0])*axis[0]+(z-c[1])*axis[1]>.084)
      }})
    }
  }

  function backing(shape){
    // The mortar is recessed but fills the entire standing footprint, even
    // on a shore-side end where a visitor can step up directly along a joint.
    const v=shape.map(([x,z])=>({point:new T.Vector3(x,deck-.009,z),u:x,v:z,r:.135,g:.128,b:.104}))
    blocks.triangle(v[0],v[2],v[1])
    blocks.triangle(v[0],v[3],v[2])
  }

  function pier(row,width){
    const {center,cross}=row
    const len=hypot(...cross),u=[cross[0]/len,cross[1]/len],span=width*len
    const capHeight=.115
    stone(cap(center,u,span+.28,.366),soffit+.001,soffit-capHeight,
      colour(0xc5bfaf,pick(.9,1)),'cap',.008,.001)
    const n=Math.max(2,Math.round(span/.83)),w=(span-.26)/n
    for(let i=0;i<n;i++){
      const m=shift(center,u,(i+.5-n*.5)*w)
      stone(rectangle(m,u,w,.295),soffit-capHeight+.002,-1.09,
        colour(0xb7b4ab,pick(.75,.93)),'pier',.009,.0016)
    }
  }
  function lowRail(rows,width){
    const beam=.16,center=width*.5-.1
    const lower=deck+.204,upper=lower+.155
    for(const hand of [-1,1]){
      const v=hand*center
      for(let i=1;i<rows.length;i++){
        const a=rows[i-1],b=rows[i]
        const p=strip(a,b,v-beam*.5,v+beam*.5)
        stone(p,upper,lower,colour(0xc5beb9,pick(.8,1.025)),'rail',.0065,.0021)
      }
      for(const [i,row] of rows.entries()){
        const {center:p,cross,axis}=row
        const m=shift(p,cross,v)
        const corner=i===0 || i===rows.length-1
        const support=corner?shift(m,axis,(i===0?1:-1)*.111):m
        stone(rectangle(support,axis,row.bend?.151:.204,row.bend?.151:.158),lower+.001,deck-.002,
          colour(0xcabfb0,pick(.77,.94)),'post',.005,.001)
      }
    }
  }
  function lay(line,width,style){
    const rows=sections(line)
    const n=style==='covered'?7:5
    const edges=Array.from({length:n+1},(_,j)=>width*(j/n-.5)+
      (j===0||j===n?0:(j===1?.022:j===n-1?-.021:0)+pick(-.014,.014)))
    for(let i=1;i<rows.length;i++){
      let a=rows[i-1],b=rows[i]
      backing(strip(a,b,-width*.5,width*.5))
      if((i===1&&style!=='east') || (i===rows.length-1&&style!=='west')){
        // At the covered walk the traffic crosses the bridge axis. The
        // landing is set along the corridor and ends at its pebble border.
        // Elsewhere one transverse sill closes the ends of the long flags.
        const atStart=i===1,row=atStart?a:b
        const run=style==='west'?2.45:style==='covered'?.37:.31
        const dir=vector(a.center,b.center)
        const stop=shift(row.center,dir,atStart?run:-run)
        landings.push({style,dir,width,run,center:mix(row.center,stop,.5)})
        if(atStart)a={...a,center:stop}
        else b={...b,center:stop}
      }
      for(let j=0;j<n;j++){
        const shoulder=Math.abs((2*j+1)/n-1)
        const tint=colour(0xdfe3e7,pick(.8,1.065)*(1-.11*shoulder))
        const tone=.042*sin(j*7.8+i*13.7)
        tint.r*=1+tone
        tint.b*=1-tone
        const top=style==='covered'?deck:deck+pick(-.0012,.0007)
        stone(strip(a,b,edges[j],edges[j+1]),top,soffit,tint,'slab',.0048,.00235,{origin:a.center,width})
      }
    }
    for(let i=1;i<rows.length-1;i++)pier(rows[i],width)
    if(style==='west')lowRail(rows.slice(1),width)
    if(style==='east')lowRail(rows.slice(0,-1),width)
  }
  const [westEnd,westTurn,southTurn,elbow,northTurn,center,eastEnd]=bridge
  lay([[westEnd[0]-1.125,0],[-30.9,0],[-27.96,0],westTurn,southTurn,[-22.54,4],[-19.52,4],
    elbow,[-17,1.09],northTurn,[center[0]-pavilionHalf,-2]],2.25,'west')
  lay([[center[0]+pavilionHalf,-2],[-3.33,-2],[.3,-2],[eastEnd[0]+1.125,-2]],2.25,'east')
  lay([[7,northBridge[0][1]+1.05],[7,-18],northBridge[1],northBridge[2],[10,-25.3],[10,-28.7],
    [10,northBridge.at(-1)[1]-1.05]],2.1,'north')
  lay([[rainbow[0][0]-1.6,23],[-22,23],[-18,23],[-14,23],[-10,23],[rainbow[1][0]+1.6,23]],3.2,'covered')
  // Each landing bears on a stone ledge keyed into the hexagonal plinth.
  // Its walls step back under the cap, independently of the flat paving.
  for(const side of [-1,1]){
    const c=shift(center,[1,0],side*pavilionHalf)
    stone(cap(c,[0,1],2.505,.43),soffit+.001,-.193,
      colour(0xc5bdac,.95),'cap',.008,.001)
    for(const d of [-.727,0,.727]){
      stone(rectangle(shift(c,[0,1],d),[0,1],.727,.326),-.191,-.925,
        colour(0xb2afa3,pick(.78,.94)),'pier',.01,.0016)
    }
  }
  for(const {style,dir,width,run,center:c} of landings){
    const split=style==='west'?[0,.274,.755,1.23,1.69,2.154,run]:[0,run]
    for(let j=1;j<split.length;j++){
      const w=split[j]-split[j-1],offset=split[j]-.5*(w+run)
      const shape=rectangle(shift(c,dir,offset),right(dir),width,w)
      const lane=style==='west'?{origin:c,width:run}:null
      const hue=style==='covered'?0xd1cec4:0xcaccc6
      stone(shape,deck,soffit,colour(hue,pick(.876,1.073)),'slab',.008,.0021,lane)
    }
  }
  // One dressed perimeter course keeps the small square tiles back from
  // the open edge. On the two approaches the threshold spans the complete
  // bridge width. The other four faces close with a 60-degree miter.
  for(let k=0;k<6;k++){
    const n=[cos(k*PI/3),sin(k*PI/3)],u=right(n)
    const door=k%3===0
    const cuts=door?[-1.85,-1.125,1.125,1.85]:[-1.85,-.605,.65,1.85]
    const edge=(i,inset)=>{
      const d=cuts[i]*(i===0||i===3?1-inset/pavilionHalf:1)
      return shift(shift(center,n,pavilionHalf-inset),u,d)
    }
    for(let j=1;j<cuts.length;j++){
      const shape=[edge(j-1,0),edge(j,0),edge(j,edgeWidth),edge(j-1,edgeWidth)]
      backing(shape)
      const walk=door&&j===2
      const lane=walk?null:{origin:center,width:2*pavilionHalf}
      stone(shape,deck,.011,colour(0xd5d8d8,pick(.91,1.04)),'slab',.006,.0021,lane)
    }
  }
  return {structure:blocks.finish(),floor:flags.finish(),seats}
}
