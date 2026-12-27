// The logs. Without a chosen building they are like those of docker compose: every service in one
// stream, each in its colour, with the major steps in between. With one, they are its own.
import { BUILDINGS, CHAIN } from '../atlas.ts'
import { explain } from '../explain.ts'
import { linkTo, type Doc, type Place } from '../real.ts'
import { api, type Detail, type Entry, type View } from './api.ts'
import { hue } from './art.ts'
import { $, h } from './dom.ts'
import { fieldsOf, human, tree, type Reading } from './tree.ts'

const HOUSES = new Map([...BUILDINGS, CHAIN].map((b) => [b.id, b]))
const titleOf = (id: string) => (id === 'player' ? 'You' : HOUSES.get(id)?.title ?? id)
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 23)

export const link = (url: string, ...text: (Node | string)[]) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...text)
export const placeLink = (p: Place) => link(linkTo(p.repo, p.file, p.line), `${p.repo}/${p.file}`, h('i', {}, `:${p.line}`))
/** The page of CoW's documentation, and what to look for there. */
export const docLink = (d: Doc) => h('p', { className: 'doc' }, h('b', {}, 'CoW docs: '), link(d.url, d.title, ' ↗'), h('span', {}, d.look))

const opened = new Set<string>()
const known = new Map<number, Detail>()
/** What is on the screen: the row of each entry, and what it was made from. */
let rows = new Map<string, { row: HTMLElement; made: string }>()
let shown = ''
let current: { entries: Entry[]; earlier: number; view: View; read: Reading; id: string | null; on: Go } | null = null
export interface Go { to: (n: number) => void; open: (id: string) => void }

/** Shows the log of one building, or of everything, up to the current message. The newest is at the bottom. */
export async function drawLogs(view: View, id: string | null, read: Reading, on: Go) {
  const { entries, earlier } = await api.logs(id ?? 'all')
  // Another past means that other messages carry the same numbers.
  for (const [n, d] of known) if (entries.find((e) => e.tick === n && (e.name !== d.name || e.now !== d.now) && e.way === 'in')) known.delete(n)
  current = { entries, earlier, view, read, id, on }
  await fetchOpened()
  render()
  const at = `${id} ${view.story} ${view.cursor} ${view.fingerprint}`
  if (at === shown) return
  shown = at
  toNewest(id)
}
/** Where the list was put. While the viewer has not scrolled away from there, it follows the newest line. */
let put = 0
function toNewest(id: string | null) {
  const list = $('lines')
  const last = [...list.querySelectorAll<HTMLElement>('.entry')].at(-1)
  // The newest line stands low in the window, with a look at the steps to come below it.
  list.scrollTop = last ? last.offsetTop + last.offsetHeight - list.clientHeight * (id ? 1 : 0.8) : 0
  put = list.scrollTop
}
new ResizeObserver(() => { if (current && Math.abs($('lines').scrollTop - put) < 2) toNewest(current.id) }).observe($('lines'))
const keyOf = (e: Entry) => `${e.way} ${e.n} ${e.from} ${e.to} ${e.site} ${e.name}`
const fetchOpened = () => Promise.all((current?.entries ?? []).filter((e) => e.tick !== null && opened.has(keyOf(e)) && !known.has(e.tick)).map(async (e) => known.set(e.tick!, await api.tick(e.tick!))))

function render() {
  const { entries, earlier, view, read, id } = current!
  const next = new Map<string, { row: HTMLElement; made: string }>()
  const steps = new Map(view.plan.steps.map((s, i) => [s.n, i + 1]))
  let count = 0
  const list = entries.map((e) => {
    // Two equal messages in one moment are told apart by their place.
    const base = keyOf(e)
    const key = next.has(base) ? `${base} ${++count}` : base
    const made = JSON.stringify([e, opened.has(base), e.n === view.cursor, read.explain, id, steps.get(e.n), view.plan.steps.length, view.plan.ends])
    const old = rows.get(key)
    const kept = old?.made === made ? old : { row: entry(e, steps.get(e.n) ?? 0), made }
    next.set(key, kept)
    return kept.row
  })
  rows = next
  const ahead = view.plan.steps.filter((s) => s.n > view.cursor)
  const total = view.plan.steps.length
  const quiet = (text: string) => h('p', { className: 'quiet' }, text)
  // Rows that did not change stay where they are; only the others are put in.
  sync($('lines'), [
    ...(earlier ? [quiet(`${earlier} older lines are not shown. Go back in time to read them.`)] : []),
    ...list,
    ...(list.length ? [] : [quiet(id ? 'It has not said anything yet.' : 'Nothing has been sent yet. Every message will be written down here, in the colour of the service that gets it.')]),
    ...(id || !ahead.length ? [] : [h('section', { className: 'ahead' }, h('h3', {}, 'Still to come, if you change nothing'),
      ...ahead.slice(0, 14).map((s) => h('button', { title: 'Go there', onclick: () => current!.on.to(s.n) }, h('b', {}, String(total - ahead.length + ahead.indexOf(s) + 1)), s.title)),
      ahead.length > 14 && h('p', {}, view.plan.ends ? `and ${ahead.length - 14} more` : 'and so on, until the order expires'))]),
  ])
}
function sync(parent: HTMLElement, wanted: HTMLElement[]) {
  const keep = new Set<Node>(wanted)
  for (const child of [...parent.childNodes]) if (!keep.has(child)) child.remove()
  wanted.forEach((el, i) => { if (parent.childNodes[i] !== el) parent.insertBefore(el, parent.childNodes[i] ?? null) })
}

function entry(e: Entry, step: number): HTMLElement {
  const { read, id, view, on } = current!
  const key = keyOf(e)
  const isOpen = opened.has(key)
  const toggle = async () => {
    if (getSelection()?.toString()) return // somebody is copying text
    isOpen ? opened.delete(key) : opened.add(key)
    await fetchOpened()
    render()
  }
  const bad = e.status !== null && e.status >= 400
  const here = e.site ?? e.to
  const alarm = e.from === e.to
  // In the log of everything, a line belongs to the service that got the message. In the log of one
  // service it names the other side, and an arrow says which way the message went.
  const name = (who: string, text = titleOf(who)) => h('button', { className: 'who', style: `color:${hue(who)}`, title: HOUSES.has(who) ? `Show the logs of ${titleOf(who)}` : undefined, onclick: (ev: Event) => { ev.stopPropagation(); if (HOUSES.has(who)) on.open(who) } }, text)
  const side = !id ? name(here) : alarm ? h('span', { className: 'who' }, '⏰ own alarm') : h('span', { className: 'who' }, h('i', { className: e.way }, e.way === 'in' ? '← ' : '→ '), name(e.way === 'in' ? e.from : here))
  const row = h('section', { className: `entry ${e.way}${e.n === view.cursor ? ' newest' : ''}${isOpen ? ' open' : ''}`, 'data-n': e.n },
    e.milestone && !id ? h('div', { className: 'step' }, h('b', {}, `Step ${step || ''}${view.plan.ends ? ` of ${view.plan.steps.length}` : ''}`), h('strong', {}, e.milestone), h('p', {}, e.did), 'lesson' in e && e.lesson ? h('p', { className: 'lesson' }, e.lesson as string) : null) : null,
    h('div', { className: 'line' },
      h('span', { className: 'time' }, clock(e.now)), side,
      h('div', { className: 'said', style: `border-color:${hue(id ?? here)}` },
        h('code', { className: 'wire' }, !id && !alarm && e.kind !== 'player' ? [h('span', { className: 'from' }, '← ', name(e.from)), ' '] : null, bad ? h('b', { className: 'bad' }, e.wire) : e.wire),
        e.gist && h('p', { className: 'gist' }, e.gist),
        id && e.did ? h('p', { className: 'did' }, e.milestone && h('b', {}, `${e.milestone}. `), e.did) : null,
        ...e.calls.map((c) => h('p', { className: 'call' }, c)),
        (id || isOpen) && e.place ? h('p', { className: 'place' }, placeLink(e.place), ` ${e.place.symbol}`) : null,
        e.way === 'out' && e.tick === null ? h('p', { className: 'did' }, 'It is still on its way.') : null,
        isOpen && e.tick !== null && known.has(e.tick) ? more(known.get(e.tick)!, read) : null),
      e.tick !== null ? h('button', { className: 'toggle', 'aria-expanded': String(isOpen), 'aria-label': `Everything about message ${e.tick}`, title: `Message ${e.tick}: show everything about it` }, isOpen ? '▾' : '▸') : h('span')))
  if (e.tick !== null) row.querySelector('.line')!.addEventListener('click', (ev) => { if (!(ev.target as HTMLElement).closest('a, .more, .who')) void toggle() })
  return row
}

function more(d: Detail, read: Reading): HTMLElement {
  const root = d.message.kind === 'reply' ? `answer ${d.message.name}` : d.message.name
  const part = (title: string, ...body: (Node | string | null | undefined | false)[]) => h('div', { className: 'part' }, h('h3', {}, title), ...body)
  const isRequest = ['http', 'rpc', 'sql', 'notify'].includes(d.kind)
  return h('div', { className: 'more' },
    part(d.real.places.length ? 'In CoW\'s code' : 'In reality',
      d.real.places.length ? h('ol', { className: 'places' }, ...d.real.places.map((p) => h('li', {}, placeLink(p), ' ', h('b', {}, p.symbol), h('span', {}, ` ${p.does}`)))) : null,
      d.real.differs && h('p', { className: 'differs' }, d.real.differs)),
    d.real.doc && docLink(d.real.doc),
    d.message.body !== null && part(d.kind === 'reply' ? 'Answer' : isRequest ? 'Request' : 'Content', fieldsOf(d.message.body, root, read, true)),
    d.outcome && part('Outcome', h('p', {}, h('b', { className: d.outcome.status === 'success' ? 'good' : 'bad' }, d.outcome.status), d.outcome.revertReason ? ` "${d.outcome.revertReason}"` : '', ` · gas used ${Number(d.outcome.gasUsed).toLocaleString('en')}`)),
    d.calls.length ? part('Every call the contracts made', h('div', { className: 'calls' }, ...d.calls.map((c) => h('div', { style: `padding-left:${c.depth * 14}px`, className: c.ok ? '' : 'bad' },
      `${c.from} → ${c.to} `, c.place ? link(linkTo(c.place.repo, c.place.file, c.place.line), c.call) : h('b', {}, c.call), `(${c.args})${c.delegate ? ' · delegatecall' : ''}${c.ok ? '' : ' · failed'}`)))) : null,
    d.logs.length ? part('Events, for anyone to read', ...d.logs.map((l) => h('div', { className: 'tree' }, tree(l.args, `${read.labels[l.address] ?? l.address} emits ${l.event}`, read, { path: ['args'], objects: [l] })))) : null,
    d.reads.length ? part('Looked up on the chain (eth_call)', ...d.reads.map((r) => h('p', { className: 'change' }, `${r.contract}: `, h('b', {}, r.what), ` ${r.result}`))) : null,
    part(`Changed in ${titleOf(d.service)}`, ...(d.changes.length ? d.changes.map((c) => change(c, d.service, read)) : ['Nothing.'])),
    part('Sent because of it', ...(d.sent.length ? d.sent.map((s) => h('p', { className: 'change' }, s.to === d.service ? 'alarm for itself, ' : `→ ${titleOf(s.site ?? s.to)}, `, `in ${s.delay.toLocaleString('en')} ms: `, h('b', {}, s.title), ` ${s.gist}`)) : ['Nothing.'])),
  )
}

const brief = (v: any): string => {
  const text = v === undefined ? 'nothing' : typeof v === 'string' ? v : JSON.stringify(v)
  return text.length > 90 ? `${text.slice(0, 80)}…` : text
}
/** One changed value: where, from what, to what, and what the field is. */
export function change(c: Detail['changes'][number], service: string, read: Reading): HTMLElement {
  const path = c.path.split(/[.[\]]+/).filter(Boolean)
  const key = path.pop()!
  const above = { path: [`state:${service}`, ...path], objects: [] }
  const value = human(key, c.after, above, read.tokens)
  const why = read.explain ? explain(key, above.path) : null
  return h('div', { className: 'change' }, h('b', {}, c.path.replace(/0x[\da-f]{20,}/gi, (a) => read.labels[a.toLowerCase()] ?? `${a.slice(0, 8)}…`)), `: ${c.before === undefined ? '' : `${brief(c.before)} → `}`, h('span', { className: 'after' }, c.after === undefined ? 'removed' : brief(c.after)),
    value && h('span', { className: 'amount' }, `= ${value}`), why && h('div', { className: 'why' }, why))
}
