import * as T from 'three'
import {bands,resolution,cols,rows,left,top} from '../src/earshot.js'

export function acousticSections(scene){
  const bytes=new Uint8Array(cols*rows)
  const local=new T.Matrix4(),m=new T.Matrix4(),p=new T.Vector3(),box=new T.Box3()
  const counts={},cuts=bands.map(()=>0)
  function line(x,z,a,b,band){
    const dx=a-x,dz=b-z
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))*3))
    const mask=1<<band
    for(let i=0;i<=steps;i++){
      const X=Math.floor(x+dx*i/steps),Z=Math.floor(z+dz*i/steps)
      if(X>=0&&X<cols&&Z>=0&&Z<rows)bytes[Z*cols+X]|=mask
    }
    cuts[band]++
  }
  function section(mesh,transform,group){
    const geo=mesh.geometry
    if(!geo.boundingBox)geo.computeBoundingBox()
    box.copy(geo.boundingBox).applyMatrix4(transform)
    if(box.min.y>bands.at(-1)||box.max.y<bands[0])return
    const pos=geo.attributes.position,idx=geo.index?.array
    const world=new Float32Array(pos.count*3)
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(transform)
      world[i*3]=(p.x-left)*resolution
      world[i*3+1]=p.y
      world[i*3+2]=(p.z-top)*resolution
    }
    const length=idx?.length??pos.count
    const indices=[0,0,0]
    for(let k=0;k<length;k+=3){
      for(let i=0;i<3;i++)indices[i]=3*(idx?idx[k+i]:k+i)
      let a=world[indices[0]+1],b=world[indices[1]+1],c=world[indices[2]+1]
      const lo=Math.min(a,b,c),hi=Math.max(a,b,c)
      if(lo>bands.at(-1)||hi<=bands[0])continue
      for(let band=0;band<bands.length;band++){
        const y=bands[band]
        if(lo>y||hi<=y)continue
        let x0,z0,x1,z1
        for(let i=0;i<3;i++){
          const s=indices[i],t=indices[(i+1)%3]
          const u=world[s+1],v=world[t+1]
          if((u<=y)===(v<=y))continue
          const f=(y-u)/(v-u)
          const x=world[s]+f*(world[t]-world[s])
          const z=world[s+2]+f*(world[t+2]-world[s+2])
          if(u<=y){x0=x;z0=z}else{x1=x;z1=z}
        }
        line(x0,z0,x1,z1,band)
        counts[group]=(counts[group]??0)+1
      }
    }
  }
  scene.updateMatrixWorld(true)
  for(const root of scene.children){
    const building=root.userData.historicBuilding||root.userData.rainShelter||['xuexiang','daishuang'].includes(root.name)
    const wall=root.isGroup&&root.children.some(o=>o.material?.name==='lime')
    const stones=['太湖石','叠石与驳岸','双山 · 溪桥与石磴'].includes(root.name)
    if(!building&&!wall&&!stones)continue
    const group=building?'house':wall?'wall':'stone'
    root.traverse(o=>{
      if(!o.isMesh)return
      if(!o.isInstancedMesh)return section(o,o.matrixWorld,group)
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,local)
        section(o,m.multiplyMatrices(o.matrixWorld,local),group)
      }
    })
  }
  return {bytes,counts,cuts}
}
