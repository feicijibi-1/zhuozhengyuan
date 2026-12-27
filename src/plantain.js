import * as T from 'three'
import {bananaSurface,leafPigment,leafNormals} from './leaf-surface.js'
import {rng} from './textures.js'
import {bindWind,leafRainAmount} from './wind.js'

// Banana plants at Tingyu. Dimensions are in metres. Two sides spring out
// separately from the keel. Torn margins retain the ribs on either side
// of each tear so the silhouette changes as one walks around the plant.
export const bananaBeds=[
  [32.16,45.34,2.99,.21],[33.31,46.63,2.07,.74],[31,46.92,2.26,1.62],
  [29.8,46.18,2.14,2.8],[33.88,45.22,2.09,4.32],
  [37.91,75.88,2.74,2.39],[36.46,75.45,2.04,3.17],[34.42,76.18,2.49,4.2],
  [31.46,75.40,2.14,4.8],[32.58,75.93,2.14,1.98]
]
const {PI,cos,sin,min,max,pow}=Math
const V=(x,y,z)=>new T.Vector3(x,y,z)
const paint=c=>new T.Color(c)
function material(){
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.67})
  m.name='庭前芭蕉'
  const skin=bananaSurface()
  m.onBeforeCompile=shader=>{
    bindWind(shader)
    shader.uniforms.leafRainAmount=leafRainAmount
    shader.uniforms.leafSurface={value:skin}
    shader.vertexShader='attribute vec2 tissue;varying vec2 vSeason;attribute vec3 impact;uniform float leafRainAmount;attribute vec3 leafData;varying vec3 vLeaf;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vLeaf=leafData;
        vSeason=tissue;
        float dt=mod(gardenTime+impact.y,impact.x);
        float damp=exp(-12.*dt);
        float ripple=sin(37.*dt)*damp;
        transformed.y-=.049*ripple*leafData.z*impact.z*leafRainAmount*windStrength;
        transformed.y-=.023*leafRainAmount*leafData.z;
        vec3 fan=gustAt(position);
        transformed+=.073*fan*leafData.z;
        transformed.y+=.061*leafData.z*leafData.y*sin(position.x*1.53+position.z*1.17+gardenTime*2.9)*windStrength;
      `)
    shader.fragmentShader='uniform sampler2D leafSurface;varying vec2 vSeason;uniform float leafRainAmount;varying vec3 vLeaf;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',leafPigment)
      .replace('#include <normal_fragment_maps>',leafNormals)
      .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.372+.066*pale+.072*rim,leafRainAmount*leafMask);
      roughnessFactor=mix(roughnessFactor,.132,smoothstep(.09,.68,beads));
      diffuseColor.rgb*=1.-.14*leafRainAmount;
    `).replace('#include <opaque_fragment>',`
      #if NUM_DIR_LIGHTS > 0
        if(vLeaf.x>=0.){
          float back=max(0.,-dot(normal,directionalLights[0].direction));
          outgoingLight+=back*.063*directionalLights[0].color*diffuseColor.rgb*vec3(1.13,1.,.65);
        }
      #endif
      #include <opaque_fragment>
    `)
  }
  return m
}

export function tingyuPlants(scene,world){
  const r=rng(478519),finish=material()
  const drop=rng(492331),pattern=rng(41932)
  world.rainLeaves=[]
  for(let court=0;court<2;court++){
    const positions=[],colours=[],leaf=[],faces=[],timing=[],tissue=[]
    let senescence=0,offset=0
    let cycle=1,phase=0,weight=0
    function pt(p,c,t=-1,u=0,k=0){
      const n=positions.length/3
      positions.push(p.x,p.y,p.z)
      colours.push(c.r,c.g,c.b)
      leaf.push(t,u,k)
      tissue.push(senescence,offset)
      timing.push(cycle,phase,weight)
      return n
    }
    function link(i,stride,flip=false){
      if(flip)faces.push(i-stride-1,i,i-stride,i-stride-1,i-1,i)
      else faces.push(i-stride-1,i-stride,i,i-stride-1,i,i-1)
    }
    function sheath(at,h,radius,yaw){
      senescence=.9
      offset=pattern()
      cycle=1;phase=0;weight=0
      const n=19
      for(let j=0;j<=11;j++){
        const t=j/11
        for(let i=0;i<=n;i++){
          const a=i/n*PI*2+.21*t
          const rad=radius*(1.12-.49*t+.38*pow(1-t,7)+.09*sin(5*a+t))
          const p=at.clone().add(V(cos(a)*rad,h*t,sin(a)*rad))
          const colour=paint(0x533f26).lerp(paint(0x91a44b),min(1,t+.095*sin(a*3)))
          const k=pt(p,colour.multiplyScalar(.71+.17*sin(a*7)+.12*r()),-1-t*5,i/n)
          if(j&&i)link(k,n+1)
        }
      }
      // Fine, curled, old brown layers remain attached along the stem.
      for(let i=0;i<9;i++){
        const a=yaw+2.4*i
        const h0=.27+r()*.43
        for(let j=0;j<=10;j++){
          const t=j/10
          for(let side=-1;side<=1;side++){
            const b=a+.285*side*(1-.73*t*t)+.042*sin(t*8)
            const w=radius*(1.13-.36*h0+t*(.52-.2*side*side))
            const p=at.clone().add(V(cos(b)*w,h*(h0-.31*t*t)+side*t*.027,sin(b)*w))
            const k=pt(p,paint(side===1?0x795230:0x936436).multiplyScalar(.62+.43*t))
            if(j&&side>-1)link(k,3)
          }
        }
      }
    }
    function frond(origin,az,span,lift,sag,width,age){
      senescence=age
      offset=pattern()
      const v=V(cos(az),0,sin(az)),s=V(-sin(az),0,cos(az))
      const twist=.84*(r()-.5),bow=(r()-.5)*.32
      const along=t=>origin.clone().addScaledVector(v,span*t)
        .addScaledVector(s,bow*t*t).add(V(0,t*lift-sag*pow(t,2.78),0))
      if(width>.19&&age>.12&&age<.86){
        const point=along(.54+.32*drop())
        cycle=Math.fround(2.13+4.72*drop())
        phase=Math.fround(drop()*cycle)
        weight=Math.fround(.23+drop()*.77)
        world.rainLeaves.push({x:point.x,y:point.y,z:point.z,cycle,phase,weight})
      }else{cycle=1;phase=0;weight=0}
      const flex=t=>.052*t+.948*t*t
      const green=paint(0x97bf45).lerp(paint(0x367535),min(1,age*1.57))
        .multiplyScalar(.79+.38*r())
      const back=paint(0x708b3a).lerp(paint(0x526630),age)
      for(let i=0;i<=44;i++){
        const t=i/44,p=along(t)
        const normal=V(-v.x*(lift-2.78*sag*pow(t,1.78)),span,-v.z*(lift-2.78*sag*pow(t,1.78))).normalize()
        for(let j=0;j<=6;j++){
          const a=j*PI/3,w=.029*pow(1-t,1.43)+.0019
          const q=p.clone().addScaledVector(s,w*cos(a)).addScaledVector(normal,w*sin(a))
          const c=back.clone().lerp(paint(0xb4bd56),.43+.31*sin(a))
          const k=pt(q,c,-1-t*3,0,flex(t))
          if(i&&j)link(k,7)
        }
      }
      for(const side of [1,-1]){
        offset=pattern()
        const start=.165+r()*.066,rows=45,cols=8
        let hinge=0
        const cuts=new Set()
        if(age>.27)for(let j=0;j<Math.round(6*age);j++)cuts.add(7+Math.floor(35*r()))
        for(let i=0;i<=rows;i++){
          const cut=cuts.has(i)
          for(let pass=0;pass<=(cut?1:0);pass++){
            if(pass)hinge=(r()-.5)*.83
            const a=i/rows,t=start+(1-start)*a
            const fringe=sin(a*PI)**.565*(1.16-.31*a)
            const tip=width*fringe*(1+.036*sin(1.37*i+.75*side)+.02*sin(3.14*i))
            for(let j=0;j<=cols;j++){
              const f=j/cols
              const split=cut?(pass?.01:-.011)*f*f:0
              const dt=t+.061*f*(1-t)*fringe+split
              const p=along(dt)
              const q=twist*(2*t-1)+.11*sin(i*.47+side)+hinge*f
              const drape=tip*(.27*f-.51*pow(f,2.7)-.12*age*f)
              p.addScaledVector(s,side*tip*f*cos(q))
              p.y+=tip*f*sin(q)+drape
              const fade=max(0,(age-.6)*2.31)
              const c=green.clone().multiplyScalar(.80+.16*f+.065*sin(.43*i)+.061*r())
              if(j===0)c.lerp(paint(0xb0be69),.4)
              if(j===cols||i>rows-3||cut&&f>.71)c.lerp(paint(0xc29442),fade*(.41+.54*r()))
              if(i===rows)c.lerp(paint(0x76512a),age*.68)
              const k=pt(p,c,dt,f,flex(dt))
              if(!pass&&i&&j)link(k,cols+1,side<0)
            }
          }
        }
      }
    }
    for(const [x,z,h,angle] of bananaBeds.slice(5*court,5*court+5)){
      const base=V(x,-.047,z)
      world.circle(x,z,h<2?.53:.348)
      scene.userData.planting.push([x,z,h*1.27])
      sheath(base,h,.091+.023*r(),angle)
      for(let j=0;j<9;j++){
        const age=j/8,a=angle+j*2.4+r()*.23
        const radial=.34+age*1.52+.22*r()
        const xRoom=(34.76-x)/max(.001,cos(a)),zRoom=(z-43.72)/max(.001,-sin(a))
        const span=min(radial, court?(77.52-z)/max(.001,sin(a)):min(xRoom,zRoom))
        const lift=1.82-.86*age+.48*r()
        const start=Math.max(1.93,h-.096-age*.214)
        const sag=min(.14+1.63*age*age,start+lift-2.117)
        frond(V(x,start,z),a,span,lift,sag,.228+.159*r(),age)
      }
      // Suckers grow from the old corm. Their shorter leaves stay inside
      // the cluster, leaving the visitor's eye and the paving unobstructed.
      if(h>2.05){
        const d=court?-1:1
        const u=x-.22,b=z+.25*d
        const stub=.32+.16*r()
        sheath(V(u,-.02,b),stub,.048,angle)
        world.circle(u,b,.43)
        for(let i=0;i<5;i++){
          const a=angle+2.4*i
          frond(V(u,stub-.058,b),a,.197+.07*i,.49+.19*r(),.06+.079*i,.071+.063*r(),i*.24)
        }
      }
    }
    const geo=new T.BufferGeometry()
    for(const [name,data] of [['position',positions],['color',colours],['leafData',leaf],['impact',timing]])
      geo.setAttribute(name,new T.Float32BufferAttribute(data,3))
    geo.setAttribute('tissue',new T.Float32BufferAttribute(tissue,2))
    geo.setIndex(faces)
    geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,finish)
    mesh.name='庭蕉 · '+(court?'南天井':'北池')
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
  }
}
