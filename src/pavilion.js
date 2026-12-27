import * as T from 'three'
import { inscription } from './inscriptions.js'

export function pavilion(group,model,world){
  const R=2.37,A=R*Math.cos(Math.PI/6)
  const {x,z}=group.position
  world.box(x,z,.86,.86)
  for(let i=0;i<6;i++){
    const a=Math.PI/2+i*Math.PI/3
    world.circle(x+R*Math.sin(a-Math.PI/6),z+R*Math.cos(a-Math.PI/6),.19)
    if(i%3)world.box(x+(A-.017)*Math.sin(a),z+(A-.017)*Math.cos(a),R-.06,.56,a)
  }
  const paper=new T.MeshStandardMaterial({color:0xf7d498,emissive:0xff9229,roughness:.83})
  for(const part of [...model.children]){
    if(part.name==='PaperShell'){
      const core=new T.InstancedMesh(part.geometry,paper,1)
      core.name='八棱宫灯'
      part.updateMatrix()
      core.setMatrixAt(0,part.matrix)
      group.add(core)
    }else group.add(part)
  }
  // Follow the face of the carved board already present in the Blender asset.
  const title=inscription('荷風四面','jade')
  const right=inscription('四壁荷花三面柳','couplet'),left=inscription('半潭秋水一房山','couplet')
  for(const side of [-1,1]){
    const label=new T.Mesh(new T.PlaneGeometry(1.206,.382),title)
    label.name='题额 · 荷風四面'
    label.receiveShadow=true
    label.position.set(side*(A+.222),3.143,0)
    label.rotation.y=side*Math.PI/2
    group.add(label)
    for(const s of [-1,1]){
      const plane=new T.PlaneGeometry(.212,1.633,14,1)
      const p=plane.attributes.position
      for(let j=0;j<p.count;j++)p.setZ(j,-.045*(p.getX(j)/.106)**2)
      plane.computeVertexNormals()
      const text=new T.Mesh(plane,s===1?right:left)
      text.name=s===1?'上联 · 四壁荷花三面柳':'下联 · 半潭秋水一房山'
      text.receiveShadow=true
      text.position.set(side*(A+.149),1.9395,-s*side*R*.5)
      text.rotation.y=side*Math.PI/2
      group.add(text)
    }
  }
  return paper
}
