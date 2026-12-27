import * as T from 'three'
import {waterY,inPond,onDeck} from './plan.js'
import {shoreWidth,shoreRate,shoreX,shoreZ,distanceUnit} from './shore.js'
import {rng} from './textures.js'

export function shoreSample(field,x,z){
  const i=Math.floor((x-shoreX)*shoreRate)
  const j=Math.floor((z-shoreZ)*shoreRate)
  return (field.image.data[4*(i+j*shoreWidth)+3]-128)*distanceUnit
}

function leaflets(){
  const geo=new T.BufferGeometry(),p=[],rgb=[],tri=[],points=[]
  const r=rng(14781)
  // Two or three oval fronds meet in a tiny fan. The low edge is wet
  // and should always intersect the surface, even on distant clusters.
  for(let i=0;i<170;i++){
    const ang=r()*6.283,rad=r()**.82
    const x=.076*rad*Math.cos(ang),z=.047*rad*Math.sin(ang)
    if(points.some(([a,b])=>(a-x)**2+(b-z)**2<.000097))continue
    points.push([x,z])
    const angle=r()*6.283,tone=new T.Color().setHSL(.181+.082*r(),.37+.28*r(),.174+.139*r())
    const n=r()>.67?3:2
    for(let j=0;j<n;j++){
      const a=angle+j*2.32,c=Math.cos(a),s=Math.sin(a)
      const length=.0031+r()*.0038,w=length*(.33+.115*r())
      const at=(t,l,y,b)=>{
        p.push(x+c*t*length-s*l*w,y,z+s*t*length+c*l*w)
        rgb.push(tone.r*b,tone.g*b,tone.b*b)
      }
      const id=p.length/3
      at(.47,0,.00103,1.36)
      at(0,0,-.00007,.42)
      at(.33,.86,.00021,.64)
      at(.77,.92,.00038,.91)
      at(1,.08,.00034,1.21)
      at(.81,-.8,.00027,1.08)
      at(.31,-.87,.00034,.73)
      for(let h=1;h<=6;h++)tri.push(id,id+h,id+1+h%6)
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(tri)
  geo.computeVertexNormals()
  return geo
}

// Small groups of duckweed beside sheltered stone. Cull whole groups
// outside the near field and continuously contract the farthest clumps.
export function floatingRafts(parent,field,breezeUniforms){
  if(!field)return
  const r=rng(7956),sites=[]
  const grid=field.image.data
  // Thin the candidate cells before testing the polygon and signed distance.
  for(let i=0;i<grid.length/4;i+=3){
    const d=grid[i*4+3]
    if(d<186||d>249||r()>.143)continue
    const x=shoreX+(i%shoreWidth+.5)/shoreRate,z=shoreZ+(Math.floor(i/shoreWidth)+.5)/shoreRate
    const pocket=Math.sin(x*1.154+.6*z)+.73*Math.sin(z*1.53-x*.63)+.59*Math.cos(z*.91+x*.89)
    if(pocket<.32||!inPond(x,z)||onDeck(x,z,.13))continue
    if(sites.some(s=>(s.x-x)**2+(s.z-z)**2<.018))continue
    const scale=.62+.42*r()
    const angle=r()*6.283
    const shade=.65+.58*r()
    sites.push({x,z,scale,angle,shade,stretch:.43+r()*.62})
  }
  if(!sites.length)return
  const mat=new T.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,breezeUniforms)
    shader.vertexShader='uniform float gardenTime,windStrength;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 anchor=instanceMatrix[3].xz;
      float phase=dot(anchor,vec2(1.42,.87))+.77*gardenTime;
      float phaseSeed=dot(anchor,vec2(.627,.539));
      transformed.xz*=1.+.063*vec2(sin(transformed.z*67.+phaseSeed),cos(transformed.x*29.+phaseSeed));
      transformed.xz+=vec2(.011*sin(phase),.0068*cos(1.07*phase))*windStrength;
    `)
  }
  const mesh=new T.InstancedMesh(leaflets(),mat,sites.length)
  mesh.name='背风水湾 · 浮萍'
  mesh.receiveShadow=true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled=false
  mesh.userData.clusters=sites.length
  parent.add(mesh)
  const last=new T.Vector3(0,1e5,0),color=new T.Color()
  const unit=new T.Object3D()
  return camera=>{
    const eye=camera.position
    if(last.distanceToSquared(eye)<.0009)return
    last.copy(eye)
    let n=0
    for(const s of sites){
      const d2=(eye.x-s.x)**2+(eye.y-waterY)**2+(eye.z-s.z)**2
      if(d2>=64)continue
      const scale=s.scale*(1-T.MathUtils.smoothstep(d2,24,64))
      if(scale<.05)continue
      unit.position.set(s.x,waterY,s.z)
      unit.scale.set(scale,1,scale*s.stretch)
      unit.rotation.y=s.angle
      unit.updateMatrix()
      mesh.setMatrixAt(n,unit.matrix)
      mesh.setColorAt(n,color.setRGB(s.shade,s.shade,s.shade))
      n++
    }
    mesh.count=n
    mesh.visible=n>0
    if(n){
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0,16*n)
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor.clearUpdateRanges()
      mesh.instanceColor.addUpdateRange(0,3*n)
      mesh.instanceColor.needsUpdate=true
    }
  }
}
