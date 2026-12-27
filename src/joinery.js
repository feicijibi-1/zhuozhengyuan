import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Clear panes, shell tiles and the blue-violet lozenges pass different amounts
// of light. Use the colours of the individual panes from Blender.
function glaze(mesh) {
  const c = mesh.geometry.getAttribute('color')
  const rgba = new Float32Array(c.count * 4)
  for (let i = 0; i < c.count; i++) {
    const r = c.getX(i), g = c.getY(i), b = c.getZ(i)
    const blue = b > 2 * g
    rgba.set([r, g, b, blue ? .76 : r > .65 ? .48 : .22], i * 4)
  }
  mesh.geometry.setAttribute('color', new T.BufferAttribute(rgba, 4))
  Object.assign(mesh.material, {
    transparent: true, opacity: 1, depthWrite: false, forceSinglePass: true,
    side: T.DoubleSide, roughness: .16
  })
}

export async function loadJoinery() {
  const url = import.meta.env.BASE_URL + 'models/garden_joinery.glb'
  const { scene } = await new GLTFLoader().loadAsync(url)
  const templates = new Map(), buildings = new Map()
  scene.traverse(mesh => {
    if (!mesh.isMesh) return
    const glass = mesh.name.endsWith('_glass')
    if (glass) glaze(mesh)
    else if (mesh.material.map) mesh.material.map.anisotropy = 4
    const base = glass ? mesh.name.slice(0, -6) : mesh.name
    // Harmonize Xiangzhou upper timber spandrel panel with aged chestnut joinery.
    if (!glass && base === 'boat_upper' && mesh.material?.color) {
      mesh.material = mesh.material.clone()
      mesh.material.color.multiply(new T.Color(0xbfa28d))
      mesh.material.roughness = Math.max(mesh.material.roughness ?? .6, .66)
    }
    if (!templates.has(base)) templates.set(base, [])
    templates.get(base).push({ geometry: mesh.geometry, material: mesh.material, glass })
  })

  function bay(group, f, width, height, kind, style) {
    const key = style === 'open' ? 'open' : kind + '_' + style
    if (!templates.has(key)) throw new Error('缺少木作构件 ' + key)
    if (style === 'screen') f.stop(0, 0, width, .15)
    if (style === 'wall') f.stop(0, 0, width, .17)
    if (!buildings.has(group)) buildings.set(group, new Map())
    const batches = buildings.get(group)
    if (!batches.has(key)) batches.set(key, [])
    // Disregard the layout of the source library. Work in the local coordinates
    // of the existing facade, preserving the beam soffit and clear entrance.
    const origin = f.at(0, 0)
    const right = f.at(1, 0).sub(origin).multiplyScalar(width / 2.70)
    const out = f.at(0, 0, 1).sub(origin)
    const rise = (height - .207) / 3
    batches.get(key).push(new T.Matrix4().makeBasis(right, new T.Vector3(0, rise, 0), out).setPosition(origin))
  }

  function finish() {
    for (const [group, batches] of buildings) {
      for (const [key, transforms] of batches) {
        for (const { geometry, material, glass } of templates.get(key)) {
          const part = new T.InstancedMesh(geometry, material, transforms.length)
          part.name = key + (glass ? '_glass' : '_wood')
          transforms.forEach((matrix, i) => part.setMatrixAt(i, matrix))
          part.receiveShadow = true
          part.castShadow = !glass
          if (glass) part.renderOrder = 1
          group.add(part)
        }
      }
    }
    buildings.clear()
  }
  return { bay, finish }
}
