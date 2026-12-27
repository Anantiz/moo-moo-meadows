// The map: a canvas that shows one tick, and the way from one tick to the next.
import { BELTS, BUILDINGS, CHAIN, route, TRAIN, WORLD_BOX, ZONES, type Building } from '../atlas.ts'
import type { View } from './api.ts'
import { beltBed, bush, FONT, ground, ITEM, MONO, noise, OWNER, parcel, REALITY, rock, round, shell, zone, type Ctx } from './art.ts'

type Point = [number, number]
interface Camera { x: number; y: number; z: number }
type Mail = View['queue'][number]
interface Trip { path: Point[]; kind: string; name: string; start: number; end: number; reverse: boolean }

const GOLD = '#ffd24a'
const PAPER = '#f3efdc'
const FLOOR = 1.5 // resolution of the cached floor
const OUTSIDE = '#2a2118'
const WAGON = 143
const HOUSES = new Map([...BUILDINGS, CHAIN].map((b) => [b.id, b]))
const LIVE = BUILDINGS.filter((b) => b.reality !== 'absent')

const pathLength = (p: Point[]) => p.slice(1).reduce((s, [x, y], i) => s + Math.hypot(x - p[i]![0], y - p[i]![1]), 0)
function along(path: Point[], t: number): Point {
  let left = pathLength(path) * Math.min(1, Math.max(0, t))
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!]
    const d = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (left <= d) return [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d]
    left -= d
  }
  return path.at(-1)!
}
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2)

export class GameMap {
  /** 0 lets the zoom decide; 1 to 3 is the amount of writing on the map. */
  detail = 0
  follow = true
  onPick: (id: string | null) => void = () => {}
  selected: string | null = null
  private cam: Camera = { x: 640, y: 800, z: 0.4 }
  private wish = 0.4 // the zoom the viewer chose; following may leave it for a moment
  private view: View | null = null
  private readonly canvas: HTMLCanvasElement
  private readonly c: Ctx
  private floor: HTMLCanvasElement | null = null
  private still: { canvas: HTMLCanvasElement; key: string; sharp: boolean } | null = null
  private hover: string | null = null
  private trips: Trip[] = []
  private glowing = new Map<string, number>() // building, and the moment its light starts
  private pan: { from: Camera; to: Camera; start: number; end: number } | null = null
  private train = { from: 0, start: 0, end: 0 }
  private frame = 0
  private busyUntil = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.c = canvas.getContext('2d', { alpha: false })!
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.controls()
  }

  // ---- What the rest of the page may ask for.

  /** Shows a tick. `direction` animates one step forward or back; 0 jumps. */
  show(view: View, direction: -1 | 0 | 1, ms: number) {
    const old = this.view
    this.view = view
    this.trips = []
    this.glowing.clear()
    const now = performance.now()
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const tick = direction < 0 ? old?.tick : view.tick
    const span = direction && !calm && tick ? Math.min(ms, 900) : 0
    this.busyUntil = now + span
    if (tick) {
      const home = houseOf(tick.message)
      const path = tick.message.kind === 'player' ? null : roadOf(tick.message)
      const travel = path && span ? span * 0.62 : 0
      if (path && span) this.trips.push({ path, kind: tick.message.kind, name: label(tick.message), start: now + (direction < 0 ? span - travel : 0), end: now + (direction < 0 ? span : travel), reverse: direction < 0 })
      if (direction >= 0) {
        this.glowing.set(home, now + travel)
        // While a settlement runs, the contracts call each other. Show whom, in order.
        const tour = tick.trace.filter((id, i, all) => id !== all[i - 1])
        if (tour.length) this.glowing.set('settlement', now)
        tour.forEach((id, i) => {
          const step = span / (tour.length + 1)
          this.glowing.set(id, now + i * step)
          const road = route('settlement', id, null)
          if (road && span) this.trips.push({ path: road, kind: 'rpc', name: '', start: now + i * step, end: now + (i + 0.9) * step, reverse: false })
        })
      } else if (view.tick) this.glowing.set(houseOf(view.tick.message), now)
      if (this.follow && old?.cursor !== view.cursor) this.keepInSight([tick.message.from === tick.message.to ? home : tick.message.from, home], span || 400)
    }
    if (old && old.block !== view.block && direction) this.train = { from: (view.block - old.block) * WAGON, start: now, end: now + Math.max(span, 1) }
    this.draw()
  }

  overview(ms = 400) {
    const { width, height } = this.size()
    this.choose({ x: WORLD_BOX.x + WORLD_BOX.w / 2, y: WORLD_BOX.y + WORLD_BOX.h / 2, z: Math.min(width / WORLD_BOX.w, height / WORLD_BOX.h) }, ms)
  }
  /** Close enough to read, starting at the top, where a trade starts. */
  opening(ms = 400) {
    const { width, height } = this.size()
    const z = Math.min(0.9, width / WORLD_BOX.w)
    this.choose({ x: WORLD_BOX.x + WORLD_BOX.w / 2, y: WORLD_BOX.y + height / z / 2, z }, ms)
  }
  focus(id: string, z = Math.max(this.cam.z, 1.45)) {
    const b = HOUSES.get(id)!
    const { width } = this.size()
    this.choose({ x: b.w > 400 ? 1190 : b.x + b.w / 2, y: b.y + b.h / 2, z: Math.min(z, (width * 0.8) / Math.min(b.w, 300)) }, 450)
  }
  zoomBy(factor: number) { this.choose({ ...this.cam, z: this.clamp(this.wish * factor) }, 180) }
  redraw() { this.draw() }

  // ---- Camera.

  private size() { return { width: this.canvas.clientWidth, height: this.canvas.clientHeight, dpr: devicePixelRatio || 1 } }
  private clamp(z: number) { return Math.min(3, Math.max(0.2, z)) }
  private resize() {
    const { width, height, dpr } = this.size()
    if (!width || !height) return
    this.canvas.width = Math.round(width * dpr)
    this.canvas.height = Math.round(height * dpr)
    this.paint(performance.now())
  }
  private fly(to: Camera, ms: number) {
    const now = performance.now()
    this.pan = { from: { ...this.cam }, to: { ...to, z: this.clamp(to.z) }, start: now, end: now + Math.max(1, ms) }
    this.draw()
  }
  private choose(to: Camera, ms: number) { this.wish = this.clamp(to.z); this.fly(to, ms) }
  /** Moves the camera only when the action would otherwise leave the middle of the screen. */
  private keepInSight(ids: string[], ms: number) {
    const spots = ids.map((id) => (id === 'chain' ? { x: 1050, y: TRAIN.y - 30, w: 300, h: 60 } : HOUSES.get(id))).filter((b) => b !== undefined)
    if (!spots.length) return
    const [left, right] = [Math.min(...spots.map((b) => b.x)), Math.max(...spots.map((b) => b.x + b.w))]
    const [top, bottom] = [Math.min(...spots.map((b) => b.y)), Math.max(...spots.map((b) => b.y + b.h))]
    const { width, height } = this.size()
    const cam = this.pan?.to ?? this.cam
    // Zooms out for a long trip, back in after it, but never so far that the words are lost.
    const fits = Math.min((width * 0.86) / (right - left), (height * 0.86) / (bottom - top))
    const z = Math.min(this.wish, Math.max(fits, 0.55))
    if (fits < z && ids.length > 1) return void this.keepInSight(ids.slice(-1), ms) // where it lands matters most
    const seen = { w: (width * 0.86) / z / 2, h: (height * 0.86) / z / 2 }
    const x = Math.max(right - seen.w, Math.min(left + seen.w, cam.x))
    const y = Math.max(bottom - seen.h, Math.min(top + seen.h, cam.y))
    if (x !== cam.x || y !== cam.y || z !== cam.z) this.fly({ x, y, z }, Math.max(ms * 0.6, 120))
  }
  private toWorld(px: number, py: number): Point {
    const { width, height } = this.size()
    return [this.cam.x + (px - width / 2) / this.cam.z, this.cam.y + (py - height / 2) / this.cam.z]
  }
  private hit(px: number, py: number): string | null {
    const [x, y] = this.toWorld(px, py)
    for (const b of HOUSES.values()) if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return b.id
    return null
  }
  private controls() {
    const el = this.canvas
    let drag: { x: number; y: number; cam: Camera; moved: boolean } | null = null
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); this.pan = null; drag = { x: e.offsetX, y: e.offsetY, cam: { ...this.cam }, moved: false } })
    el.addEventListener('pointermove', (e) => {
      if (drag) {
        const [dx, dy] = [e.offsetX - drag.x, e.offsetY - drag.y]
        if (Math.hypot(dx, dy) > 4) drag.moved = true
        if (drag.moved) {
          this.cam.x = Math.max(WORLD_BOX.x, Math.min(WORLD_BOX.x + WORLD_BOX.w, drag.cam.x - dx / this.cam.z))
          this.cam.y = Math.max(WORLD_BOX.y, Math.min(WORLD_BOX.y + WORLD_BOX.h, drag.cam.y - dy / this.cam.z))
          el.style.cursor = 'grabbing'
          this.draw()
        }
        return
      }
      const over = this.hit(e.offsetX, e.offsetY)
      if (over !== this.hover) { this.hover = over; el.style.cursor = over ? 'pointer' : 'grab'; this.draw() }
    })
    el.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved) this.onPick(this.hit(e.offsetX, e.offsetY))
      drag = null
      el.style.cursor = this.hover ? 'pointer' : 'grab'
    })
    el.addEventListener('pointercancel', () => { drag = null })
    el.addEventListener('pointerleave', () => { if (!drag && this.hover) { this.hover = null; this.draw() } })
    el.addEventListener('dblclick', (e) => { const id = this.hit(e.offsetX, e.offsetY); if (id) this.focus(id) })
    el.addEventListener('wheel', (e) => {
      e.preventDefault()
      this.pan = null
      const [wx, wy] = this.toWorld(e.offsetX, e.offsetY)
      const lines = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 400 : 1 // Firefox counts lines
      const z = this.clamp(this.cam.z * Math.exp(-Math.max(-200, Math.min(200, e.deltaY * lines)) * 0.0016))
      const { width, height } = this.size()
      this.cam = { x: wx - (e.offsetX - width / 2) / z, y: wy - (e.offsetY - height / 2) / z, z }
      this.wish = z
      this.draw()
    }, { passive: false })
  }

  // ---- Drawing. Nothing is drawn while nothing moves.

  private draw() { if (!this.frame) this.frame = requestAnimationFrame((t) => { this.frame = 0; this.paint(t) }) }

  private paint(now: number) {
    if (this.pan) {
      const { from, to, start, end } = this.pan
      const t = ease(Math.min(1, Math.max(0, (now - start) / (end - start))))
      this.cam = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z * (to.z / from.z) ** t }
      if (now >= end) this.pan = null
    }
    const moving = this.pan !== null || now < this.busyUntil || now < this.train.end
    this.background(moving)
    const { c, cam } = this
    const { width, height, dpr } = this.size()
    const s = cam.z * dpr
    c.setTransform(s, 0, 0, s, (width / 2 - cam.x * cam.z) * dpr, (height / 2 - cam.y * cam.z) * dpr)
    const level = this.detail || (cam.z < 0.5 ? 1 : cam.z < 1.2 ? 2 : 3)
    this.words(level)
    this.drawTrain(now, level)
    const [left, top] = this.toWorld(0, 0)
    const [right, bottom] = this.toWorld(width, height)
    for (const b of BUILDINGS) if (b.x + b.w + 30 > left && b.x - 30 < right && b.y + b.h + 30 > top && b.y - 30 < bottom) this.house(b, now, level)
    this.parcels(now, level)
    if (moving || [...this.glowing.values()].some((t) => now < t)) this.draw()
  }

  /** The floor is drawn once and kept. While the camera rests, so is the visible part of it,
   *  redrawn sharp when close up. That leaves one plain copy per frame, which slow laptops manage. */
  private background(moving: boolean) {
    const { c, cam } = this
    const { dpr } = this.size()
    const [w, h] = [this.canvas.width, this.canvas.height]
    const scale = cam.z * dpr
    const [left, top] = this.toWorld(0, 0)
    this.floor ??= paintFloor(FLOOR, WORLD_BOX.w * FLOOR, WORLD_BOX.h * FLOOR, WORLD_BOX.x, WORLD_BOX.y)
    c.setTransform(1, 0, 0, 1, 0, 0)
    if (this.pan) return this.blit(c, scale, left, top, 'low')
    const key = [cam.x, cam.y, cam.z, w, h].join()
    const sharp = scale > FLOOR && !moving
    if (this.still?.key !== key || (sharp && !this.still.sharp)) {
      if (sharp) this.still = { key, sharp, canvas: paintFloor(scale, w, h, left, top) }
      else {
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        this.blit(canvas.getContext('2d', { alpha: false })!, scale, left, top, 'high')
        this.still = { key, sharp, canvas }
      }
    }
    c.drawImage(this.still.canvas, 0, 0)
  }
  private blit(c: Ctx, scale: number, left: number, top: number, quality: ImageSmoothingQuality) {
    const [x, y, w, h] = [(WORLD_BOX.x - left) * scale, (WORLD_BOX.y - top) * scale, WORLD_BOX.w * scale, WORLD_BOX.h * scale]
    c.fillStyle = OUTSIDE
    c.fillRect(0, 0, c.canvas.width, c.canvas.height)
    c.fillStyle = '#8a6a1c'
    c.fillRect(x - 4, y - 4, w + 8, h + 8)
    c.imageSmoothingQuality = quality
    c.drawImage(this.floor!, x, y, w, h)
  }

  /** The smallest world size that still reads on screen, and never less than the drawn size. */
  private px(size: number, least: number) { return Math.max(size, least / this.cam.z) }

  private words(level: number) {
    const { c } = this
    c.textBaseline = 'middle'
    for (const z of ZONES) {
      const size = this.px(16, 11)
      c.font = `700 ${size}px ${FONT}`
      const w = c.measureText(z.title).width + size * 1.4
      c.fillStyle = '#1b1a15'; round(c, z.x + 9, z.y - size * 0.95, w, size * 1.8, 5); c.fill()
      c.strokeStyle = '#cfa231'; c.lineWidth = 1.5; c.stroke()
      c.fillStyle = GOLD; c.textAlign = 'left'; c.fillText(z.title, z.x + 9 + size * 0.7, z.y)
    }
    if (level < 2) return
    const size = this.px(10.5, level === 3 ? 10.5 : 9.5)
    c.font = `500 ${size}px ${FONT}`
    for (const b of BELTS) {
      const [x, y] = along(b.path, b.at ?? 0.5)
      const w = c.measureText(b.label).width + 12
      const flat = b.path.length === 2 && b.path[0]![1] === b.path[1]![1]
      const ly = flat ? y - 14 - size : y
      c.globalAlpha = b.idle ? 0.45 : 1
      c.fillStyle = 'rgba(27,26,21,.92)'; round(c, x - w / 2, ly - size * 0.85, w, size * 1.7, 4); c.fill()
      c.fillStyle = PAPER; c.textAlign = 'center'; c.fillText(b.label, x, ly)
    }
    c.globalAlpha = 1
  }

  private house(b: Building, now: number, level: number) {
    const { c, view } = this
    const o = OWNER[b.owner]
    const absent = b.reality === 'absent'
    const face = view?.faces[b.id as keyof typeof view.faces] as { doing: string; facts: [string, string][] } | undefined
    const mid = b.x + b.w / 2
    const starts = this.glowing.get(b.id)
    const lit = starts !== undefined && now >= starts
    if (absent) { c.fillStyle = 'rgba(40,36,28,.55)'; round(c, b.x, b.y, b.w, b.h, 9); c.fill() }
    if (lit) {
      const age = Math.min(1, (now - starts) / 350)
      for (const [grow, alpha] of [[9 + (1 - age) * 14, 0.22], [5, 0.35]] as const) {
        c.strokeStyle = `rgba(255,210,74,${alpha})`; c.lineWidth = grow * 2; round(c, b.x, b.y, b.w, b.h, 9); c.stroke()
      }
      c.strokeStyle = GOLD; c.lineWidth = 3.5; round(c, b.x, b.y, b.w, b.h, 9); c.stroke()
    }
    if (this.selected === b.id || this.hover === b.id) {
      c.strokeStyle = '#fff'; c.lineWidth = this.selected === b.id ? 3 : 1.5; round(c, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 11); c.stroke()
    }

    // The words stand on the bottom edge and cover as much of the icon as they need.
    const said = absent ? 'not simulated yet' : face?.doing ?? ''
    const rows: { text: string; font: string; size: number; color: string }[] = []
    const write = (text: string, want: number, lines: number, weight: number, color: string) => {
      const f = fit(c, text, b.w - 16, want, lines, weight)
      f.text.forEach((t) => rows.push({ text: t, font: `${weight} ${f.size}px ${FONT}`, size: f.size, color }))
    }
    write(b.title, this.px(15, 11), level === 1 && b.h > 100 ? 2 : 1, 600, absent ? '#b7b2a0' : PAPER)
    if (level === 3) rows.push({ text: b.home, font: `400 9px ${MONO}`, size: 10, color: o.light })
    if (level > 1) write(said, this.px(10.5, 9.5), level === 3 ? 1 : 2, 500, absent ? '#98927f' : GOLD)
    const height = rows.reduce((sum, r) => sum + r.size * 1.16, 0) + 5
    const base = b.y + b.h - 7
    if (height > 51) { c.fillStyle = '#1c1b16'; round(c, b.x + 7, base - height, b.w - 14, height, 4); c.fill() }
    let y = base - Math.max(height, level === 1 ? height + (51 - Math.min(51, height)) / 2 : 51) + (height < 51 && level > 1 ? (51 - height) / 2 : 0) + 3
    c.textAlign = 'center'
    for (const r of rows) {
      c.font = r.font
      c.fillStyle = r.color
      c.fillText(clip(c, r.text, b.w - 14), mid, y + r.size * 0.6)
      y += r.size * 1.16
    }

    if (b.steps && level > 1) {
      const pitch = b.h > 300 ? 32 : 24
      b.steps.forEach((step, i) => {
        const y = b.y + 80 + i * pitch
        c.fillStyle = '#211f1a'; round(c, b.x + 15, y, b.w - 30, pitch - 5, 3); c.fill()
        c.fillStyle = o.light; c.fillRect(b.x + 19, y + 3, 3, pitch - 11)
        c.font = `500 ${this.px(11.5, 9)}px ${FONT}`; c.textAlign = 'left'; c.fillStyle = PAPER; c.fillText(clip(c, step, b.w - 46), b.x + 29, y + pitch / 2 - 2)
      })
    }
    if (face?.facts.length && (level === 3 || (b.h > 300 && level === 2 && this.cam.z > 0.8))) this.facts(b, face.facts, level)
    if (level > 1) {
      const r = REALITY[b.reality]
      const size = this.px(8, level === 3 ? 8 : 8.5)
      c.font = `700 ${size}px ${FONT}`; c.textAlign = 'center'
      const w = c.measureText(r.word).width + size * 1.2
      c.fillStyle = '#1b1a15'; round(c, b.x + b.w - w - 4, b.y - size * 0.95, w, size * 1.7, size * 0.85); c.fill()
      c.strokeStyle = r.color; c.lineWidth = 1.2; c.stroke()
      c.fillStyle = r.color; c.fillText(r.word, b.x + b.w - w / 2 - 4, b.y - size * 0.06)
    } else if (!absent) {
      c.fillStyle = '#1b1a15'; c.beginPath(); c.arc(b.x + b.w - 14, b.y + 14, 11, 0, 7); c.fill()
      c.fillStyle = REALITY[b.reality].color; c.beginPath(); c.arc(b.x + b.w - 14, b.y + 14, 7.5, 0, 7); c.fill()
    }
  }

  /** A few numbers on the wall. The rest is one click away. */
  private facts(b: Building, facts: [string, string][], level: number) {
    const { c } = this
    const tall = b.h > 300
    const top = tall ? b.y + 214 : b.y + 9
    const line = tall ? 15 : 11.5
    const shown = facts.slice(0, tall ? 5 : 4)
    if (!tall && b.steps) return
    if (!tall) { c.fillStyle = 'rgba(24,23,18,.93)'; round(c, b.x + 9, top, b.w - 18, b.h - 72, 4); c.fill() }
    shown.forEach(([k, v], i) => {
      const y = top + line * (i + 0.72)
      const size = tall ? (level === 2 ? 10.5 : 10) : 8.6
      c.font = `400 ${size}px ${FONT}`; c.textAlign = 'left'; c.fillStyle = '#b5af9a'; c.fillText(k, b.x + 15, y)
      const room = b.w - 38 - c.measureText(k).width
      c.font = `500 ${size - 0.4}px ${MONO}`; c.textAlign = 'right'; c.fillStyle = v === 'FAIL' || v === 'overpromise' || v === 'below-limit' || v === 'removed' ? '#ff8d78' : PAPER
      c.fillText(clip(c, v, room), b.x + b.w - 15, y)
    })
  }

  private drawTrain(now: number, level: number) {
    const { c, view } = this
    if (!view) return
    const t = now < this.train.end ? 1 - ease(Math.max(0, (now - this.train.start) / (this.train.end - this.train.start))) : 0
    const shift = this.train.from * t
    const y = TRAIN.y
    const names = this.px(9.5, 9)
    c.save()
    c.beginPath(); c.rect(TRAIN.left, y - 60, TRAIN.right - TRAIN.left, 120); c.clip()
    const wagon = (x: number, title: string, cargo: { method: string; ok: boolean }[], ghost: boolean) => {
      c.globalAlpha = ghost ? 0.55 : 1
      c.fillStyle = 'rgba(0,0,0,.4)'; round(c, x + 5, y - 16, 134, 40, 5); c.fill()
      c.fillStyle = '#55564f'; round(c, x, y - 20, 134, 40, 5); c.fill()
      c.fillStyle = '#1f1e1a'; round(c, x + 5, y - 16, 124, 32, 3); c.fill()
      cargo.slice(0, 7).forEach((tx, i) => {
        c.fillStyle = !tx.ok ? '#ff5b46' : tx.method === 'settle' ? '#5fe07c' : tx.method === 'removeSolver' ? '#c58bff' : GOLD
        round(c, x + 13 + i * 16, y - 12, 11, 11, 2.5); c.fill()
      })
      c.textAlign = 'center'; c.font = `500 ${names}px ${MONO}`; c.fillStyle = ghost ? '#c9c3ae' : PAPER
      c.fillText(clip(c, title, 122), x + 67, cargo.length ? y + 8 : y)
      c.globalAlpha = 1
    }
    const dock = 1050
    const { waiting } = view
    wagon(dock, view.building ? 'filling…' : waiting.length ? `${waiting.length} waiting` : 'next block', waiting.map((method) => ({ method, ok: true })), !view.building)
    ;[...view.blocks].reverse().forEach((b, i) => {
      const n = b.number.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      wagon(dock - (i + 1) * WAGON + shift, level === 1 ? `…${n.slice(-3)}` : n, b.transactions, false)
    })
    // The engine.
    const x = dock + WAGON + 6
    c.fillStyle = 'rgba(0,0,0,.4)'; round(c, x + 5, y - 18, 166, 44, 8); c.fill()
    c.fillStyle = '#a8241c'; round(c, x, y - 22, 166, 44, 9); c.fill()
    c.fillStyle = '#d8453a'; round(c, x + 3, y - 19, 160, 34, 7); c.fill()
    c.fillStyle = '#23323c'; round(c, x + 126, y - 13, 24, 24, 4); c.fill(); c.fillStyle = '#7cc7ee'; round(c, x + 129, y - 10, 18, 18, 3); c.fill()
    c.fillStyle = '#ffe9a3'; for (const dy of [-13, 13]) { c.beginPath(); c.arc(x + 165, y + dy, 3.5, 0, 7); c.fill() }
    c.fillStyle = '#fff'; c.textAlign = 'left'; c.font = `700 ${Math.min(this.px(14, 11), 22)}px ${FONT}`; c.fillText('THE CHAIN', x + 13, y - 1)
    const starts = this.glowing.get('chain')
    if ((starts !== undefined && now >= starts) || this.selected === 'chain' || this.hover === 'chain') {
      c.strokeStyle = starts !== undefined ? GOLD : '#fff'; c.lineWidth = 3.5; round(c, dock - 3, y - 25, WAGON + 178, 50, 9); c.stroke()
    }
    c.restore()
    if (level > 1) { c.font = `600 13px ${FONT}`; c.textAlign = 'left'; c.fillStyle = GOLD; c.fillText('a new block every 12 s', x + 184, y) }
  }

  private parcels(now: number, level: number) {
    const { c, view } = this
    if (!view) return
    const size = this.px(1, 0.62)
    const taken = new Map<string, number>()
    const arriving = this.trips.find((t) => now < t.end)
    for (const m of view.queue) {
      const path = roadOf(m)
      if (!path) continue
      // Messages wait on the belt until their tick comes. The older ones are further along.
      const id = path.join()
      const n = taken.get(id) ?? 0
      taken.set(id, n + 1)
      const length = pathLength(path)
      const at = Math.max(0.1, Math.min(0.55, 60 / length) + ((view.now - m.sentAt) / Math.max(1, m.arrivesAt - m.sentAt)) * 0.3 - (n * 26 * size) / length)
      const born = view.tick && m.cause === view.tick.n && m.from !== m.to
      if (born && arriving && now < arriving.end) continue
      const [x, y] = along(path, at)
      parcel(c, m.kind, x, y, 0.95 * size)
      if (level === 3) this.tag(label(m), x, y - 22)
    }
    for (const t of this.trips) {
      if (now < t.start && !t.reverse) continue
      if (now > t.end) continue
      const k = ease(Math.min(1, Math.max(0, (now - t.start) / (t.end - t.start))))
      const from = Math.min(0.55, 60 / pathLength(t.path))
      const [x, y] = along(t.path, t.reverse ? 1 - k * (1 - from) : from + k * (1 - from))
      c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.arc(x, y, 19 * size, 0, 7); c.fill()
      parcel(c, t.kind, x, y, 1.35 * size)
      if (level > 1 && t.name) this.tag(t.name, x, y - 26 * size)
    }
  }
  private tag(text: string, x: number, y: number) {
    const { c } = this
    const size = this.px(9.5, 10)
    c.font = `500 ${size}px ${MONO}`
    const w = c.measureText(text).width + 10
    c.fillStyle = '#f3efdc'; round(c, x - w / 2, y - size * 0.8, w, size * 1.6, 3); c.fill()
    c.fillStyle = '#1b1a15'; c.textAlign = 'center'; c.fillText(text, x, y)
  }
}

const label = (m: Mail) => (m.kind === 'reply' ? `answer ${m.status ?? ''}`.trim() : m.name)
const houseOf = (m: Mail) => (HOUSES.has(m.site ?? '') ? m.site! : m.to)
const roadOf = (m: Mail) => (m.from === m.to ? null : route(m.from, m.to, m.site))

function clip(c: Ctx, text: string, width: number): string {
  if (c.measureText(text).width <= width + 0.5) return text
  while (text && c.measureText(`${text}…`).width > width) text = text.slice(0, -1)
  return `${text}…`
}
const fitted = new Map<string, { text: string[]; size: number }>()
/** The largest size up to `want` at which the text fits in the given number of lines. */
function fit(c: Ctx, text: string, width: number, want: number, lines: number, weight = 600) {
  const key = `${text}|${width}|${want.toFixed(1)}|${lines}|${weight}`
  const known = fitted.get(key)
  if (known) return known
  let answer = { text: [text], size: want }
  for (let size = want; size > 5; size *= 0.94) {
    c.font = `${weight} ${size}px ${FONT}`
    const rows: string[] = []
    for (const word of text.split(' ')) {
      const joined = rows.length ? `${rows.at(-1)} ${word}` : word
      if (rows.length && c.measureText(joined).width <= width) rows[rows.length - 1] = joined
      else rows.push(word)
    }
    answer = { text: rows, size }
    if (rows.length <= lines && rows.every((r) => c.measureText(r).width <= width)) break
  }
  if (fitted.size > 4000) fitted.clear()
  fitted.set(key, answer)
  return answer
}

function paintFloor(scale: number, w: number, h: number, left: number, top: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w)
  canvas.height = Math.round(h)
  const c = canvas.getContext('2d', { alpha: false })!
  c.fillStyle = OUTSIDE
  c.fillRect(0, 0, w, h)
  c.setTransform(scale, 0, 0, scale, -left * scale, -top * scale)
  c.beginPath(); c.rect(WORLD_BOX.x, WORLD_BOX.y, WORLD_BOX.w, WORLD_BOX.h); c.clip()
  ground(c, WORLD_BOX)
  const r = noise(42)
  const free = (x: number, y: number) => !ZONES.some((z) => x > z.x - 30 && x < z.x + z.w + 30 && y > z.y - 30 && y < z.y + z.h + 30)
    && Math.abs(y - TRAIN.y) > 45 && !BELTS.some((b) => b.path.slice(1).some(([bx, by], i) => { const [ax, ay] = b.path[i]!; return x > Math.min(ax, bx) - 34 && x < Math.max(ax, bx) + 34 && y > Math.min(ay, by) - 34 && y < Math.max(ay, by) + 34 }))
  for (let i = 0; i < 330; i++) {
    const [x, y, s] = [WORLD_BOX.x + r() * WORLD_BOX.w, WORLD_BOX.y + r() * WORLD_BOX.h, r()]
    if (free(x, y)) s > 0.82 ? rock(c, x, y, 7 + s * 6) : bush(c, x, y, 14 + s * 20)
  }
  ZONES.forEach((z) => zone(c, z))
  // Rails.
  c.fillStyle = '#5b4632'; for (let x = TRAIN.left; x < TRAIN.right; x += 17) c.fillRect(x, TRAIN.y - 17, 8, 34)
  c.fillStyle = '#a8a69b'; for (const dy of [-11, 8]) c.fillRect(TRAIN.left, TRAIN.y + dy, TRAIN.right - TRAIN.left, 3)
  for (const b of BELTS) beltBed(c, b.path, !!b.idle)
  for (const b of LIVE) shell(c, b)
  for (const b of BUILDINGS) if (b.reality === 'absent') { c.globalAlpha = 0.6; shell(c, b); c.globalAlpha = 1 }
  // Crates of ore, because every factory has some.
  for (const [cx, cy, color] of [[1400, 1000, ITEM.reply!], [1430, 1230, ITEM.sql!]] as const) {
    for (let i = 0; i < 70; i++) { c.fillStyle = color; c.globalAlpha = 0.55 + r() * 0.4; c.beginPath(); c.arc(cx + (r() - 0.5) * 120, cy + (r() - 0.5) * 80, 3 + r() * 3, 0, 7); c.fill() }
  }
  c.globalAlpha = 1
  return canvas
}
