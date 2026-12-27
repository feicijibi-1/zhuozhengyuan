import * as T from 'three'

// Sun positions in the garden's local coordinates (+x east, +z south).
// These are photographic lighting studies, not an astronomical timetable.
export const suns={
  day:{azimuth:2.49,altitude:.836,irradiance:'bounce',light:[1.11,.966,.791],sky:1},
  dawn:{azimuth:-.238,altitude:.383,irradiance:'first-light',light:[1.05,.758,.439],sky:.86},
  dusk:{azimuth:3.326,altitude:.29,irradiance:'last-light',light:[.93,.45,.183],sky:.57}
}
export function direction({azimuth:a,altitude:h}){
  return new T.Vector3(Math.cos(a)*Math.cos(h),Math.sin(h),Math.sin(a)*Math.cos(h))
}
export const primaryLight=()=>{
  const options=new URLSearchParams(location.search)
  const profile=import.meta.env.DEV&&options.has('bake')&&Object.hasOwn(suns,options.get('source'))?options.get('source'):'day'
  const result={...suns[profile]}
  if(import.meta.env.DEV&&options.has('azimuth'))result.azimuth=Number(options.get('azimuth'))
  return result
}
