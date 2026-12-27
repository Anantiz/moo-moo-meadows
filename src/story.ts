// Reads the world for the viewer: which chapter a tick belongs to, and the scoreboard of a trade.
// Nothing in the world depends on this file.
import type { Frame } from './kernel/timeline.ts'
import type { Message, World } from './kernel/types.ts'
import type { ChainState } from './services/chain.ts'
import type { Check } from './services/oversight.ts'
import { LABELS, SETTLEMENT } from './chain/addresses.ts'
import { amount } from './services/common.ts'

/** Chapter 1 to 12, or null. A tick without a chapter of its own inherits the one that caused it. */
export function chapters(frames: Frame[], known: (number | null)[]): (number | null)[] {
  for (let i = known.length; i < frames.length; i++) {
    const { tick, world } = frames[i]!
    known.push(tick ? ownChapter(tick.message, world, tick.service) ?? (tick.message.from === 'chain' && tick.service === 'chain' ? null : known[tick.message.cause] ?? null) : null)
  }
  return known
}
function ownChapter(m: Message, world: World, service: string): number | null {
  const request = m.kind === 'http'
  if (m.name === 'click Swap') return 1
  if (m.name === 'eth_signTypedData_v4') return 2
  if (m.name === 'POST /api/v1/orders' && request) return 3
  if (m.kind === 'sql' && m.body.statements?.some((s: any) => s.op === 'insert' && s.table === 'orders')) return 4
  if (m.kind === 'notify') return 5
  if (m.name === 'POST /solve' && request && service.startsWith('driver')) return 6
  if (service === 'autopilot' && (m.name === 'POST /solve' || m.name === 'all bids are in')) return 7
  if (m.name === 'POST /settle' && request) return 8
  if (m.name === 'the week is over') return 12
  if (m.name === 'check the order') return 10
  if (service === 'chain') {
    const chain = world.services.chain as ChainState
    const txs = m.name === 'eth_sendRawTransaction' ? chain.mempool.slice(-1) : [...chain.mempool, ...(chain.building?.transactions ?? (m.name === 'seal' ? chain.blocks.at(-1)!.transactions : []))]
    const [tx] = txs
    return tx ? { settle: 9, removeSolver: 11, transfer: 12 }[tx.method] ?? null : null
  }
  if (m.kind === 'block') {
    if (service === 'breaker') return 11
    if (m.body.cowReceived) return 12
    const block = (world.services.chain as ChainState).blocks.find((b) => b.number === m.body.number)
    return block?.transactions.some((t) => t.settle) ? 10 : null
  }
  return null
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
  const { tables } = world.services.postgres
  const name = (address: string) => LABELS[address] ?? address
  const running = world.services.autopilot.auction
  if (running?.orders.some((o: any) => o.uid === mine.uid)) {
    board.auctionId = running.id
    board.bids = running.bids.filter((b: any) => b.orders[mine.uid]).map((b: any) => ({ solver: name(b.solver), promised: show(b.orders[mine.uid].executedBuy), winner: false }))
    return board
  }
  const auction = tables.competition_auctions.findLast((a: any) => a.order_uids.includes(mine.uid))
  if (!auction) return board
  board.auctionId = auction.id
  let promised: string | null = null
  let winner = ''
  for (const s of tables.proposed_solutions.filter((x: any) => x.auction_id === auction.id)) {
    const e = tables.proposed_trade_executions.find((x: any) => x.auction_id === auction.id && x.solution_uid === s.uid && x.order_uid === mine.uid)
    if (!e) continue
    board.bids.push({ solver: name(s.solver), promised: show(e.executed_buy), winner: s.is_winner })
    if (s.is_winner) { promised = e.executed_buy; winner = name(s.solver) }
  }
  const chain = world.services.chain as ChainState
  const tx = [...chain.blocks.flatMap((b) => b.transactions), ...(chain.building?.transactions ?? [])].find((t) => t.to === SETTLEMENT && t.settle?.auctionId === auction.id)
  if (!tx || promised === null) return board
  board.contract = { accepted: tx.status === 'success', reason: tx.revertReason }
  const delivered: string | undefined = tx.logs.find((l) => l.event === 'Trade' && l.args.orderUid === mine.uid)?.args.buyAmount
  if (delivered !== undefined) {
    board.delivered = show(delivered)
    const missing = BigInt(promised) - BigInt(delivered)
    if (missing > 0n) board.missing = show(missing)
  }
  const check = (world.services.breaker.checks as Check[]).find((c) => c.auctionId === auction.id)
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
