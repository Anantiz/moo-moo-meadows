// Serves the world to the browser on this machine only. The browser draws; the world lives here.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { decodeFunctionResult, encodeFunctionData, type Hex } from 'viem'
import { BUILDINGS, CHAIN } from './atlas.ts'
import { card, detail, line, readable, sentLine } from './console.ts'
import { ACCOUNTS, ALLOWLIST, LABELS, POOLS, SETTLEMENT, TOKENS, TRADERS, USDC, WETH, type Trader } from './chain/addresses.ts'
import { allowlistAbi } from './chain/evm.ts'
import { diff, fingerprint } from './kernel/kernel.ts'
import { Timeline, type Frame } from './kernel/timeline.ts'
import { ledger } from './ledger.ts'
import type { Message } from './kernel/types.ts'
import type { ChainState } from './services/chain.ts'
import { NATIVE_PRICES } from './services/autopilot.ts'
import { PROTOCOL_FEE_BPS, SOLVER_NAMES, SOLVERS, TWO_SOLVERS, type Solver } from './services/common.ts'
import { BEHAVIOURS, type HouseState } from './services/solvers.ts'
import type { Intent } from './services/users.ts'
import { ALL, think, type Strategy } from './solver/strategies.ts'
import { basket, idle, rehearse, scoreboard, steps, type Plan } from './story.ts'
import { createSetup, type Setup } from './world.ts'

const ONE_WETH = (10n ** 18n).toString()
type Act = [to: string, name: string, body: any]
const buy: Act = ['cowswap', 'click Swap', { sellToken: WETH, buyToken: USDC, sellAmount: ONE_WETH, slippageBps: 50 }]
const STORIES: Record<string, Act[]> = {
  normal: [buy],
  broken: [['driver-bramble', 'set behaviour', { behaviour: 'overpromise' }], buy],
  free: [],
}

/** The scripted trades are a duel. In the open meadow the house solver takes part as well. */
const SOLVERS_IN: Record<string, Solver[]> = { free: [...SOLVERS] }
const MOST_INTENTS = 8

/** Reads what the intent board sends. It comes from a browser, so nothing in it is taken for granted. */
function readIntents(body: any): Intent[] {
  const list = body.intents
  if (!Array.isArray(list) || !list.length) throw new Error('there is no intent yet')
  if (list.length > MOST_INTENTS) throw new Error(`at most ${MOST_INTENTS} intents at once`)
  return list.map(({ trader, sellToken, buyToken, sellAmount, buyAmount, validFor }) => {
    if (!Object.hasOwn(TRADERS, trader)) throw new Error('nobody by that name lives here')
    if (!Object.hasOwn(TOKENS, sellToken) || !Object.hasOwn(TOKENS, buyToken) || sellToken === buyToken) throw new Error('an intent needs two different tokens')
    if (![sellAmount, buyAmount].every((x) => typeof x === 'string' && /^[1-9]\d{0,30}$/.test(x))) throw new Error('the amounts must be more than zero')
    if (!Number.isInteger(validFor) || validFor < 30 || validFor > 86_400) throw new Error('an intent is good for 30 seconds to one day')
    return { trader, sellToken, buyToken, sellAmount, buyAmount, validFor }
  })
}
function readStrategies(body: any): Strategy[] {
  if (!Array.isArray(body.strategies) || !body.strategies.every((s: any) => ALL.includes(s))) throw new Error('unknown strategy')
  return ALL.filter((s) => body.strategies.includes(s))
}

/** How many ticks to look ahead for the next major step. An empty accounting week takes about ten. */
const AHEAD = 120
/** The most lines the log window gets at once. */
const LINES = 400

export class Game {
  timeline!: Timeline
  story = 'normal'
  private plan: Plan = { steps: [], end: 0, ends: true }
  private readonly setup: Setup
  constructor(setup: Setup) { this.setup = setup }

  async start(story: string) {
    if (!(story in STORIES)) throw new Error('no such story')
    this.story = story
    this.timeline = new Timeline(this.setup.kernel, this.setup.startWith(SOLVERS_IN[story] ?? TWO_SOLVERS))
    for (const act of STORIES[story]!) await this.timeline.act(...act)
    this.timeline.cursor = 0
    this.plan = await rehearse(this.timeline.frames, this.setup.kernel)
    return this.view()
  }

  async act(kind: string, body: any) {
    if (kind === 'order') {
      const { sellToken, buyToken, sellAmount } = body
      if (!(sellToken in TOKENS) || !(buyToken in TOKENS) || sellToken === buyToken) throw new Error('unknown token')
      if (!/^[1-9]\d{0,30}$/.test(sellAmount)) throw new Error('the amount must be more than zero')
      await this.timeline.act('cowswap', 'click Swap', { sellToken, buyToken, sellAmount, slippageBps: 50 })
    } else if (kind === 'behaviour') {
      if (!(body.behaviour in BEHAVIOURS)) throw new Error('unknown behaviour')
      await this.timeline.act('driver-bramble', 'set behaviour', { behaviour: body.behaviour })
    } else if (kind === 'intents') {
      const [intents, strategies] = [readIntents(body), readStrategies(body)]
      const { world } = this.timeline.current
      const now = (world.services['engine-buttercup'] as HouseState).strategies
      if (now.join() !== strategies.join()) await this.timeline.act('engine-buttercup', 'set strategies', { strategies })
      await this.timeline.act('cowswap', 'place intents', { intents })
    } else throw new Error('unknown lever')
    this.plan = await rehearse(this.timeline.frames, this.setup.kernel)
    return this.view()
  }

  /** What Buttercup would make of these intents if they were the next auction. Changes nothing. */
  async preview(body: any) {
    const intents = readIntents(body)
    const { world } = this.timeline.current
    const pools = (await this.setup.readPools(world)).map((p) => ({ ...p, id: p.address }))
    const orders = intents.map((i, n) => ({ ...i, uid: String(n) }))
    const short = intents.flatMap((i, n) => {
      const spent = intents.slice(0, n + 1).filter((x) => x.trader === i.trader && x.sellToken === i.sellToken).reduce((s, x) => s + BigInt(x.sellAmount), 0n)
      return spent > BigInt(world.services.wallet.accounts[i.trader].balances[i.sellToken]) ? [n] : []
    })
    return { ideas: think({ orders, pools, reference: NATIVE_PRICES, feeBps: PROTOCOL_FEE_BPS }, readStrategies(body)), /** Intents their owner cannot pay for. */ short }
  }

  async move(to: string) {
    const t = this.timeline
    let notice: string | null = null
    const block = () => (t.current.world.services.chain as ChainState).height
    if (to === 'forward') await t.forward()
    else if (to === 'back') t.back()
    else if (to === 'start') t.cursor = 0
    else if (to === 'next-block') { const from = block(); do await t.forward(); while (block() === from) }
    else if (to === 'previous-block') { const from = block(); while (t.back() && block() === from); }
    else if (to === 'next-auction') {
      const from = t.cursor
      const id = () => t.current.world.services.autopilot.nextAuctionId
      const now = id()
      for (let i = 0; i < 60 && id() === now; i++) await t.forward()
      if (id() === now) {
        t.cursor = from
        notice = 'No auction is coming: there is no open order. Place one with the levers.'
      }
    } else if (to === 'next-step') {
      // Runs ahead to a major step. If there is none, the world is left as it was.
      const [from, known] = [t.cursor, t.frames.length]
      const there = () => t.current.tick?.milestone != null
      do await t.forward(); while (!there() && t.cursor < from + AHEAD)
      if (!there()) {
        t.cursor = from
        t.frames.length = known
        notice = 'Nothing more is going to happen: there is no open order. Place one with the levers, or go back.'
      }
    } else if (to === 'previous-step') {
      while (t.back() && t.current.tick && !t.current.tick.milestone);
    } else if (/^\d+$/.test(to)) {
      // A message nobody has seen yet can be reached too, as long as it is in the plan.
      const n = Math.min(Number(to), Math.max(this.plan.end, t.frames.length - 1))
      t.cursor = Math.min(n, t.frames.length - 1)
      while (t.cursor < n) await t.forward()
    }
    else throw new Error('unknown move')
    return { ...this.view(), notice }
  }

  view() {
    const { frames, cursor } = this.timeline
    const { world, tick } = frames[cursor]!
    const before = cursor > 0 ? frames[cursor - 1]!.world : null
    const chain = world.services.chain as ChainState
    const faces = Object.fromEntries([...this.setup.services].map(([id, s]) => [id, s.face(world.services[id], world.now)]))
    const sent = basket(world)
    return {
      story: this.story, cursor, last: frames.length - 1, now: world.now, block: chain.height, fingerprint: fingerprint(world),
      steps: steps(frames),
      plan: this.plan,
      tick: tick && {
        ...tick, message: light(tick.message), sent: tick.sent.map(light),
        changes: diff(before!.services[tick.service], world.services[tick.service]),
        because: tick.message.kind === 'player' ? null : tick.message.cause,
        // The calls made while a settlement ran, for the light show between the contracts.
        trace: tick.message.name === 'execute' ? contractTour(chain) : [],
        card: card(tick.message),
      },
      /** Who wrote to whom since the last major step, for the roads on the map. */
      trail: this.trail(cursor),
      queue: world.queue.map(light),
      faces: { ...faces, ...this.contractFaces(world.services), ...sleeping(world.services.autopilot.drivers) },
      blocks: chain.blocks.slice(-8).map((b) => ({ number: b.number, transactions: b.transactions.map((t) => ({ method: t.method, ok: t.status === 'success' })) })),
      building: chain.building !== null,
      ledger: ledger(world),
      waiting: [...(chain.building?.transactions ?? []), ...chain.mempool].map((t) => t.method),
      scoreboard: scoreboard(world), basket: sent,
      house: { awake: world.services.autopilot.drivers.includes('buttercup') as boolean, strategies: world.services['engine-buttercup'].strategies as Strategy[] },
      purses: Object.fromEntries((Object.keys(TRADERS) as Trader[]).map((t) => [t, world.services.wallet.accounts[t].balances])) as Record<Trader, Record<string, string>>,
      prices: NATIVE_PRICES,
      behaviour: world.services['driver-bramble'].behaviour as string,
      behaviours: BEHAVIOURS as Record<string, string>,
      tokens: Object.fromEntries(Object.entries(TOKENS).map(([address, t]) => [t.symbol, { address, decimals: t.decimals }])),
      labels: LABELS,
      idle: idle(frames, world, cursor),
      notice: null as string | null,
    }
  }

  private trail(to: number) {
    const { frames } = this.timeline
    let first = to
    while (first > 1 && !frames[first - 1]!.tick!.milestone && to - first < 60) first--
    return frames.slice(Math.max(1, first), to + 1).map(({ tick }) => { const { from, to: at, site, kind } = tick!.message; return { from, to: at, site, kind } })
  }

  /** What a building did and heard, as its own log. `all` is every message once, at the service that got it. */
  logs(id: string) {
    const { frames, cursor } = this.timeline
    const building = [...BUILDINGS, CHAIN].find((b) => b.id === id)
    if (id !== 'all' && !building) throw new Error('no such building')
    const service = building?.service
    const known = frames.slice(1, cursor + 1)
    // A contract is not a service. Its log is what was sent to it, and every call that reached it.
    const calls = (f: Frame) => (service === 'chain' && id !== 'chain' && f.tick!.message.name === 'execute' ? contractCalls(f.world.services.chain, id) : [])
    const list: { way: 'in' | 'out'; n: number; of: Frame | null; line: ReturnType<typeof line | typeof sentLine>; did: string | null; calls: string[] }[] = []
    const arrived = new Map(known.map((f) => [f.tick!.message.id, f]))
    for (const f of known) {
      const { n, message: m, sent, headline } = f.tick!
      const called = calls(f)
      const here = !service || (f.tick!.service === service && (service !== 'chain' || id === 'chain' || m.site === id))
      if (id === 'all' || (service && here) || called.length) list.push({ way: 'in', n, of: f, line: line(f), did: headline, calls: called })
      if (service && (service !== 'chain' || id === 'chain')) for (const s of sent) if (s.from === service && s.to !== service) {
        const of = arrived.get(s.id) ?? null
        list.push({ way: 'out', n: of?.tick!.n ?? n, of, line: sentLine(s), did: null, calls: [] })
      }
    }
    return {
      earlier: Math.max(0, list.length - LINES),
      entries: list.slice(-LINES).map(({ of, line: l, ...rest }) => ({ ...rest, ...l, /** The message it is about, once it has arrived: it can then be opened. */ tick: of?.tick!.n ?? null })),
    }
  }
  detail(n: number) {
    const { frames, cursor } = this.timeline
    if (!Number.isInteger(n) || n < 1 || n > cursor) throw new Error('no such tick')
    return detail(frames, n)
  }

  private contractFaces(services: any) {
    const chain = services.chain as ChainState
    const txs = chain.blocks.flatMap((b) => b.transactions).concat(chain.building?.transactions ?? [])
    const settles = txs.filter((t) => t.to === SETTLEMENT)
    const last = settles.at(-1)
    const removed = new Set(txs.filter((t) => t.to === ALLOWLIST).flatMap((t) => t.logs).filter((l) => l.event === 'SolverRemoved').map((l) => LABELS[l.args.solver]!))
    const swaps = txs.flatMap((t) => t.logs).filter((l) => l.event === 'Swap').length
    return {
      settlement: { doing: !last ? 'no settlement yet' : last.status === 'success' ? 'accepted the last one' : 'refused the last one', facts: [['accepted', String(settles.filter((t) => t.status === 'success').length)], ['refused', String(settles.filter((t) => t.status !== 'success').length)], ...(last?.revertReason ? [['because', last.revertReason]] : [])] },
      relayer: { doing: settles.some((t) => t.status === 'success') ? 'moved your tokens' : 'waiting', facts: [] },
      allowlist: { doing: removed.size ? `${[...removed].join(', ')} was removed` : `${SOLVERS.length} approved solvers`, facts: SOLVERS.map((x) => [SOLVER_NAMES[x], removed.has(SOLVER_NAMES[x]) ? 'removed' : 'approved']) },
      pools: { doing: swaps ? `${POOLS.length} pools, ${swaps} swap${swaps > 1 ? 's' : ''} so far` : `${POOLS.length} pools`, facts: POOLS.slice(0, 5).map((p) => [p.name, p.tokens.map((t) => TOKENS[t]!.symbol).join(' / ')]) },
    }
  }

  /** Everything there is to see inside one building at the current tick. */
  async inspect(id: string) {
    const building = [...BUILDINGS, CHAIN].find((b) => b.id === id)
    if (!building) throw new Error('no such building')
    const { frames, cursor } = this.timeline
    const { world, tick } = frames[cursor]!
    if (!building.service) return { id, state: null, changes: [], waiting: [] }
    const service = building.service
    const onSite = (m: Message) => service !== 'chain' || id === 'chain' || m.site === id
    const touched = tick?.service === service
    return {
      id,
      state: service === 'chain' ? await this.contractState(id) : world.services[service],
      changes: touched && service !== 'chain' ? diff(frames[cursor - 1]!.world.services[service], world.services[service]) : [],
      reads: touched ? tick!.reads : [],
      waiting: world.queue.filter((m) => m.to === service && onSite(m)),
    }
  }

  private async contractState(id: string) {
    const { world } = this.timeline.current
    const chain = world.services.chain as ChainState
    const transactions = chain.blocks.flatMap((b) => b.transactions.map((t) => ({ block: b.number, ...t }))).concat((chain.building?.transactions ?? []).map((t) => ({ block: chain.building!.number, ...t })))
    if (id === 'settlement') return { address: SETTLEMENT, transactions: transactions.filter((t) => t.to === SETTLEMENT), waiting: chain.mempool.filter((t) => t.to === SETTLEMENT) }
    if (id === 'allowlist') {
      const solvers: Record<string, any> = {}
      for (const s of SOLVERS) {
        const { data } = await this.setup.read(world, { to: ALLOWLIST, data: encodeFunctionData({ abi: allowlistAbi, functionName: 'isSolver', args: [ACCOUNTS[s].address] }) })
        solvers[ACCOUNTS[s].address.toLowerCase()] = { isSolver: decodeFunctionResult({ abi: allowlistAbi, functionName: 'isSolver', data: data as Hex }) }
      }
      return { address: ALLOWLIST, solvers, transactions: transactions.filter((t) => t.to === ALLOWLIST), waiting: chain.mempool.filter((t) => t.to === ALLOWLIST) }
    }
    if (id === 'pools') {
      const swaps = transactions.flatMap((t) => t.logs.filter((l) => l.event === 'Swap').map((l) => ({ block: t.block, pool: l.address, ...l.args })))
      return { pools: (await this.setup.readPools(world)).map((p) => ({ ...p, swaps: swaps.filter((s) => s.pool === p.address).map(({ pool, ...rest }) => rest) })) }
    }
    if (id === 'relayer') {
      const address = Object.keys(LABELS).find((a) => LABELS[a] === 'Vault relayer')!
      return { address, transfers: transactions.flatMap((t) => t.trace.filter((c) => c.from === address).map((c) => ({ block: t.block, to: c.to, input: c.input, ok: c.ok }))) }
    }
    return chain
  }
}

/** Buttercup stands on the map in every story, but only some ask it for bids. */
const sleeping = (drivers: Solver[]) => (drivers.includes('buttercup') ? {} : Object.fromEntries(['driver-buttercup', 'engine-buttercup'].map((id) => [id, { doing: 'asleep in this story', facts: [] as [string, string][] }])))

/** Bodies are fetched when a building is opened. The map only needs the envelope. */
const light = ({ body, ...rest }: Message) => rest

/** Which building a contract stands in. */
const CONTRACT_AT: Record<string, string> = Object.fromEntries([[SETTLEMENT, 'settlement'], [ALLOWLIST, 'allowlist'], ...Object.entries(LABELS).flatMap(([address, label]) =>
  label === 'Vault relayer' ? [[address, 'relayer']] : label.endsWith(' pool') ? [[address, 'pools']] : [])])
/** The calls into one building during the transaction that just ran, written out. */
function contractCalls(chain: ChainState, id: string): string[] {
  const calls = chain.building?.transactions.at(-1)?.trace ?? []
  return calls.filter((c) => c.to && CONTRACT_AT[c.to] === id && !c.delegate).map(readable).map((c) => `${c.from} calls ${id === 'pools' ? `${c.to}: ` : ''}${c.call}(${c.args})${c.ok ? '' : ' and it fails'}`)
}

function contractTour(chain: ChainState): { to: string; name: string }[] {
  const tx = chain.building?.transactions.at(-1)
  if (!tx || tx.to !== SETTLEMENT) return []
  const at = CONTRACT_AT
  return tx.trace.filter((c) => c.from === SETTLEMENT && c.to && at[c.to] && !c.delegate).map((c) => ({ to: at[c.to!]!, name: `${readable(c).call}()` }))
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }

export async function serve(port: number) {
  const setup = await createSetup()
  const game = new Game(setup)
  await game.start('normal')
  const dist = new URL('../build/ui/', import.meta.url)

  // One request at a time: the world has a single present.
  let turn: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const result = turn.then(job)
    turn = result.catch(() => {})
    return result
  }
  const api = async (path: string, body: any) => {
    if (path === '/api/view') return game.view()
    if (path === '/api/move') return game.move(String(body.to))
    if (path === '/api/story') return game.start(String(body.story))
    if (path === '/api/act') return game.act(String(body.kind), body)
    if (path === '/api/preview') return game.preview(body)
    if (path.startsWith('/api/logs/')) return game.logs(path.slice('/api/logs/'.length))
    if (path.startsWith('/api/tick/')) return game.detail(Number(path.slice('/api/tick/'.length)))
    if (path.startsWith('/api/inspect/')) return game.inspect(path.slice('/api/inspect/'.length))
    throw new Error('not found')
  }
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    // A web page from elsewhere must not be able to talk to this server.
    const host = req.headers.host ?? ''
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return void res.writeHead(403).end()
    const { pathname } = new URL(req.url!, 'http://localhost')
    if (pathname.startsWith('/api/')) {
      if (req.method === 'POST' && req.headers['content-type'] !== 'application/json') return void res.writeHead(415).end()
      try {
        let text = ''
        for await (const chunk of req) if ((text += chunk).length > 10_000) throw new Error('too much data')
        const answer = await inTurn(() => api(pathname, text ? JSON.parse(text) : {}))
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
      } catch (e) {
        res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: (e as Error).message }))
      }
      return
    }
    const file = pathname === '/' ? 'index.html' : pathname.slice(1)
    if (!/^[\w.-]+$/.test(file)) return void res.writeHead(404).end()
    try {
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(new URL(file, dist)))
    } catch {
      res.writeHead(404).end()
    }
  }
  const server = createServer((req, res) => void handle(req, res))
  await new Promise<void>((ok, bad) => server.once('error', bad).listen(port, '127.0.0.1', ok))
  return { server, setup, game }
}
