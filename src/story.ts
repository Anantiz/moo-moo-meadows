// Reads the world for the viewer: its major steps, and the scoreboard of a trade.
// Nothing in the world depends on this file.
import { ROAD } from './atlas.ts'
import type { Kernel } from './kernel/kernel.ts'
import type { Frame } from './kernel/timeline.ts'
import type { World } from './kernel/types.ts'
import type { ChainState } from './services/chain.ts'
import type { Check } from './services/oversight.ts'
import { LABELS, SETTLEMENT, TOKENS, TRADERS, type Trader } from './chain/addresses.ts'
import { amount } from './services/common.ts'
import type { HouseState } from './services/solvers.ts'
import type { Strategy } from './solver/strategies.ts'

/** The major steps so far, and how many messages each one took. */
export function steps(frames: Frame[]): { n: number; title: string; messages: number }[] {
  let from = 0
  return frames.flatMap(({ tick }, n) => {
    if (!tick?.milestone) return []
    const step = { n, title: tick.milestone, messages: n - from }
    from = n
    return [step]
  })
}

/** How far to rehearse. A trade is over in about eighty messages; a big market day takes a few hundred. */
const REHEARSAL = 300
export interface Plan { steps: { n: number; title: string }[]; /** The last message. */ end: number; /** False while an order nobody can fill keeps the auctions going. */ ends: boolean }

/** What happens from here on if nobody touches a lever. The same world always does the same thing, so
 *  a rehearsal on the side tells how many steps there will be. Its frames are thrown away. */
export async function rehearse(known: Frame[], kernel: Pick<Kernel, 'step'>): Promise<Plan> {
  const frames = [...known]
  const limit = frames.length + REHEARSAL
  const over = () => idle(frames, frames.at(-1)!.world, frames.length - 1)
  while (!over() && frames.length < limit) frames.push(await kernel.step(frames.at(-1)!.world))
  return { steps: steps(frames).map(({ n, title }) => ({ n, title })), end: frames.length - 1, ends: over() }
}

/** True at the end of the known future, when only the clocks still tick: no message on its way, no open order, everybody paid. */
export function idle(frames: Frame[], { queue, services }: World, cursor: number): boolean {
  if (cursor < frames.length - 1) return false
  const chain = services.chain as ChainState
  if (services.autopilot.auction || services.autopilot.openOrders.length || chain.mempool.length || chain.building) return false
  if (!queue.every((m) => m.kind === 'timer' && m.from === m.to)) return false
  const titles = steps(frames.slice(0, cursor + 1)).map((s) => s.title)
  return titles.lastIndexOf(ROAD.at(-1)!) >= titles.lastIndexOf(ROAD[0]!)
}

/** All amounts are written out for people. The raw numbers are in the state of the services. */
export interface Scoreboard {
  auctionId: number | null
  minimum: string
  bids: { solver: string; promised: string; winner: boolean }[]
  delivered: string | null
  /** How much less than promised the user got. Null when nothing is missing. */
  missing: string | null
  contract: { accepted: boolean; reason: string | null } | null
  breaker: 'checking' | 'valid' | 'invalid' | null
  /** What CoW's validator said, word for word. */
  verdict: { error: string | null; checks: Record<string, boolean>; log: { level: string; message: string }[] } | null
  summary: string | null
}

/** Promise and delivery of the latest order, as far as the world has got. */
export function scoreboard(world: World): Scoreboard | null {
  const mine = world.services.cowswap.orders.at(-1)
  if (!mine) return null
  const show = (atoms: string | bigint) => amount(atoms, mine.order.buyToken)
  const board: Scoreboard = { auctionId: null, minimum: show(mine.order.buyAmount), bids: [], delivered: null, missing: null, contract: null, breaker: null, verdict: null, summary: null }
  if (!mine.uid) return board
  // The autopilot forgets the bids as soon as it has written them down, so what is on its way to the database counts too.
  const writing = world.queue.filter((m) => m.to === 'postgres' && m.kind === 'sql').flatMap((m) => m.body.statements).filter((s) => s.op === 'insert')
  const rows = (table: string): any[] => [...world.services.postgres.tables[table], ...writing.filter((s) => s.table === table).flatMap((s) => s.rows)]
  const name = (address: string) => LABELS[address] ?? address
  const running = world.services.autopilot.auction
  if (running?.orders.some((o: any) => o.uid === mine.uid)) {
    board.auctionId = running.id
    board.bids = running.bids.filter((b: any) => b.orders[mine.uid]).map((b: any) => ({ solver: name(b.solver), promised: show(b.orders[mine.uid].executedBuy), winner: false }))
    return board
  }
  const auction = rows('competition_auctions').findLast((a: any) => a.order_uids.includes(mine.uid))
  if (!auction) return board
  board.auctionId = auction.id
  let promised: string | null = null
  let winner = ''
  for (const s of rows('proposed_solutions').filter((x: any) => x.auction_id === auction.id)) {
    const e = rows('proposed_trade_executions').find((x: any) => x.auction_id === auction.id && x.solution_uid === s.uid && x.order_uid === mine.uid)
    if (!e) continue
    board.bids.push({ solver: name(s.solver), promised: show(e.executed_buy), winner: s.is_winner })
    if (s.is_winner) { promised = e.executed_buy; winner = name(s.solver) }
  }
  const chain = world.services.chain as ChainState
  const tx = [...chain.blocks.flatMap((b) => b.transactions), ...(chain.building?.transactions ?? [])].find((t) => t.to === SETTLEMENT && t.settle?.auctionId === auction.id && LABELS[t.from] === winner && (t.status !== 'success' || t.logs.some((l) => l.args.orderUid === mine.uid)))
  if (!tx || promised === null) return board
  board.contract = { accepted: tx.status === 'success', reason: tx.revertReason }
  const delivered: string | undefined = tx.logs.find((l) => l.event === 'Trade' && l.args.orderUid === mine.uid)?.args.buyAmount
  if (delivered !== undefined) {
    board.delivered = show(delivered)
    const missing = BigInt(promised) - BigInt(delivered)
    if (missing > 0n) board.missing = show(missing)
  }
  const check = (world.services.breaker.checks as Check[]).find((c) => c.txHash === tx.txHash)
  if (check) {
    board.breaker = !check.verdict ? 'checking' : check.verdict.valid ? 'valid' : 'invalid'
    board.verdict = check.verdict
  }
  if (!board.contract.accepted) board.summary = `The contract refused the transaction ("${tx.revertReason}") and undid all of it. Your tokens never moved.`
  else if (board.missing) {
    const won = `${winner} won by promising ${show(promised)}, then delivered ${board.missing} less. The contract accepted it: it only knows your minimum, not the promise.`
    board.summary = board.breaker === 'invalid' ? `${won} The circuit breaker compared the two and objected.` : `${won} So far nobody has noticed.`
  } else if (board.breaker === 'valid') board.summary = `${winner} delivered what it promised. The contract and the circuit breaker both agree.`
  return board
}

/** The orders of the latest visit to the app, side by side. For sets of intents, where one line per order says more than one trade in detail. */
export interface Basket {
  /** Sent from the intent board, with a minimum named by the owner instead of a quote. */
  named: boolean
  rows: {
    trader: Trader; owner: string; sells: string; buys: string; minimum: string; status: string
    /** What it got on-chain, and how far that is above the minimum, in percent. */
    got: string | null; better: string | null
    solver: string | null; how: Strategy | null
  }[]
  /** One entry per settlement that served any of them. */
  verdicts: { solver: string; orders: number; matched: number | null; how: Strategy | null; breaker: 'checking' | 'valid' | 'invalid' | null }[]
}
export function basket(world: World): Basket | null {
  const orders = world.services.cowswap.orders as any[]
  const group = orders.at(-1)?.group
  if (group === undefined) return null
  const mine = orders.filter((o) => o.group === group)
  const chain = world.services.chain as ChainState
  const settlements = [...chain.blocks.flatMap((b) => b.transactions), ...(chain.building?.transactions ?? [])].filter((t) => t.to === SETTLEMENT)
  const notes = (world.services['engine-buttercup'] as HouseState).notes
  const verdicts = new Map<string, Basket['verdicts'][number]>()
  const rows = mine.map((o) => {
    const { sellToken, buyToken, sellAmount, buyAmount } = o.order
    const row: Basket['rows'][number] = { trader: o.owner, owner: TRADERS[o.owner as Trader], sells: amount(sellAmount, sellToken), buys: TOKENS[buyToken]!.symbol, minimum: amount(buyAmount, buyToken), status: o.status, got: null, better: null, solver: null, how: null }
    const tx = settlements.find((t) => t.logs.some((l) => l.event === 'Trade' && l.args.orderUid === o.uid))
    if (!o.uid || !tx) return row
    const solver = LABELS[tx.from] ?? tx.from
    const idea = solver !== 'Buttercup' ? undefined : notes.find((n) => n.auction === String(tx.settle!.auctionId))?.ideas.find((i) => i.solutionId !== null && o.uid in i.receives)
    const got = BigInt(tx.logs.find((l) => l.event === 'Trade' && l.args.orderUid === o.uid)!.args.buyAmount)
    const check = (world.services.breaker.checks as Check[]).find((c) => c.txHash === tx.txHash)
    verdicts.set(tx.txHash, {
      solver, orders: tx.settle!.trades.length, how: idea?.strategy ?? null, matched: idea?.matched ?? null,
      breaker: !check ? null : !check.verdict ? 'checking' : check.verdict.valid ? 'valid' : 'invalid',
    })
    return { ...row, status: 'filled', got: amount(got, buyToken), better: `${(Number(((got - BigInt(buyAmount)) * 10_000n) / BigInt(buyAmount)) / 100).toFixed(2)}%`, solver, how: idea?.strategy ?? null }
  })
  return { named: mine.every((o) => o.quotedBuy === null), rows, verdicts: [...verdicts.values()] }
}
