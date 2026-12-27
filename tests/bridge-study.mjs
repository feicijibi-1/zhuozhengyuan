// Usage: node tests/bridge-study.mjs stone15a [--quick|--check|--full] [--compare=stone15a]
// Captures the source revision and the same camera paths on each run.
// The inspection angles below water's bank use a detached camera on the
// isolated test page. All standing views use the normal walker and eye.
import {session} from './stability.mjs'
import {copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const folder=process.argv[2]||'stone15-study'
const quick=process.argv.includes('--quick'),full=process.argv.includes('--full')
const check=process.argv.includes('--check')
const compare=process.argv.find(x=>x.startsWith('--compare='))?.slice(10)
if(compare)assert(/^stone15[\w-]*$/.test(compare))
assert(/^stone15[\w-]*$/.test(folder))
const location='screens/'+folder
assert(!existsSync(location+'/report.json'),'Choose a new folder to preserve the comparison')
mkdirSync(location+'/sources',{recursive:true})
for(const name of ['terrain','paving','stonebridge']){
  const source=(compare?'screens/'+compare+'/sources/':'src/')+name+'.js'
  if(existsSync(source))copyFileSync(source,location+'/sources/'+name+'.js')
}
// A historical revision is substituted only on this isolated test server.
// The main app, baked sky and current floor-shadow pass are left intact.
const plugins=compare?[{name:'compare-bridge',enforce:'pre',load(id){
  const m=id.replaceAll('\\','/').match(/\/src\/(terrain|paving|stonebridge)\.js$/)
  if(m)return readFileSync(location+'/sources/'+m[1]+'.js','utf8')
}}]:[]
const views=[
  ['arrival',[-24.7,4,-10,-3,.055]],
  ['joint',[-22.35,3.51,-20.4,4.52,-.762]],
  ['bend',[-25,1.77,-24.53,4,-.563]],
  ['seat',[-14.94,-2,-11.6,-2.35,-.466]],
  ['head',[-32,0,-25,0,-.269]],
  ['north',[7,-19.28,7.26,-22,-.537]],
  ['gallery',[-34,-2.95,-26.8,0,-.24]],
  ['side',[-19.2,1.55,-21.55,4,-.085,.39]],
  ['pier',[-26.35,6.95,-23.3,4,-.128,.47]],
  ['waterline',[-24.7,5.92,-25.86,4.94,-.238,.104]],
  ['abutment',[-30.56,2.95,-29.4,0,-.117,.44]],
  ['pavilion',[-12.48,-5.88,-13.61,-2,-.154,.54]],
  ['bearing',[-14.72,-4.23,-13.18,-3,-.119,.19]],
  ['entrance',[-34.28,-2.35,-33.94,.05,-.633]],
  ['dogleg',[-17.22,4.26,-16.68,5.1,-1.028]],
  ['crossing',[-5,-2,-10,-2,-.29]],
  ['canal',[-12.4,23,-20,22.7,-.413]],
]

async function survey(){
  const {auditRoutes}=await import('/tests/route.mjs')
  const plan=await import('/src/plan.js')
  const {three:T,world,scene}=garden
  const physical=auditRoutes(garden,plan)
  const {bridges,floorAt}=plan
  const faces=new Map(),cuts=new Map(),counts={}
  const key=(x,z)=>Math.floor(x)*256+Math.floor(z)
  scene.updateMatrixWorld()
  let triangles=0,batches=0,invalid=0,meshBytes=0,flat=0,bridgeBytes=0,bridgeMesh
  const stone=['granite','slab','hall']
  const v=new T.Vector3()
  for(const o of scene.children){
    if(!o.isMesh||o.name||!stone.includes(o.material?.name))continue
    const geo=o.geometry,pos=geo.attributes.position,idx=geo.index?.array
    const data=new Float64Array(pos.count*3)
    for(let i=0;i<pos.count;i++)v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).toArray(data,3*i)
    const m=o.material.name,n=idx?.length??pos.count
    if(geo.attributes.stoneJoints)bridgeMesh={data,idx,n}
    const bytes=Object.values(geo.attributes).reduce((total,v)=>total+v.array.byteLength,idx?.byteLength??0)
    if(m==='slab')bridgeBytes+=bytes
    meshBytes+=bytes
    counts[m]=(counts[m]||0)+n/3
    triangles+=n/3
    batches++
    for(let i=0;i<n;i+=3){
      const a=idx?3*idx[i]:3*i,b=idx?3*idx[i+1]:a+3,c=idx?3*idx[i+2]:a+6
      const x=data[a],y=data[a+1],z=data[a+2],u=data[b]-x,w=data[b+1]-y,t=data[b+2]-z
      const e=data[c]-x,f=data[c+1]-y,g=data[c+2]-z,det=u*g-t*e
      if(!Number.isFinite(det+y+w+f)){invalid++;continue}
      if(m==='slab' && Math.hypot(det,w*g-t*f,u*f-w*e)<1e-10)flat++
      const floor=det< -1e-10 && Math.max(y,y+w,y+f)>=-.1 && Math.min(y,y+w,y+f)<=.2
      const profile=geo.attributes.stoneJoints&&Math.abs(det)>1e-10
      if(!floor&&!profile)continue
      const tri={x,y,z,u,w,t,e,f,g,det,m}
      for(let X=Math.floor(Math.min(x,x+u,x+e));X<=Math.floor(Math.max(x,x+u,x+e));X++){
        for(let Z=Math.floor(Math.min(z,z+t,z+g));Z<=Math.floor(Math.max(z,z+t,z+g));Z++){
          const k=key(X,Z)
          if(floor){
            if(!faces.has(k))faces.set(k,[])
            faces.get(k).push(tri)
          }
          if(profile){
            if(!cuts.has(k))cuts.set(k,[])
            cuts.get(k).push(tri)
          }
        }
      }
    }
  }
  const snap=x=>Number(x.toFixed(5))
  function section(x,z,collection=cuts){
    const top=[],bottom=[]
    for(const a of collection.get(key(x,z))??[]){
      const dx=x-a.x,dz=z-a.z
      const s=(dx*a.g-dz*a.e)/a.det,t=(dz*a.u-dx*a.t)/a.det
      if(s< -1e-6||t< -1e-6||s+t>1.000001)continue
      const values=a.det<0?top:bottom
      values.push(snap(a.y+s*a.w+t*a.f))
    }
    const levels=arr=>[...new Set(arr)].sort((a,b)=>b-a)
    return {x,z,top:levels(top),bottom:levels(bottom)}
  }
  // Weld equal positions only for the audit, preserving every actual crease
  // and UV seam in the renderer. Each solid must close in both orientations
  // along every edge. The horizontal recessed mortar is a bed, not a solid.
  function shells({data,idx,n}){
    const ids=new Map(),parent=[],base=[],edges=new Map(),points=[]
    const root=i=>parent[i]===i?i:parent[i]=root(parent[i])
    function vertex(i){
      const k=idx?idx[i]*3:i*3
      const p=[data[k],data[k+1],data[k+2]],key=p.join(',')
      if(ids.has(key))return ids.get(key)
      const id=ids.size
      ids.set(key,id);parent.push(id);points.push(p)
      return id
    }
    const stats={count:0,byType:{},bedFaces:0,openEdges:0,unseated:[],rays:0}
    for(let i=0;i<n;i+=3){
      const tri=[vertex(i),vertex(i+1),vertex(i+2)]
      const [a,b,c]=tri.map(id=>points[id])
      const level=a[1]===b[1]&&a[1]===c[1]
      if(level&&Math.abs(a[1]-.111)<1e-6){stats.bedFaces++;continue}
      for(let edge=0;edge<3;edge++){
        const u=tri[edge],v=tri[(edge+1)%3]
        parent[root(u)]=root(v)
        const id=Math.min(u,v)*n*3+Math.max(u,v)
        edges.set(id,(edges.get(id)??0)+(u<v?1:n+1))
      }
      if(level&&(b[0]-a[0])*(c[2]-a[2])>(b[2]-a[2])*(c[0]-a[0]))base.push(tri)
    }
    for(const v of edges.values())if(v!==n+2)stats.openEdges++
    const bodies=new Map()
    for(const tri of base){
      const id=root(tri[0])
      if(!bodies.has(id))bodies.set(id,[])
      bodies.get(id).push(tri.map(i=>points[i]))
    }
    for(const body of bodies.values()){
      const y=body[0][0][1]
      const type=y<-.6?'pier':y<-.12?'cap':y<0?'slab':y<.05?'rim':y<.2?'post':'rail'
      stats.count++
      stats.byType[type]=(stats.byType[type]||0)+1
      if(type==='pier')continue
      const span=k=>{
        const v=body.flat().map(p=>p[k])
        return [Math.min(...v),Math.max(...v)]
      }
      const [x1,x2]=span(0),[z1,z2]=span(2),xAxis=x2-x1>z2-z1
      const endA=xAxis?x1:z1,endB=xAxis?x2:z2
      let first=Infinity,last=-Infinity
      // Probe the middle and the inside of each lower corner. A long rail
      // or flag must actually bear at both ends, including mitered corners.
      for(const face of body)for(let j=-1;j<3;j++){
        let x=0,z=0
        for(let k=0;k<3;k++){
          const w=j<0?1/3:j===k?.966:.017
          x+=w*face[k][0];z+=w*face[k][2]
        }
        stats.rays++
        const seated=(type==='slab'&&!plan.inPond(x,z)) || section(x,z,type==='rim'?faces:cuts)
          .top.some(h=>h>=y-.00005&&h<=y+(type==='rim'?.042:.004))
        if(!seated)continue
        const t=xAxis?x:z
        first=Math.min(first,t);last=Math.max(last,t)
      }
      if(!Number.isFinite(first)||(['slab','rail'].includes(type)&&Math.max(first-endA,endB-last)>.35)){
        stats.unseated.push({type,bounds:[x1,z1,x2,z2].map(snap),ends:[first-endA,endB-last].map(snap)})
      }
    }
    return stats
  }
  const solids=bridgeMesh?shells(bridgeMesh):null
  const profile=cuts.size?{
    rail:section(-21.06,5.025),opening:section(-21.06,4.86),
    post:section(-22.584,4.979),
    westBearing:section(-13.27,-1.955),eastBearing:section(-6.732,-2.054),
    northPier:section(7.041,-18.047),coveredPier:section(-18.041,23.148)
  }:null
  if(profile){
    // Resolve the built width, the clear width between the parapets and
    // the usable width for the controller independently, at 1 mm spacing.
    let left=-Infinity,right=Infinity,leftCount=0,rightCount=0,clear=0
    for(let k=0;k<2250;k++){
      const z=2.875+(k+.5)/1000
      if(world.can(-21.06,z))clear++
      if(!section(-21.06,z).top.some(y=>y>.42))continue
      if(z<4){left=Math.max(left,z);leftCount++}
      else{right=Math.min(right,z);rightCount++}
    }
    const {rail:r,post:p}=profile
    profile.dimensions={height:snap(r.top[0]-r.top[1]),beamDepth:snap(r.top[0]-r.bottom[0]),
      opening:snap(r.bottom[0]-r.top[1]),slab:snap(r.top[1]-r.bottom[1]),
      waterGap:snap(r.bottom[1]-plan.waterY),left:leftCount*.001,right:rightCount*.001,
      between:snap(right-left-.001),walkable:clear*.001}
    // Positive is air. The bottom edges of the dressed stones may be
    // seated slightly into the supporting surface, but never above it.
    const contacts=[p.bottom[0]-p.top[1],p.bottom[1]-p.top[2],
      p.bottom[2]-p.top[4],p.bottom[3]-p.top[5]]
    for(const cut of [profile.westBearing,profile.eastBearing,profile.northPier,profile.coveredPier]){
      contacts.push(cut.bottom[0]-cut.top[2],cut.bottom[1]-cut.top[3])
    }
    profile.contacts=contacts.map(snap)
  }
  const support=(x,z)=>{
    let top=-Infinity,strict=false,overlap=false,material
    for(const a of faces.get(key(x,z))??[]){
      const dx=x-a.x,dz=z-a.z
      const s=(dx*a.g-dz*a.e)/a.det,t=(dz*a.u-dx*a.t)/a.det
      if(s< -1e-6||t< -1e-6||s+t>1.000001)continue
      const y=a.y+s*a.w+t*a.f
      if(y>.18)continue
      const interior=s>1e-5&&t>1e-5&&s+t<.99999
      if(y-top>.0002)overlap=false
      if(interior&&strict&&Math.abs(y-top)<.0002)overlap=true
      if(y>top){top=y;material=a.m;strict=interior}
    }
    return {top,overlap,material}
  }
  const rows=[]
  for(const [i,[line,width]] of bridges.entries()){
    const stats={name:['荷风四面亭曲桥','北桥','小飞虹'][i],points:0,joints:0,noSupport:0,
      overlap:0,maxRise:0,maxFall:0,meanAbsolute:0,materials:{},examples:[]}
    for(let j=1;j<line.length;j++){
      const [a,b]=line[j-1],[c,d]=line[j]
      const len=Math.hypot(c-a,d-b),dx=(c-a)/len,dz=(d-b)/len
      const n=Math.ceil(len/.033)
      for(let k=0;k<=n;k++)for(let s=-3;s<=3;s++){
        const x=a+(c-a)*k/n-dz*s*(width/2-.48)/3,z=b+(d-b)*k/n+dx*s*(width/2-.48)/3
        if(!world.can(x,z))continue
        const y=floorAt(x,z)
        if(y===null)continue
        const center=support(x,z)
        if(center.overlap){
          stats.overlap++
          if(stats.examples.length<6)stats.examples.push({at:[snap(x),snap(z)],level:center.top})
        }
        stats.points++
        let hit=center
        if(Math.abs(center.top-y)>.016){
          const offsets=[[.026,0],[-.026,0],[0,.026],[0,-.026]]
          const ok=offsets.map(([u,v])=>support(x+u,z+v)).filter(q=>Math.abs(q.top-y)<=.016)
          if(ok.length>=2){stats.joints++;hit=ok.sort((a,b)=>b.top-a.top)[0]}
        }
        const error=hit.top-y
        const material=hit.material??'missing'
        stats.materials[material]=(stats.materials[material]||0)+1
        if(Math.abs(error)>.016){
          stats.noSupport++
          if(stats.examples.length<6)stats.examples.push([snap(x),snap(z),snap(error)])
        }
        stats.maxFall=Math.max(stats.maxFall,-error)
        stats.maxRise=Math.max(stats.maxRise,error)
        stats.meanAbsolute+=Math.abs(error)
      }
    }
    stats.maxFall=snap(stats.maxFall)
    stats.maxRise=snap(stats.maxRise)
    stats.meanAbsolute=snap(stats.meanAbsolute/stats.points)
    rows.push(stats)
  }
  // A sweep over the complete footprint also reaches the long sides of
  // the shallow landing steps, outside the seven central walking lines.
  const footprint={checked:0,skipped:0,unsupported:0,overlap:0,maximum:0,examples:[]}
  for(const [cx,cz,w,d] of [...plan.spans,[-10,-2,6.41,7.4]]){
    const nx=Math.ceil(w/.067),nz=Math.ceil(d/.067)
    for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
      const x=cx+(i/nx-.5)*(w-.00006),z=cz+(j/nz-.5)*(d-.00006)
      if(!world.can(x,z)||floorAt(x,z)!==.12){footprint.skipped++;continue}
      const v=support(x,z)
      const delta=snap(Math.abs(v.top-.12))
      footprint.checked++
      if(v.overlap)footprint.overlap++
      if(delta>.016)footprint.unsupported++
      if((v.overlap||delta>.016)&&footprint.examples.length<8){
        footprint.examples.push({at:[snap(x),snap(z)],delta,overlap:v.overlap})
      }
      footprint.maximum=Math.max(footprint.maximum,delta)
    }
  }
  const barriers=[...new Set([...world.cells.values()].flat())].filter(o=>{
    const {x,z}=o
    return x>=-31.1&&x<=.6&&z>=-3.2&&z<=5.2 || x>=5.8&&x<=11.2&&z>=-29&&z< -17.9
  })
  return {rows,footprint,triangles,batches,meshBytes,bridgeBytes,invalid,flat,counts,profile,solids,physical,barriers}
}

const width=full?1536:quick?944:1200,height=Math.round(width*9/16)
await session(folder,async(page,files)=>{
  const {barriers,...results}=await page.evaluate(survey)
  writeFileSync(files+'/barriers.json',JSON.stringify(barriers))
  if(folder!=='stone15a'&&existsSync('screens/stone15a/barriers.json')){
    const baseline=JSON.parse(readFileSync('screens/stone15a/barriers.json','utf8'))
    assert.deepEqual(JSON.parse(JSON.stringify(barriers)),baseline,'The bridge collision footprint changed')
  }
  console.log('Standing survey',results.rows,results.counts,results.footprint,results.profile?.dimensions,results.solids)
  const shots=[]
  async function weather(sun,rain){
    await page.evaluate(({sun,rain})=>Object.assign(garden.sky.mode,{night:false,rain,sun}),{sun,rain})
    await page.waitForFunction(({sun,rain})=>{
      const {source,uniforms:u}=garden.sky
      return source===sun&&u.clearSun.value===1&&u.rain.value===Number(rain)&&
        u.evening.value===Number(sun==='dusk')&&u.morning.value===Number(sun==='dawn')
    },{sun,rain},{timeout:45000})
  }
  async function shot(id,state){
    const [name,pose]=views.find(([key])=>key===id)
    const data=await page.evaluate(async pose=>{
      const {orientation,walker,camera,renderer,sky}=garden
      const [x,z,yaw,pitch]=orientation(pose)
      const diagnostic=pose.length>5
      walker.enabled=!diagnostic
      if(!diagnostic){
        if(!walker.place(x,z,yaw,pitch))throw Error('Blocked at '+[x,z])
      }else{
        camera.position.set(x,pose[5],z)
        camera.rotation.set(pitch,yaw,0,'YXZ')
      }
      const frame=()=>new Promise(requestAnimationFrame)
      renderer.setPixelRatio(1.2)
      await frame()
      await frame()
      if(!diagnostic&&Math.abs(camera.position.y-walker.pos.y-1.65)>1e-5)throw Error('Eye height')
      const sample=diagnostic?null:inspectGarden.sample()
      return {pose,diagnostic,sample,eye:camera.position.y,rain:sky.uniforms.rain.value,film:sky.uniforms.film?.value,
        sun:sky.source,scale:renderer.getPixelRatio(),draws:renderer.info.render.calls,
        triangles:renderer.info.render.triangles}
    },pose)
    await page.screenshot({path:files+'/'+state+'-'+name+'.jpg',quality:95,timeout:45000})
    shots.push({name,state,...data})
  }
  if(!check){
    for(const name of quick?['arrival','joint','bend','pier','side','seat','north']:views.map(v=>v[0]))await shot(name,'day')
    await weather('dawn',false)
    for(const name of quick?['joint','side']:['arrival','joint','side','seat'])await shot(name,'dawn')
    await weather('day',true)
    for(const name of quick?['joint']:['arrival','bend','pier','joint','seat','canal'])await shot(name,'rain')
    await weather('day',false)
    for(const name of quick?['joint']:['joint','pier','arrival','seat','canal'])await shot(name,'after')
  }
  return {...results,shots,colliders:barriers.length,compare}
},{width,height,plugins})

const report=JSON.parse(readFileSync(location+'/report.json','utf8'))
assert(report.physical.ok&&report.physical.maxEyeError<1e-6)
assert.equal(report.invalid+report.flat,0,'Malformed bridge triangle')
if(report.shots.some(s=>s.film!==undefined)){
  for(const s of report.shots){
    if(s.state==='rain')assert(s.film>.98&&s.rain===1)
    if(s.state==='after')assert(s.film>0&&s.rain===0)
  }
}
assert(report.rows.every(r=>r.points>1000&&r.noSupport+r.overlap===0),'Standing grid mismatch')
assert(report.footprint.checked>25000&&report.footprint.unsupported+report.footprint.overlap===0,
  'Landing step or edge lacks support. See report.json')
if(report.profile){
  const {dimensions:m,contacts}=report.profile
  assert(m.height>.33&&m.height<.395&&m.opening>.18&&m.opening<.24)
  assert(m.beamDepth>.133&&m.beamDepth<.17&&m.slab>.15&&m.slab<.18&&m.waterGap>.26)
  assert(m.left>.14&&m.right>.14&&m.between>1.8&&m.walkable>1.29)
  assert(contacts.every(v=>Number.isFinite(v)&&v<=0&&v>-.004),'Unseated bridge member')
  const {solids}=report
  assert(solids.count>250&&solids.rays>12000)
  assert.equal(solids.openEdges,0,'Unmatched geometric edge on a dressed stone')
  assert.deepEqual(solids.unseated,[],'Missing contact at the bottom of a bridge component')
}
