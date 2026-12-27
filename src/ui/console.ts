// The console: every message since the last major step, as a developer would see it in the logs,
// with the file of the real code that handles it.
import { BUILDINGS, CHAIN } from '../atlas.ts'
import { explain } from '../explain.ts'
import { linkTo, type Doc, type Place } from '../real.ts'
import { api, type Detail, type Line, type View } from './api.ts'
import { $, h } from './dom.ts'
import { fieldsOf, human, tree, type Reading } from './tree.ts'

const HOUSES = new Map([...BUILDINGS, CHAIN].map((b) => [b.id, b]))
const titleOf = (id: string) => (id === 'player' ? 'You' : HOUSES.get(id)?.title ?? id)
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 23)

export const link = (url: string, ...text: (Node | string)[]) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...text)
export const placeLink = (p: Place) => link(linkTo(p.repo, p.file, p.line), `${p.repo}/${p.file}`, h('i', {}, `:${p.line}`))
/** The page of CoW's documentation, and what to look for there. */
export const docLink = (d: Doc) => h('p', { className: 'doc' }, h('b', {}, 'CoW docs: '), link(d.url, d.title, ' ↗'), h('span', {}, d.look))

let lines: Line[] = []
let last = 0
const opened = new Set<number>()
const known = new Map<number, Detail>()

/** Shows the messages up to the current tick, with the newest one open. */
export async function drawConsole(view: View, read: Reading) {
  if (view.log !== lines) {
    lines = view.log
    last = view.cursor
    opened.clear()
    known.clear() // a lever may have replaced the future
    if (last) opened.add(last)
  }
  await fetchOpened()
  render(read)
  const newest = $('lines').querySelector<HTMLElement>(`[data-n="${last}"]`)
  $('lines').scrollTop = newest ? newest.offsetTop : 0
}
const fetchOpened = () => Promise.all([...opened].filter((n) => !known.has(n)).map(async (n) => known.set(n, await api.tick(n))))

function render(read: Reading) {
  const first = lines[0]?.n ?? 0
  $('lines').replaceChildren(
    ...(first > 1 ? [h('button', { className: 'earlier', onclick: async () => {
      const { scrollHeight, scrollTop } = $('lines')
      lines = [...(await api.log(first - 1)).lines, ...lines]
      render(read)
      $('lines').scrollTop = scrollTop + $('lines').scrollHeight - scrollHeight
    } }, `↑ the step before, up to message ${first - 1}`)] : []),
    ...(lines.length ? lines.map((l) => entry(l, read)) : [h('p', { className: 'quiet' }, 'Nothing has been sent yet. Every message will be written down here, with the request, the answer, and the file in CoW\'s code that handles it.')]),
  )
  $('console-title').textContent = lines.length > 1 ? `Console · ${lines.length} messages, newest open` : 'Console'
}

function entry(l: Line, read: Reading): HTMLElement {
  const isOpen = opened.has(l.n)
  const toggle = async () => {
    isOpen ? opened.delete(l.n) : opened.add(l.n)
    await fetchOpened()
    render(read)
  }
  const bad = l.status !== null && l.status >= 400
  const route = l.from === l.to ? `${titleOf(l.to)}, own alarm` : `${titleOf(l.from)} → ${titleOf(l.site ?? l.to)}`
  return h('section', { className: `entry ${l.n === last ? 'newest' : ''}`, 'data-n': l.n },
    h('button', { className: 'head', 'aria-expanded': String(isOpen), onclick: () => void toggle() },
      h('i', {}, isOpen ? '▾' : '▸'), h('b', {}, `#${l.n}`), h('span', { className: 'time' }, clock(l.now)), h('span', { className: 'route' }, route),
      h('span', { className: `how ${l.kind}` }, l.kind), l.status !== null && h('span', { className: bad ? 'bad' : 'good' }, l.status),
      l.milestone && h('span', { className: 'step' }, l.milestone)),
    h('code', { className: isOpen ? 'wire all' : 'wire' }, l.wire),
    l.gist ? h('p', { className: 'gist' }, l.gist) : null,
    isOpen && known.has(l.n) ? more(known.get(l.n)!, read) : l.place && h('p', { className: 'place' }, placeLink(l.place), ` ${l.place.symbol}`),
  )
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
