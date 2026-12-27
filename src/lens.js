// Zoom keeps the eye fixed in the walking world. For an off-centre
// wheel gesture, solve the YXZ camera pitch and yaw that keep the object
// under the pointer. This also lets a pinch follow its moving midpoint.
const maximum=6
const limit=(x,a,b)=>Math.max(a,Math.min(b,x))
const size=x=>limit(x,1,maximum)
const editable='input,textarea,select,[contenteditable]'

export function inspection(walker,on){
  const {canvas,camera}=walker
  const quiet=matchMedia('(prefers-reduced-motion: reduce)')
  const points=new Map()
  let target=1,held=false,pin=null,zoom=1
  let onZoom
  function observe(listener){
    onZoom=listener
    listener(zoom)
  }
  function offset(clientX,clientY){
    const b=canvas.getBoundingClientRect()
    const slope=Math.tan(camera.fov*Math.PI/360)
    return {x:(2*(clientX-b.left)/b.width-1)*camera.aspect*slope,
      y:(1-2*(clientY-b.top)/b.height)*slope}
  }
  function adjust(from,to,mag){
    if(!from||!to)return
    const a=from.x/zoom,b=from.y/zoom
    const c=to.x/mag,d=to.y/mag
    const pitch=walker.pitch
    const y=(Math.sin(pitch)+b*Math.cos(pitch))/Math.hypot(a,b,1)
    const sinY=limit(y*Math.hypot(c,d,1)/Math.hypot(1,d),-1,1)
    const next=limit(Math.asin(sinY)-Math.atan(d),-1.48,1.48)
    const u=Math.cos(pitch)-b*Math.sin(pitch),v=Math.cos(next)-d*Math.sin(next)
    // At the pole the bearing is undefined. Hold it to avoid an abrupt turn.
    if(u<.1||v<.1||Math.abs(next-pitch)>.59)return
    walker.yaw+=Math.atan2(c,v)-Math.atan2(a,u)
    walker.pitch=next
  }
  function apply(next,from=null,to=from){
    adjust(from,to,next)
    if(next!==zoom){
      zoom=next
      camera.zoom=next
      camera.updateProjectionMatrix()
      onZoom?.(zoom)
    }
  }
  function setMagnification(value){
    pin=null
    target=size(value)
    held=false
    points.clear()
    apply(target)
  }
  function reset(){
    setMagnification(1)
  }
  on(window,'keydown',e=>{
    if(!walker.enabled||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target?.matches?.(editable))return
    if(e.code==='Escape')reset()
    if(e.code==='KeyZ'&&!points.size){
      e.preventDefault()
      held=true
      pin=null
    }
  })
  on(window,'keyup',e=>{if(e.code==='KeyZ')held=false})
  on(canvas,'wheel',e=>{
    if(!walker.enabled||e.altKey||e.ctrlKey||e.metaKey||!e.deltaY||points.size>1)return
    e.preventDefault()
    const m=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1
    target=size(target*Math.exp(limit(-e.deltaY*m*.00204,-.75,.75)))
    pin=document.pointerLockElement||held?null:offset(e.clientX,e.clientY)
  })
  const pair=()=>{
    const [a,b]=points.values()
    return {distance:Math.max(12,Math.hypot(a.x-b.x,a.y-b.y)),
      anchor:offset((a.x+b.x)*.5,(a.y+b.y)*.5)}
  }
  const remember=e=>points.set(e.pointerId,{x:e.clientX,y:e.clientY})
  function start(e){
    if(e.pointerType!=='touch')return false
    if(points.size>=2)return true
    canvas.setPointerCapture(e.pointerId)
    remember(e)
    if(points.size===1)return false
    pin=null
    held=false
    target=zoom
    walker.drag=null
    return true
  }
  function move(e){
    if(!points.has(e.pointerId))return false
    if(points.size<2){remember(e);return false}
    const before=pair()
    remember(e)
    const after=pair()
    target=size(zoom*after.distance/before.distance)
    apply(target,before.anchor,after.anchor)
    walker.sync()
    return true
  }
  function end(e){
    if(!points.delete(e.pointerId))return
    if(points.size===1){
      const [id,p]=points.entries().next().value
      walker.drag={id,x:p.x,y:p.y}
    }
    if(target<1.025)target=1
  }
  on(canvas,'pointercancel',end)
  on(canvas,'pointerup',end)
  on(canvas,'lostpointercapture',end)
  function update(dt){
    if(points.size>1)return
    const requested=held?Math.max(target,4):target
    if(requested===zoom)return
    let next=requested
    if(!quiet.matches){
      next=zoom*Math.pow(requested/zoom,1-Math.exp(-dt*21))
      if(Math.abs(requested-next)<.002)next=requested
    }
    apply(next,pin)
    if(zoom===requested)pin=null
  }
  return {update,reset,start,move,observe,setMagnification,get zoom(){return zoom}}
}
