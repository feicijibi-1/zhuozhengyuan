import * as T from 'three'

// Atlas rows increase toward the south, along world Z. The alpha channel
// encodes signed distance to the section cut through the water, in metres.
export const shoreRate=15,shoreX=-104,shoreZ=-42
export const shoreWidth=264*shoreRate,shoreHeight=116*shoreRate
export const distanceUnit=.002
export async function loadShore(){
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('bake'))return null
  const r=await fetch(import.meta.env.BASE_URL+'light/pond.volume')
  if(!r.ok)throw Error('无法读取池岸截面')
  const packed=r.body.pipeThrough(new DecompressionStream('gzip'))
  const data=new Uint8Array(await new Response(packed).arrayBuffer())
  if(data.byteLength!==shoreWidth*shoreHeight*4)throw Error('池岸截面尺寸异常')
  const tex=new T.DataTexture(data,shoreWidth,shoreHeight)
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  tex.name='池岸 · 阴影、河床、遮蔽和有符号距离'
  return tex
}
