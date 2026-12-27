import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {waterY} from './plan.js'
import {breezeUniforms} from './wind.js'

const {cos,sin,PI}=Math
const tau=2*PI
const {smoothstep,smootherstep}=T.MathUtils
const V=T.Vector3

// Both landing sites are vertices on the existing plants. The bud's apex
// and the outside lip of the fruit are preserved in their close geometry.
function landing(scene,part,x,z){
  const m=new T.Matrix4(),p=new V()
  let best=.0025,top=null
  scene.traverse(o=>{
    if(o.name!=='lotus-'+part||!o.isInstancedMesh)return
    const points=o.geometry.attributes.position
    for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,m)
      m.premultiply(o.matrixWorld)
      const d=(m.elements[12]-x)**2+(m.elements[14]-z)**2
      if(d>=best)continue
      best=d
      top=new V(0,-Infinity,0)
      for(let k=0;k<points.count;k++){
        p.fromBufferAttribute(points,k).applyMatrix4(m)
        if(p.y>top.y)top.copy(p)
      }
    }
  })
  return top
}

// Sample the same world-space bending as wind.js at the attachment point.
// This also holds still when climate or accessibility sets the wind to zero.
function displaced(p,out){
  const t=breezeUniforms.gardenTime.value,k=breezeUniforms.windStrength.value
  out.copy(p)
  if(!k)return
  const h=p.y-waterY
  const a=.465*p.x+.341*p.z+.17*p.y
  const f=k*smoothstep(h,.053,1.42)
  const pulse=.77+.16*sin(.256*p.x+.44*t)+.07*cos(.31*p.z+.73*t)
  const breath=.0058*sin(1.73*p.x+1.41*p.z+2.76*t)
  const dx=f*(.043*(sin(a+1.36*t)+.33*sin(2.15*a-2.07*t))*pulse+.94*breath)
  const dz=f*(.062*.31*cos(a-.91*t)*pulse-.51*breath)
  out.x+=dx
  out.y-=(dx*dx+dz*dz)/(1.6*h)
  out.z+=dz
}

function flightPath(landing,stations){
  const path=new T.CatmullRomCurve3(stations.map(v=>v?new V(...v):landing))
  path.updateArcLengths()
  return path
}

// The male patrols above the flowers. The female approaches from behind
// the high leaves and descends through the open channel inside the bend.
function routes(base,male){
  if(male)return [
    flightPath(base,[null,[-21.045,.96,1.878],[-20.64,1.046,1.31],[-20.305,.863,.994],
      [-20.104,.829,1.072],[-19.898,.948,1.487],[-20.006,.813,1.97],
      [-20.195,.878,2.26],[-20.563,.981,2.404],[-21.063,.967,2.146],null])
  ]
  return [
    flightPath(base,[null,[-22.81,.858,.465],[-22.56,.996,.133],[-21.706,1.03,-.416],
      [-20.996,.935,-.455],[-20.111,.717,-.19],[-19.37,.531,.358],
      [-19.07,.278,.874],[-18.966,.025,1.452],[-19.049,-.181,2.035]]),
    flightPath(base,[[-18.964,-.181,1.781],[-18.781,.057,1.17],[-19.172,.541,.336],
      [-20.192,.87,-.462],[-21.1,.961,-.811],[-21.579,1.151,-.634],
      [-22.154,.96,-.154],[-22.708,.902,.271],[-22.824,.732,.42],null])
  ]
}

// Wing pigments and venation come from Blender. Keep reflections strongest
// at shallow angles and let the garden show through the clear cells.
function finishes(body,wing){
  body.transparent=true
  body.customProgramCacheKey=()=>'skimmer-cuticle'
  body.onBeforeCompile=shader=>{
    const vary='varying float vEye;\n'
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float cranial=smoothstep(.0034,.0045,-position.z);
      vEye=cranial*smoothstep(.004,.0054,position.y)*smoothstep(.00048,.0018,abs(position.x));
    `)
    shader.fragmentShader=vary+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.476,.216,vEye);
    `)
  }
  wing.depthWrite=false
  wing.forceSinglePass=true
  wing.transparent=true
  wing.map.anisotropy=4
  wing.customProgramCacheKey=()=>'skimmer-film'
  wing.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float glancing=1.-abs(dot(normal,normalize(vViewPosition)));
      float reflection=glancing*glancing*.124;
      vec3 hue=vec3(.79,.94,1.)+.136*cos(vec3(.9,.2,.7)+glancing*12.);
      outgoingLight*=mix(vec3(1.),hue,.83);
      diffuseColor.a+=opacity*reflection*(1.-diffuseColor.a);
      outgoingLight*=mix(.76,1.,smoothstep(.025,.56,diffuseColor.a));
      #include <opaque_fragment>
    `)
  }
}

function skimmer(scene,model,male){
  const tag=male?'Scarlet':'Amber'
  const root=model.getObjectByName(tag)
  const base=male?landing(scene,'bud',-21,1.95):landing(scene,'pod',-22.8,.42)
  if(!base)return
  // The six claws in Blender are wrapped around these two submillimetre
  // offsets from the apex, so they meet the real sloping support.
  base.x+=male ? .0002 : .0006
  base.z-=male ? .0003 : .0002
  const body=root.getObjectByName(tag+'Body')
  const wings=root.children.filter(o=>o!==body)
  const shell=body.material.clone()
  const film=wings[0].material.clone()
  finishes(shell,film)
  body.material=shell
  body.renderOrder=2
  root.name='赤蜻 · '+(male?'朱红':'金黄')
  for(const wing of wings){
    wing.material=film
    wing.renderOrder=3
    wing.userData.fore=wing.name.includes('Fore')
    wing.userData.side=wing.position.x<0?-1:1
  }
  root.position.copy(base)
  root.visible=false
  scene.add(root)
  const paths=routes(base,male)
  const start=new T.Quaternion().setFromEuler(new T.Euler(.032,.325,0,'YXZ'))
  const exit=new T.Quaternion().setFromEuler(new T.Euler(.032,.895,0,'YXZ'))
  const rest=new T.Quaternion().setFromEuler(new T.Euler(0,male?-1.09:-.274,0,'YXZ'))
  const place=new V(),front=new V(),next=new V(),reference=new V()
  const attitude=new T.Euler(0,0,0,'YXZ')
  const tap=new V()
  const event=[0,0,0,0]
  const P=2.263,stays=3*P
  const ports=[[-19.049,2.035,.325],[-18.813,2.273,1.311],[-18.964,1.781,.895]]
  const outgoing=4.768,homeward=4.017

  function follow(path,t,returning){
    const smooth=smootherstep(t,0,1)
    const progress=.46*t+.54*smooth
    path.getPointAt(progress,root.position)
    path.getPointAt(Math.min(1,progress+.005),front)
    path.getPointAt(Math.max(0,progress-.005),next)
    front.sub(next)
    const yaw=Math.atan2(-front.x,-front.z)
    const pitch=-.048+.141*front.y/Math.max(.00001,front.length())
    const roll=.277*sin(3*t*tau+.3)
    const near=male ? Math.min(t,1-t) : returning?1-t:t
    const air=smoothstep(near,0,.113)
    const move=smoothstep(near,0,.056)
    root.position.addScaledVector(place,1-move).addScaledVector(base,move-1)
    root.quaternion.setFromEuler(attitude.set(pitch,yaw,roll,'YXZ')).slerp(rest,1-air)
    if(!male){
      const end=returning?t:1-t
      const stationary=1-smoothstep(end,0,.176)
      root.quaternion.slerp(returning?exit:start,stationary)
    }
    return move
  }

  function dipping(time,alpha){
    const cycle=Math.min(2,Math.floor(time/P))
    const phase=time/P-cycle
    const [x,z,yaw]=ports[cycle]
    const [nextX,nextZ,nextYaw]=ports[Math.min(2,cycle+1)]
    const shift=smootherstep(phase,.635,.956)
    const px=x+shift*(nextX-x),pz=z+shift*(nextZ-z)
    const angle=yaw+shift*(nextYaw-yaw)
    const reach=smootherstep(.183-Math.abs(phase-.5),0,.17)
    const s=sin(phase*tau)
    const rise=.063*s*s+.032*s
    root.rotation.set(.032+.841*reach,angle,.067*s*(1.-reach),'YXZ')
    // The abdominal appendage is the rearmost vertex of the amber model.
    // Rotate it with the thorax, then solve for the height of the landing.
    tap.set(0,.00505,.03454).applyQuaternion(root.quaternion)
    const y=-.181+rise
    root.position.set(px+.035*s,y,pz-.049*s)
    reference.set(px-tap.x,waterY-.00028-tap.y,pz-tap.z)
    root.position.lerp(reference,reach)
    const elapsed=time-(cycle+.487)*P
    if(elapsed>=0&&elapsed<1.16){
      event[0]=x
      event[1]=z
      event[2]=elapsed
      event[3]=alpha*.82
      return event
    }
    return null
  }

  function beat(t,motion,quiet,alpha){
    const cycle=t*tau*(male?31.74:33.43)+.94*sin(t*3.6)
    const vibration=quiet?0:.029*sin(t*5.01)*(.5+.5*cos(t*.728))**13
    for(const wing of wings){
      const {fore,side}=wing.userData
      const phase=cycle+(fore ? .218 : 2.33)
      const restAngle=(fore ? .064:.016)+vibration
      const lift=restAngle+motion*(.136+.608*sin(phase))
      const twist=motion*.224*cos(phase)
      wing.rotation.set(twist,.044*motion*side,side*lift,'ZXY')
      wing.updateMatrix()
    }
    shell.opacity=alpha
    film.opacity=alpha*(.957-.39*motion)
  }

  return function animate(seconds,quiet,alpha){
    if(alpha<.002){
      root.visible=false
      return null
    }
    root.visible=true
    displaced(base,place)
    root.position.copy(place)
    root.quaternion.copy(rest)
    let signal=null
    let motion=0
    if(!quiet){
      if(male){
        const t=seconds%26.031-11.28
        if(t>=0&&t<6.16)motion=follow(paths[0],t/6.16,false)
      }else{
        const t=seconds%32.637-4.33
        if(t>=0&&t<outgoing)motion=follow(paths[0],t/outgoing,false)
        else if(t>=outgoing&&t<outgoing+stays){
          signal=dipping(t-outgoing,alpha)
          motion=1
        }else if(t>=outgoing+stays&&t<outgoing+stays+homeward){
          motion=follow(paths[1],(t-outgoing-stays)/homeward,true)
        }
      }
    }
    beat(seconds,motion,quiet,alpha)
    root.updateMatrix()
    return signal
  }
}

export async function dragonflies(scene){
  const {scene:model}=await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/dragonflies.glb')
  const quiet=matchMedia('(prefers-reduced-motion: reduce)')
  const scarlet=skimmer(scene,model,true)
  const amber=skimmer(scene,model,false)
  let seconds=0
  return function update(camera,time,dt,weather){
    const {x,z}=camera.position
    const distance=Math.hypot(x+20.93,z-1.17)
    const nearby=1-smoothstep(distance,11.6,16.8)
    const dry=1-smoothstep(weather.rain.value,.06,.58)
    const day=1-smoothstep(weather.night.value,.045,.533)
    const warmth=1-.35*weather.morning.value-.22*weather.evening.value
    const alpha=nearby*dry*day*warmth
    if(alpha<.002||quiet.matches)seconds=0
    else seconds+=dt
    scarlet?.(seconds,quiet.matches,alpha)
    return amber?.(seconds,quiet.matches,alpha)??null
  }
}
