import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {inscription,tabletFace} from './inscriptions.js'

// Local dimensions from tools/wuzhu.py. Through a moon gate the narrowest
// chord up to eye level is at the feet, not at the centre of the circle.
const wall=1.77,post=1.93,foot=.354
const halfDoor=Math.sqrt(1.415**2-1.17**2)

function registerWalls(world,x,z){
  const end=wall+.09+.019
  const span=end-halfDoor
  for(const face of [-1,1])for(const side of [-1,1]){
    const u=side*(halfDoor+span/2)
    const d=face*wall
    // Include the moulded stone returns on both sides of the whitewash.
    world.box(x+u,z+d,span,.23)
    world.box(x+d,z+u,.23,span)
    world.box(x+side*post,z+face*post,foot,foot)
  }
}

function inscriptions(group){
  function west(shape,text,height,offset,depth,kind){
    const face=new T.Mesh(shape,inscription(text,kind))
    face.name=(kind==='couplet'?'楹联 · ':'题额 · ')+text
    face.receiveShadow=true
    face.rotation.y=-Math.PI/2
    face.position.set(-depth,height,offset)
    group.add(face)
  }
  // The western observer looks east, with south on their right. The two
  // readings follow the entry for 梧竹幽居 published by the garden bureau.
  west(tabletFace(1.721,.441),'梧竹幽居',2.962,0,2.055,'gilt')
  const leaf=new T.PlaneGeometry(.179,1.959)
  west(leaf,'爽借清風明借月',1.525,post,2.101,'couplet')
  west(leaf,'動觀流水靜觀山',1.525,-post,2.101,'couplet')
}

// The parent supplies the level stone terrace. Mount before static shelter,
// material ageing and sky visibility are collected for the rest of the park.
export async function wuzhu(scene,world,x,z,y=.12){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const asset=await loader.loadAsync(import.meta.env.BASE_URL+'models/wuzhu.glb')
  const body=asset.scene.getObjectByName('wuzhu')
  if(!body?.isMesh)throw Error('梧竹幽居模型缺失')
  const group=new T.Group()
  group.name='梧竹幽居'
  group.position.set(x,y,z)
  group.userData.historicBuilding=true
  group.userData.rainShelter=true
  body.material.side=T.DoubleSide
  body.material.map.anisotropy=8
  body.castShadow=body.receiveShadow=true
  group.add(body)
  inscriptions(group)
  registerWalls(world,x,z)
  scene.add(group)
  return group
}
