import * as T from 'three'
import { inPond, onDeck, waterY } from './plan.js'
import { rng } from './textures.js'
import { settleLotus } from './lotus-spacing.js'
import {windOnLotus} from './wind.js'

const tau = Math.PI * 2
const { sin, cos, exp, abs, sqrt } = Math

// The folded blade and its painted veins come from the same nineteen
// primary ribs. Gaps vary slightly between their curved, tapering ends.
const ribSeed=rng(761)
const ribs=Array.from({length:19},(_,i)=>{
  const base=tau*(i+ribSeed()*.24)/19
  const bend=(ribSeed()-.5)*.117,phase=ribSeed()*tau
  return r=>base+r*bend+.023*sin(5*r+phase)+.006*sin(14*r-phase)
})

function ribRelief(theta,angles){
  let gap=1
  for(const a of angles){
    const d=(theta-a)/tau
    gap=Math.min(gap,Math.abs(d-Math.round(d))*19)
  }
  return (1-exp(-19*gap*gap))*.66-.35*exp(-112*gap*gap)
}

// Paint individual tapered veins into a shared field. Branches grow from
// points on the parent curve, so the thin capillaries stay attached at any LOD.
function leafField(n, ribs, random) {
  const veins=new Float32Array(n*n), bloom=new Float32Array(n*n)
  const radius=n/2
  function stroke(curve,width,weight,steps){
    let [x,z]=curve(0)
    for(let j=1;j<=steps;j++){
      const f=j/steps,[u,v]=curve(f)
      const dx=u-x,dz=v-z,len2=dx*dx+dz*dz
      const size=width*(1-.65*f)*n/512+.58
      const x0=Math.max(0,Math.floor(Math.min(x,u)-size)),x1=Math.min(n-1,Math.ceil(Math.max(x,u)+size))
      const z0=Math.max(0,Math.floor(Math.min(z,v)-size)),z1=Math.min(n-1,Math.ceil(Math.max(z,v)+size))
      for(let b=z0;b<=z1;b++)for(let a=x0;a<=x1;a++){
        const t=Math.max(0,Math.min(1,((a-x)*dx+(b-z)*dz)/(len2+1e-6)))
        const d=((a-x-dx*t)**2+(b-z-dz*t)**2)/(size*size)
        if(d<1){
          const i=b*n+a
          veins[i]=Math.max(veins[i],weight*(1-d)**1.5*(1-.43*f))
        }
      }
      x=u;z=v
    }
  }
  const polar=(r,a)=>[radius-.5+radius*r*cos(a),radius-.5+radius*r*sin(a)]
  for(const axis of ribs){
    stroke(r=>polar(r,axis(r)),1.47+random()*.52,1,51)
    for(const side of [-1,1]){
      for(let base=.145+random()*.098;base<.93;base+=.089+.084*random()){
        const span=Math.min(1-base,.10+.19*base+.08*random())
        const angle=side*(.103+.063*random()),sway=.015*random()
        const path=(t,dr=0,da=0)=>{
          const r=base+t*span+dr
          return polar(r,axis(r)+angle*t*(1.21-.21*t)+sway*sin(5*t)+da)
        }
        stroke(path,.89,.69,13)
        for(let fork=.18;fork<.94;fork+=.23+random()*.12){
          const run=.038+.056*random(),turn=.022+.038*random()
          for(const s of [-1,1]){
            stroke(t=>path(fork+t*.19,run*t,s*turn*t*(1.35-.35*t)),.47,.39,5)
          }
        }
      }
    }
  }
  // Larger, uneven areas of waxy blue-green and finer mottling between veins.
  for(const [m,gain] of [[5,1],[13,.67],[33,.41],[77,.29],[158,.18]]){
    const stride=m+1,grid=Float32Array.from({length:stride**2},()=>random()-.5)
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const a=i*m/n,b=j*m/n,x=a|0,y=b|0,dx=a-x,dz=b-y,k=x+stride*y
      const u=dx*dx*(3-2*dx),v=dz*dz*(3-2*dz)
      bloom[j*n+i]+=gain*((1-v)*(grid[k]*(1-u)+grid[k+1]*u)+v*(grid[k+stride]*(1-u)+grid[k+stride+1]*u))
    }
  }
  const nicks=new Float32Array(2048)
  for(let k=0;k<15;k++){
    const start=Math.floor(random()*2048),w=2+Math.floor(random()*11),depth=.009+.037*random()**2
    for(let j=-w;j<=w;j++){
      const a=(start+j+2048)%2048
      nicks[a]=Math.max(nicks[a],depth*(1-(j/w)**2)*(.84+.16*random()))
    }
  }
  return {veins,bloom,nicks}
}

function tissueTexture(pixels,size) {
  const map = new T.DataTexture(new Uint8Array(pixels.buffer),size,size)
  map.generateMipmaps = map.needsUpdate = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  return map
}

// Precompute the tangent-space normals. Pigment changes should not look
// like dents. The central veins run in shallow grooves on the upper blade.
function reliefNormals(height,size,strength) {
  const pixels=new Uint8ClampedArray(size*size*4)
  for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
    const p=i+j*size
    const x=(height[i ? p-1 : p]-height[i<size-1 ? p+1 : p])*strength
    const y=(height[j ? p-size : p]-height[j<size-1 ? p+size : p])*strength
    const inv=127/Math.sqrt(1+x*x+y*y)
    pixels[p*4]=128+x*inv
    pixels[p*4+1]=128+y*inv
    pixels[p*4+2]=128+inv
    pixels[p*4+3]=255
  }
  return tissueTexture(pixels,size)
}

function membraneMap(petal = false) {
  const size = petal ? 256 : 640
  const pixels = new Uint8ClampedArray(size * size * 4)
  const relief = new Float32Array(size*size)
  const random = rng(761)
  const field=petal?null:leafField(size,ribs,random)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + .5) / size, v = (j + .5) / size
    const k = (i + j * size) * 4
    pixels[k+3]=255
    if (petal) {
      // Fine pink capillaries run from the base towards the curled edge.
      const a=u+.014*sin(18*u+4*v)+.004*sin(66*u+2*v)+.023*(u-.5)*sin(v*5)
      const line=15*a+.23*sin(2*tau*a+v)+.182*sin(39*a+2*v)
      const striae=(.5+.5*cos(tau*line))**7
      const thread=(.5+.5*cos(tau*(line*2.73+sin(3*v)*.18)))**6
      const flush=sin(a*73+v*6)*.5+.5
      const shade=(.037+.23*v*flush)*striae+.057*thread+random()*.03+.066*v*flush
      pixels[k] = 255 * (1-.255*shade)
      pixels[k+1] = 255 * (1-shade)
      pixels[k+2] = 255 * (1-.69*shade)
      relief[k/4]=.22*striae+.087*thread+.18*sin(53*a+v)
    } else {
      const x = 2 * u - 1, z = 2 * v - 1, r = sqrt(x*x + z*z)
      const speckle=(random()+random()-1)*12
      if(r>1.024){
        pixels[k]=pixels[k+1]=pixels[k+2]=183
        pixels[k+3]=0
        continue
      }
      const theta = Math.atan2(z, x)
      const vein=field.veins[k/4],wax=field.bloom[k/4]
      const nick=field.nicks[Math.floor((theta/tau+1)*2048)%2048]
      const edge=1-nick-r+.004*sin(theta*67)+.007*wax
      const bronzing=Math.max(0,1-abs(edge)*39)*(.26+nick*19+Math.max(0,wax))
      const fold=sin(theta*8+3*r+wax)*6+cos(theta*5-r*8)*4
      const rib=cos(19*theta+.48*sin(5*r+theta*3)+.38*wax)
      const pollen=exp(-r*r*1900)
      const c=183+wax*58+speckle+fold+14*r-20*exp(-r*r*35)+rib*3
      pixels[k]=c+vein*109+43*bronzing-wax*26+65*pollen
      pixels[k+1]=c+9+vein*84-54*bronzing+31*pollen
      pixels[k+2]=c-4-35*vein+wax*38-107*bronzing-87*pollen
      relief[k/4]=-.72*vein+wax*.31+rib*.076+speckle*.004
      if(edge<-.001)pixels[k+3]=0
    }
  }
  return {map:tissueTexture(pixels,size),normalMap:reliefNormals(relief,size,petal ? .13 : .44)}
}

// Thin tissue scatters light from the opposite side. Keep opaque depth writes
// so nested petals, the bridge reflection and the contact pass agree.
function membrane(petal) {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true, side: T.DoubleSide, ...membraneMap(petal),
    roughness: petal ? .675 : .531,
    alphaTest: petal ? 0 : .48
  })
  mat.customProgramCacheKey = () => petal ? 'flower-silk' : 'leaf-wax'
  mat.onBeforeCompile = shader => {
    if (petal) shader.vertexShader = `
      attribute float ivory;
      attribute vec3 paleTone;
    ` + shader.vertexShader.replace('#include <color_vertex>', `
      #include <color_vertex>
      vColor.rgb = mix(vColor.rgb, paleTone, ivory);
    `)
    if(!petal)shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float skin=smoothstep(.055,.328,sampledDiffuseColor.g-sampledDiffuseColor.b);
      float waxy=smoothstep(.514,.825,sampledDiffuseColor.b);
      roughnessFactor=clamp(.604+.114*skin-.119*waxy,.438,.724);
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        vec3 L = directionalLights[0].direction;
        float back = clamp(.28-dot(normal,L),0.,1.);
        float rim = 1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        vec3 softSun=mix(directionalLights[0].color,directLight.color,.49);
        ${petal?`
          outgoingLight+=diffuseColor.rgb*softSun*(.095*back+.026*rim*rim);
        `:`
          vec3 eye=normalize(vViewPosition);
          vec3 skyward=mat3(viewMatrix)*vec3(0.,1.,0.);
          vec3 halfRay=normalize(L+eye+skyward*.0001);
          float gloss=pow(max(.0,dot(normal,halfRay)),31.);
          float flare=pow(max(.0,dot(-L,eye)),4.);
          vec3 transmitted=vec3(1.46,1.,.49)*(.153*back+.044*flare)*(1.-.37*skin);
          outgoingLight+=diffuseColor.rgb*softSun*transmitted;
          outgoingLight+=directLight.color*vec3(.009,.012,.013)*gloss*waxy;
          #if NUM_HEMI_LIGHTS > 0
            float horizon=smoothstep(-.2,.55,dot(reflect(-eye,normal),skyward));
            outgoingLight+=hemisphereLights[0].skyColor*(.005+.029*rim*rim)*horizon*waxy;
          #endif
        `}
      #endif
      #include <opaque_fragment>
    `)
  }
  return mat
}

function surface(flower=false) {
  const p = [], c = [], uv = [], indices = [], pale = []
  function point(x, y, z, color, u = 0, v = 0, ivory = color) {
    p.push(x, y, z)
    c.push(color.r, color.g, color.b)
    if (flower) pale.push(ivory.r,ivory.g,ivory.b)
    uv.push(u, v)
    return p.length / 3 - 1
  }
  function build() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
    if (flower) g.setAttribute('paleTone', new T.Float32BufferAttribute(pale, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    return g
  }
  function perforate(outer,holes){
    // The fruiting head is a single sloping surface, open at each socket.
    // Triangulate its projection, preserving the height of every lip.
    const plane=k=>new T.Vector2(p[k*3],p[k*3+2])
    const refs=outer.concat(...holes)
    const faces=T.ShapeUtils.triangulateShape(outer.map(plane),holes.map(ring=>ring.map(plane)))
    for(const [a,b,c] of faces)indices.push(refs[a],refs[c],refs[b])
  }
  return {point,indices,build,perforate}
}

// The central petiole supports a continuous peltate lotus leaf. Only the
// floating water lilies have a deep V-shaped sinus through the blade.
function padGeometry(variant,distant=false) {
  const {point,indices,build}=surface()
  const lily=variant==='lilyPad',curled=variant==='curl'
  const drooping=variant==='drape',young=variant==='bowl'
  const near=variant==='rim'||curled||drooping||young
  const steps=near?(distant?42:84):distant?(lily?20:18):lily?32:24, stride=steps+(lily?1:0)
  const rings=near?(distant?[.13,.51,.767,.94,1]:[.041,.132,.263,.422,.593,.731,.858,.951,1]):
    distant?[.24,.813,1]:[.13,.59,lily ? .88:.907,1]
  const hem=[]
  const phase=curled?1.67:lily?-.31:drooping?3.68:young?4.26:.215
  point(0,0,0,new T.Color(2.02,1.42,.61),.5,.5)
  for(const [i,r] of rings.entries()){
    // Ripple detail is concentrated at the margin. Subdivide only the
    // outer edge of the bridge leaves, keeping the interior sampling fixed.
    const finer=near&&!distant&&i===rings.length-1
    const count=finer?steps*2:steps
    const angles=near?ribs.map(axis=>axis(r)):null
    for(let j=0;j<count+(lily?1:0);j++){
      // Only water-lily pads have a cleft. Its two basal lobes descend and
      // curl back towards each other, almost meeting at the rounded edge.
      const notch=lily ? .115+.29*(1-r)**1.3:0
      const a=notch*.5+(tau-notch)*j/count
      const lip=Math.max(0,(r-.75)*4)
      const lobe=lily?exp(-.49*Math.min(j,steps-j)**2):0
      const rib=near?ribRelief(a+phase,angles):0
      const arch=.5+.5*cos(2*a-1.05+.27*phase)
      const hang=.5+.5*sin(a+phase*2.57)
      const crease=.083*cos(3*a+phase)+.053*sin(4*a-.83)+.046*sin(6*a+phase)
      const wave=near ? .027*sin(9*a+phase)+.019*sin(13*a-2*phase)+.012*cos(22*a):0
      // Contract the projection of the upturned edges. One side of a young
      // leaf is still folded and the opposite side has already unfurled.
      const cup=curled?arch*(.63+.34*hang):young ? .49+.32*arch:.38*arch
      const d=r*(1+.034*sin(3*a)+.022*sin(5*a+phase)+lip*wave*.41-
        .159*r*r*cup**1.7-.21*lobe*lip+.016*lip*hang)
      const bowl=(.321+.052*cos(2*a))*(1-(1-r)**1.82)
      const compression=(curled ? .122:.05)*cos(2*a-phase)
      const curl=lip*(.169*cup-.093*hang-.06+wave*1.38)
      const side=.175*cup**2*r**4-.069*(1-cup)*r**3
      const pleat=.039*r**1.27*(rib-.24)*(.79+arch*.42)
      // Mature blades collapse over the leeward margin. A still-unfolding
      // cup has steeper sides and casts a narrower shadow on its neighbours.
      const age=drooping?-.4*hang**1.51*r**3+.079*arch*r*r:
        young ? .254*r**1.83+.1*lip*cos(a+.87):curled ? .137*r*r*sin(a-.11):0
      // The outer shoulder bulges above the edge before it rolls back.
      // The high spots and relaxed stretches follow different parts of the
      // perimeter. Leave the triangular patches carrying the beads intact.
      const shoulder=near ? .858:.75
      const t=Math.max(0,(r-shoulder)/(1-shoulder))
      const tension=.5+.5*sin(a*3+phase+1.16*sin(5*a+.89))
      const peak=.103+.182*tension
      const roll=t*(1-t)*peak+t*t*(.041*tension-.023+.011*sin(7*a+phase))
      const y=lily ? .075*r+(.089-.123*lobe)*r**5+.036*cos(a*4)*r*r+
        (.045*sin(a*3+.55)+.032*cos(7*a))*r**3+
        (1-.87*lobe)*(.27*roll+(.044+.043*cos(2*a+.52))*t**3):
        bowl+(compression+crease)*r**1.96+side+curl+pleat+age+roll*(near?1:.54)
      const tint=new T.Color(i===rings.length-1?lily?0xd69a69:0xe5d499:0xffffff)
      const fade=.92+.083*cos(4*a+r*2)-.073*sin(5*a-r*4)+.064*r
      tint.multiplyScalar(fade*(1-.083*cup+.093*rib))
      if(t>0){
        // Bleaching follows the exposed ridges. The contiguous darker
        // stretches occur where the lip tips back under its own shoulder.
        const wax=t*(tension-.4)
        tint.r*=1+.31*wax
        tint.g*=1+.41*wax
        tint.b*=1+.57*wax
      }
      const ta=a+phase
      const k=point(d*cos(a),y,d*sin(a),tint,.5+.5*r*cos(ta),.5+.5*r*sin(ta))
      if(finer){
        // One rounded bevel on the close blades gives the returning lip a
        // real silhouette at grazing angles, sharing the cut-out vein map.
        const thickness=.0041+.0017*arch+.001*hang
        hem.push([(d+.0015)*cos(a),y-thickness,(d+.0015)*sin(a),
          tint.clone().multiplyScalar(.81+.36*tension),.5+.5005*cos(ta),.5+.5005*sin(ta)])
        if(j%2)continue
        const offset=1+(i-1)*stride
        const left=offset+(j/2+steps-1)%steps,right=offset+j/2
        const mid=j?k-1:k+count-1
        indices.push(left,right,mid,left,mid,mid-1,right,k,mid)
        continue
      }
      if(!j&&lily)continue
      const last=j===0?k+steps-1:k-1
      if(i===0)indices.push(0,k,last)
      else indices.push(last-stride,k-stride,k,last-stride,k,last)
    }
  }
  for(const [i,edge] of hem.entries()){
    const k=point(...edge),n=hem.length
    const last=i?k-1:k+n-1
    indices.push(last-n,k-n,k,last-n,k,last)
  }
  const geometry=build()
  geometry.userData.stride=stride
  return geometry
}

function blossom(kind,distant=false) {
  const {point,indices,build,perforate}=surface(true)
  const random = rng(kind === 'cup' ? 237 : 502)
  const lily = kind === 'lily', bud = kind === 'bud', pod = kind === 'pod'
  const detailed=!distant&&(kind==='bloom'||kind==='cup')
  const rows=detailed?15:distant?4:6,columns=detailed?10:distant?3:4
  const colors = {
    petal: [0xc08e36,0xf5d698,0xf6e6d1,0xf4d2cf,0xe4aeb8,0xc05a77],
    ivory: [0xc49833,0xf6e2ad,0xf8efd5,0xf7f4ee,0xf5ece8,0xe396a2],
    shell: [0x526b39,0x7d8f47,0x879853,0xa9a662,0xc98f73,0xa94263],
    bud: [0x6b873e,0xbfc479,0xf6ceac,0xf3a1b3,0xe4779f,0xa6235d],
    lily: [0xe6a439,0xffe6a9,0xfff7dc,0xfffbec,0xfaf8f2,0xd6d9e6]
  }
  for(const [type,stops] of Object.entries(colors))colors[type]=stops.map(c=>new T.Color(c))
  const dye = (t, pigment) => {
    const stops = colors[pigment]
    const u = t * (stops.length - 1), i = Math.min(stops.length - 2,Math.floor(u))
    return stops[i].clone().lerp(stops[i+1],u-i)
  }
  // Sweep a shingled sector about the receptacle. One lip rides slightly
  // higher than the other so that adjoining petals tuck under each other.
  function petal(angle, reach, height, width, pigment, openness) {
    const sepal=pigment==='shell'
    const phase=random()*tau,turn=.194*(random()-.5)
    const arch=(.189+.056*random())*(1.073-openness)
    const bend=sepal ? .016:.068+.032*random()
    const tip=sepal ? .018:(.026+.053*random())*(.39+openness)
    const tone=.899+.157*random()
    const foldBack=sepal ? .012:.027*(1+cos(phase*1.56))
    for (let j = 0; j <= rows; j++) {
      const t = .5 - .5 * cos(Math.PI * j / rows)
      const arc = sin(Math.PI * t)
      // Broad shoulders taper to a short point. The outer whorl turns
      // away from the receptacle, catching the light on its rolled margin.
      const taper=1-(lily ? .47:.255)*T.MathUtils.smoothstep(t,.828,1)
      const span=width*(.012+arc**(lily ? .876:.635)*(.665+t*.673)*taper)
      const radial=.046+reach*t+arch*arc+foldBack*t**5
      const y=height*t-bend*arc-tip*t**6+(sepal?-.018:.021+.026*(1-openness))
      const slope=height-bend*Math.PI*cos(t*Math.PI)-6*tip*t**5
      const run=reach+arch*Math.PI*cos(t*Math.PI)+5*foldBack*t**4
      const len = Math.hypot(run,slope)
      const sector=Math.min(.65,Math.atan2(span,radial)*1.10)
      for (let l = 0; l <= columns; l++) {
        const u=2*l/columns-1
        const a=angle+u*sector+turn*t*t+.034*sin(4*t+phase)*t
        const ridge=(.022*sin(8*u+phase+2*t)+.012*cos(4*u-phase))*t*t*arc
        const overlap=Math.min(1, t*.84+.39)
        const roll=(.152+.058*sin(phase))*u*u+.127*u-(.149+foldBack)*u**6*t
        const fold=sepal ? .085*u*u*span:roll*span*overlap+ridge
        const d=radial-slope/len*fold
        const up=y+run/len*fold
        const tint=tone*(.703+.365*t-.069*u*u+.086*sin(3*u+phase))
        const stain=Math.min(1,t+arc*(.043*sin(4*u+phase+t)+.057*u*u))
        const color=dye(stain,pigment).multiplyScalar(tint)
        const pale=pigment==='petal' ? dye(stain,'ivory').multiplyScalar(tint) : color
        const k=point(d*cos(a),up,d*sin(a),color,l/columns,t,pale)
        if (j && l) indices.push(k-columns-2,k-columns-1,k,k-columns-2,k,k-1)
      }
    }
  }
  if(bud){
    // Fold the outer bracts around a closed core. The longer, still pink
    // petals lift only at the lip, leaving a narrow shaded seam beneath it.
    const steps=distant?15:30,levels=distant?7:13
    const profile=t=>.354*sin(Math.PI*t)**.711*(1-.53*t)+.046*(1-t)**4
    function node(t,a,r,c,u,v){
      return point(r*cos(a)+.055*t**2,t*1.163,r*sin(a)-.042*t**3,c,u,v)
    }
    for(let j=0;j<levels;j++){
      const t=j/levels
      for(let i=0;i<=steps;i++){
        const a=i*tau/steps-.58*t
        const seam=i%6/5
        const fold=.966+.054*seam+.025*sin(a*3+t)
        const color=dye(t,'bud').multiplyScalar(.743+.29*seam)
        const k=node(t,a,profile(t)*fold,color,i/steps,t)
        if(j&&i)indices.push(k-steps-2,k-1,k,k-steps-2,k,k-steps-1)
      }
    }
    const tip=node(1,0,.0,dye(1,'bud'),.5,1)
    for(let i=1;i<=steps;i++)indices.push(tip-i-1,tip,tip-i)
    const base=point(0,-.045,0,dye(0,'bud'),.5,.04)
    for(let i=1;i<=steps;i++)indices.push(i-1,i,base)
    if(distant)return build()
    for(let i=0;i<7;i++){
      const bract=i>2
      const height=bract ? .395+.166*random():.716+.187*random()
      const base=i*2.39996+.22*random()
      const rows=bract?7:11
      for(let j=0;j<=rows;j++)for(let k=0;k<=5;k++){
        const t=j/rows,u=k/2.5-1,f=t*height
        const a=base+u*(.013+(bract ? .782:1.075)*(1-t**2.46)**.74)-.57*f+.186*sin(4*t)
        const lift=bract ? .02+.021*sin(t*Math.PI)+.012*t*t:.016+.009*sin(t*Math.PI)
        const radius=j?profile(f)+lift*(1.+.38*u):.037
        const color=dye(bract?t:f,bract?'shell':'bud').multiplyScalar(.95+.096*u-.104*u*u)
        const id=node(f,a,radius,color,k/5,t)
        if(j&&k)indices.push(id-7,id-1,id,id-7,id,id-6)
      }
    }
    return build()
  } else if (!pod) {
    const cup = kind === 'cup'
    if(!lily)for(let i=0;i<4;i++)petal(i*tau/4,cup ? .291:.386,cup ? .261:.071,.15,'shell',.96)
    const pattern=lily?[[7,.888,.293,.224,.175],[6,.756,.453,.219,.65],
      [6,.513,.522,.157,.23],[5,.324,.507,.134,.792]]:
      cup?[[6,.735,.649,.398,.34],[6,.548,.89,.356,.874],[5,.323,1.055,.268,1.19]]:
      [[7,.886,.287,.394,.396],[6,.773,.506,.346,.824],[5,.583,.672,.296,.976]]
    for(const [n,reach,h,width,start] of pattern){
      for(let i=0;i<n;i++)petal(i*tau/n+start+random()*.126,reach*(.94+.12*random()),
        h*(.905+.18*random()),width,lily?'lily':'petal',reach)
    }
  }
  const ring = (cx,cy,cz,radius,shade,n=14,previous=null) => {
    const strip=[]
    for(let i=0;i<n;i++){
      const a=tau*i/n
      const broad=pod && n>=20
      const lobe=broad ? .027*sin(7*a)+.018*cos(5*a+1.7):pod ? .039*sin(2*a+13*cx+7*cz):0
      const r=radius*(1+lobe)
      const y=cy+(broad ? cy*(.018*cos(3*a)-.021*sin(5*a)) : 0)
      strip.push(point(cx+r*cos(a),y,cz+r*sin(a),new T.Color(shade).multiplyScalar(1+lobe*4),.5,.16))
    }
    if(previous)for(let i=0;i<n;i++){
      const k=(i+1)%n
      indices.push(previous[i],strip[i],strip[k],previous[i],strip[k],previous[k])
    }
    return strip
  }
  function cap(strip,x,y,z,color) {
    const center=point(x,y,z,new T.Color(color),.5,.2)
    for(let j=0;j<strip.length;j++)indices.push(strip[j],center,strip[(j+1)%strip.length])
  }
  const n=distant?10:pod?32:16
  if(lily){
    // A floating lily sits in a shallow calyx and has a ring of flat,
    // petal-like stamens instead of the raised seed head of a lotus.
    let root=ring(0,-.224,0,.038,0x3a6237,n)
    root=ring(0,-.025,0,.129,0x667340,n,root)
    root=ring(0,.052,0,.143,0xdc8b22,n,root)
    root=ring(0,.136,0,.086,0xf9c74a,n,root)
    cap(root,0,.131,0,0xfdde73)
    const filaments=distant?12:37
    for(let i=0;i<filaments;i++){
      const a=i*2.39996
      const s=i/filaments
      const end=.141+.197*s+.036*random()
      const height=.253+.084*sin(Math.PI*s)+.062*random()
      const span=.015+.024*s
      for(let j=0;j<4;j++){
        const t=j/3
        const d=.071+(end-.071)*t**1.37
        const w=span*(.19+.81*sin(t*Math.PI))
        const y=.068+(height-.068)*t
        const c=new T.Color([0xdb7019,0xffac23,0xfed35c,0xffee93][j])
        for(const side of [-1,1]){
          const k=point(d*cos(a)-w*side*sin(a),y,d*sin(a)+w*side*cos(a),c,.5,t)
          if(j&&side>0)indices.push(k-3,k-2,k,k-3,k,k-1)
        }
      }
    }
    return build()
  }
  const radius=pod ? .245:.141
  let base=ring(0,-.016,0,pod ? .041:.054,pod?0x365639:0x9c6024,n)
  // Close the underside with a short cone inside the end of the stem.
  // At an oblique angle an unsealed calyx leaves an annular gap.
  cap(base.slice().reverse(),0,-.054,0,0x526232)
  base=ring(0,.112,0,radius*.57,pod?0x57743c:0xe8972e,n,base)
  base=ring(0,.226,0,radius*.91,pod?0x759044:0xebb33c,n,base)
  base=ring(0,.276,0,radius,pod?0x8aa04c:0xf8c741,n,base)
  const top=ring(0,.293,0,radius*.936,pod?0x92a957:0xf6d460,n,base)
  if(pod&&distant){
    cap(top,0,.275,0,0x697439)
    return build()
  }
  if(!pod)cap(top,0,.302,0,0xfbd95c)
  if(pod||detailed){
    const seeds=pod?15:13,width=pod ? .029:.012
    const segments=pod?10:6
    const holes=[]
    for(let i=0;i<seeds;i++){
      const a=i*2.39996+.041*random()
      const k=sqrt((i+.19)/seeds),r=radius*(pod ? .75:.788)*k
      const x=r*cos(a),z=r*sin(a)
      const w=width*(.845+.191*random())
      const y=pod ? .277+.016*k+.003*sin(4*a):.306
      const edge=ring(x,y-(pod ? .002:.028),z,w*(pod?1.148:1.21),pod?0x80994a:0xe3af34,segments)
      const lip=ring(x,y,z,w,pod?0xb0b753:0xf4c03b,segments,edge)
      const slot=ring(x,y+(pod?-.006:.003),z,w*.873,pod?0x40471e:0x936e27,segments,lip)
      if(pod){
        holes.push(edge)
        const inside=ring(x,y-.019,z,w*.764,0x282e13,segments,slot)
        const rise=y-.011+.015*random()
        const seed=ring(x,rise,z,w*.606,random()<.45?0x6b7832:0x959c44,segments,inside)
        cap(seed,x,rise+.006,z,0x5b612d)
      }else cap(slot,x,y+.009,z,0xb4872d)
    }
    if(pod){
      perforate(top,holes)
      return build()
    }
  }
  // The inner filaments stand upright. Outer anthers open in an uneven
  // fringe and nod away from the developing fruit. Slender pale filaments
  // carry thicker, golden pollen sacs with a small ivory appendage.
  const count=detailed?139:distant?11:24
  const close=kind==='cup'
  for(let i=0;i<count;i++){
    const spread=sqrt((i+.5)/count)
    const a=i*2.39996+.162*random()
    const sway=.22*(random()-.5)
    const r=.144+spread*(close ? .075:.124)+.018*random()
    const h=.359-.078*spread**2+.064*random()+.019*sin(a*2.57)
    const nod=.007+(close ? .019:.04)*spread**3
    const hue=random()
    const shaft=detailed ? .0034+.0017*random():.0078
    const width=detailed ? .0074+.0035*random():.014
    const loop=(u,y,w,turn,color,prev)=>ring(u*cos(a+turn),y,u*sin(a+turn),w,color,3,prev)
    let stalk=loop(.057,.039,shaft,.16,0xaa6b28,null)
    if(detailed)stalk=loop(.096+(close ? .042:.065)*spread,.17,shaft,.083,0xffda78,stalk)
    const neck=loop(r,.842*h,shaft,-sway,0xffdfa2,stalk)
    const pollen=hue>.57?0xf9bd27:hue>.238?0xffd24e:0xfeb323
    let bulb=neck
    if(detailed)bulb=loop(r+.38*nod,.911*h,width,-sway*.73,0xec9f1a,neck)
    const end=loop(r+nod,h,width*.912,-sway*.21,pollen,bulb)
    const free=point((r+1.22*nod)*cos(a),h+.015,(r+1.22*nod)*sin(a),new T.Color(0xfff2a8),.5,.2)
    indices.push(end[0],free,end[1],end[1],free,end[2],end[2],free,end[0])
  }
  return build()
}

function stemSurface() {
  // Vertical streaks and tiny dark papillae on the petiole.
  const n=128, data=new Uint8ClampedArray(4*n*n), rnd=rng(7501)
  for (let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const k=(i+n*j)*4
    const ridge=sin(tau*13*i/n+.25*sin(j*.22))
    const grain=9*ridge+6*cos(tau*5*i/n)+rnd()*12
    data[k]=217+grain
    data[k+1]=227+grain
    data[k+2]=195+grain
    data[k+3]=255
  }
  for (let j=0;j<24;j++) {
    const k=4*(4+Math.floor(rnd()*(n-8))+n*Math.floor(rnd()*n))
    for(let x=-3;x<=3;x++) for(let c=0;c<3;c++) data[k+x*4+c]*=.52+.13*abs(x)
  }
  const map=tissueTexture(data,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.repeat.set(1,3)
  return new T.MeshStandardMaterial({map,roughness:.87,vertexColors:true})
}

function stemGeometry() {
  const geo=new T.CylinderGeometry(.76,1,1,7,5,false)
  const p=geo.attributes.position, colors=[]
  for(let i=0;i<p.count;i++){
    const t=p.getY(i)+.5
    // Carry the centre of the petiole just into the blade. The top ring
    // alone would stop below the steepest folds of a young leaf.
    if(t===1&&p.getX(i)===0&&p.getZ(i)===0)p.setY(i,.50072)
    const arch=sin(Math.PI*t)*(2.35+.72*t)
    const node=1+.155*t**8
    p.setX(i,p.getX(i)*node+arch)
    p.setZ(i,p.getZ(i)*node+1.18*sin(tau*t))
    const brightness=.39+.76*t
    colors.push(brightness,brightness,brightness*(.81+.16*t))
  }
  geo.computeVertexNormals()
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geo
}

// Water and walls separate the two gardens. Split the larger batches
// around the eastern edge, northern channels and central bridge as well.
function clusters(kind,entries){
  const sets=new Map()
  const large=kind==='pad'||kind==='flower'||kind==='bud'
  for(const entry of entries){
    const m=entry[0].elements,x=m[12],z=m[14]
    const side=x< -39 ? 0 : !large ? 1 : x>12 ? 2 : z< -8 ? 3 : 4
    if(!sets.has(side))sets.set(side,[])
    sets.get(side).push(entry)
  }
  return sets.values()
}

// A petal mesh needs its own per-instance ivory weight. Share the shape
// and all its vertex buffers between beds, including the surface normals.
function flowerBatch(source,entries){
  const geometry=new T.BufferGeometry()
  geometry.setIndex(source.index)
  for(const [key,value] of Object.entries(source.attributes))geometry.setAttribute(key,value)
  const weights=Float32Array.from(entries,entry=>entry[2])
  geometry.setAttribute('ivory',new T.InstancedBufferAttribute(weights,1))
  return geometry
}

// A whole bed changes detail together, never the underlying instance
// matrices. Keep the full shapes of petals and blades while walking beside
// them, with a two-metre buffer to avoid flicker when turning around.
function gardenDetail(scene,levels,drops){
  const prior=scene.onBeforeRender
  let bridge=false
  let lastX=Infinity,lastZ=Infinity,field=0
  scene.onBeforeRender=function(renderer,root,camera,...rest){
    prior.call(this,renderer,root,camera,...rest)
    // The lower reflection camera shares the direct view's choice.
    if(camera.position.y<0||!camera.isPerspectiveCamera)return
    const {x,z}=camera.position
    const fov=camera.getEffectiveFOV()
    if(fov===field&&(x-lastX)**2+(z-lastZ)**2<.01)return
    lastX=x
    lastZ=z
    field=fov
    const lens=Math.min(2.8,Math.max(.8,60/fov))
    // The droplets belong only to the nearby bridge. Cull them when they
    // fall below a pixel, together with the high-resolution support surface.
    bridge=(x+22.5)**2+(z+.5)**2<(19*lens+(bridge?2:0))**2
    for(const bead of drops)bead.visible=bridge
    for(const group of levels){
      const {mesh,near,far,cut}=group
      let close=bridge
      if(cut){
        const limit=(cut*lens+(group.close?2:0))**2
        const array=mesh.instanceMatrix.array
        close=false
        for(let i=12;i<array.length;i+=16){
          if((array[i]-x)**2+(array[i+2]-z)**2<limit){
            close=true
            break
          }
        }
      }
      group.close=close
      mesh.geometry=close?near:far
    }
  }
}

// Coordinates describe irregular beds, with gaps left for sky and pavilion reflections.
const beds = [
  [-21.8, -.2, 2.6, 3.5, 73], [-25.9, -5.2, 3.8, 2.4, 39], [-14.6, 3.4, 2, 2.7, 26],
  [-9.6, -8.5, 4.1, 2.5, 30], [-3.5, -5.7, 1.9, 2, 16, true], [-4, 1.2, 2.6, 1.8, 19],
  [-25, -16, 2.3, 3.6, 28], [-16, -17.8, 2.8, 1.8, 25], [-9.1, -22.5, 4.3, 3.4, 35, true],
  [4, -23.7, 2, 3.7, 22], [12, -24.6, 2.3, 3, 19], [25, -17, 4.4, 3.3, 36],
  [21, -8, 2.4, 3.6, 21, true], [30, -1.2, 3.9, 4.1, 38], [22, 6.4, 4.9, 2.6, 39],
  [12.1, 11.5, 3, 2.4, 34], [6.1, 4.2, 3.2, 1.9, 22, true], [-1.8, 11.3, 4.1, 2.5, 42],
  [-18.7, 9.2, 2.3, 3.5, 30], [-13.5, 17.3, 2.3, 4.1, 23, true], [-17, 28.2, 2.6, 2.7, 26],
  [-61, -21, 4.9, 3.3, 39], [-57.8, -12, 2.8, 4.4, 28, true], [-63, 1, 3.1, 4.6, 41],
  [-50.2, -2.5, 3.3, 3.6, 31], [-50.4, 7.5, 2.3, 2.6, 25], [-58.3, 8, 2.5, 1.9, 24, true],
  [-11.4, 2.64, 2.8, 1.25, 27], [-13.8,-5.6,2.65,1.7,25], [-7.4,2.3,1.82,1.6,19],
  [76,32,4,2.5,43],[86,24,6,4,47],[78,-6,5,3,33,true],[96,-23,7,4,50],
  [111,-15,5,5,34],[83,11,2,4,25],[-16,46,4,3,27,true],[32.48,55.86,2.82,3.22,24,true],[36.95,57.6,2.46,2.57,17,true],
  [-89,15,4,4,29],[-84,-23,6,4,24],[-94,-6,2,4,24,true],[113,58,6,3,24]
]

export function lotus(scene) {
  const random = rng(432), jitter = rng(1472), batches = new Map()
  const blades = [], shoots = [], heads = []
  const leafKind={pad:'pad',rim:'rim',curl:'curl',lilyPad:'lilyPad',drape:'rim',bowl:'curl'}
  const plants = {
    stem: stemGeometry(),
    dew: new T.IcosahedronGeometry(1,1), pooled:new T.SphereGeometry(1,22,13)
  }
  for(const type of Object.keys(leafKind))plants[type]=padGeometry(type)
  for(const type of ['flower','bloom','cup','lily','bud','pod']) plants[type]=blossom(type)
  const leafMaterial = membrane(false), flowerMaterial = membrane(true)
  const stemMaterial = stemSurface()
  // Project a refracted ray back onto the exact local triangle. This reuses
  // the leaf pigment map and does not sample the frame or the pond texture.
  const dewMaterial=new T.MeshStandardMaterial({roughness:.095})
  const beadsUV={dew:{centers:[],gradients:[]},pooled:{centers:[],gradients:[]}}
  dewMaterial.customProgramCacheKey=()=>'lotus-droplet'
  dewMaterial.onBeforeCompile=shader=>{
    shader.uniforms.lotusPigment={value:leafMaterial.map}
    const vary=`
      varying vec3 vSphere;
      varying vec3 vToEye;
      varying vec2 vSite;
      varying vec4 vBasis;
    `
    shader.vertexShader=vary+`
      attribute vec2 dropCenter;
      attribute vec4 dropGradients;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      mat4 dropWorld=modelMatrix*instanceMatrix;
      vec3 look=cameraPosition-dropWorld[3].xyz;
      vToEye=normalize(vec3(dot(look,normalize(dropWorld[0].xyz)),
                            dot(look,normalize(dropWorld[1].xyz)),
                            dot(look,normalize(dropWorld[2].xyz))));
      vSphere=position;
      vSite=dropCenter;
      vBasis=dropGradients;
    `)
    shader.fragmentShader=vary+'uniform sampler2D lotusPigment;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 unitSphere=normalize(vSphere);
      vec3 refracted=refract(-normalize(vToEye),unitSphere,.752);
      float travel=clamp((.73+unitSphere.y)/max(.01,-refracted.y),.0,1.92);
      vec2 contact=unitSphere.xz+travel*refracted.xz;
      vec2 site=vSite+vec2(dot(vBasis.xy,contact),dot(vBasis.zw,contact));
      vec3 pigment=texture2D(lotusPigment,site).rgb;
      vec3 V=normalize(vViewPosition);
      vec3 R=reflect(-V,normal);
      float facing=clamp(dot(normal,V),0.,1.);
      float fresnel=.023+.977*pow(1.-facing,3.4);
      float skyRay=inverseTransformDirection(R,viewMatrix).y;
      vec3 transmitted=reflectedLight.indirectDiffuse+reflectedLight.directDiffuse*.41;
      outgoingLight=pigment*(.91+facing*.51)*transmitted;
      #if NUM_HEMI_LIGHTS > 0
        vec3 sky=hemisphereLights[0].skyColor;
        outgoingLight+=sky*pigment*diffuseColor.rgb*.52;
        float horizon=smoothstep(.06,.31,skyRay);
        outgoingLight=mix(outgoingLight,sky,clamp(fresnel*(.23+.61*horizon)+.037*horizon,.0,.8));
      #endif
      #if NUM_DIR_LIGHTS > 0
        vec3 sun=directionalLights[0].direction;
        float alignment=max(.0,dot(R,sun));
        float glint=1.56*pow(alignment,119.)+.155*pow(alignment,16.);
        float spot=max(.0,dot(normal,normalize(V-.726*sun)));
        float caustic=pow(spot,37.)*.347;
        outgoingLight+=mix(directionalLights[0].color,directLight.color,.38)*
          (glint+vec3(1.,1.,.71)*caustic);
      #endif
      #include <opaque_fragment>
    `)
  }
  for(const mat of [leafMaterial,flowerMaterial,stemMaterial,dewMaterial])windOnLotus(mat)
  const item = new T.Object3D(), axis = new T.Vector3(0,1,0)
  function append(type,color,ivory=0) {
    item.updateMatrix()
    if (!batches.has(type)) batches.set(type,[])
    const matrix = item.matrix.clone()
    batches.get(type).push([matrix,new T.Color(color),ivory])
    return matrix
  }
  function stalk(x,z,h,r) {
    const offset=new T.Vector3((jitter()-.5)*h*.39,h+.08,(jitter()-.5)*h*.39)
    item.position.set(x,waterY+h,z).addScaledVector(offset,-.5)
    item.scale.set(r,offset.length(),r)
    item.quaternion.setFromUnitVectors(axis,offset.clone().normalize())
    const matrix = append('stem',jitter()<.61?0x596b42:0x748854)
    shoots.push({matrix,offset,x,y:waterY+h,z,girth:r})
  }
  // Sample barycentric positions on the actual triangle after settling the
  // leaf. The pooled bead and its satellites avoid the petiole at the centre.
  const beadRandom=rng(4632)
  function droplets(geometry,transform,tint) {
    const {position,uv}=geometry.attributes
    const index=geometry.index.array
    const {stride}=geometry.userData
    const center=new T.Vector3().setFromMatrixPosition(transform)
    const vertices=[new T.Vector3(),new T.Vector3(),new T.Vector3()]
    const normal=new T.Vector3()
    const beads=[]
    function drop(ring,sector,r){
      const face=stride+2*((ring-1)*stride+(sector+stride)%stride)+(beadRandom()<.5?1:0)
      vertices.forEach((p,j)=>p.fromBufferAttribute(position,index[3*face+j]).applyMatrix4(transform))
      const [a,b,c]=vertices
      T.Triangle.getNormal(a,b,c,normal)
      if(normal.y<(r>.01 ? .82:.68))return false
      const s=beadRandom()*.59+.12,t=beadRandom()*(.9-s)
      item.position.copy(a).multiplyScalar(s).addScaledVector(b,t).addScaledVector(c,1-s-t)
      item.position.addScaledVector(normal,.644*r)
      if(Math.hypot(center.x-item.position.x,center.z-item.position.z)<r+.013)return false
      if(beads.some(b=>b.p.distanceToSquared(item.position)<(b.r+r+.001)**2))return false
      beads.push({p:item.position.clone(),r})
      item.quaternion.setFromUnitVectors(axis,normal)
      item.scale.set(r,.88*r,r*(.92+.15*beadRandom()))
      const [p,q,u]=vertices.map((_,j)=>new T.Vector2().fromBufferAttribute(uv,index[3*face+j]))
      const site=p.clone().multiplyScalar(s).addScaledVector(q,t).addScaledVector(u,1-s-t)
      const family=r>.009?'pooled':'dew'
      const attributes=beadsUV[family]
      attributes.centers.push(site.x,site.y)
      // Inverse metric of the surface triangle gives the two UV gradients
      // in the local X,Z plane of this bead, including tilt and leaf scale.
      const ab=b.clone().sub(a),ac=c.clone().sub(a)
      const aa=ab.dot(ab),bb=ac.dot(ac),cc=ab.dot(ac),det=aa*bb-cc*cc
      const du=q.sub(p),dv=u.sub(p)
      const slope=direction=>{
        direction.applyQuaternion(item.quaternion)
        const x=ab.dot(direction),y=ac.dot(direction)
        return du.clone().multiplyScalar((bb*x-cc*y)/det).addScaledVector(dv,(aa*y-cc*x)/det)
      }
      const gx=slope(new T.Vector3(r,0,0)),gz=slope(new T.Vector3(0,0,item.scale.z))
      attributes.gradients.push(gx.x,gz.x,gx.y,gz.y)
      append(family,tint)
      return true
    }
    const groups=2+Math.floor(beadRandom()*3)
    for(let i=0;i<groups;i++){
      const r=i ? .0027+.0053*beadRandom():.009+.007*beadRandom()
      const ring=i?2+Math.floor(beadRandom()*5):2
      const j=Math.floor(stride*beadRandom())
      if(!drop(ring,j,r))continue
      const count=Math.floor(beadRandom()*4)
      for(let k=0;k<count;k++){
        const adjacent=ring+Math.floor(beadRandom()*3)-1
        drop(adjacent,j+(beadRandom()>.5?1:-1)*(1+Math.floor(beadRandom()*5)),.002+.004*beadRandom())
      }
    }
  }
  function fits(x,z,r) {
    return !onDeck(x,z,r+.05) && inPond(x,z) &&
      inPond(x-r-.23,z) && inPond(x+r+.23,z) && inPond(x,z-r-.23) && inPond(x,z+r+.23)
  }
  const centers=[]
  function plant(kind,x,z,h,r,lean,ivory) {
    if(!fits(x,z,r))return false
    // Allow the edges of leaves at different levels to overlap, but reserve
    // the centre of each blade for its own stalk.
    if(centers.some(([u,v,y,s])=>{
      const distance = Math.abs(h-y)<.245 ? .86*(r+s) : (h>y?s:r)*.92
      return (x-u)**2+(z-v)**2<distance*distance
    }))return false
    centers.push([x,z,h,r])
    const leaf=kind==='pad'||kind==='lilyPad',flat=h<.06
    const foreground=x<-17&&x>-28&&z<4&&z>-5
    if(!flat)stalk(x,z,h,leaf ? .0042+.0048*r:.0058+.0034*r)
    item.position.set(x,waterY+(kind==='lily' ? .011 : h),z)
    const tilt=flat ? .012:leaf?Math.min(.84,1.23*h/r):kind==='pod' ? .91:.43
    item.rotation.set((jitter()-.5)*tilt,jitter()*tau,(jitter()-.5)*tilt,'YXZ')
    if(lean)item.rotation.set(...lean,'YXZ')
    if(leaf){
      const shoot=foreground?jitter():0
      // Leave the taller bud at the eastern turn in silhouette against
      // the water and the underside of the bridge.
      const besideBud=foreground&&x>-20.5&&x<-19&&z>.83&&z<1.5&&h<.56
      const shape=!foreground?kind:flat||besideBud?'rim':
        shoot<.218&&h>.48?'bowl':shoot<.42?'curl':shoot>.676&&h>.38?'drape':'rim'
      const growth=flat?1:shape==='bowl' ? .878:1.068+.069*cos(2.87*x-1.96*z)
      // Thin floating leaves still rise a little along their veins. A
      // spatial phase gives nearby pads different degrees of unfolding.
      const lift=(shape==='lilyPad' ? .173:.109)*(1+.197*sin(5.31*x+2.48*z))
      let flex=flat?lift:.671+jitter()*.519
      if(!flat&&besideBud){
        flex*=.29
        item.rotation.x*=.22
        item.rotation.z*=.22
      }
      item.scale.set(r*growth,r*flex,r*(.86+jitter()*.219)*growth)
      const palette=flat?[0x436550,0x606f49,0x60774b,0x355f4a]:
        [0x507f58,0x749356,0x6b9356,0x4e7754,0x46754e,0x647e45,0x527754]
      const tone = palette[Math.floor(jitter()*palette.length)]
      const tint = besideBud ? 0x39614a : tone
      const matrix = append(shape,tint)
      blades.push({geometry:plants[shape],matrix,tint,flat,dew:foreground&&!flat&&jitter()<.68})
    }else{
      const shape=foreground&&kind==='flower'?(jitter()<.48?'cup':'bloom'):kind
      item.scale.set(r,r*(.88+jitter()*.24),r)
      const pale=ivory ?? (shape==='flower' && sin(x*5.1+z*3.2)>.68 ? .96 : 0)
      const matrix=append(shape,shape!=='pod'&&jitter()<.32?0xffe7f0:0xffffff,pale)
      heads.push({matrix,geometry:plants[shape]})
    }
    return true
  }
  plant('bloom',-22,1,1.02,.179,[.32,.01,.27])
  plant('cup',-22.1,-1.55,.83,.159,null,.74)
  plant('bud',-21,1.95,.89,.139)
  plant('bloom',-23.34,.27,.784,.162,[.18,-.3,.08],.48)
  plant('flower',-14.6,4,.79,.16)
  plant('pod',-22.8,.42,.76,.224,[.18,0,.31])
  plant('cup',-20.66,1.02,.66,.158,null,.24)
  plant('cup',-22.34,2.05,1.02,.153,[.13,-.3,.12],.96)
  for(const [x,z,width,depth,count,lily] of beds) {
    for(let n=0,trials=0;n<count&&trials<count*6;trials++) {
      const a=random()*tau,d=sqrt(random())
      const u=x+width*d*cos(a),v=z+depth*d*sin(a)
      const choice=random(), flat=lily||random()<.38
      let placed
      const nearBridge=x===beds[0][0]
      if(!nearBridge && choice<.097) {
        const kind=lily?'lily':choice<.057?'flower':choice<.081?'bud':'pod'
        const h=lily ? .035 : .65+random()*.43
        const r=lily ? .09+random()*.053 : kind==='pod' ? .204 : .116+random()*.052
        placed=plant(kind,u,v,h,r)
      }else{
        const h=flat ? .012+random()*.017 : .19+random()*.6
        const r=lily ? .12+random()*.15 : .25+random()*.20
        placed=plant(lily?'lilyPad':'pad',u,v,h,r)
      }
      if(placed)n++
    }
  }
  settleLotus(blades,shoots,waterY,heads)
  for (const b of blades) if (b.dew) droplets(b.geometry,b.matrix,b.tint)
  for(const [kind,{centers,gradients}] of Object.entries(beadsUV)){
    plants[kind].setAttribute('dropCenter',new T.InstancedBufferAttribute(Float32Array.from(centers),2))
    plants[kind].setAttribute('dropGradients',new T.InstancedBufferAttribute(Float32Array.from(gradients),4))
  }
  const ranges={pad:10,lilyPad:9,bud:8,pod:9,flower:8,lily:9}
  const levels=[],drops=[]
  for(const [kind,items] of batches) {
    const leaf=leafKind[kind],dew=kind in beadsUV
    const mat=dew?dewMaterial:kind==='stem'?stemMaterial:leaf?leafMaterial:flowerMaterial
    const far=dew||kind==='stem'?null:leaf?padGeometry(kind,true):blossom(kind,true)
    const groups=kind==='stem'||kind in ranges?clusters(kind,items):[items]
    for(const entries of groups){
      const geometry=mat===flowerMaterial?flowerBatch(plants[kind],entries):plants[kind]
      const mesh=new T.InstancedMesh(geometry,mat,entries.length)
      mesh.name='lotus-'+(dew?'dew':leaf||kind)
      mesh.castShadow=!!leaf||['cup','bloom','flower'].includes(kind)
      mesh.receiveShadow=kind!=='stem'
      entries.forEach(([matrix,color],i)=>{
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,color)
      })
      mesh.computeBoundingBox()
      mesh.boundingSphere=mesh.boundingBox.getBoundingSphere(new T.Sphere())
      mesh.boundingSphere.radius+=.14
      if(dew)drops.push(mesh)
      if(far)levels.push({mesh,near:geometry,far:leaf?far:flowerBatch(far,entries),cut:ranges[kind],close:false})
      scene.add(mesh)
    }
  }
  gardenDetail(scene,levels,drops)
}
