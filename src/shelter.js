import {loadEarshot} from './earshot.js'
import * as T from 'three'

export const resolution=12
export const width=324*resolution,height=188*resolution
export const westEdge=-127,northEdge=-62
let roof
export function roofAt(x,z){
  const i=Math.floor((x-westEdge)*resolution),j=Math.floor((z-northEdge)*resolution)
  if(!roof||i<0||j<0||i>=width||j>=height)return 0
  return roof[j*width+i]/16
}

// The same roof outline drives the rain shader, eave runoff, stone
// wetness and attenuation of the outdoor sound field inside a hall.
export async function shelter(){
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('bake'))return null
  const [r]=await Promise.all([fetch(import.meta.env.BASE_URL+'light/shelter.volume'),loadEarshot()])
  if(!r.ok)throw Error('未能加载檐口投影')
  const stream=r.body.pipeThrough(new DecompressionStream('gzip'))
  roof=new Uint8Array(await new Response(stream).arrayBuffer())
  if(roof.length!==width*height)throw Error('檐口投影尺寸异常')
  const map=new T.DataTexture(roof,width,height,T.RedFormat)
  map.needsUpdate=true
  map.name='檐口 · 遮雨高度'
  return map
}
