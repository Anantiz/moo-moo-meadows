// Buttons, keys and the play loop. The world itself lives in the server.
import { BUILDINGS } from '../atlas.ts'
import { api, type View } from './api.ts'
import { drawLogs } from './console.ts'
import { $, h } from './dom.ts'
import { Board } from './intents.ts'
import { GameMap } from './map.ts'
import { grip } from './grip.ts'
import { drawCaption, drawClock, drawHead, drawInside, drawLegend, drawScore, drawSteps, titleOf, type Pace, type Tab } from './panels.ts'
import type { Reading } from './tree.ts'

const isAbsent = (id: string) => BUILDINGS.find((b) => b.id === id)?.reality === 'absent'
const map = new GameMap($<HTMLCanvasElement>('map'))
let view: View
let opened: string | null = null
let tab: Tab = 'logs'
let playing = false
let pace: Pace = localStorage.getItem('pace') === 'message' ? 'message' : 'step'
let explaining = localStorage.getItem('explain') === 'yes'
let animation = 0 // how long the map needs for the current tick
let job: Promise<void> = Promise.resolve()

const speed = () => Number($<HTMLSelectElement>('speed').value)
const FORWARD = { step: 'next-step', message: 'forward' }
const BACK = { step: 'previous-step', message: 'back' }
const directionOf = (to: string) => (Object.values(FORWARD).includes(to) ? 1 : Object.values(BACK).includes(to) ? -1 : 0)
const STORIES = [
  ['normal', 'A normal trade', 'You sell 1 WETH. Two solvers bid, the better one wins and keeps its word. Follow it until the solver is paid.'],
  ['broken', 'A broken promise', 'The same trade, but Bramble wins with a number it does not intend to pay. See who notices, and when.'],
  ['free', 'Open meadow', 'Your own intents, for you and three neighbours. A small house solver shows what it can do with them, from a plain swap to a ring of three.'],
] as const

function notice(text: string | null) {
  $('notice').textContent = text
  $('notice').hidden = !text
}

const reading = (): Reading => ({ labels: view.labels, tokens: Object.fromEntries(Object.entries(view.tokens).map(([symbol, t]) => [t.address, { symbol, decimals: t.decimals }])), explain: explaining })

async function draw(next: View, direction: -1 | 0 | 1) {
  view = next
  // Played fast, the boxes hurry. Moved by hand, they always take the time to be read.
  animation = map.show(view, direction, playing ? speed() : 3200)
  drawCaption(view, move); drawSteps(view, move); drawScore(view); drawClock(view, pace); drawLevers()
  $('intents-toggle').hidden = !view.house.awake
  board.update(view)
  document.querySelectorAll('#stories button').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.story === view.story)))
  document.querySelectorAll<HTMLButtonElement>('[data-move="start"], #back, [data-move="previous-block"]').forEach((b) => { b.disabled = view.cursor === 0 })
  await drawLog()
}
const board = new Board({
  send: (intents, strategies) => { showBoard(false); act('intents', { intents, strategies }, 'The intents are on their way. Press Next or Play to follow them.') },
  close: () => showBoard(false),
})
function showBoard(on: boolean) {
  if (on) stop()
  $('board').hidden = !on
  $('intents-toggle').setAttribute('aria-expanded', String(on))
  if (on) { notice(null); board.open(view) }
}
/** The window on the right: the logs of everything or of one building, or what is inside of it. */
async function drawLog() {
  const id = opened
  const absent = !!id && isAbsent(id)
  const logs = !id || (tab === 'logs' && !absent)
  drawHead(id, tab, reading(), { explain: () => setExplaining(!explaining), close: () => open(null), tab: (t) => { tab = t; $('inside').scrollTop = 0; void queue(drawLog) } })
  if (logs) await drawLogs(view, id, reading(), { open })
  else {
    const inside = await api.inspect(id)
    if (opened !== id) return
    const scroll = $('inside').scrollTop
    drawInside(inside, view, tab, reading())
    $('inside').scrollTop = scroll
  }
  $('lines').hidden = !logs
  $('inside').hidden = logs
}
function open(id: string | null) {
  if (id === opened) return
  $('inside').scrollTop = 0
  opened = id
  tab = 'logs'
  map.selected = id
  map.redraw()
  void queue(drawLog)
}

/** One thing at a time, in the order it was asked for. */
function queue(work: () => Promise<void>): Promise<void> {
  job = job.then(work).catch((e: Error) => { stop(); notice(e instanceof TypeError ? 'The world does not answer. Is the "play" command still running?' : e.message) })
  return job
}
let steps = 0
function move(to: string) {
  stop()
  if (steps > 2) return // a held key must not pile up work
  steps++
  void queue(async () => {
    try {
      const next = await api.move(to)
      notice(next.notice)
      await draw(next, next.notice ? 0 : directionOf(to))
    } finally { steps-- }
  })
}
function start(story: string) {
  stop()
  $('welcome').hidden = true
  map.opening()
  void queue(async () => { notice(null); await draw(await api.story(story), 0); showBoard(story === 'free') })
}
function act(kind: string, rest: object, then: string | null = null) {
  stop()
  void queue(async () => { notice(null); await draw(await api.act(kind, rest), 1); notice(then) })
}

function stop() {
  playing = false
  $('play').textContent = '▶ Play'
}
async function play() {
  if (playing) return stop()
  playing = true
  $('play').textContent = '❚❚ Pause'
  notice(null)
  while (playing) {
    const began = performance.now()
    await queue(async () => {
      if (!playing) return
      const next = await api.move(FORWARD[pace])
      await draw(next, next.notice ? 0 : 1)
      const refused = next.tick?.milestone && next.tick.message.name === 'execute' && next.scoreboard?.contract?.accepted === false
      if (next.notice) { stop(); notice(next.notice) }
      else if (next.idle && playing) { stop(); notice('Nothing is on its way any more. Go back and change something, or place another order with the levers.') }
      else if (refused) { stop(); notice('Paused: the contract refused the trade. The order goes back to auction in every block until it expires. Press play to watch it again, or go back and change something.') }
    })
    // The wait below only paces the viewer. The world has its own clock and does not see it.
    await new Promise((r) => setTimeout(r, Math.max(0, Math.max(speed(), animation) - (performance.now() - began))))
  }
}

function drawLevers() {
  if ($('levers').hidden) return
  if ($('levers').contains(document.activeElement) && document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text') return
  const T = view.tokens
  const amount = h('input', { type: 'text', value: '1', inputMode: 'decimal', 'aria-label': 'Amount to sell' })
  const pair = h('select', { 'aria-label': 'What to trade' }, ...[['WETH', 'USDC'], ['USDC', 'WETH']].map(([a, b]) => h('option', { value: `${a}>${b}` }, `${a} for ${b}`)))
  pair.addEventListener('change', () => { amount.value = pair.value.startsWith('WETH') ? '1' : '1000' })
  const place = () => {
    const [sell, buy] = pair.value.split('>') as [string, string]
    const atoms = toAtoms(amount.value, T[sell]!.decimals)
    if (!atoms) return notice('Type an amount such as 1 or 0.5.')
    act('order', { sellToken: T[sell]!.address, buyToken: T[buy]!.address, sellAmount: atoms })
  }
  const lost = view.last - view.cursor
  $('levers').replaceChildren(
    h('fieldset', {}, h('legend', {}, 'Place an order'), h('div', { className: 'row' }, 'Sell', amount, pair, h('button', { onclick: place }, 'Swap'))),
    h('fieldset', {}, h('legend', {}, "Bramble's behaviour"), ...Object.entries(view.behaviours).map(([id, text]) =>
      h('label', {}, h('input', { type: 'radio', name: 'behaviour', checked: view.behaviour === id, onchange: () => act('behaviour', { behaviour: id }) }), text))),
    h('p', {}, lost > 0 ? `You are ${lost} ticks back. Pulling a lever here starts a different future and discards those ${lost} ticks.` : 'A lever takes effect as one tick. Going back undoes it too.'),
  )
}
/** Decimal text to base units, without going through floating point. */
function toAtoms(text: string, decimals: number): string | null {
  const match = /^(\d*)(?:[.,](\d*))?$/.exec(text.trim())
  if (!match || (match[2] ?? '').length > decimals) return null
  const atoms = BigInt((match[1] || '0') + (match[2] ?? '').padEnd(decimals, '0'))
  return atoms > 0n ? atoms.toString() : null
}

// ---- Wiring.
$('stories').append(...STORIES.map(([id, name, text]) => h('button', { 'data-story': id, title: text, onclick: () => start(id) }, name)))
$('welcome').append(h('div', {},
  h('h2', {}, 'Welcome to the meadows'),
  h('p', {}, 'CoW Protocol lets you trade tokens without sending a transaction yourself. You sign an order with a minimum you accept. Companies called solvers bid for the right to execute it, and the best bid wins.'),
  h('p', {}, 'This map is a small working copy of that whole machine. It moves only when you say so, one step or one single message at a time, and everything can be undone.'),
  h('div', { className: 'cards' }, ...STORIES.map(([id, name, text]) => h('button', { onclick: () => start(id) }, h('strong', {}, name), text))),
h('small', {}, ...[['→', 'next step'], ['←', 'back'], ['M', 'move by step or by message'], ['space', 'play or pause'], ['click', 'logs and state of a building'], ['L', 'levers'], ['esc', 'close everything'], ['drag, scroll', 'move around']].map(([k, what]) => h('span', {}, h('kbd', {}, k!), ` ${what}`))),
))
document.querySelectorAll<HTMLElement>('[data-move]').forEach((b) => b.addEventListener('click', () => move(b.dataset.move!)))
$('back').addEventListener('click', () => move(BACK[pace]))
$('forward').addEventListener('click', () => move(FORWARD[pace]))
function setPace(next: Pace) {
  pace = next
  localStorage.setItem('pace', pace)
  document.querySelectorAll<HTMLElement>('[data-pace]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pace === pace)))
  if (view) drawClock(view, pace)
}
document.querySelectorAll<HTMLElement>('[data-pace]').forEach((b) => b.addEventListener('click', () => setPace(b.dataset.pace as Pace)))
setPace(pace)
$('play').addEventListener('click', () => void play())
for (const moved of ['input', 'change']) $('scrub').addEventListener(moved, () => {
  const at = Number($<HTMLInputElement>('scrub').value)
  move(String(pace === 'message' ? at : view.plan.steps[at - 1]?.n ?? 0))
})
$('intents-toggle').addEventListener('click', () => showBoard($('board').hidden === true))
function showLevers(on: boolean) {
  $('levers').hidden = !on
  $('levers-toggle').setAttribute('aria-expanded', String(on))
  if (on) drawLevers()
}
$('levers-toggle').addEventListener('click', () => showLevers($('levers').hidden === true))
$('detail').addEventListener('change', () => { map.detail = Number($<HTMLSelectElement>('detail').value); map.redraw() })
$('follow').addEventListener('change', () => { map.follow = $<HTMLInputElement>('follow').checked })
$('zoom-in').addEventListener('click', () => map.zoomBy(1.4))
$('zoom-out').addEventListener('click', () => map.zoomBy(1 / 1.4))
$('overview').addEventListener('click', () => map.overview())
map.onPick = open
map.onAway = (id) => {
  $('away').hidden = !id
  if (id) { $('away').textContent = `This happens out of view: ${titleOf(id)}. Show it`; $('away').onclick = () => map.reveal(id) }
}
function setExplaining(on: boolean) {
  explaining = on
  localStorage.setItem('explain', on ? 'yes' : 'no')
  void queue(drawLog)
}
/** Closes whatever is open, wherever the focus is, and goes back to the map and the logs of everything. */
function home() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  $('welcome').hidden = true
  notice(null)
  showBoard(false)
  showLevers(false)
  open(null)
}
addEventListener('keydown', (e) => {
  const at = e.target instanceof HTMLElement ? e.target : document.body
  if (e.key === 'Escape') return home()
  if (e.ctrlKey || e.metaKey || e.altKey || at.matches('input[type=text], select')) return
  if (!$('welcome').hidden) return
  if (!$('board').hidden) return
  const key = e.key.toLowerCase()
  // Shift borrows the other pace for one move.
  const other = e.shiftKey
  const flip = pace === 'step' ? 'message' : 'step'
  const moves: Record<string, string> = { arrowright: FORWARD[other ? flip : pace], arrowleft: BACK[other ? flip : pace], home: 'start', n: 'next-block', a: 'next-auction' }
  if (key === ' ') { if (at.matches('button, summary')) at.blur(); e.preventDefault(); void play() }
  else if (key === 'm') setPace(flip)
  else if (key === 'l') showLevers($('levers').hidden === true)
  else if (moves[key]) { e.preventDefault(); move(moves[key]) }
})

grip($('grip'))
drawLegend()
await document.fonts.ready
await Promise.all(['400', '500', '600', '700'].map((w) => document.fonts.load(`${w} 12px "Fira Sans"`)).concat(document.fonts.load('400 12px "Fira Mono"'), document.fonts.load('500 12px "Fira Mono"')))
await queue(async () => draw(await api.view(), 0))
map.opening()
