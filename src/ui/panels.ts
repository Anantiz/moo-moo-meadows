// Everything around the map: the story so far, the scoreboard, the caption and the inside of a building.
import { BUILDINGS, CHAIN } from '../atlas.ts'
import { explainFact } from '../explain.ts'
import { homeOf, linkTo, realOf } from '../real.ts'
import type { Inside, View } from './api.ts'
import { hue, OWNER, REALITY } from './art.ts'
import { change, docLink, link, placeLink } from './console.ts'
import { $, h } from './dom.ts'
import { drawBasket, notebook } from './intents.ts'
import { fieldsOf, tree, type Reading } from './tree.ts'

const HOUSES = new Map([...BUILDINGS, CHAIN].map((b) => [b.id, b]))
export const titleOf = (id: string) => HOUSES.get(id)?.title ?? id
const time = (ms: number) => new Date(ms).toISOString().slice(11, 23)

/** The left menu: every step of the story, those behind you, the one you are at, and those to come. */
export function drawSteps(view: View, go: (to: string) => void) {
  const { plan, cursor } = view
  const now = plan.steps.findLast((s) => s.n <= cursor)
  const to = plan.ends ? plan.steps.length : plan.steps.indexOf(now!) + 13 // without an end, the next dozen will do
  $('steps').replaceChildren(
    ...plan.steps.slice(0, to).map((s, i) => {
      const messages = s.n - (plan.steps[i - 1]?.n ?? 0)
      return h('li', {}, h('button', { className: s === now ? 'now' : s.n < cursor ? 'past' : 'ahead', onclick: () => go(String(s.n)) },
        h('i', {}, String(i + 1)), h('span', {}, s.title), h('small', {}, messages > 1 ? `${messages} messages` : '')))
    }),
    ...(plan.ends ? [] : [h('li', { className: 'on' }, 'and so on, until the order expires')]),
  )
  if (!plan.steps.length) $('steps').replaceChildren(h('li', { className: 'on' }, 'Nothing is planned yet. Place an order.'))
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
      h('div', { className: 'cause' }, from, tick.because !== null && (tick.because > 0 ? h('button', { onclick: () => go(String(tick.because)) }, `caused by message ${tick.because}`) : 'running since the start')),
    ),
  )
}

export type Pace = 'step' | 'message'
export function drawClock(view: View, pace: Pace) {
  const { plan, cursor } = view
  const done = plan.steps.filter((s) => s.n <= cursor).length
  const end = Math.max(plan.end, cursor)
  // An order that nobody can fill keeps the auctions going for ever. Then there is no total to show.
  const of = (n: number, all: number) => (plan.ends && all ? `${n} of ${all}` : String(n))
  $('clock').replaceChildren(
    h('b', {}, pace === 'step' ? `step ${of(done, plan.steps.length)}` : `message ${of(cursor, end)}`),
    ` · ${pace === 'step' ? `message ${cursor}` : `step ${done}`} · block ${view.block.toLocaleString('en')}`)
  $('clock').title = `Simulated time ${time(view.now)}. State fingerprint ${view.fingerprint}. Two moments with the same fingerprint are identical in every service, queue and contract.`
  const scrub = $<HTMLInputElement>('scrub')
  scrub.max = String(pace === 'step' ? plan.steps.length : end)
  scrub.value = String(pace === 'step' ? done : cursor)
}

export type Tab = 'logs' | 'now' | 'state' | 'about'
/** What the log window shows at the top: whose logs these are, and what else there is to see. */
export function drawHead(id: string | null, tab: Tab, read: Reading, on: { tab: (t: Tab) => void; close: () => void; explain: () => void }) {
  const b = id ? HOUSES.get(id)! : null
  const tabs: [Tab, string][] = !b || b.reality === 'absent' ? [] : [['logs', 'Logs'], ['now', 'Now'], ['state', 'Raw state'], ['about', 'About']]
  $('log-head').replaceChildren(
    h('div', { className: 'bar' },
      h('h2', {}, b ? h('span', { className: 'swatch', style: `background:${hue(b.id)}` }) : null, b ? b.title : 'All services, step by step'),
      b && h('span', { className: 'does' }, b.does),
      b ? null : h('span', { className: 'grow' }),
      h('label', { className: 'explain', title: 'Say what every field is' }, h('input', { type: 'checkbox', checked: read.explain, onchange: on.explain }), ' Explanation'),
      b && h('button', { onclick: on.close, title: 'Back to the logs of all services (Esc)' }, '✕ All services')),
    ...(tabs.length ? [h('div', { className: 'tabs' }, ...tabs.map(([t, name]) => h('button', { 'aria-pressed': String(t === tab), onclick: () => on.tab(t) }, name)))] : []))
}

/** The other tabs of the log window: what a building holds now, all of its state, and what it is. */
export function drawInside(inside: Inside, view: View, tab: Tab, read: Reading) {
  const b = HOUSES.get(inside.id)!
  const home = homeOf(b.id)
  const face = view.faces[b.id as keyof typeof view.faces] as { doing: string; facts: [string, string][] } | undefined
  const r = REALITY[b.reality]
  const absent = b.reality === 'absent'
  const body: (Node | null | undefined)[] = []
  const source = home.repo ? link(linkTo(home.repo, home.path), `cowprotocol/${home.repo}${home.path ? `/${home.path}` : ''}`, ' ↗') : null
  const section = (title: string, ...rest: (Node | string | null)[]) => h('section', {}, h('h3', {}, title), ...rest)
  if (absent) body.push(section('What it does', b.does), section('Wakes on', b.wakes), section('How real this copy is', b.fidelity))
  else if (tab === 'now') {
    if (b.id === 'engine-buttercup') body.push(...notebook(inside.state, read.labels))
    body.push(section(face?.doing ?? '', h('table', {}, ...(face?.facts ?? []).map(([k, v]) => h('tr', {}, h('td', {}, k, read.explain && explainFact(k) ? h('div', { className: 'why' }, explainFact(k)) : null), h('td', { className: v === 'FAIL' || v === 'removed' ? 'bad' : '' }, v))))))
    body.push(section('Changed by this tick', ...(inside.changes.length ? inside.changes.map((c) => change(c, b.service!, read)) : ['Nothing in here.'])))
    if ('reads' in inside && inside.reads!.length) body.push(section('Looked up on the chain in this tick', ...inside.reads!.map((x) => h('p', { className: 'change' }, h('b', {}, x.what), ` ${x.result}`))))
    body.push(section('On its way here', ...(inside.waiting.length ? inside.waiting.map((m) => message(m, read)) : ['Nothing.'])))
  } else if (tab === 'state') {
    body.push(section(`All it remembers at tick ${view.cursor}`, fieldsOf(inside.state ?? {}, `state:${b.service === 'chain' ? b.id : b.service}`, read)))
  } else {
    body.push(section('What it knows', b.knows), section('What it cannot see', b.blind), section('Wakes on', b.wakes), section('How real this copy is', h('p', {}, h('span', { className: 'tag', style: `color:${r.color}` }, r.word), ` ${b.fidelity}`)))
  }
  if (absent || tab === 'about') body.push(section('The real code', source ?? home.why ?? '', source && home.why ? h('p', {}, home.why) : null), home.doc ? docLink(home.doc) : null)
  $('inside').replaceChildren(...body.filter((x) => x instanceof Node))
}

/** A message that is still on its way. */
function message(m: Inside['waiting'][number], read: Reading) {
  const other = m.from === m.to ? 'its own alarm' : `from ${titleOf(m.from)}`
  const box = h('details', { className: 'msg' },
    h('summary', {}, h('span', {}, h('span', { className: 'name' }, `${m.kind === 'reply' ? 'answer to ' : ''}${m.name}${m.status ? ` · ${m.status}` : ''}`), h('br'), h('span', { className: 'meta' }, `${m.kind}, ${other}`)),
      h('span', { className: 'meta' }, `due ${time(m.arrivesAt)}`)))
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
