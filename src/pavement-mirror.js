import * as T from 'three'
import {Water} from 'three/addons/objects/Water.js'

// The pond is 48 cm below the deck. Looking up from its virtual camera
// hits the underside of the slabs, so a puddle needs its own clip plane.
// This helper is never drawn. It shares the scene, sun map and materials.
export function pavementMirror(pond,compact){
  const plane=new Water(new T.PlaneGeometry(1,1),{
    textureWidth:compact?432:576,textureHeight:compact?288:384
  })
  plane.rotation.x=-Math.PI/2
  const u=plane.material.uniforms
  const matrix=new T.Matrix4(),projection=new T.Matrix4()
  const level={value:.13}
  let last=-1,valid=false
  pond.userData.pavementReflections=0
  function update(renderer,scene,camera,clock,film){
    if(film<.008){
      valid=false
      return
    }
    const now=clock.value
    const deck=camera.position.y>1.707?.132:.021
    const direction=camera.matrixWorld.elements
    if(-direction[9]>Math.sin(.5*camera.getEffectiveFOV()*Math.PI/180)+.014)return
    if(valid&&level.value===deck&&projection.equals(camera.projectionMatrix)){
      const dt=now-last
      if(matrix.equals(camera.matrixWorld)&&dt>=0&&dt<.18)return
      // Reuse the blurred wet-pavement reflection briefly during gentle pans
      // on both desktop and mobile to prevent double-rendering millions of tris.
      if(dt>0&&dt<(compact?.055:.034)){
        const e=matrix.elements
        const turn=e[8]*direction[8]+e[9]*direction[9]+e[10]*direction[10]
        if(turn>.996&&Math.hypot(e[12]-direction[12],e[14]-direction[14])<.11)return
      }
    }
    level.value=deck
    plane.position.y=deck
    plane.updateMatrixWorld(true)
    const visible=pond.visible
    pond.visible=false
    // Skip low groundcover and aquatic lotus/pads in the blurred 9-tap
    // wet-pavement reflection where they are occluded or sub-pixel.
    const hidden=[]
    for(const child of scene.children){
      if(!child.visible)continue
      const n=child.name||''
      if(n.startsWith('林下 · ')||n.startsWith('lotus-')||
         n==='园路 · 细草与落叶'||n==='背风水湾 · 浮萍'||n==='荷梗 · 弯月水线'||n==='临水菖蒲'){
        hidden.push(child)
        child.visible=false
      }
    }
    scene.userData.pavementMirror=true
    try{
      plane.onBeforeRender(renderer,scene,camera)
      matrix.copy(camera.matrixWorld)
      projection.copy(camera.projectionMatrix)
      last=now
      valid=true
      pond.userData.pavementReflections++
    }finally{
      scene.userData.pavementMirror=false
      for(const child of hidden)child.visible=true
      pond.visible=visible
    }
  }
  return {update,texture:u.mirrorSampler,matrix:u.textureMatrix,level}
}
