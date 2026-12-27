// Everything around the map: the story so far, the scoreboard, the caption and the inside of a building.
import { BUILDINGS, CHAIN } from '../atlas.ts'
import { explainFact } from '../explain.ts'
import { homeOf, linkTo, realOf } from '../real.ts'
import type { Inside, View } from './api.ts'
import { OWNER, REALITY } from './art.ts'
import { change, docLink, link, placeLink } from './console.ts'
import { $, h } from './dom.ts'
import { drawBasket, notebook } from './intents.ts'
import { fieldsOf, tree, type Reading } from './tree.ts'

const HOUSES = new Map([...BUILDINGS, CHAIN].map((b) => [b.id, b]))
export const titleOf = (id: string) => HOUSES.get(id)?.title ?? id
const time = (ms: number) => new Date(ms).toISOString().slice(11, 23)

/** The major steps: those behind you, the one you are at, and the ones every trade still goes through. */
export function drawSteps(view: View, go: (to: string) => void) {
  const { steps, road } = view
  const now = steps.findLast((s) => s.n <= view.cursor)
  // Older trades fold away: the list starts at the latest order, or at a lever pulled just before it.
  const trades = steps.flatMap((s, i) => (s.title === road[0] ? [i] : []))
  const latest = trades.findLast((i) => steps[i]!.n <= view.cursor) ?? 0
  const first = trades.indexOf(latest) > 0 ? latest : 0
  const next = trades.find((i) => i > latest) ?? steps.length
  const shown = steps.slice(first, next)
  const reached = Math.max(-1, ...shown.map((s) => road.indexOf(s.title)))
  const row = (cls: string, mark: string, title: string, note: string, to: string) => h('li', {}, h('button', { className: cls, onclick: () => go(to) }, h('i', {}, mark), h('span', {}, title), h('small', {}, note)))
  $('steps').replaceChildren(
    ...(first ? [row('', '…', `${first} earlier steps`, '', String(steps[first - 1]!.n))] : []),
    ...shown.map((s, i) => row(s === now ? 'now' : s.n < view.cursor ? 'past' : '', String(first + i + 1), s.title, s.messages > 1 ? `${s.messages} messages` : '', String(s.n))),
    ...(next < steps.length ? [row('', '…', `${steps.length - next} later steps`, '', String(steps[next]!.n))] : trades.length || !steps.length ? road.slice(reached + 1).map((title) => row('ahead', '·', title, '', `until:${title}`)) : []),
  )
  const at = $('steps').querySelector<HTMLElement>('.now')
  if (at) $('more').scrollTop = Math.max(0, at.offsetTop - $('more').offsetTop - $('more').clientHeight / 2 + 12)
}

export function drawScore(view: View) {
  if (view.basket?.named) return drawBasket(view)
  const s = view.scoreboard
  const row = (name: string, value: string | Node | null, cls = '') => [h('dt', { className: cls }, name), h('dd', { className: cls }, value ?? '…')]
  if (!s) return $('score').replaceChildren(h('h2', {}, 'Promise and delivery'), h('p', {}, 'Once you place an order, this shows what was promised and what was delivered.'))
  const winner = s.bids.find((b) => b.winner)
  const stamp = (good: boolean, word: string) => h('span', { className: `stamp ${good ? 'good' : 'bad'}` }, word)
  $('score').replaceChildren(
    h('h2', {}, 'Promise and delivery'),
    h('dl', {},
      ...row('Your minimum', s.minimum),
      ...s.bids.filter((b) => !b.winner).flatMap((b) => row(winner ? `${b.solver} bid` : `${b.solver} promises`, b.promised)),
      ...(winner ? [h('div', { className: 'rule' }), ...row(`${winner.solver} promised`, winner.promised, 'gold'), ...row('You received', s.contract && !s.contract.accepted ? 'nothing' : s.delivered)] : []),
      ...(s.missing ? row('Missing', s.missing, 'bad') : []),
      ...(winner ? [h('div', { className: 'rule' }),
        ...row('Contract', s.contract && stamp(s.contract.accepted, s.contract.accepted ? 'ACCEPTS' : 'REFUSES')),
        ...(s.contract && !s.contract.accepted ? [] : row('Circuit breaker', s.breaker === 'checking' ? 'checking' : s.breaker && stamp(s.breaker === 'valid', s.breaker === 'valid' ? 'AGREES' : 'OBJECTS')))] : []),
    ),
    ...(s.summary ? [h('p', { className: 'summary' }, s.summary)] : []),
  )
}

export function drawLegend() {
  const line = (color: string, text: string, dot = false) => h('div', {}, h('b', { className: dot ? 'dot' : '', style: `background:${color}` }), text)
  $('legend').replaceChildren(
    h('h2', {}, 'Colours'),
    line(OWNER.cow.main, 'CoW, public code'), line(OWNER['cow-private'].main, 'CoW, private code'), line(OWNER.other.main, 'not CoW'), line(OWNER.onchain.main, 'contract on-chain'),
    h('h2', { style: 'margin-top:10px' }, 'How real is it here?'),
    line(REALITY.real.color, "real: CoW's own code runs", true), line(REALITY.simplified.color, 'simplified: rewritten, same messages', true), line(REALITY.invented.color, 'invented: made up for this world', true),
  )
}

export function drawCaption(view: View, go: (to: string) => void) {
  const { tick } = view
  if (!tick) {
    $('caption').replaceChildren(h('div', {}, h('p', { className: 'headline' }, 'The world is waiting. Nothing moves until you step.'), h('p', { className: 'lesson' }, 'Press "Next" or the right arrow. Click a building to look inside.')))
    return
  }
  const m = tick.message
  const reached = m.site ?? m.to
  const from = m.kind === 'player' ? 'You did this.' : m.from === m.to ? `${titleOf(m.to)} had set itself an alarm (${m.name}), ` : `${titleOf(m.from)} → ${titleOf(reached)}, ${m.kind === 'reply' ? 'answer to' : m.kind} ${m.name}${m.status ? ` (${m.status})` : ''}, `
  $('caption').replaceChildren(
    h('div', {},
      h('p', { className: 'headline' }, tick.headline),
      tick.lesson ? h('p', { className: 'lesson' }, tick.lesson) : null,
      h('div', { className: 'cause' }, from, tick.because !== null && (tick.because > 0 ? h('button', { onclick: () => go(String(tick.because)) }, `caused by tick ${tick.because}`) : 'running since the start')),
    ),
  )
}

export type Pace = 'step' | 'message'
export function drawClock(view: View, pace: Pace) {
  const { steps, cursor, last } = view
  const done = steps.filter((s) => s.n <= cursor).length
  $('clock').replaceChildren(
    h('b', {}, pace === 'step' ? `step ${done} of ${steps.length}` : `message ${cursor} of ${last}`),
    ` · ${pace === 'step' ? `message ${cursor}` : `step ${done}`} · block ${view.block.toLocaleString('en')}`)
  $('clock').title = `Simulated time ${time(view.now)}. State fingerprint ${view.fingerprint}. Two moments with the same fingerprint are identical in every service, queue and contract.`
  const scrub = $<HTMLInputElement>('scrub')
  scrub.max = String(pace === 'step' ? steps.length : last)
  scrub.value = String(pace === 'step' ? done : cursor)
}

export type Tab = 'now' | 'messages' | 'state' | 'about'
export function drawInside(inside: Inside, view: View, tab: Tab, read: Reading, on: { tab: (t: Tab) => void; close: () => void; explain: () => void; go: (to: string) => void }) {
  const b = HOUSES.get(inside.id)!
  const home = homeOf(b.id)
  const face = view.faces[b.id as keyof typeof view.faces] as { doing: string; facts: [string, string][] } | undefined
  const r = REALITY[b.reality]
  const absent = b.reality === 'absent'
  const tabs: [Tab, string][] = absent ? [] : [['now', 'Now'], ['messages', `Messages ${inside.messages.length}`], ['state', 'Raw state'], ['about', 'About']]
  const body: (Node | null | undefined)[] = []
  const source = home.repo ? link(linkTo(home.repo, home.path), `cowprotocol/${home.repo}${home.path ? `/${home.path}` : ''}`, ' ↗') : null
  const section = (title: string, ...rest: (Node | string | null)[]) => h('section', {}, h('h3', {}, title), ...rest)
  if (absent) body.push(section('Wakes on', b.wakes))
  else if (tab === 'now') {
    if (b.id === 'engine-buttercup') body.push(...notebook(inside.state, read.labels))
    body.push(section(face?.doing ?? '', h('table', {}, ...(face?.facts ?? []).map(([k, v]) => h('tr', {}, h('td', {}, k, read.explain && explainFact(k) ? h('div', { className: 'why' }, explainFact(k)) : null), h('td', { className: v === 'FAIL' || v === 'removed' ? 'bad' : '' }, v))))))
    body.push(section('Changed by this tick', ...(inside.changes.length ? inside.changes.map((c) => change(c, b.service!, read)) : ['Nothing in here.'])))
    if ('reads' in inside && inside.reads!.length) body.push(section('Looked up on the chain in this tick', ...inside.reads!.map((x) => h('p', { className: 'change' }, h('b', {}, x.what), ` ${x.result}`))))
    body.push(section('On its way here', ...(inside.waiting.length ? inside.waiting.map((m) => message(m, null, read, view, on.go)) : ['Nothing.'])))
  } else if (tab === 'messages') {
    body.push(section('Everything in and out, newest first', ...(inside.messages.length ? inside.messages.map((x) => message(x.message, x, read, view, on.go)) : ['No message yet.'])))
  } else if (tab === 'state') {
    body.push(section(`All it remembers at tick ${view.cursor}`, fieldsOf(inside.state ?? {}, `state:${b.service === 'chain' ? b.id : b.service}`, read)))
  } else {
    body.push(section('What it knows', b.knows), section('What it cannot see', b.blind), section('Wakes on', b.wakes), section('How real this copy is', b.fidelity))
  }
  const scroll = $('inside').scrollTop
  $('inside').hidden = false
  $('inside').replaceChildren(
    h('div', { className: 'top' },
      h('button', { className: 'close', 'aria-label': 'Close', title: 'Close (Esc)', onclick: on.close }, '✕'),
      h('h2', {}, b.title), h('p', {}, b.does),
      h('p', { className: 'source' }, h('b', {}, 'The real code: '), source ?? home.why ?? '', source && home.why ? h('span', {}, ` ${home.why}`) : null),
      home.doc ? docLink(home.doc) : null,
      h('p', { className: 'fidelity' }, h('span', { className: 'tag', style: `color:${r.color}` }, r.word), ` ${b.fidelity}`),
      h('label', { className: 'explain' }, h('input', { type: 'checkbox', checked: read.explain, onchange: on.explain }), ' Explanation: say what every field is'),
      h('div', { className: 'tabs' }, ...tabs.map(([t, name]) => h('button', { 'aria-pressed': String(t === tab), onclick: () => on.tab(t) }, name)))),
    h('div', { className: 'body' }, ...body),
  )
  $('inside').scrollTop = scroll
}

function message(m: Inside['waiting'][number], at: { tick: number; now: number; direction: 'in' | 'out' } | null, read: Reading, view: View, go: (to: string) => void) {
  const inward = !at || at.direction === 'in'
  const other = m.from === m.to ? 'its own alarm' : `${inward ? 'from' : 'to'} ${m.kind === 'player' ? 'you' : titleOf(inward ? m.from : m.site ?? m.to)}`
  const box = h('details', { className: `msg${at?.tick === view.cursor ? ' now' : ''}` },
    h('summary', {}, h('span', { className: `way ${inward ? 'good' : ''}` }, inward ? 'IN' : 'OUT'),
      h('span', {}, h('span', { className: 'name' }, `${m.kind === 'reply' ? 'answer to ' : ''}${m.name}${m.status ? ` · ${m.status}` : ''}`), h('br'), h('span', { className: 'meta' }, `${m.kind}, ${other}`)),
      at ? h('button', { title: 'Go to this tick', onclick: (e: Event) => { e.preventDefault(); go(String(at.tick)) } }, `tick ${at.tick}`) : h('span', { className: 'meta' }, `due ${time(m.arrivesAt)}`)))
  box.addEventListener('toggle', () => {
    if (!box.open || box.childElementCount > 1) return
    const { body, ...envelope } = m
    const real = realOf(m)
    box.append(...[
      ...real.places.map((p) => h('p', { className: 'place' }, placeLink(p), ' ', h('b', {}, p.symbol), ` ${p.does}`)),
      real.differs && h('p', { className: 'differs' }, real.differs), real.doc && docLink(real.doc),
      fieldsOf(body, m.kind === 'reply' ? `answer ${m.name}` : m.name, read, true), h('div', { className: 'tree' }, tree(envelope, 'envelope', read)),
    ].filter((x) => x instanceof Node))
  })
  return box
}
