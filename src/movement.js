import {bankHeight} from './relief.js'
import {inspection} from './lens.js'
import { floorAt, hillFloor } from './plan.js'

const radius = 0.26
const cell = 4
const ring = Array.from({ length: 12 }, (_, i) => [
  radius * Math.cos(i * Math.PI / 6), radius * Math.sin(i * Math.PI / 6),
])
const clamp = (x, bound) => Math.min(bound, Math.max(-bound, x))
const cellKey = (i, j) => i * 65536 + j

// Each obstacle is indexed in all cells its player-expanded footprint touches.
export class WalkWorld {
  constructor() {
    this.cells = new Map()
  }

  insert(obstacle, halfX, halfZ) {
    const { x, z } = obstacle
    const x1 = Math.floor((x + halfX + radius) / cell)
    const z1 = Math.floor((z + halfZ + radius) / cell)
    for (let i = Math.floor((x - halfX - radius) / cell); i <= x1; i++) {
      for (let j = Math.floor((z - halfZ - radius) / cell); j <= z1; j++) {
        const key = cellKey(i, j)
        if (!this.cells.has(key)) this.cells.set(key, [])
        this.cells.get(key).push(obstacle)
      }
    }
  }

  box(x, z, w, d, angle = 0) {
    const c = Math.cos(angle), s = Math.sin(angle)
    this.insert({ x, z, c, s, hw: w / 2, hd: d / 2 },
      (Math.abs(c * w) + Math.abs(s * d)) / 2,
      (Math.abs(s * w) + Math.abs(c * d)) / 2)
  }

  circle(x, z, r) {
    this.insert({ x, z, r2: (r + radius) ** 2 }, r, r)
  }

  obstaclesAt(x,z) {
    return this.cells.get(cellKey(Math.floor(x / cell), Math.floor(z / cell)))
  }

  contact(x, z) {
    const nearby = this.obstaclesAt(x,z)
    if (nearby) for (const o of nearby) {
      const dx = x - o.x, dz = z - o.z
      if (o.r2 !== undefined) {
        if (dx * dx + dz * dz < o.r2) return [dx, dz]
      } else {
        // Invert Three.js rotation.y and find the closest point on the local box.
        const u = o.c * dx - o.s * dz, v = o.s * dx + o.c * dz
        const a = u - clamp(u, o.hw), b = v - clamp(v, o.hd)
        if (a * a + b * b < radius * radius) return [o.c * a + o.s * b, o.c * b - o.s * a]
      }
    }
    return this.stems?.contact(x,z) ?? null
  }

  can(x, z) {
    if (!Number.isFinite(x + z) || this.contact(x, z) || floorAt(x, z) == null) return false
    for (const [dx, dz] of ring) if (floorAt(x + dx, z + dz) == null) return false
    return true
  }

  move(pos, dx, dz) {
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.066)
    if (!steps || !Number.isFinite(steps)) return
    dx /= steps
    dz /= steps
    const passable=(x,z)=>{
      if(!this.can(x,z))return false
      return Math.abs(floorAt(pos.x,pos.z)-floorAt(x,z))<.21
    }
    for (let i = 0; i < steps; i++) {
      const x = pos.x + dx, z = pos.z + dz
      if (passable(x, z)) {
        pos.x = x
        pos.z = z
        continue
      }
      const normal = this.contact(x, z)
      if (normal) {
        const [nx, nz] = normal
        const k = (dx * nx + dz * nz) / (nx * nx + nz * nz || 1)
        const tx = dx - k * nx, tz = dz - k * nz
        if (passable(pos.x + tx, pos.z + tz)) {
          pos.x += tx
          pos.z += tz
          continue
        }
      }
      // Axis sliding also handles corners between bridge decks and shore.
      if (dx && passable(x, pos.z)) pos.x = x
      else if (dz && passable(pos.x, z)) pos.z = z
      else break
    }
  }
}

const moveCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

export class Walker {
  constructor(camera, canvas, world) {
    this.camera = camera
    this.canvas = canvas
    this.world = world
    this.pos = { x: 0, y: 0, z: 0 }
    this.stick = { x: 0, y: 0 }
    this.yaw = this.pitch = this.vy = 0
    this.strolling = false
    this.keys = new Set()
    this._enabled = true
    this.drag = null
    this.events = new AbortController()
    const on = (el, type, fn) => el.addEventListener(type, fn, { signal: this.events.signal })
    on(window, 'keydown', e => {
      if (!this.enabled || !moveCodes.has(e.code) || e.altKey || e.ctrlKey || e.metaKey ||
        e.target?.matches?.('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      this.keys.add(e.code)
    })
    on(window, 'keyup', e => this.keys.delete(e.code))
    on(window, 'blur', () => this.clear())
    on(document, 'visibilitychange', () => this.clear())
    on(document, 'pointerlockchange', () => {
      this.clear()
      if (!this.enabled && document.pointerLockElement === canvas) document.exitPointerLock()
    })
    this.lens=inspection(this,on)
    canvas.style.touchAction = 'none'
    on(canvas, 'pointerdown', e => {
      if (!this.enabled || e.button !== 0 || document.pointerLockElement || this.lens.start(e) || this.drag) return
      canvas.setPointerCapture(e.pointerId)
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    })
    on(canvas, 'lostpointercapture', e => {
      if (this.drag?.id === e.pointerId) this.drag = null
    })
    on(canvas, 'pointermove', e => {
      if (this.lens.move(e)) return
      const p = this.drag
      if (!p || p.id !== e.pointerId || !this.enabled || document.pointerLockElement) return
      this.look(e.clientX - p.x, e.clientY - p.y, e.pointerType === 'touch' ? 0.005 : 0.0037)
      p.x = e.clientX
      p.y = e.clientY
    })
    on(document, 'mousemove', e => {
      if (this.enabled && document.pointerLockElement === canvas) this.look(e.movementX, e.movementY, 0.0021)
    })
  }

  get enabled() { return this._enabled }

  set enabled(value) {
    this._enabled = Boolean(value)
    if (!this._enabled) {
      this.clear()
      if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    }
  }

  async lock() {
    if (!this.enabled || !this.canvas.requestPointerLock) return false
    try {
      await this.canvas.requestPointerLock()
      return true
    } catch {
      // Browsers may deny lock after Esc. Dragging remains available.
      return false
    }
  }

  clear() {
    this.keys.clear()
    this.lens.reset()
    this.drag = null
    this.stick.x = this.stick.y = 0
  }

  dispose() {
    this.enabled = false
    this.events.abort()
  }

  look(dx, dy, sensitivity) {
    sensitivity /= this.lens.zoom
    this.yaw -= dx * sensitivity
    this.pitch = clamp(this.pitch - dy * sensitivity, 1.48)
    this.sync()
  }

  place(x, z, yaw, pitch = 0) {
    if (!this.world.can(x, z)) return false
    this.clear()
    this.pos.x = x
    this.pos.z = z
    this.pos.y = floorAt(x, z)
    this.yaw = yaw
    this.pitch = clamp(pitch, 1.48)
    this.vy = 0
    this.sync()
    return true
  }

  sync() {
    this.camera.position.set(this.pos.x, this.pos.y + 1.65, this.pos.z)
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
  }

  update(dt) {
    if (!this.enabled) return
    dt = Math.max(0, Math.min(0.15, dt))
    this.lens.update(dt)
    const k = this.keys
    const side = this.stick.x + k.has('KeyD') - k.has('KeyA')
    const forward = this.stick.y + (k.has('KeyW') || k.has('ArrowUp')) - (k.has('KeyS') || k.has('ArrowDown'))
    this.yaw += (k.has('ArrowLeft') - k.has('ArrowRight')) * 1.8 * dt / this.lens.zoom
    const descending=hillFloor(this.pos.x,this.pos.z)!==null||
      (this.vy===0&&bankHeight(this.pos.x,this.pos.z)>0)
    if (side || forward) {
      // Match translation to the angular sensitivity when inspecting a detail.
      // The default view keeps the original gait, Shift overrides slow walking.
      const fast = k.has('ShiftLeft') || k.has('ShiftRight')
      const speed = (fast ? 4.5 : this.strolling ? 1.32 : 2.55) / this.lens.zoom
      const distance = speed * dt / Math.max(1, Math.hypot(side, forward))
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw)
      this.world.move(this.pos, (side * c - forward * s) * distance, (-side * s - forward * c) * distance)
    }
    const ground = floorAt(this.pos.x, this.pos.z)
    this.pos.y += this.vy * dt - 4.905 * dt * dt
    this.vy -= 9.81 * dt
    if (this.pos.y <= ground || descending&&this.pos.y-ground<.68) {
      this.pos.y = ground
      this.vy = 0
    }
    this.sync()
  }
}
