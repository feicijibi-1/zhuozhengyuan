export function itinerary(plan) {
  const {paths,bridgeWalk:bridge,northBridge,rainbow,start,sites}=plan
  const reverse = line => line.slice().reverse()
  const outAndBack = line => [...line, ...reverse(line).slice(1)]
  const [main, boat, gate, west, island, south] = paths
  const westApproach = reverse(main.slice(1, 7))
  const eastBank = reverse(main.slice(6))
  const entry=eastBank.findIndex(([x,z])=>x===38&&z===6)
  const westSide = [...gate, ...west.slice(1)]
  const view = name => sites.find(site=>site.name===name).view.slice(0,2)
  eastBank.splice(entry,0,...outAndBack([...plan.eastApproach,view('梧竹幽居')]))
  const rainbowCenter = rainbow[0].map((value,i)=>(value+rainbow.at(-1)[i])/2)
  // Approach the tower lookout through the open bay north of the gallery post.
  const towerLookout = [[-34,-16],[-29,-16],view('见山楼')]
  const [snow,frost]=plan.hills
  const slopes=[[7,snow.z],view(frost.name),[snow.x,snow.z],view(snow.name),[frost.x,frost.z],[7,snow.z]]
  const route = [
    start.slice(0,2), ...bridge.slice(3), ...island.slice(0,2), ...slopes, island[2], ...northBridge,
    ...westApproach, ...outAndBack(towerLookout), ...outAndBack(westSide),
    ...boat.slice(3), ...reverse(boat).slice(1,-1), view('香洲'), boat[1],
    rainbow[0], rainbowCenter, rainbow[1], view('小飞虹'), eastBank[1],
    ...outAndBack(south), ...eastBank.slice(3),
    ...westApproach, ...bridge.slice(0,3), start.slice(0,2),
  ].filter(([x,z],i,points)=>!i || points[i-1][0]!==x || points[i-1][1]!==z)
  return route
}

// Run synchronously in the page so the renderer never sees a test position.
export function auditRoutes(garden, plan) {
  const { world, walker, camera } = garden
  const {start,sites,orientation,floorAt}=plan
  const result = {
    ok: false, failures: [], distance: 0, steps: 0, loops: 0,
    sites: [], gatePasses: 0, drops: 0, rises: 0, probes: 0, maxEyeError: 0,
  }
  const saved = {
    pos: { ...walker.pos }, vy: walker.vy, yaw: walker.yaw, pitch: walker.pitch,
    keys: [...walker.keys], stick: { ...walker.stick }, drag: walker.drag,
    enabled: walker.enabled, position: camera.position.clone(), rotation: camera.rotation.clone(),
  }
  const round = x => Math.round(x * 1000) / 1000
  const point = p => [round(p.x), round(p.z)]
  const route=itinerary(plan)
  const reverse=line=>line.slice().reverse()
  const fail = (kind, data) => result.failures.push({ kind, ...data })
  function probe(label, from, displacement, expected) {
    result.probes++
    const p = { x: from[0], z: from[1] }
    if (!world.can(p.x,p.z)) return fail('invalid probe start', { label, from })
    world.move(p, ...displacement)
    if (!world.can(p.x,p.z) || !expected(p)) fail('collision', { label, from, stoppedAt:point(p) })
  }
  function checkObstacles() {
    for (const side of [-1,1]) {
      const clear = -6 + side * .78, jamb = -6 + side * 1.32
      probe('月洞门净空', [-38.2,clear], [-1.6,0], p => Math.abs(p.x+39.8)<.001)
      probe('月洞门砖框', [-38.2,jamb], [-1.6,0], p => p.x > -38.55 && p.x < -38.39)
    }
    probe('分园墙', [-38.2,-8], [-2.5,0], p => p.x > -38.55 && p.x < -38.39)
    probe('西廊木柱', [-34,-8], [3.5,0], p => p.x > -33.17 && p.x < -33.05)
    probe('远香堂北侧池岸', [5,14.6], [0,-6], p => p.z > 14.24 && p.z < 14.36)
    probe('西曲桥南栏', [-21,4], [0,3], p => p.z > 4.48 && p.z < 4.87)
    probe('曲桥转折处东栏', [-17,1], [3,0], p => p.x > -16.55 && p.x < -16.12)
    for(const h of plan.hills){
      probe(h.name+'坐槛',[h.x,h.z],[0,2.5],p=>p.z<h.z+1.1&&p.z>h.z+.48)
    }
    for (const [x,z] of [[5,9],[-56,-5],[9,-11.5]]) {
      result.probes++
      if (world.can(x,z) || floorAt(x,z) !== null) fail('deep water', { x,z })
    }
    probe('荷风四面亭石桌', [-11.45,-2], [3,0], p => p.x > -10.78 && p.x < -10.68)
    for(const side of [-1,1]){
      probe('荷风四面亭石桌两侧',[-11,-2+side*.94],[2,0],p=>Math.abs(p.x+9)<.001)
    }
    for (const {name,x,z,visit=[x,z],view} of sites) {
      result.probes++
      if (!world.can(...visit) || !world.can(view[0],view[1])) fail('unavailable site', { name })
    }
  }
  function walk(line, direction) {
    const visited = new Set(), views = new Set()
    const p = walker.pos
    const dt = 1/50
    const speed = 2.55
    // The only movement mechanism here is the production W-key physics loop.
    // Shorten the last frame of a leg to hit its endpoint without snapping.
    walker.keys.add('KeyW')
    for (const [i,target] of line.entries()) {
      const [x,z] = target
      const dx=x-p.x, dz=z-p.z
      const length = Math.hypot(dx,dz)
      const count = Math.ceil(length/(speed*dt))
      const elapsed = length/(speed*count || 1)
      walker.yaw = Math.atan2(-dx,-dz)
      for (let step=0; step<count; step++) {
        const prev = { ...p }, velocity = walker.vy
        const before = floorAt(p.x,p.z)
        walker.update(elapsed)
        const after = floorAt(p.x,p.z)
        const travelled = Math.hypot(p.x-prev.x,p.z-prev.z)
        const onStairs=plan.hillFloor(prev.x,prev.z)!==null
        const expectedY = onStairs?after:Math.max(after, prev.y + velocity*elapsed - 4.905*elapsed**2)
        const eyeError = Math.abs(camera.position.y - p.y - 1.65)
        const along = Math.hypot(p.x-prev.x-dx/count,p.z-prev.z-dz/count)
        result.maxEyeError = Math.max(result.maxEyeError,eyeError)
        result.distance += travelled
        result.steps++
        if (before > after) result.drops++
        if (before < after) result.rises++
        if ((prev.x < -39) !== (p.x < -39)) result.gatePasses++
        const problem = after === null || !world.can(p.x,p.z) ? 'outside walkable area'
          : !(along < 1e-6) ? 'blocked or deflected'
          : !(Math.abs(p.y-expectedY) < 1e-6 && p.y>=after && p.y-after<=.121) ? 'foot height'
          : !(eyeError < 1e-6 && camera.position.x===p.x && camera.position.z===p.z) ? 'eye height'
          : null
        if (problem) {
          fail(problem, { direction, leg:i, from:line[i-1], target, at:point(p), step })
          return false
        }
      }
      for (const site of sites) {
        const [tx,tz]=site.visit||[site.x,site.z]
        if (Math.hypot(p.x-tx,p.z-tz)<.001) visited.add(site.name)
        if (Math.hypot(p.x-site.view[0],p.z-site.view[1])<.001) views.add(site.name)
      }
    }
    for (const {name} of sites) {
      if (!visited.has(name)) fail('missed center',{ direction, name })
      if (!views.has(name)) fail('missed viewpoint',{ direction, name })
    }
    if (Math.hypot(p.x-start[0],p.z-start[1])>.001 || p.y!==floorAt(p.x,p.z) || walker.vy!==0) {
      fail('return to start',{ direction, at:point(p) })
    }
    result.loops++
    result.sites = [...visited]
    return true
  }
  try {
    checkObstacles()
    walker.enabled=true
    if (!walker.place(...orientation(start))) fail('unavailable start', { start })
    else if (walk(route,'forward') && walk(reverse(route),'reverse')) {
      if (result.gatePasses!==4) fail('gate crossings',{ actual:result.gatePasses })
      if (!result.drops || result.rises!==result.drops) fail('level transitions',{ rises:result.rises,drops:result.drops })
    }
  } catch (error) {
    fail('exception',{ message:error.message,at:point(walker.pos) })
  } finally {
    Object.assign(walker.pos,saved.pos)
    walker.vy=saved.vy
    walker.yaw=saved.yaw
    walker.pitch=saved.pitch
    walker.enabled=saved.enabled
    walker.drag=saved.drag
    walker.keys.clear()
    for (const key of saved.keys) walker.keys.add(key)
    Object.assign(walker.stick,saved.stick)
    camera.position.copy(saved.position)
    camera.rotation.copy(saved.rotation)
  }
  result.distance=round(result.distance)
  result.maxEyeError=round(result.maxEyeError)
  result.ok=!result.failures.length && result.loops===2
  return result
}
