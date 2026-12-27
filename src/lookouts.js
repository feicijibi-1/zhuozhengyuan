import {studies} from './studies.js'
import {eastCourt,extraSites} from './plan.js'
// Name, walkable point (x, z), target (x, z) and pitch in radians.
export const views=[
  ['bridge',[-24.7,4,-10,-3,.055]],
  ['roof',[-17,-2,-10,-2,.367]],
  ['tower',[-29,-15,-21,-25,.307]],
  ['window',[-45.95,14.13,-54,15,.06]],
  ['flower',[-22.4,3.67,-22,1,-.256]],
  ['passage',[-43.84,-6,-34,-6,.035]],
  ['hall',[5,22,1.55,19.55,-.08]],
  ['boat',[-29,22,-25,13,.357]],
  ['west-hill',[9.03,-9.4,2.32,-9.4,.307]],
  ['east-hill',[6.93,-9.4,13.85,-9.4,.322]],
  ['borrowed-view',[2.32,-9.4,5,22,-.064]],
  ['creek',[9,-9.4,9,-11,-.434]],
  ['framed',[13.85,-9.4,2.32,-9.4,-.09]],
  ['carving',[-11.68,-2,-10,-2,.837]],
  ['autumn-window',[-54,17,-57.5,12.2,.045]],
  ['tea',[1.55,20.88,1.55,19.16,-.306]],
  ['pool',[-24.4,4.65,-23.55,7.4,-.646]],
  ['lotus-water',[-20,3.45,-19.88,1.11,-.66]],
  ['ripples',[5,14.68,4.6,11.3,-.527]]
]

// Repeatable close views. Magnification changes the field of view only.
// Keep these separate from the historical 19-camera comparison series.
export const foliageViews=[
  ['curtain','柳下望楼',[-25,0,-25,-4,.365],2.1],
  ['near','垂柳叶脉',[-25,-.57,-25,-4,.666],3.8],
  ['willow','岛边垂枝',[-3,-2,.04,-4.36,.58],2.25],
  ['sun','林间透光',[-9,-32,-12,-36,.82],3.58],
  ['shrub','墙下灌木',[3.07,-36.18,3.86,-38.92,-.29],2.25],
  ['shrubside','侧看新梢',[3,-38.48,4,-42,-.79],1.85],
  ['tips','竹梢仰观',[43.03,13.94,43.27,13.73,1.12],2],
  ['bamboo','东岸竹影',[42.19,11.65,44.36,9.2,.472],3.31],
  ['pad','曲桥荷叶',[-22.4,3.67,-22,1,-.256],2.72],
  ['pond','贴水浮叶',[-20,3.45,-19.88,1.11,-.66],3.6]
]
export function leafView(name){
  if(name?.startsWith('scene-'))return studies.find(([id])=>name==='scene-'+id)
  return foliageViews.find(([id])=>name==='leaf-'+id)
}

export function lookout(name){
  if(name==='stone-lab')return [-96,56.9,-96,61.4,-.045]
  const detail=leafView(name)
  if(detail)return detail[2]
  if(name==='wuzhu'||name==='pagoda')return eastCourt.view
  if(name==='east-bank')return [34,11.6,39.55,11.6,.313]
  const key=name==='lotus'?'lotus-water':name==='koi'?'pool':name
  return views.find(([id])=>id===key)?.[1]??extraSites.find(s=>s.id===key)?.view
}
