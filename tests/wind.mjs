// Run the garden's actual wind equations on the GPU and compare the two
// sides of each joint. Transform feedback avoids judging a 1 mm gap by eye.
import {session} from './stability.mjs'
import {views} from '../src/lookouts.js'
import assert from 'node:assert/strict'

await session(process.argv[2]||'wind',async(page,files)=>{
  const result=await page.evaluate(async()=>{
    const {breezeField,bendLotus}=await import('/src/wind.js')
    const {waterY}=await import('/src/plan.js')
    const {scene,three:T}=garden
    const t=new T.Matrix4()
    const joints=[],origins=[],ends=[],attached=[]
    const points=[],flat=[]
    scene.traverse(o=>{
      if(!o.isInstancedMesh||!o.name.startsWith('lotus-'))return
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,t)
        if(o.name==='lotus-stem'){
          origins.push(new T.Vector3(0,-.5,0).applyMatrix4(t))
          ends.push(new T.Vector3(0,.5,0).applyMatrix4(t))
        }else if(o.name!=='lotus-dew'){
          const pt=new T.Vector3().setFromMatrixPosition(t)
          if(pt.y>waterY+.11)attached.push(pt)
          else flat.push(pt)
        }
      }
    })
    for(const pt of ends){
      const target=attached.find(p=>p.distanceToSquared(pt)<.00000001)
      if(!target)throw Error('Missing joint '+pt.toArray())
      joints.push([pt,target])
    }
    for(const [a,b] of joints)points.push(...a.toArray(),...b.toArray())
    const fixedStart=points.length
    for(const p of [...origins,...flat])points.push(...p.toArray())
    const gl=document.createElement('canvas').getContext('webgl2')
    const program=gl.createProgram()
    function compile(type,src){
      const unit=gl.createShader(type)
      gl.shaderSource(unit,'#version 300 es\nprecision highp float;\n'+src)
      gl.compileShader(unit)
      if(!gl.getShaderParameter(unit,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(unit))
      gl.attachShader(program,unit)
    }
    compile(gl.VERTEX_SHADER,breezeField+bendLotus+
      'layout(location=0) in vec3 p;out vec3 movement;void main(){movement=waterPlantMotion(p);gl_Position=vec4(0.,0.,0.,1.);}')
    compile(gl.FRAGMENT_SHADER,'out vec4 c;void main(){c=vec4(1.);}')
    gl.transformFeedbackVaryings(program,['movement'],gl.INTERLEAVED_ATTRIBS)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const input=gl.createBuffer(),output=gl.createBuffer(),data=new Float32Array(points)
    gl.bindBuffer(gl.ARRAY_BUFFER,input)
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0)
    gl.enableVertexAttribArray(0)
    gl.bindBuffer(gl.ARRAY_BUFFER,null)
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,output)
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,data.byteLength,gl.DYNAMIC_READ)
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,output)
    gl.enable(gl.RASTERIZER_DISCARD)
    const time=gl.getUniformLocation(program,'gardenTime')
    const speed=gl.getUniformLocation(program,'windStrength')
    let maxSeparation=0,maxStroke=0,maxFixed=0,maxQuiet=0
    const buffer=new Float32Array(points.length)
    const count=128
    for(let i=0;i<count;i++){
      gl.uniform1f(time,i*1.331)
      gl.uniform1f(speed,i?1:0)
      gl.beginTransformFeedback(gl.POINTS)
      gl.drawArrays(gl.POINTS,0,data.length/3)
      gl.endTransformFeedback()
      gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,buffer)
      for(let j=0;j<fixedStart;j+=6){
        for(let k=j;k<j+3;k++){
          const separation=Math.abs(data[k]+buffer[k]-data[k+3]-buffer[k+3])
          maxSeparation=Math.max(maxSeparation,separation)
        }
        maxStroke=Math.max(maxStroke,Math.hypot(buffer[j],buffer[j+1],buffer[j+2]))
      }
      for(let j=fixedStart;j<buffer.length;j++)maxFixed=Math.max(maxFixed,Math.abs(buffer[j]))
      if(i===0)for(const x of buffer)maxQuiet=Math.max(maxQuiet,Math.abs(x))
    }
    gl.disable(gl.RASTERIZER_DISCARD)
    const error=gl.getError()
    return {roots:origins.length,attached:attached.length,flat:flat.length,count,checks:points.length/3*count,
      maxSeparation,maxStroke,maxFixed,maxQuiet,error}
  })
  console.log(result)
  assert.equal(result.error,0)
  assert.equal(result.maxFixed,0)
  assert.equal(result.maxQuiet,0)
  assert.equal(result.roots,result.attached)
  assert(result.roots>250&&result.flat>=406)
  assert(result.maxStroke>.02&&result.maxStroke<.07&&result.maxSeparation<.00002)
  const camera=views.find(([id])=>id==='flower')[1]
  assert(await page.evaluate(v=>garden.walker.place(...garden.orientation(v)),camera))
  for(const key of ['moving','quiet','rain']){
    await page.emulateMedia({reducedMotion:key==='quiet'?'reduce':'no-preference'})
    await page.evaluate(key=>garden.sky.mode.rain=key==='rain',key)
    await page.waitForTimeout(1330)
    await page.screenshot({path:files+'/'+key+'.jpg',quality:95})
    const sample=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(inspectGarden.sample()))))
    assert(sample.sigma>12)
  }
  return result
},{width:1536,height:864})
