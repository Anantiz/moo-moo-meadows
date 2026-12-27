// Drawing primitives for the map, in the style of my_notes/Cow-Protocol-Map.png.
import type { Building, Owner } from '../atlas.ts'

export type Ctx = CanvasRenderingContext2D
export const FONT = '"Fira Sans", sans-serif'
export const MONO = '"Fira Mono", monospace'
export const OWNER: Record<Owner, { main: string; light: string; dark: string }> = {
  cow: { main: '#2f6fb3', light: '#6db1ee', dark: '#1b4674' },
  'cow-private': { main: '#6c479f', light: '#ad86e0', dark: '#432a66' },
  other: { main: '#c05f28', light: '#f09a5c', dark: '#773713' },
  onchain: { main: '#36834a', light: '#77cf8b', dark: '#1e4f2b' },
}
/** One colour per service, the same in the logs and on its building. */
const HUE: Record<string, string> = {
  player: '#ffffff', wallet: '#e8c07d', cowswap: '#63d2ff', orderbook: '#5aa2ff', postgres: '#97a8ff', autopilot: '#ff9f43',
  'driver-daisy': '#ffe45e', 'engine-daisy': '#fff3ae', 'driver-bramble': '#ff7487', 'engine-bramble': '#ffb0bb', 'driver-buttercup': '#f48fd8', 'engine-buttercup': '#fac6ec',
  'pool-indexer': '#5eead4', chain: '#6fe38a', settlement: '#4fd07a', relayer: '#a4ebb5', allowlist: '#b7e36a', pools: '#38cdb6',
  validator: '#cbaaff', breaker: '#b48aff', dune: '#e59a66', scheduler: '#c4ad87', 'analytics-db': '#a9bac7', payouts: '#d7d36b', safe: '#cfcfc6',
}
export const hue = (id: string) => HUE[id] ?? '#b9b29c'
export const REALITY = {
  real: { color: '#7ee08c', word: 'REAL CODE' }, simplified: { color: '#ffd24a', word: 'SIMPLIFIED' },
  invented: { color: '#ff9bc4', word: 'INVENTED' }, absent: { color: '#9a9a94', word: 'NOT YET' },
}

export function round(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
}
/** Same noise every time. Decoration must not depend on chance either. */
export function noise(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

export function ground(c: Ctx, box: { x: number; y: number; w: number; h: number }) {
  c.fillStyle = '#79573a'
  c.fillRect(box.x, box.y, box.w, box.h)
  const r = noise(7)
  for (let i = 0; i < 260; i++) {
    c.fillStyle = r() > 0.5 ? 'rgba(98,68,42,.28)' : 'rgba(140,104,68,.2)'
    c.beginPath()
    c.ellipse(box.x + r() * box.w, box.y + r() * box.h, 20 + r() * 70, 12 + r() * 34, r() * 3, 0, 7)
    c.fill()
  }
  for (let i = 0; i < 1500; i++) {
    c.fillStyle = r() > 0.6 ? 'rgba(190,150,105,.35)' : 'rgba(60,40,24,.35)'
    c.fillRect(box.x + r() * box.w, box.y + r() * box.h, 2.5, 2.5)
  }
}
export function bush(c: Ctx, x: number, y: number, s: number) {
  c.fillStyle = 'rgba(0,0,0,.28)'
  c.beginPath(); c.ellipse(x + 6, y + 9, s * 1.1, s * 0.85, 0, 0, 7); c.fill()
  const r = noise(Math.floor(x * 13 + y * 7))
  for (const color of ['#2c5a22', '#3c7a2c', '#4f9638']) {
    c.fillStyle = color
    for (let i = 0; i < 5; i++) {
      c.beginPath(); c.arc(x + (r() - 0.5) * s * 1.3, y + (r() - 0.6) * s * 1.1, s * (0.28 + r() * 0.25), 0, 7); c.fill()
    }
  }
}
export function rock(c: Ctx, x: number, y: number, s: number) {
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(x + 3, y + 4, s, s * 0.7, 0, 0, 7); c.fill()
  c.fillStyle = '#8c8c86'; c.beginPath(); c.ellipse(x, y, s, s * 0.75, 0.3, 0, 7); c.fill()
  c.fillStyle = '#b1b1aa'; c.beginPath(); c.ellipse(x - s * 0.2, y - s * 0.2, s * 0.55, s * 0.35, 0.3, 0, 7); c.fill()
}

function hazard(c: Ctx, x: number, y: number, w: number) {
  c.save()
  round(c, x, y, w, 8, 2); c.clip()
  c.fillStyle = '#26241d'; c.fillRect(x, y, w, 8)
  c.fillStyle = '#e0ac23'
  for (let i = -10; i < w; i += 22) {
    c.beginPath(); c.moveTo(x + i, y + 8); c.lineTo(x + i + 8, y); c.lineTo(x + i + 19, y); c.lineTo(x + i + 11, y + 8); c.fill()
  }
  c.restore()
}
export function zone(c: Ctx, z: { x: number; y: number; w: number; h: number }) {
  c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(z.x + 7, z.y + 7, z.w, z.h)
  c.fillStyle = '#5d605c'; c.fillRect(z.x, z.y, z.w, z.h)
  const r = noise(Math.floor(z.x + z.y * 3) + 11)
  const size = 40
  for (let x = 0; x < z.w; x += size) for (let y = 0; y < z.h; y += size) {
    c.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.07})`
    c.fillRect(z.x + x, z.y + y, Math.min(size, z.w - x), Math.min(size, z.h - y))
  }
  hazard(c, z.x, z.y - 4, z.w)
  hazard(c, z.x, z.y + z.h - 4, z.w)
}

export function beltBed(c: Ctx, path: [number, number][], idle: boolean) {
  const line = (width: number, color: string) => {
    c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'butt'
    c.beginPath(); path.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke()
  }
  c.globalAlpha = idle ? 0.35 : 1
  line(27, 'rgba(0,0,0,.35)'); line(24, idle ? '#6c6a5c' : '#c69a2b'); line(19, '#2a2923')
  // Rollers.
  c.setLineDash([2, 9]); line(15, '#413f36'); c.setLineDash([])
  c.globalAlpha = 1
}

const gear = (c: Ctx, x: number, y: number, r: number, color: string) => {
  c.fillStyle = '#b9b5a5'
  c.beginPath()
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, d = i % 2 ? r : r * 0.8
    c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  c.fill()
  c.fillStyle = '#38362f'; c.beginPath(); c.arc(x, y, r * 0.55, 0, 7); c.fill()
  c.fillStyle = color; c.beginPath(); c.arc(x, y, r * 0.35, 0, 7); c.fill()
}
/** Draws an icon centred on a point, about 100 wide and 56 high. */
export function icon(c: Ctx, kind: Building['icon'], x: number, y: number, o: { main: string; light: string; dark: string }) {
  const disc = (cx: number, cy: number, r: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill() }
  const plate = (w: number, h: number, fill = '#23221d') => { c.fillStyle = fill; round(c, x - w / 2, y - h / 2, w, h, 5); c.fill() }
  switch (kind) {
    case 'gears': gear(c, x - 36, y + 3, 15, o.main); gear(c, x + 36, y + 3, 15, o.main); gear(c, x, y, 25, o.light); break
    case 'vault':
      plate(58, 54, '#8b8a82'); plate(50, 46, '#55544d'); disc(x, y, 18, '#e8e4d4'); disc(x, y, 13, o.main)
      c.strokeStyle = '#e8e4d4'; c.lineWidth = 3
      for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4; c.beginPath(); c.moveTo(x - Math.cos(a) * 14, y - Math.sin(a) * 14); c.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); c.stroke() }
      for (const [dx, dy] of [[-50, 14], [-42, 18], [-46, 6], [44, 18], [52, 14], [48, 6]] as const) { disc(x + dx, y + dy, 7.5, '#a87408'); disc(x + dx, y + dy - 1.5, 6.5, '#ffd23e') }
      break
    case 'screen':
      plate(88, 48, '#15181b'); c.fillStyle = '#0d2536'; round(c, x - 39, y - 19, 78, 38, 3); c.fill()
      c.fillStyle = o.light
      ;[[34, -12], [26, -4], [30, 4]].forEach(([w, dy]) => c.fillRect(x - 33, y + dy!, w!, 3.5))
      c.fillStyle = o.main; c.fillRect(x + 10, y - 13, 22, 26); c.fillStyle = '#ffd23e'; c.fillRect(x + 14, y + 3, 14, 7)
      break
    case 'radar':
      disc(x, y, 25, '#dcd8c8'); c.strokeStyle = '#8f8c7e'; c.lineWidth = 2
      for (const r of [18, 11, 5]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke() }
      c.strokeStyle = '#d8412f'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 17, y - 17); c.stroke(); disc(x + 17, y - 17, 3.5, '#ff6a55')
      break
    case 'crates':
      for (const dx of [-36, 0, 36]) {
        c.fillStyle = o.dark; round(c, x + dx - 15, y - 14, 30, 28, 3); c.fill(); c.fillStyle = o.main; c.fillRect(x + dx - 13, y - 2, 26, 14)
        c.fillStyle = o.light; c.fillRect(x + dx - 13, y - 12, 26, 9); c.fillStyle = '#f3efdc'; c.fillRect(x + dx - 3, y - 5, 6, 7)
      }
      break
    case 'drums':
      for (const dx of [-36, 0, 36]) { disc(x + dx, y, 17, o.dark); c.strokeStyle = o.light; c.lineWidth = 2.5; c.beginPath(); c.arc(x + dx, y, 13, 0, 7); c.stroke(); disc(x + dx, y, 8, o.main); disc(x + dx, y, 3, '#f3efdc') }
      break
    case 'furnace':
      plate(104, 48)
      for (const dx of [-32, 0, 32]) { disc(x + dx, y, 14, '#7a1f0c'); disc(x + dx, y, 11, '#f0581c'); disc(x + dx, y, 6.5, '#ffc83a') }
      c.fillStyle = '#6a675b'; c.fillRect(x - 18, y - 22, 3, 44); c.fillRect(x + 15, y - 22, 3, 44)
      break
    case 'orbs':
      for (const dx of [-33, 0, 33]) { disc(x + dx, y, 16, '#8f8c80'); disc(x + dx, y, 13, '#14698f'); disc(x + dx - 3, y - 3, 7, '#58c4ec'); disc(x + dx - 5, y - 6, 2.5, '#e2f8ff') }
      break
    case 'gate':
      for (const [dx, lamp] of [[-34, '#59e070'], [34, '#ff5140']] as const) { c.fillStyle = '#8d8b81'; round(c, x + dx - 8, y - 22, 16, 44, 3); c.fill(); disc(x + dx, y - 14, 4.5, lamp) }
      for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? '#f5f1e4' : '#dd4230'; c.fillRect(x - 26 + i * 7.5, y - 3, 7.5, 8) }
      break
    case 'shield':
      c.fillStyle = '#dfe6ea'; c.beginPath(); c.moveTo(x, y - 26); c.lineTo(x + 23, y - 17); c.quadraticCurveTo(x + 22, y + 14, x, y + 26); c.quadraticCurveTo(x - 22, y + 14, x - 23, y - 17); c.fill()
      c.strokeStyle = o.main; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - 10, y); c.lineTo(x - 2, y + 8); c.lineTo(x + 11, y - 8); c.stroke()
      for (const dx of [-40, 40]) { c.fillStyle = '#23221d'; round(c, x + dx - 7, y - 20, 14, 40, 4); c.fill(); disc(x + dx, y - 12, 4, '#ff5140'); disc(x + dx, y, 4, '#ffc83a'); disc(x + dx, y + 12, 4, '#59e070') }
      break
    case 'pie':
      disc(x, y, 25, '#f3dfb5'); disc(x, y, 22, o.main); c.strokeStyle = '#f3dfb5'; c.lineWidth = 2.5
      for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 23, y + Math.sin(a) * 23); c.stroke() }
      ;[8, 14, 20, 27].forEach((h, i) => { c.fillStyle = '#ffd23e'; c.fillRect(x + 33 + i * 6, y + 18 - h, 4.5, h) })
  }
}

/** The body of a building without any words: those depend on the zoom and are drawn on top. */
export function shell(c: Ctx, b: Building) {
  const o = OWNER[b.owner]
  const helper = b.h < 100
  const tall = b.h > 200
  c.fillStyle = 'rgba(0,0,0,.4)'; round(c, b.x + 6, b.y + 7, b.w, b.h, 9); c.fill()
  for (const dx of [24, b.w - 38]) { c.fillStyle = '#22211c'; round(c, b.x + dx, b.y - 6, 14, 12, 4); c.fill() }
  c.fillStyle = '#1d1c17'; round(c, b.x, b.y, b.w, b.h, 9); c.fill()
  c.fillStyle = o.main; round(c, b.x + 2, b.y + 2, b.w - 4, b.h - 4, 8); c.fill()
  c.fillStyle = o.light; c.fillRect(b.x + 9, b.y + 3.5, b.w - 18, 2)
  c.fillStyle = '#4a4943'; round(c, b.x + 7, b.y + 7, b.w - 14, b.h - 14, 5); c.fill()
  const plateH = 52
  c.fillStyle = '#1c1b16'; round(c, b.x + 7, b.y + b.h - plateH - 6, b.w - 14, plateH, 4); c.fill()
  c.strokeStyle = o.main; c.lineWidth = 1.5; c.stroke()
  const iconY = tall ? b.y + 42 : b.y + (b.h - plateH) / 2 + 1
  c.save(); c.translate(b.x + b.w / 2, iconY); if (helper) c.scale(0.62, 0.62); icon(c, b.icon, 0, 0, o); c.restore()
}

export const ITEM: Record<string, string> = { http: '#f3efdc', reply: '#ffb45e', sql: '#4aa3ea', notify: '#c58bff', rpc: '#5fe07c', block: '#5fe07c' }
/** The parcel that carries a message. */
export function parcel(c: Ctx, kind: string, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s)
  c.fillStyle = 'rgba(0,0,0,.45)'; round(c, -8, -7, 19, 19, 3); c.fill()
  c.fillStyle = '#15140f'; round(c, -10, -10, 20, 20, 4); c.fill()
  c.fillStyle = ITEM[kind] ?? '#f3efdc'
  if (kind === 'sql') { for (const dy of [-5.5, 0, 5.5]) { round(c, -7, dy - 2, 14, 4, 2); c.fill() } }
  else if (kind === 'rpc' || kind === 'block') { round(c, -7, -7, 14, 14, kind === 'block' ? 2 : 7); c.fill(); c.fillStyle = '#1f6b32'; c.fillRect(-3, -3, 6, 6) }
  else if (kind === 'notify') { c.beginPath(); c.arc(0, -1, 6, Math.PI, 0); c.lineTo(7, 5); c.lineTo(-7, 5); c.fill() }
  else { c.fillRect(-6, -7, 12, 14); c.fillStyle = '#5b574a'; for (const dy of [-4, -1, 2]) c.fillRect(-4, dy, kind === 'reply' ? 5 : 8, 1.6) }
  c.restore()
}
