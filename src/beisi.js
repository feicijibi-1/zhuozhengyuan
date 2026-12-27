import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {fromSun} from './skylight.js'

// Sight line from the east bank. The horizontal bearing is adjusted to
// the garden's compressed site plan. The angular height stays at 4.6 deg.
const westward=8.84*Math.PI/180
const range=(76-1.77)/Math.tan(4.6*Math.PI/180)
export const beisi=[38.4-range*Math.cos(westward),11.1-range*Math.sin(westward)]
export const loadPagoda=()=>new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/beisi.glb')

export function distantTemple(scene,sky,model){
  const {night,rain,evening,morning,horizon,clearSun}=sky.uniforms
  const tower=model.scene.getObjectByName('Beisi')
  if(!tower?.isMesh||!tower.geometry.attributes.color)throw Error('北寺塔模型缺少顶点色')
  // The scale of the light probes and the near plane belong to the garden.
  // Project the real metre coordinates first, then reserve the unused part
  // of the depth buffer beyond the west wall for the distant silhouette.
  // The mapping preserves both parallax and ray direction in the mirror.
  tower.position.set(beisi[0],0,beisi[1])
  tower.frustumCulled=false
  tower.castShadow=tower.receiveShadow=false
  tower.renderOrder=4
  tower.material=new T.ShaderMaterial({
    name:'远借 · 北寺塔',vertexColors:true,side:T.DoubleSide,
    uniforms:{night,rain,evening,morning,horizon,clearSun,solar:{value:fromSun}},
    vertexShader:`
      varying vec3 stone,normalWorld;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        float d=length(p.xyz);
        float centre=length(modelViewMatrix[3].xyz);
        p.xyz*=clamp(176.+1.7*(d-centre),144.,218.)/d;
        gl_Position=projectionMatrix*p;
        normalWorld=mat3(modelMatrix)*normal;
        stone=color.rgb;
      }`,
    fragmentShader:`
      uniform float night,rain,evening,morning,clearSun;
      uniform vec3 solar,horizon;
      varying vec3 stone,normalWorld;
      void main(){
        vec3 n=normalize(normalWorld);
        float slope=clamp(n.y*.5+.5,0.,1.);
        vec3 warm=mix(vec3(1.,.952,.861),vec3(1.,.632,.362),evening+.78*morning);
        float sun=max(0.,dot(n,solar))*clearSun;
        vec3 surface=stone*(.12+.29*slope+warm*sun*(1.12-.9*rain));
        surface*=mix(vec3(1.),vec3(.026,.043,.084),night);
        float air=clamp(.308+.237*morning+.127*evening+.671*rain+.12*night,.25,.98);
        gl_FragColor=vec4(mix(surface,horizon,air),1.);
        #include <colorspace_fragment>
      }`
  })
  scene.add(tower)
}
