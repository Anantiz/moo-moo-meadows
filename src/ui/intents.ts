// The intent board: several wishes at once, and what the house solver would make of them.
// The board holds drafts only. Nothing in the world changes until they are sent.
import { TOKENS, POOLS, TRADERS, type Trader } from '../chain/addresses.ts'
import { ALL, MOST_SOLUTIONS, STRATEGIES, type Idea, type Strategy, type Wish } from '../solver/strategies.ts'
import { PRESETS, type Draft, type Preset, type Symbol } from '../solver/presets.ts'
import { amount } from '../services/common.ts'
import { api, type Preview, type View } from './api.ts'
import { $, h } from './dom.ts'

const COLOR: Record<Trader, string> = { user: '#ffd24a', goat: '#7cc7ee', hen: '#ff9bc4', duck: '#8fd98a' }
const SYMBOLS = ['WETH', 'USDC', 'COW', 'DAI'] as const
const addressOf = Object.fromEntries(Object.entries(TOKENS).map(([a, t]) => [t.symbol, a])) as Record<Symbol, string>
const symbolOf = (address: string) => TOKENS[address]!.symbol
const FAMILIES = [['road', 'Find a better road'], ['match', 'Match people with each other']] as const

/** An order as the drawings need it: who wants it, and what. */
interface Known extends Wish { who: string; color: string }

const dot = (color: string) => h('i', { className: 'who-dot', style: `background:${color}` })
/** A score in dollars. ETH is worth 3,010 of them here. */
const dollars = (wei: string) => `$${(Number((BigInt(wei) * 301_000n) / 10n ** 18n) / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function why(idea: Idea, orders: Map<string, Known>): string {
  if (idea.why === 'no partner') return { cow: 'Nobody here wants the opposite.', ring: 'These wishes close no circle.', middle: 'No token is bought by one and sold by another on the way elsewhere.' }[idea.strategy as string] ?? 'Nobody to match with.'
  if (idea.why === 'no pool') return 'No pool leads there.'
  if (idea.why === 'unfair') return 'One of them would do better alone, so the autopilot would throw this bid out.'
  const o = idea.why && orders.get(idea.why.order)
  return o ? `${o.who} ${o.who === 'You' ? 'want' : 'wants'} ${amount(o.buyAmount, o.buyToken)}. This gives at most ${amount((idea.why as { offered: string }).offered, o.buyToken)}.` : ''
}

/** All ideas, by strategy. Clicking one shows it in the picture. */
function ideaList(ideas: Idea[], orders: Map<string, Known>, options: { picked?: Idea | null; pick?: (i: Idea) => void; allowed?: Set<Strategy>; toggle?: (s: Strategy) => void }) {
  return FAMILIES.map(([family, title]) => h('div', { className: 'family' }, h('h3', {}, title), ...ALL.filter((s) => STRATEGIES[s].family === family).map((s) => {
    const { title, does } = STRATEGIES[s]
    const mine = ideas.filter((i) => i.strategy === s)
    const off = options.allowed ? !options.allowed.has(s) : !mine.length
    const name = h('strong', {}, title)
    return h('div', { className: `strategy${off ? ' off' : ''}` },
      options.toggle ? h('label', {}, h('input', { type: 'checkbox', checked: !off, onchange: () => options.toggle!(s) }), name) : name,
      h('p', {}, does),
      ...(off ? [h('p', { className: 'no' }, 'Not allowed.')] : mine.map((i) => {
        const people = i.orders.map((uid) => orders.get(uid)).filter((o) => o !== undefined)
        const content = [
          h('span', { className: 'people' }, ...people.map((o) => dot(o.color))),
          i.works
            ? h('span', {}, h('b', {}, people.map((o) => `${o.who}: ${amount(i.receives[o.uid]!, o.buyToken)}`).join(', ')), h('br'), h('em', {}, `${dollars(i.score)} beyond the minimum${i.matched >= 0.1 ? `, ${i.matched}% without a pool` : ''}`))
            : h('span', { className: 'no' }, why(i, orders)),
          i.solutionId !== null && h('span', { className: 'chosen' }, 'PROPOSED'),
        ]
        const look = `idea${i.works ? '' : ' fails'}${options.picked === i ? ' picked' : ''}`
        return options.pick && i.works ? h('button', { className: look, 'aria-pressed': String(options.picked === i), onclick: () => options.pick!(i) }, ...content) : h('div', { className: look }, ...content)
      })))
  })))
}

// ---- The picture: tokens as places, pools as roads, intents as arrows.

const SVG = 'http://www.w3.org/2000/svg'
type P = [number, number]
function s(tag: string, props: Record<string, string | number>, ...children: (Node | string)[]): SVGElement {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, String(v))
  el.append(...children)
  return el
}
const PLACE: Record<Symbol, P> = { WETH: [110, 100], USDC: [490, 100], COW: [110, 380], DAI: [490, 380] }
const PLATE: Record<Symbol, string> = { WETH: '#8fa8ff', USDC: '#6db1ee', COW: '#d9c48a', DAI: '#f0b45a' }
const placeOf = (token: string) => PLACE[symbolOf(token) as Symbol]

/** A curve from one place to another. `bend` moves its middle to the left of the direction of travel. */
function curve(a: P, b: P, bend: number, gap: number) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1])
  const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
  const c: P = [(a[0] + b[0]) / 2 + uy * bend * 2, (a[1] + b[1]) / 2 - ux * bend * 2]
  const toward = (p: P): P => { const l = Math.hypot(c[0] - p[0], c[1] - p[1]); return [p[0] + ((c[0] - p[0]) * gap) / l, p[1] + ((c[1] - p[1]) * gap) / l] }
  const [from, to] = [toward(a), toward(b)]
  const at = (t: number): P => [(1 - t) ** 2 * from[0] + 2 * t * (1 - t) * c[0] + t * t * to[0], (1 - t) ** 2 * from[1] + 2 * t * (1 - t) * c[1] + t * t * to[1]]
  return { path: `M${from} Q${c} ${to}`, at }
}
const tag = ([x, y]: P, text: string, color: string, solid: boolean) => {
  const w = text.length * 6.7 + 12
  return s('g', { class: solid ? 'tag' : 'tag faint' }, s('rect', { x: x - w / 2, y: y - 10, width: w, height: 20, rx: 5, fill: solid ? color : '#1b1a15', stroke: color }), s('text', { x, y: y + 4.5, 'text-anchor': 'middle', fill: solid ? '#1b1a15' : color }, text))
}

function picture(orders: Known[], shown: Idea[]): SVGElement {
  const colors = [...new Set(orders.map((o) => o.color))]
  const root = s('svg', { viewBox: '0 0 600 480', class: 'picture', role: 'img', 'aria-label': 'Tokens, pools and intents' },
    s('defs', {}, ...[...colors, '#fff3c4'].map((c) => s('marker', { id: `tip-${c.slice(1)}`, viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 4.2, markerHeight: 4.2, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0 L10 5 L0 10 z', fill: c })))))
  const [roads, arrows, words] = [s('g', {}), s('g', {}), s('g', {})]
  const swaps = shown.flatMap((i) => i.swaps)
  const served = new Set(shown.flatMap((i) => Object.keys(i.receives)))

  for (const pool of POOLS) {
    const [a, b] = pool.tokens.map(placeOf) as [P, P]
    // Two pools between the same tokens run side by side.
    const twins = POOLS.filter((p) => p.tokens.join() === pool.tokens.join())
    const bend = twins.length > 1 ? (twins.indexOf(pool) ? 9 : -9) : 0
    const { path, at } = curve(a, b, bend, 40)
    roads.append(s('path', { d: path, class: 'road', 'stroke-width': 2 + 1.6 * Math.log10(pool.holds[1] * (symbolOf(pool.tokens[1]) === 'WETH' ? 3010 : 1) / 10_000) }))
    const used = swaps.filter((x) => x.pool === pool.address)
    const spot = at(twins.length > 1 ? (bend < 0 ? 0.36 : 0.64) : 0.3)
    if (used.length) {
      const most = used.reduce((x, y) => (BigInt(y.amountIn) > BigInt(x.amountIn) && y.tokenIn === x.tokenIn ? y : x))
      const total = used.filter((x) => x.tokenIn === most.tokenIn).reduce((sum, x) => sum + BigInt(x.amountIn), 0n)
      const flow = curve(placeOf(most.tokenIn), placeOf(most.tokenOut), most.tokenIn === pool.tokens[0] ? bend : -bend, 40)
      roads.append(s('path', { d: flow.path, class: 'flow', 'marker-end': 'url(#tip-fff3c4)' }))
      words.append(tag(spot, `${pool.name} ${amount(total, most.tokenIn, symbolOf(most.tokenIn) === 'WETH' ? 2 : 0)}`, '#fff3c4', true))
    } else words.append(s('text', { x: spot[0], y: spot[1] + 4, class: 'road-name', 'text-anchor': 'middle' }, pool.name))
  }
  const lanes = new Map<string, number>()
  for (const o of orders) {
    const lane = `${o.sellToken}>${o.buyToken}`
    const n = lanes.get(lane) ?? 0
    lanes.set(lane, n + 1)
    const { path, at } = curve(placeOf(o.sellToken), placeOf(o.buyToken), 30 + n * 17, 38)
    const on = served.has(o.uid)
    arrows.append(s('path', { d: path, class: `wish${on ? ' on' : ''}`, stroke: o.color, 'marker-end': `url(#tip-${o.color.slice(1)})` }))
    words.append(tag(at(0.5 + (n % 2 ? 0.17 : 0)), o.who, o.color, on))
  }
  root.append(roads, arrows, words)
  for (const t of SYMBOLS) root.append(s('g', {}, s('circle', { cx: PLACE[t][0], cy: PLACE[t][1], r: 31, class: 'token', stroke: PLATE[t] }), s('text', { x: PLACE[t][0], y: PLACE[t][1] + 5, 'text-anchor': 'middle', class: 'token-name' }, t)))
  return root
}
/** What the picture shows, in a sentence. */
function inWords(shown: Idea[], everybody: number): string {
  if (!shown.length) return 'Nobody can be served at these minimums. Lower one, or allow another strategy.'
  const served = new Set(shown.flatMap((i) => Object.keys(i.receives))).size
  const matched = shown.filter((i) => i.matched >= 0.1)
  return `${shown.length > 1 ? `${shown.length} separate solutions` : STRATEGIES[shown[0]!.strategy].title}: ${served} of ${everybody} served, ${dollars(String(shown.reduce((sum, i) => sum + BigInt(i.score), 0n)))} beyond their minimums. ${matched.length ? (shown.length === 1 && matched[0]!.matched > 99.8 ? 'Nothing visits a pool.' : `Bright roads carry only what is left after matching${shown.length === 1 ? `: ${matched[0]!.matched}% never touches a pool` : ''}.`) : 'Everything goes through the bright roads.'}`
}

// ---- The board.

const FOR = [[60, '1 minute'], [120, '2 minutes'], [1800, '30 minutes']] as const
/** Decimal text to base units, without going through floating point. */
function atoms(text: string, symbol: Symbol): bigint | null {
  const { decimals } = TOKENS[addressOf[symbol]]!
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text.replaceAll(/[ ,]/g, ''))
  if (!match || (match[2] ?? '').length > decimals) return null
  return BigInt(match[1]! + (match[2] ?? '').padEnd(decimals, '0')) || null
}

export class Board {
  private drafts: Draft[] = []
  private preset: Preset | null = null
  private allowed = new Set<Strategy>(ALL)
  private good = 120
  private view!: View
  private preview: Preview | null = null
  private picked: Idea | null = null
  private asked = 0
  private timer = 0
  private problem: string | null = null
  private readonly on: { send: (intents: object[], strategies: Strategy[]) => void; close: () => void }
  constructor(on: Board['on']) { this.on = on }

  open(view: View) {
    this.view = view
    this.allowed = new Set(view.house.strategies)
    if (!this.drafts.length) this.load(PRESETS[0]!)
    else { this.draw(); this.ask(0) }
  }
  update(view: View) { this.view = view }

  private load(preset: Preset) {
    this.preset = preset
    this.drafts = structuredClone(preset.intents)
    this.draw()
    this.ask(0)
  }
  private change(work: () => void) { work(); this.preset = null; this.draw(); this.ask(0) }

  /** The least the owner accepts, worked out from the market price. */
  private minimum(d: Draft): bigint | null {
    const sells = atoms(d.amount, d.sell)
    if (!sells) return null
    const { prices } = this.view
    const fair = (sells * BigInt(prices[addressOf[d.sell]]!)) / BigInt(prices[addressOf[d.buy]]!)
    return (fair * BigInt(Math.round((100 - d.below) * 100))) / 10_000n || null
  }
  private intents() {
    return this.drafts.map((d) => ({
      trader: d.trader, sellToken: addressOf[d.sell], buyToken: addressOf[d.buy], sellAmount: String(atoms(d.amount, d.sell) ?? ''), buyAmount: String(this.minimum(d) ?? ''), validFor: this.good,
    }))
  }
  private orders(): Known[] {
    return this.intents().map((i, n) => ({ ...i, uid: String(n), who: TRADERS[i.trader], color: COLOR[i.trader] }))
  }

  private ask(wait: number) {
    clearTimeout(this.timer)
    const turn = ++this.asked
    this.timer = window.setTimeout(async () => {
      let [answer, problem]: [Preview | null, string | null] = [null, null]
      const intents = this.intents()
      if (!intents.length) problem = 'Add an intent, or take one of the examples.'
      else if (intents.some((i) => !i.sellAmount || !i.buyAmount)) problem = 'One of the amounts is not a number above zero.'
      else try { answer = await api.preview(intents, [...this.allowed]) } catch (e) { problem = (e as Error).message }
      if (turn !== this.asked) return // a newer question is on its way
      this.preview = answer
      this.problem = problem
      this.picked = null
      this.results()
    }, wait)
  }

  private draw() {
    $('board').replaceChildren(
      h('div', { className: 'bar' }, h('h2', {}, 'Intents'), h('p', {}, 'Say what everybody wants. Buttercup, the house solver, shows how it could be done.'), h('button', { onclick: this.on.close, 'aria-label': 'Close the intent board', title: 'Close (Esc)' }, '✕')),
      h('div', { className: 'left' },
        h('h3', {}, 'Examples'),
        h('div', { className: 'presets' }, ...PRESETS.map((p) => h('button', { 'aria-pressed': String(p === this.preset), onclick: () => this.load(p) }, p.title))),
        this.preset && h('p', { className: 'look' }, this.preset.look),
        h('h3', {}, 'Who wants what'),
        ...this.drafts.map((d, n) => this.card(d, n)),
        this.drafts.length < 8 && h('button', { className: 'add', onclick: () => this.change(() => this.drafts.push({ trader: (Object.keys(TRADERS) as Trader[])[this.drafts.length % 4]!, sell: 'WETH', amount: '1', buy: 'USDC', below: 0.5 })) }, '+ Add an intent'),
      ),
      h('div', { className: 'middle', id: 'board-picture' }),
      h('div', { className: 'right', id: 'board-ideas' }),
      h('div', { className: 'send' },
        h('label', {}, 'Good for ', h('select', { onchange: (e: Event) => { this.good = Number((e.target as HTMLSelectElement).value) } }, ...FOR.map(([v, text]) => h('option', { value: String(v), selected: v === this.good }, text)))),
        h('span', { id: 'board-note' }),
        h('button', { className: 'go', id: 'board-send', onclick: () => this.on.send(this.intents(), ALL.filter((x) => this.allowed.has(x))) }, '')),
    )
    this.results()
  }

  private card(d: Draft, n: number) {
    const token = (key: 'sell' | 'buy', label: string) => h('select', {
      'aria-label': label,
      onchange: (e: Event) => this.change(() => {
        const next = (e.target as HTMLSelectElement).value as Symbol
        const other = key === 'sell' ? 'buy' : 'sell'
        if (next === d[other]) d[other] = d[key] // the two tokens trade places
        d[key] = next
      }),
    }, ...SYMBOLS.map((x) => h('option', { value: x, selected: x === d[key] }, x)))
    const least = h('b', { className: 'least' })
    const how = h('span', { className: 'how' })
    const words = () => {
      const min = this.minimum(d)
      least.textContent = min ? amount(min, addressOf[d.buy]) : '…'
      how.textContent = d.below === 0 ? 'the market price' : `${Math.abs(d.below)}% ${d.below > 0 ? 'under' : 'over'} market`
    }
    words()
    const edited = () => { this.preset = null; words(); this.ask(150) }
    return h('div', { className: 'card', style: `border-left-color:${COLOR[d.trader]}` },
      h('button', { className: 'gone', 'aria-label': 'Remove this intent', title: 'Remove', onclick: () => this.change(() => this.drafts.splice(n, 1)) }, '✕'),
      h('div', { className: 'line' },
        h('select', { className: 'who', 'aria-label': 'Who', style: `color:${COLOR[d.trader]}`, onchange: (e: Event) => this.change(() => { d.trader = (e.target as HTMLSelectElement).value as Trader }) }, ...Object.entries(TRADERS).map(([id, name]) => h('option', { value: id, selected: id === d.trader }, name))),
        d.trader === 'user' ? 'give' : 'gives',
        h('input', { type: 'text', inputMode: 'decimal', value: d.amount, 'aria-label': 'Amount to sell', oninput: (e: Event) => { d.amount = (e.target as HTMLInputElement).value; edited() } }), token('sell', 'Token to sell')),
      h('div', { className: 'line' }, 'for at least', least, 'in', token('buy', 'Token to buy')),
      h('div', { className: 'line' }, h('input', { type: 'range', min: '-2', max: '10', step: '0.1', value: String(d.below), 'aria-label': 'How far under the market price', oninput: (e: Event) => { d.below = Number((e.target as HTMLInputElement).value); edited() } }), how),
      h('div', { className: 'outcome', 'data-outcome': String(n) }),
    )
  }

  /** Everything that depends on the answer. The inputs are left alone, so typing is never interrupted. */
  private results() {
    const orders = this.orders()
    const known = new Map(orders.map((o) => [o.uid, o]))
    const ideas = this.preview?.ideas ?? []
    const proposed = ideas.filter((i) => i.solutionId !== null)
    const shown = this.picked ? [this.picked] : proposed
    const drawable = orders.filter((o) => o.sellAmount && o.buyAmount)
    $('board-picture').replaceChildren(...[
      picture(drawable, shown) as unknown as Node,
      h('p', { className: 'says' }, this.problem ?? (this.preview ? inWords(shown, orders.length) : 'Thinking…')),
      this.picked && h('button', { onclick: () => { this.picked = null; this.results() } }, 'Show what it would propose'),
    ].filter((x) => x !== null))
    const scroll = $('board-ideas').scrollTop
    $('board-ideas').replaceChildren(
      h('h3', { className: 'first' }, 'What Buttercup can do'),
      h('p', { className: 'look' }, `Switch strategies off to see what they are worth. Of all ideas that work, it proposes the best set without overlap, ${MOST_SOLUTIONS} at most.`),
      ...ideaList(ideas, known, {
        picked: this.picked, allowed: this.allowed,
        pick: (i) => { this.picked = this.picked === i ? null : i; this.results() },
        toggle: (x) => { this.allowed.has(x) ? this.allowed.delete(x) : this.allowed.add(x); this.ask(0) },
      }))
    $('board-ideas').scrollTop = scroll
    const best = new Map(proposed.flatMap((i) => Object.entries(i.receives).map(([uid, x]) => [uid, { x, i }] as const)))
    document.querySelectorAll<HTMLElement>('[data-outcome]').forEach((el) => {
      const n = el.dataset.outcome!
      const got = best.get(n)
      const poor = this.preview?.short.includes(Number(n))
      el.className = `outcome ${poor || !got ? 'bad' : 'good'}`
      el.textContent = !this.preview ? '' : poor ? `Cannot pay: owns ${amount(this.view.purses[this.drafts[Number(n)]!.trader][orders[Number(n)]!.sellToken]!, orders[Number(n)]!.sellToken)}` : got ? `would get ${amount(got.x, known.get(n)!.buyToken)}, by ${STRATEGIES[got.i.strategy].title.toLowerCase()}` : 'would stay open: nobody can do this'
    })
    const button = $<HTMLButtonElement>('board-send')
    button.textContent = `Send ${this.drafts.length === 1 ? 'the intent' : `${this.drafts.length} intents`}`
    button.disabled = !!this.problem || !this.preview || this.preview.short.length > 0
    const lost = this.view.last - this.view.cursor
    $('board-note').textContent = lost > 0 ? `You are ${lost} ticks back. Sending starts a different future and discards those.` : 'Other solvers bid too. In the auction, the best offer wins, not this preview.'
  }
}

// ---- After sending: how the intents fare, and Buttercup's notes.

export function drawBasket(view: View) {
  const { rows, verdicts } = view.basket!
  const stamp = (good: boolean, word: string) => h('span', { className: `stamp ${good ? 'good' : 'bad'}` }, word)
  $('score').replaceChildren(
    h('h2', {}, 'Your intents'),
    ...rows.map((r) => h('div', { className: 'fare' }, dot(COLOR[r.trader]),
      h('div', {}, h('b', {}, r.owner), ` ${r.sells} for ${r.buys}`, h('br'),
        r.got ? h('span', { className: 'good' }, `got ${r.got}`) : h('span', { className: 'dim' }, `at least ${r.minimum}, ${r.status || 'being signed'}`),
        r.got && h('span', { className: 'dim' }, `, ${r.better} above the minimum`)))),
    ...verdicts.map((v) => h('div', { className: 'verdict' },
      h('b', {}, v.how ? STRATEGIES[v.how].title : 'One pool'), ` by ${v.solver}, ${v.orders} order${v.orders > 1 ? 's' : ''}`,
      v.matched !== null && v.matched >= 0.1 ? `, ${v.matched}% without a pool` : '', h('br'),
      'Contract ', stamp(true, 'ACCEPTS'), v.breaker && v.breaker !== 'checking' ? ' · Circuit breaker ' : v.breaker ? ' · circuit breaker is checking' : '', v.breaker && v.breaker !== 'checking' ? stamp(v.breaker === 'valid', v.breaker === 'valid' ? 'AGREES' : 'OBJECTS') : '')),
  )
}

/** For the inside of Buttercup's engine: every idea about the last auction, good or bad. */
export function notebook(state: any, labels: Record<string, string>): HTMLElement[] {
  const note = state?.notes.at(-1) as { auction: string; orders: (Wish & { owner: string })[]; ideas: Idea[] } | undefined
  if (!note) return []
  const colorOf = (owner: string) => COLOR[(Object.keys(TRADERS) as Trader[]).find((t) => TRADERS[t] === owner) ?? 'user']
  const orders = note.orders.map((o) => ({ ...o, who: labels[o.owner] ?? 'Somebody', color: colorOf(labels[o.owner] ?? '') }))
  const shown = note.ideas.filter((i) => i.solutionId !== null)
  return [h('section', { className: 'notebook' }, h('h3', {}, `Its notes on auction ${note.auction}`), picture(orders, shown) as unknown as Node, h('p', { className: 'says' }, inWords(shown, orders.length)), ...ideaList(note.ideas, new Map(orders.map((o) => [o.uid, o])), {}))]
}
