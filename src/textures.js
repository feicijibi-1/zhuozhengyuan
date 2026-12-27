import * as T from 'three'
export function rng(seed){
  return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
}
export function texture(size,paint){
  const c=document.createElement('canvas')
  c.width=c.height=size
  const ctx=c.getContext('2d')
  paint(ctx,size,rng(712))
  const map=new T.CanvasTexture(c)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  return map
}
export function grain(ctx,n,rand,amount=1){
  const pixels=ctx.getImageData(0,0,n,n),data=pixels.data
  for(let k=0;k<data.length;k+=4){
    const v=(rand()+rand()-1)*amount*30
    data[k]+=v
    data[k+1]+=v
    data[k+2]+=v
  }
  ctx.putImageData(pixels,0,0)
  for(let s=4;s<=n/4;s*=2){
    const small=document.createElement('canvas')
    small.width=small.height=s
    const g=small.getContext('2d')
    for(let i=0;i<s;i++) for(let j=0;j<s;j++){
      g.fillStyle=rand()<.5?'#1a211d':'#fff5d7'
      g.fillRect(i,j,1,1)
    }
    ctx.globalAlpha=amount*.054
    ctx.drawImage(small,0,0,n,n)
  }
  ctx.globalAlpha=1
}
