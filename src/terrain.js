import {lawns} from './relief.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {stoneBridges,pavilionTileRadius} from './stonebridge.js'
import {ponds,islets,gardenBounds as bounds,decks,paths,bridge,northBridge,pathDistance,inPond,onDeck,eastBase,onTerrace,extraPaths,extraBridges,estateBuildings,bridgeSlabs} from './plan.js'
import {rng} from './textures.js'
import {surface} from './surfaces.js'
import {dressPaving,floorTiles,shadyLawn,rollingLawn} from './paving.js'
import {onFrontStone} from './estate-forecourt.js'

const outline=points=>points.map(([x,z])=>new T.Vector2(x,-z))
const shapeOf=points=>new T.Shape(outline(points))

// Thin blades have a shared root, a curving shoulder and a lighter tip. The
// distance to the actual mitred edges, rather than only to the centre line,
// keeps grass out of the outside corner of a bend.
function margins(scene,routes,beds,seats){
  const r=rng(36022),verts=[],rgb=[],tris=[]
  const greens=[0x889c48,0x6f823d,0x718736,0x908f48,0x67884a]
  const leaves=[0x997640,0xbc954d,0x94823d,0x8e6137,0x97733e,0x827d39,0x976d31]
  const pick=palette=>new T.Color(palette[Math.floor(r()*palette.length)])
  function put(x,y,z,color,value){
    verts.push(x,y,z)
    rgb.push(color.r*value,color.g*value,color.b*value)
    return verts.length/3-1
  }
  function paved(x,z,pad=0){
    let height=0
    for(const bed of beds){
      const u=x-bed.x,v=z-bed.z
      const span=bed.dx*v-bed.dz*u
      if(Math.abs(span)>bed.half+pad)continue
      const run=bed.dx*u+bed.dz*v
      if(run<bed.left*span-bed.lpad*pad||run>bed.length+bed.right*span+bed.rpad*pad)continue
      height=Math.max(height,bed.top)
    }
    return height
  }
  function tuft(x,z,h,creeping=false){
    const gap=.104
    if(onTerrace(x,z,gap)||onFrontStone(x,z,gap))return
    if(Math.abs(x+39)<.23+gap||onDeck(x,z,gap)||paved(x,z,gap)||pathDistance(x,z)<1.5+gap)return
    if(x>-.6&&x<16.6&&z>-12.8&&z<-6.4)return
    if(inPond(x,z)||inPond(x-gap,z)||inPond(x+gap,z)||inPond(x,z-gap)||inPond(x,z+gap))return
    const c=pick(greens),n=3+Math.floor(3*r())
    const low=r()<.23,phase=r()*6.28
    for(let k=0;k<n;k++){
      const angle=phase+k*2.4+r()*.6,dx=Math.cos(angle),dz=Math.sin(angle)
      const spread=r()*.021,reach=.022+r()*.054
      const a=x+spread*dx,b=z+spread*dz
      const height=h*(.46+r()*.55)*(low?.68:1)
      if(creeping){
        // Short rosettes at damp wall bases. All blades spring from below
        // the soil plane, curl upwards, and fold over a central rib.
        const blade=(t,w,l,value)=>put(a+dx*reach*t-dz*w,height*l,b+dz*reach*t+dx*w,c,value)
        const w=.009+r()*.011
        const i=put(a,-.002,b,c,.27)
        blade(.46,-w*.61,.68,.49)
        blade(.63,0,1,.99)
        blade(.46,w*.61,.7,.67)
        blade(.78,-w,.75,.7)
        blade(.78,w,.72,.53)
        blade(1,0,.68,.83)
        tris.push(i,i+1,i+2,i,i+2,i+3,i+1,i+4,i+2,i+2,i+5,i+3,
          i+4,i+6,i+2,i+2,i+6,i+5)
        continue
      }
      const w=low?.008+.008*r():.0024+.0026*r()
      const foot=low?.17:.96
      const i=put(a+w*dz*foot,-.003,b-w*dx*foot,c,.33)
      put(a-w*dz*foot,-.003,b+w*dx*foot,c,.44)
      put(a+dx*reach*.41+w*dz,height*.71,b+dz*reach*.41-w*dx,c,.99+r()*.22)
      put(a+dx*reach*.41-w*dz,height*.86,b+dz*reach*.41+w*dx,c,.68+r()*.29)
      put(a+dx*reach,height*(low?.74:1.04),b+dz*reach,c,1.03+r()*.38)
      tris.push(i,i+1,i+2,i+2,i+1,i+3,i+2,i+3,i+4)
    }
  }
  function fallen(x,y,z,heading,willow=false){
    const c=pick(leaves),a=heading+(r()-.5)*1.85
    const dx=Math.cos(a),dz=Math.sin(a),half=.037+r()*.036
    const w=(willow?.12:.155+r()*.19)*half
    const curl=.001+r()*.007,arc=(r()-.5)*.023
    const point=(t,d,h,light)=>put(x+t*half*dx-d*dz,y+h,z+t*half*dz+d*dx,c,light)
    const i=point(-1,0,.0004,.56)
    for(const t of [-.56,.07,.62]){
      const broad=w*(1-t*t)*(1-t*.11),shift=arc*(1-t*t)
      const ridge=.0024+.004*t*t
      point(t,shift-broad,.001+curl*t*t,.62+r()*.25)
      point(t,shift,ridge,1.04+r()*.31)
      // The blade rests on one edge. The vein and curled tip remain raised.
      point(t,shift+broad,t===.07?0:.001*Math.abs(t),.75+r()*.36)
    }
    point(1,0,curl,1)
    tris.push(i,i+1,i+2,i,i+2,i+3)
    for(const k of [i+1,i+4]){
      tris.push(k,k+3,k+1,k+1,k+3,k+4,k+1,k+4,k+2,k+2,k+4,k+5)
    }
    tris.push(i+7,i+10,i+8,i+8,i+10,i+9)
  }

  for(const line of routes)for(let j=1;j<line.length;j++){
    const [x,z]=line[j-1],[a,b]=line[j],length=Math.hypot(a-x,b-z)
    const dx=(a-x)/length,dz=(b-z)/length
    for(const sign of [-1,1]){
      for(let t=.42+r()*.76;t<length-.49;t+=.59+r()*1.07){
        const count=1+Math.floor(r()**2*4)
        const cx=x+t*dx,cz=z+t*dz
        for(let k=0;k<count;k++){
          const offset=(1.614+r()**2*.41)*sign,along=(r()-.5)*.5
          tuft(cx-dz*offset+dx*along,cz+dx*offset+dz*along,.04+r()*.079)
        }
        if(r()<.165){
          const count=1+Math.floor(r()*4),heading=r()*6.28
          for(let k=0;k<count;k++){
            const offset=(1.215-r()**2*.91)*sign,along=(r()-.5)*.5
            const u=cx-dz*offset+dx*along,v=cz+dx*offset+dz*along
            const top=paved(u,v)
            if(top<.009||paved(u,v,-.087)!==top||onDeck(u,v,.093)||inPond(u,v)||onFrontStone(u,v,.12))continue
            fallen(u,top,v,heading)
          }
        }
      }
    }
  }
  for(const side of [-1,1])for(let z=-41.4;z<41.35;z+=.46+r()*.78){
    if(Math.abs(z+6)<1.9)continue
    const tight=r()<.42
    for(let j=0;j<(tight?6:3);j++){
      const distance=tight?.345+r()*.113:.343+r()**2*.355
      tuft(-39+side*distance,z+.3*r(),tight?.043+r()*.052:.057+r()*.093,tight)
    }
  }
  // Debris gathers on the sheltered side of the low coping. A few leaves
  // have turned across the grain of the longer, prevailing fall.
  for(const [x,z,dx,dz,side] of [
    [-22.7,4,1,0,1],[-19.3,4,1,0,-1],[-17,2,0,1,1],[-17,.16,0,1,-1],
    [-28.6,0,1,0,-1],[-15.33,-2,1,0,-1],[-1.48,-2,1,0,1]
  ]){
    const heading=Math.atan2(dz,dx)+r()*2-.9
    const count=4+Math.floor(5*r())
    for(let i=0;i<count;i++){
      const u=(r()-.5)*1.69,v=(.835-r()**2*.62)*side
      const X=x+u*dx-v*dz,Z=z+u*dz+v*dx
      // Rest each leaf on a real slab, clear of open joints and bevels.
      const tile=seats.find(p=>p.accept(X,Z))
      if(tile)fallen(X,tile.top,Z,heading+(r()<.21?1.4:0),true)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(tris)
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
  mesh.name='园路 · 细草与落叶'
  mesh.receiveShadow=true
  scene.add(mesh)
}

export function terrain(scene,world){
  const random=rng(18)
  const masonry=rng(2718)
  const tiles=rng(62275)
  const [l,t,r,b]=bounds
  const outer=[[l,t],[r,t],[r,b],[l,b]]
  const groups=new Map()
  const stone=surface('granite'),slabs=surface('hall')
  const grass=surface('meadow'),brick=surface('ashlar')
  // Break up repeating 3.7 m lawn tiling with world-space moisture patches,
  // warm dry blades, cool mossy dips, and subtle blade-scale colour grain.
  grass.customProgramCacheKey=()=>'garden:lawn-multiscale'
  grass.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vLawnWorld;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvLawnWorld=(modelMatrix*vec4(transformed,1.)).xyz;'
    )
    shader.fragmentShader='varying vec3 vLawnWorld;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      {
        vec2 lp=vLawnWorld.xz;
        float warpX=lp.x+3.1*sin(lp.y*.17+.6)+1.4*cos(lp.y*.41-.9);
        float warpY=lp.y+2.8*cos(lp.x*.14-.4)+1.3*sin(lp.x*.37+.8);
        float macroA=sin(warpX*.13+.75*cos(warpY*.11))*.5+.5;
        float macroB=cos(warpY*.19-.6*sin(warpX*.17+1.4))*.5+.5;
        float lawnPatch=sin(warpX*.39+cos(warpY*.29)*1.3)*.5+.5;
        float fine=sin(lp.x*2.3+sin(lp.y*1.9)*1.4)*cos(lp.y*2.7+cos(lp.x*2.1)*1.1);
        float micro=sin(lp.x*7.9+lp.y*6.3)*cos(lp.y*8.7-lp.x*5.9);
        float earthPocket=smoothstep(.66,.95,macroA*(1.-macroB)*2.1);
        // Stronger clover/dry-thatch/moss modulation across open East Garden lawns.
        vec3 dryTint=vec3(1.06,1.00,.74);
        vec3 mossTint=vec3(.66,.80,.62);
        vec3 coolTint=vec3(.78,.91,.82);
        vec3 blend=mix(mossTint,dryTint,smoothstep(.22,.78,macroA*.55+macroB*.45));
        blend=mix(blend,coolTint,smoothstep(.45,.88,lawnPatch)*.58);
        blend=mix(blend,vec3(.76,.74,.58),earthPocket*.28);
        diffuseColor.rgb*=blend;
        // Break up smooth turf flatness with richer multi-scale value & earth depth.
        diffuseColor.rgb*=.81+.24*lawnPatch+.095*fine+.06*micro;
        // Mature Jiangnan meadow: slightly deeper, less pale olive-tan under midday sun.
        float lawnLum=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(lawnLum),.14)*vec3(.90,.94,.85);
      }
      `
    )
  }
  const paving=surface('paving'),flagstone=surface('slab')
  dressPaving(paving,flagstone,stone)
  const pavilionFloor=slabs.clone()
  pavilionFloor.color.set(0xe4ebf2)
  // Project masonry along each face so adjoining stones share the same scale.
  function add(geo,material,color=0xffffff){
    if(material===slabs||material===pavilionFloor||material===grass){
      if(!groups.has(material))groups.set(material,[])
      groups.get(material).push(material===grass?shadyLawn(geo,bounds):floorTiles(geo,tiles))
      return
    }
    if(geo.index)geo=geo.toNonIndexed()
    const {normal,position,uv}=geo.attributes
    const rgb=new T.Color(color)
    const aged=material===stone
    const u0=aged?masonry()*2:0,v0=aged?masonry()*2:0
    const tint=[]
    let projection=0
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
      if(material!==paving){
        // Pick one projection for a whole triangle. Switching halfway over
        // a smooth baluster face used to stretch the stone to a flat colour.
        if(i%3===0){
          const X=Math.abs(normal.getX(i)+normal.getX(i+1)+normal.getX(i+2))
          const Y=Math.abs(normal.getY(i)+normal.getY(i+1)+normal.getY(i+2))
          const Z=Math.abs(normal.getZ(i)+normal.getZ(i+1)+normal.getZ(i+2))
          projection=Y>Math.max(X,Z)?1:X>Z?0:2
        }
        uv.setXY(i,(projection===0?z:x)+u0,(projection===1?z:y)+v0)
      }
      if(aged){
        const wet=1-T.MathUtils.smoothstep(y,-.4,.17)
        const contact=geo.attributes.contact?.getX(i)??1
        const edge=(1-.135*(1-Math.max(0,normal.getY(i))))*contact
        tint.push(rgb.r*edge*(1-wet*.52),rgb.g*edge*(1-wet*.42),rgb.b*edge*(1-wet*.55))
      }else if(material===brick){
        const wet=1-T.MathUtils.smoothstep(y,-.38,.20)
        tint.push(rgb.r*(1-wet*.46),rgb.g*(1-wet*.37),rgb.b*(1-wet*.50))
      }else if(material===paving){
        const shade=.52+.27*Math.sin(x*.83+z*.72)+.21*Math.cos(z*1.62-x*.872)
        const damp=shade*(.14+1.72*Math.abs(uv.getY(i)-.5))
        tint.push(.974-.28*damp,.965-.23*damp,.958-.31*damp)
      }else tint.push(rgb.r,rgb.g,rgb.b)
    }
    geo.deleteAttribute('contact')
    geo.setAttribute('color',new T.Float32BufferAttribute(tint,3))
    if(!groups.has(material))groups.set(material,[])
    groups.get(material).push(geo)
  }
  function box(x,y,z,w,h,d,angle=0,material=stone,color){
    const geo=new T.BoxGeometry(w,h,d)
    geo.rotateY(angle).translate(x,y,z)
    add(geo,material,color)
  }
  function prism(x,y,z,top,base,h,sides=8,c=0xffffff){
    add(new T.CylinderGeometry(top,base,h,sides).translate(x,y,z),stone,c)
  }
  const land=shapeOf(outer)
  for(const {left:l,top:t,right:r,bottom:b} of lawns)
    land.holes.push(new T.Path(outline([[l,t],[r,t],[r,b],[l,b]])))
  for(const p of ponds)land.holes.push(new T.Path(outline(p)))
  for(const s of [land,...islets.map(shapeOf)])add(new T.ShapeGeometry(s).rotateX(-Math.PI/2),grass)
  for(const bed of lawns)groups.get(grass).push(rollingLawn(bed,bounds))
  // Close all vertical banks, including the banks underneath bridge approaches.
  for(const p of [...ponds,...islets])p.forEach(([x,z],i)=>{
    const [a,b]=p[(i+1)%p.length],len=Math.hypot(x-a,z-b),angle=Math.atan2(z-b,a-x)
    box((x+a)/2,-.42,(z+b)/2,len+.08,.84,.22,angle,brick,0xb8b8a9)
    const n=Math.ceil(len/.95)
    for(let j=0;j<n;j++){
      const k=(j+.5)/n,cx=x+(a-x)*k,cz=z+(b-z)*k,h=.28+random()*.12
      const y=pathDistance(cx,cz)<2.03?.002-h*.5:Math.min(-.13,.022-h*.5)
      box(cx,y,cz,len/n-.014,h,.34+random()*.15,angle,stone,0xbab8ac)
    }
  })
  // The covered walk is one continuous run. The short branch to the boat
  // leaves it at a T, so it needs its own band of pebbles.
  const routes=[
    [...paths[1].slice(0,3),...paths[0].slice(1)],paths[1].slice(3),...paths.slice(2),
    ...extraPaths.slice(2)
  ]
  const beds=[]
  for(const [route,points] of routes.entries()){
    const line=points.map(([x,z])=>new T.Vector2(x,z))
    const dirs=line.slice(1).map((p,i)=>p.clone().sub(line[i]).normalize())
    // Both adjoining courses terminate at the same angle bisector. On a
    // bend the outside edge runs longer and the inside edge runs shorter.
    const joins=line.map((_,i)=>{
      const prev=dirs[Math.max(0,i-1)],next=dirs[Math.min(dirs.length-1,i)]
      const factor=1/(1+prev.dot(next))
      return new T.Vector2(-prev.y-next.y,prev.x+next.x).multiplyScalar(factor)
    })
    let offset=0
    for(const [i,dir] of dirs.entries()){
      const origin=line[i],run=origin.distanceTo(line[i+1])
      function course(width,top,depth,material,color){
        if(top>0){
          const left=dir.dot(joins[i]),right=dir.dot(joins[i+1])
          beds.push({x:origin.x,z:origin.y,dx:dir.x,dz:dir.y,half:width*.5,length:run,top,
            left,right,lpad:Math.hypot(1,left),rpad:Math.hypot(1,right)})
        }
        const inlaid=material===paving
        const kerbs=material===stone?Math.max(1,Math.round(run/1.44)):0
        const segments=kerbs*3||(inlaid?Math.ceil(run/1.55):1)
        const geo=new T.BoxGeometry(1,depth,width,segments,1,inlaid?4:1)
        const {position,uv}=geo.attributes
        const contact=kerbs?new T.BufferAttribute(new Float32Array(position.count),1):null
        for(let k=0;k<position.count;k++){
          const sideways=position.getZ(k)
          const p=origin.clone().addScaledVector(joins[i],sideways)
          const far=line[i+1].clone().addScaledVector(joins[i+1],sideways)
          let t=position.getX(k)+.5
          if(kerbs){
            // A narrow band of mortar, flushed with the top, between the
            // long edging stones. The border is continuous around a mitre.
            const id=Math.round(t*segments),joint=Math.round(id/3),side=id-joint*3
            t=joint/kerbs+side*.012/run
            const piece=joint+(side===1?1:0)+route*7
            contact.setX(k,side?.91+.086*Math.sin(piece*5.31+sideways):.27)
          }
          p.lerp(far,t)
          position.setXYZ(k,p.x,top-depth*.5+position.getY(k),p.y)
          if(material===paving){
            const s=p.sub(origin).dot(dir)+offset
            uv.setX(k,s/2.65+route*.143)
          }
        }
        if(contact)geo.setAttribute('contact',contact)
        geo.computeVertexNormals()
        add(geo,material,color)
      }
      const level=(routes.length-route)*.000217
      course(2.93,-.045,.68,brick,0x99998d)
      course(3,.004+level,.1,stone,0xb4b7b1)
      course(2.65,.009+level,.1,paving,0xffffff)
      offset+=run
    }
  }
  // The street has a broad paved apron. Keep the paving continuous through
  // each threshold and stop the turf at the outer face of the compound.
  for(const [x,z,w,d] of [[35,116,322,16],[190,24,12,168]]){
    box(x,-.139,z,w,.28,d,0,stone,0xb1aca3)
  }
  for(let x=-125;x<196;x+=2){
    for(const z of [110.6,120.8])box(x,.003,z,1.995,.012,.37,0,stone,0x88867c)
  }
  const courts=estateBuildings.map(({x,z,w,d,yaw})=>Math.abs(Math.sin(yaw))>.5?[x,z,d,w,.12]:[x,z,w,d,.12])
  for(const [x,z,w,d,h] of [...decks.slice(0,-1),...courts]){
    box(x,h-.54,z,w-.22,1,d-.22,0,brick,0x94988a)
    box(x,h-.14,z,w,.135,d,0,stone,0xcdccc2)
    box(x,h-.041,z,w,.082,d,0,slabs)
  }
  add(new T.CylinderGeometry(3.52,3.42,.83,6).translate(-10,-.4,-2),stone,0x979d96)
  add(new T.CylinderGeometry(3.68,3.55,.17,6).translate(-10,-.035,-2),stone,0xd9ddd9)
  add(new T.CylinderGeometry(pavilionTileRadius,pavilionTileRadius,.12,6).translate(-10,.06,-2),pavilionFloor)
  // Raise the eastern landing by one tread. Split the short approach into
  // full-width steps with recessed mortar, each bedded in the solid base.
  for(const [i,[x,z,w,d,h]] of eastBase.entries()){
    box(x,-.183,z,w-.08,.414,d-.08,0,brick,0xb1ab9e)
    box(x,.068,z,w-.014,.088,d-.014,0,stone,0x908d82)
    if(i===0)box(x,h-.0175,z,w,.035,d,0,slabs)
    else for(let k=-1;k<=1;k++){
      // Use the granite course. The curve bridge has its own indexed
      // flagstone batch with per-edge weathering attributes.
      const tread=new RoundedBoxGeometry(w/3-.004,.041,d,1,.004)
      add(tread.translate(x+k*w/3,h-.0205,z),stone,[0xdcdcd3,0xe8e6dd,0xdad7cc][k+1])
    }
  }

  const {structure,floor,seats}=stoneBridges()
  groups.set(flagstone,[structure,floor])
  for(const [x,z,u,v] of bridgeSlabs){
    box(x,-.008,z,2*u,.19,2*v,0,stone,0xc7c5b8)
    for(const sign of [-1,1])box(x+sign*(u-.34),-.49,z+sign*(v-.34),.46,.98,.46,0,brick,0xbcbdb0)
  }
  for(const [line,width] of extraBridges){
    const shape=new T.Shape()
    const outline=[]
    for(const side of [1,-1]){
      const points=line.map(([x,z],i)=>{
        const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)]
        const dx=Math.sign(b[0]-a[0]),dz=Math.sign(b[1]-a[1])
        // Include the full stone apron at both landings. The parapet
        // ends one half-width earlier so the lateral approach stays open.
        const end=i===0?-1:i===line.length-1?1:0
        return [x+(side*dz+end*dx)*width/2,z+(-side*dx+end*dz)*width/2]
      })
      outline.push(...(side===1?points:points.reverse()))
    }
    shape.setFromPoints(outline.map(([x,z])=>new T.Vector2(x,-z)))
    const deck=new T.ExtrudeGeometry(shape,{depth:.075,bevelEnabled:false})
    deck.rotateX(-Math.PI/2).translate(0,.045,0)
    add(deck,slabs)
    railing(line,width)
  }
  margins(scene,routes,beds,seats)
  function railing(line,w,low=false){
    for(const side of [-1,1]){
      const edge=line.map(([x,z],i)=>{
        const prev=line[Math.max(0,i-1)], next=line[Math.min(line.length-1,i+1)]
        const off=side*(w/2-.1)
        return [x+Math.sign(next[1]-prev[1])*off,z-Math.sign(next[0]-prev[0])*off]
      })
      for(let i=1;i<edge.length;i++){
        const [x,z]=edge[i-1],[a,b]=edge[i],dx=a-x,dz=b-z
        const len=Math.hypot(dx,dz),angle=Math.atan2(-dz,dx),n=Math.ceil(len/2.1)
        world.box((x+a)/2,(z+b)/2,len,.16,angle)
        for(let j=i===1?0:1;j<=n;j++)world.circle(x+dx*j/n,z+dz*j/n,.107)
        // The low rails belong to the same sections as the deck slabs.
        // Keep the original collision layout at all corners and post sites.
        if(low)continue
        const beam=(y,h,d,c)=>box((x+a)/2,y,(z+b)/2,len,h,d,angle,stone,c)
        beam(.115,.16,.21,0xe0dcd2)
        beam(.24,.105,.13,0xd6d2c8)
        beam(.678,.09,.118,0xe8e4da)
        beam(.731,.038,.14,0xedeae0)
        for(let j=i===1?0:1;j<=n;j++){
          const u=x+dx*j/n,v=z+dz*j/n
          box(u,.464,v,.156,.726,.156,angle)
          box(u,.267,v,.203,.215,.203,angle,stone,0xd4d0c5)
          box(u,.788,v,.202,.06,.202,angle)
          box(u,.84,v,.153,.058,.153,angle,stone,0xd3cfc4)
          prism(u,.907,v,.072,.11,.09,8)
          prism(u,.976,v,.012,.072,.052,8)
        }
        for(let j=0;j<n;j++){
          const u=x+dx*(j+.5)/n,v=z+dz*(j+.5)/n
          box(u,.46,v,.075,.42,.073,angle,stone,0xd8d5ce)
          for(const s of [-1,1])box(u+s*dx/n*.28,.46,v+s*dz/n*.28,.07,.42,.073,angle,stone,0xe2dfd7)
        }
      }
    }
  }
  railing([[-30.9,0],...bridge.slice(1,5),[-13.21,-2]],2.25,true)
  railing([[-6.79,-2],[.3,-2]],2.25,true)
  railing([[7,-18],...northBridge.slice(1,3),[10,-28.7]],2.1)
  for(const [material,geometries] of groups){
    const mesh=new T.Mesh(mergeGeometries(geometries),material)
    mesh.receiveShadow=true
    mesh.castShadow=material!==grass
    scene.add(mesh)
  }
}
