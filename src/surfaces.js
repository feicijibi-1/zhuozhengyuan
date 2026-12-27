import * as T from 'three'

// Physical repeat (metres), relief and dry roughness. Slabs and limewashed
// screens have local UVs so the weathering follows the joints and eaves.
const finish={
  meadow:[3.7,.84,1],
  paving:[1,.94,.88],
  lime:[1,.54,.98],
  slab:[1,.64,.78],
  granite:[1.65,.63,.84],
  hall:[2.18,.49,.75],
  ashlar:[1.35,.81,.96]
}
const pending=[]
function read(name,suffix,repeat){
  const source=new Image()
  source.src=import.meta.env.BASE_URL+'surfaces/'+name+suffix+'.webp'
  // Geometry can be assembled while the browser decodes the files.
  // Texture upload is deferred until surfacesReady has resolved.
  const map=new T.Texture(source)
  if(!suffix){
    map.colorSpace=T.SRGBColorSpace
    map.userData.stoneFinish=true
  }
  pending.push(source.decode().then(()=>{map.needsUpdate=true}))
  map.name=name+suffix
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.repeat.setScalar(1/repeat)
  map.anisotropy=suffix ? 4 : 8
  return map
}
const maps={}
if(typeof document!=='undefined')for(const [name,[repeat]] of Object.entries(finish)){
  maps[name]={map:read(name,'',repeat),normalMap:read(name,'-n',repeat)}
}
export const surfacesReady=Promise.all(pending)

export function surface(name,color=0xffffff,side=T.FrontSide){
  const [,depth,roughness]=finish[name]
  return new T.MeshStandardMaterial({
    ...maps[name],name,color,side,roughness,vertexColors:true,
    normalScale:new T.Vector2(depth,depth)
  })
}
