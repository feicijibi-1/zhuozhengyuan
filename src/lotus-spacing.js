import * as T from 'three'

// The lake mask, baked illumination and lookouts all use the same plant
// centres. Keep those fixed. At planting time, let neighbouring blades grow
// to the available space, and let their stems lean into open water.
function bladeBounds(b, waterY) {
  const m = b.matrix.elements
  const p = b.geometry.attributes.position.array
  let lo = 0, hi = 0, radius2 = 0
  for (let i = 0; i < p.length; i += 3) {
    const u = p[i], v = p[i+1], w = p[i+2]
    const x = m[0]*u + m[4]*v + m[8]*w
    const y = m[1]*u + m[5]*v + m[9]*w
    const z = m[2]*u + m[6]*v + m[10]*w
    lo = Math.min(lo, y)
    hi = Math.max(hi, y)
    radius2 = Math.max(radius2, x*x + z*z)
  }
  b.radius = Math.sqrt(radius2)
  b.x = m[12]
  b.z = m[14]
  b.lo = b.flat ? waterY : m[13] + lo
  b.hi = b.flat ? waterY + hi - lo + .001 : m[13] + hi
  b.bottom = lo
  b.size = 1
}

// Support distance of the actual bent, tilted blade in the direction of
// its neighbour. The circumscribed circle alone over-trims elliptical leaves.
function reach(b, dx, dz) {
  const m = b.matrix.elements
  const p = b.geometry.attributes.position.array
  const a = m[0]*dx + m[2]*dz, c = m[4]*dx + m[6]*dz, d = m[8]*dx + m[10]*dz
  let outside = 0
  for (let j = 0; j < p.length; j += 3) {
    outside = Math.max(outside, a*p[j] + c*p[j+1] + d*p[j+2])
  }
  return outside
}

// Restrict the candidate stem to the blade's vertical extent, then measure
// its nearest approach. Allow for the radius and for curvature along the stem.
function freeRadius(shoot, leaf, factor) {
  const {x, y, z, offset, girth} = shoot
  const u = x - leaf.x, v = z - leaf.z
  const a = factor*offset.x, b = factor*offset.z
  const t = Math.max(0, (y - leaf.hi)/offset.y,
    Math.min((y - leaf.lo)/offset.y, (a*u + b*v)/(a*a + b*b + 1e-12)))
  return (Math.hypot(u - a*t, v - b*t) - girth*4.42-.003)/leaf.radius
}

// Retain a view into the corolla. A tall leaf may pass above a flower or
// below its sepals, so only trim it in plan if those ranges still overlap.
function reserveFlower(blade,head) {
  if(head.lo>blade.hi+.003 || blade.lo>head.hi+.003)return
  const x=head.x-blade.x,z=head.z-blade.z
  const distance=Math.hypot(x,z)
  if(distance>head.radius+blade.radius+.013)return
  const u=x/distance,v=z/distance
  const across=(distance-reach(head,-u,-v)-.013)/reach(blade,u,v)
  const y=blade.matrix.elements[13]
  const vertical=head.lo>y+.003 ? (head.lo-y-.003)/Math.max(.0001,blade.hi-y) :
    head.hi<y-.003 ? (y-head.hi-.003)/Math.max(.0001,y-blade.lo) : 0
  blade.size=Math.min(blade.size,Math.max(across,vertical))
}

export function settleLotus(blades, shoots, waterY, heads=[]) {
  const up = new T.Vector3(0,1,0)
  const tmp = new T.Object3D()
  const axis = new T.Vector3()
  for(const head of heads)bladeBounds(head,waterY)
  for (let i = 0; i < blades.length; i++) {
    const b = blades[i]
    bladeBounds(b, waterY)
    for(const head of heads)reserveFlower(b,head)
    for (let j = 0; j < i; j++) {
      const a = blades[j]
      if (a.lo > b.hi || b.lo > a.hi) continue
      const x = b.x - a.x, z = b.z - a.z
      const dist2 = x*x + z*z
      if (dist2 >= (a.radius + b.radius + .004)**2) continue
      const dist = Math.sqrt(dist2)
      const left = reach(a, x/dist, z/dist), right = reach(b, -x/dist, -z/dist)
      const ratio = (dist - .004)/(left + right)
      b.size = Math.min(b.size, ratio)
      a.size = Math.min(a.size, ratio)
    }
  }
  const close = []
  const leans = [1, .75, .5, .25, 0, -.25]
  for (const stem of shoots) {
    close.length = 0
    const {x, y, z, offset, girth} = stem
    const sweep = Math.hypot(offset.x, offset.z) + girth*4.42+.004
    for (const b of blades) {
      if (b.lo > y || (x === b.x && z === b.z)) continue
      const d2 = (x-b.x)**2 + (z-b.z)**2
      if (d2 > 1e-9 && d2 < (sweep + b.radius*b.size)**2) close.push(b)
    }
    if (!close.length) continue
    let lean = 1, best = -Infinity
    for (const factor of leans) {
      let fit = 1
      for (const b of close) fit = Math.min(fit, freeRadius(stem, b, factor)/b.size)
      if (fit > best) { best = fit; lean = factor }
      if (fit === 1) break
    }
    for (const b of close) b.size = Math.min(b.size, freeRadius(stem, b, lean))
    if (lean === 1) continue
    axis.set(offset.x*lean, offset.y, offset.z*lean)
    tmp.position.set(x,y,z).addScaledVector(axis,-.5)
    tmp.scale.set(girth,axis.length(),girth)
    tmp.quaternion.setFromUnitVectors(up,axis.normalize())
    tmp.updateMatrix()
    stem.matrix.copy(tmp.matrix)
  }
  for (const b of blades) {
    b.matrix.scale(axis.setScalar(b.size))
    // A fraction of a millimetre prevents a coplanar fight with the water.
    if (b.flat) b.matrix.elements[13] = waterY + .00045 - b.bottom*b.size
  }
}
