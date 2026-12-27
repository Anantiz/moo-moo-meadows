// The micro-solver: what a solver can do with a set of orders and a set of pools.
//
// Two families of ideas. A better road: one pool, several pools, or a detour through another token.
// Or a better match: orders that feed each other, so that only the difference has to visit a pool.
// Everything here is a function of its arguments. The engine of Buttercup runs it, and so does the
// preview on the intent board.

export const STRATEGIES = {
  direct: { title: 'One pool', family: 'road', does: 'Sends everybody who wants the same trade through the single best pool.' },
  split: { title: 'Split', family: 'road', does: 'Divides a trade over several pools. Each pool gets less, so each price moves less.' },
  hop: { title: 'Detour', family: 'road', does: 'Goes through a token in between when the direct pool is small or missing.' },
  cow: { title: 'Coincidence of wants', family: 'match', does: 'Two people want opposite things. They swap with each other, and only the difference visits a pool.' },
  ring: { title: 'Ring', family: 'match', does: 'Three or more wishes that close a circle. Nobody has a direct partner, yet everybody is served.' },
  middle: { title: 'Shared middle', family: 'match', does: 'One person sells what another buys, on the way to something else. The shared part skips the pools.' },
} as const
export type Strategy = keyof typeof STRATEGIES
export const ALL = Object.keys(STRATEGIES) as Strategy[]

export interface PoolData { id: string; address: string; name: string; feeBps: number; reserves: Record<string, string> }
export interface Wish { uid: string; sellToken: string; buyToken: string; sellAmount: string; buyAmount: string }
export interface Swap { pool: string; tokenIn: string; tokenOut: string; amountIn: string; amountOut: string }
export interface Idea {
  strategy: Strategy
  /** The orders it was tried for. */
  orders: string[]
  works: boolean
  /** Why it does not work. An order that asks for too much comes with the most this idea could give it. */
  why: 'no pool' | 'no partner' | 'unfair' | { order: string; offered: string } | null
  /** What users gain beyond their minimum plus the protocol fee, in wei of ETH: CoW's score. */
  score: string
  /** What each served order receives, after the protocol fee. */
  receives: Record<string, string>
  /** One price per token. Everybody in the solution trades at these. */
  prices: Record<string, string>
  swaps: Swap[]
  /** How much of what was sold never touched a pool, in percent. */
  matched: number
  /** Its number in the answer to the driver, or null if a better idea covers the same orders. */
  solutionId: number | null
}

const BPS = 10_000n

/** CoW's default: the autopilot looks at no more than three solutions per solver (`max_solutions_per_solver`). */
export const MOST_SOLUTIONS = 3

/** What an order receives: its amount at the solution's prices, minus the fee, rounded up as the contract does. */
export function payout(prices: Record<string, string>, o: Pick<Wish, 'sellToken' | 'buyToken' | 'sellAmount'>, feeBps: bigint): bigint {
  const top = BigInt(o.sellAmount) * BigInt(prices[o.sellToken]!) * (BPS - feeBps)
  const bottom = BigInt(prices[o.buyToken]!) * BPS
  return (top + bottom - 1n) / bottom
}

// ---- Roads: how to turn one token into another with the pools there are.

type Reserves = Map<string, bigint> // `pool token`, and how much it holds
const key = (pool: string, token: string) => `${pool} ${token}`
const reservesOf = (pools: PoolData[]): Reserves => new Map(pools.flatMap((p) => Object.entries(p.reserves).map(([t, v]) => [key(p.id, t), BigInt(v)] as const)))

/** The formula of the pool contract, to the last unit. */
export function poolGives(reserveIn: bigint, reserveOut: bigint, amountIn: bigint, feeBps: number): bigint {
  const withFee = amountIn * (BPS - BigInt(feeBps))
  return withFee === 0n ? 0n : (withFee * reserveOut) / (reserveIn * BPS + withFee)
}
function trade(state: Reserves, pool: PoolData, tokenIn: string, tokenOut: string, amountIn: bigint): Swap {
  const [rIn, rOut] = [state.get(key(pool.id, tokenIn))!, state.get(key(pool.id, tokenOut))!]
  const out = poolGives(rIn, rOut, amountIn, pool.feeBps)
  state.set(key(pool.id, tokenIn), rIn + amountIn)
  state.set(key(pool.id, tokenOut), rOut - out)
  return { pool: pool.id, tokenIn, tokenOut, amountIn: String(amountIn), amountOut: String(out) }
}

interface Step { pool: PoolData; from: string; to: string }
const between = (pools: PoolData[], a: string, b: string): Step[] => pools.filter((p) => a in p.reserves && b in p.reserves).map((pool) => ({ pool, from: a, to: b }))

/** Every road from one token to another that the allowed strategies know. */
function roads(pools: PoolData[], from: string, to: string, allowed: Set<Strategy>): Step[][] {
  const found: Step[][] = allowed.has('direct') || allowed.has('split') ? between(pools, from, to).map((s) => [s]) : []
  if (allowed.has('hop')) {
    const stops = [...new Set(pools.flatMap((p) => Object.keys(p.reserves)))].filter((t) => t !== from && t !== to).sort()
    for (const stop of stops) for (const one of between(pools, from, stop)) for (const two of between(pools, stop, to)) found.push([one, two])
  }
  return found
}
/** What the end of a road gives for `x`, without touching the pools. A road never uses a pool twice. */
const look = (state: Reserves, road: Step[], x: bigint) =>
  road.reduce((got, s) => poolGives(state.get(key(s.pool.id, s.from))!, state.get(key(s.pool.id, s.to))!, got, s.pool.feeBps), x)
const PIECES = 40n

/**
 * Sells `amount` over the allowed roads and returns the swaps and what comes out. With `split`, the
 * amount is cut into pieces and each piece takes the road that is best after the pieces before it.
 * Without, all of it takes the one best road. `state` is left as the pools would be afterwards.
 */
function sell(state: Reserves, pools: PoolData[], from: string, to: string, amount: bigint, allowed: Set<Strategy>): { swaps: Swap[]; out: bigint } {
  const choices = roads(pools, from, to, allowed)
  if (!choices.length || amount <= 0n) return { swaps: [], out: 0n }
  const best = (at: Reserves, x: bigint) => choices.reduce((a, b) => (look(at, b, x) > look(at, a, x) ? b : a))
  const share = new Map<Step[], bigint>()
  if (allowed.has('split') && choices.length > 1 && amount > PIECES * 1000n) {
    const trial = new Map(state)
    for (let i = 0n; i < PIECES; i++) {
      const piece = (amount * (i + 1n)) / PIECES - (amount * i) / PIECES
      const road = best(trial, piece)
      road.reduce((got, s) => BigInt(trade(trial, s.pool, s.from, s.to, got).amountOut), piece)
      share.set(road, (share.get(road) ?? 0n) + piece)
    }
    // A detour for a crumb is not worth another swap.
    const [main] = [...share].reduce((a, b) => (b[1] > a[1] ? b : a))
    for (const [road, x] of share) if (road !== main && x < amount / 15n) { share.delete(road); share.set(main, share.get(main)! + x) }
  } else share.set(best(state, amount), amount)

  // Pieces that go through the same pool become one swap.
  const swaps: Swap[] = []
  const swap = (pool: PoolData, a: string, b: string, x: bigint) => { const t = trade(state, pool, a, b, x); swaps.push(t); return BigInt(t.amountOut) }
  const total = (some: [Step[], bigint][]) => some.reduce((s, [, x]) => s + x, 0n)
  let out = 0n
  for (const [road, x] of share) if (road.length === 1) out += swap(road[0]!.pool, from, to, x)
  const detours = [...share].filter(([road]) => road.length === 2)
  for (const stop of new Set(detours.map(([road]) => road[0]!.to))) {
    const via = detours.filter(([road]) => road[0]!.to === stop)
    let arrived = 0n
    for (const pool of new Set(via.map(([road]) => road[0]!.pool))) arrived += swap(pool, from, stop, total(via.filter(([road]) => road[0]!.pool === pool)))
    const exits = [...new Set(via.map(([road]) => road[1]!.pool))]
    let left = arrived
    exits.forEach((pool, i) => {
      const part = i === exits.length - 1 ? left : (arrived * total(via.filter(([road]) => road[1]!.pool === pool))) / total(via)
      left -= part
      out += swap(pool, stop, to, part)
    })
  }
  return { swaps, out }
}

// ---- Settling several orders together, at one price per token.

interface Deal { prices: Record<string, string>; swaps: Swap[]; /** What went to the pools, by token. */ spare: Record<string, bigint> }
const strings = (r: Record<string, bigint>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)]))
const share = (part: bigint, whole: bigint) => Number((part * 10n ** 15n) / whole) / 1e15
const sold = (orders: Wish[]) => orders.reduce((s, o) => s + BigInt(o.sellAmount), 0n)

/**
 * Looks for the prices at which what comes in equals what goes out. Tokens people bring too much of
 * are sold to the pools for the ones that are missing. If the pools give too little of a token, it
 * becomes dearer: everybody who buys it gets less, everybody who sells it gets more. If two tokens
 * go to the pools, each must fetch what it is priced at, or one side would pay for the other's bad
 * road. Then again, until nothing moves.
 */
function balance(orders: Wish[], pools: PoolData[], reference: Record<string, string>, allowed: Set<Strategy>): Deal | null {
  const tokens = [...new Set(orders.flatMap((o) => [o.sellToken, o.buyToken]))]
  if (new Set(orders.map((o) => `${o.sellToken}>${o.buyToken}`)).size === 1) {
    // Everybody wants the same trade: the price is simply what the pools give for all of it.
    const { sellToken, buyToken } = orders[0]!
    const all = sold(orders)
    const { swaps, out } = sell(reservesOf(pools), pools, sellToken, buyToken, all, allowed)
    return out > 0n ? { prices: { [sellToken]: String(out), [buyToken]: String(all) }, swaps, spare: { [sellToken]: all } } : null
  }
  const price = Object.fromEntries(tokens.map((t) => [t, BigInt(reference[t]!) * 10n ** 18n]))
  // How boldly each price moves. Bolder while the gap stays on one side, more careful once it is crossed.
  const pace = Object.fromEntries(tokens.map((t) => [t, { step: 0.7, up: null as boolean | null }]))
  for (let round = 0; round < 400; round++) {
    const sum = Object.fromEntries(tokens.map((t) => [t, 0n]))
    const bought = Object.fromEntries(tokens.map((t) => [t, 0n]))
    const brought = Object.fromEntries(tokens.map((t) => [t, 0n]))
    for (const o of orders) {
      const gets = (BigInt(o.sellAmount) * price[o.sellToken]! + price[o.buyToken]! - 1n) / price[o.buyToken]!
      sum[o.sellToken]! += BigInt(o.sellAmount)
      brought[o.sellToken]! += BigInt(o.sellAmount)
      sum[o.buyToken]! -= gets
      bought[o.buyToken]! += gets
    }
    const extra = tokens.filter((t) => sum[t]! > 0n)
    const short = tokens.filter((t) => sum[t]! < 0n)
    const value = (t: string) => -sum[t]! * price[t]!
    const all = short.reduce((s, t) => s + value(t), 0n)
    const state = reservesOf(pools)
    const swaps: Swap[] = []
    const got = Object.fromEntries(short.map((t) => [t, 0n]))
    const fetched = Object.fromEntries(extra.map((t) => [t, 0n])) // in units of value
    for (const from of extra) {
      let left = sum[from]!
      short.forEach((to, i) => {
        const part = i === short.length - 1 ? left : (sum[from]! * value(to)) / all
        left -= part
        const done = sell(state, pools, from, to, part, allowed)
        swaps.push(...done.swaps)
        got[to]! += done.out
        fetched[from]! += done.out * price[to]!
      })
    }
    // How far off each price is, as a share of all that is traded of that token.
    const off = Object.fromEntries(tokens.map((t) => [t, 0]))
    for (const t of short) off[t] = share(-sum[t]! - got[t]!, bought[t]!)
    if (extra.length > 1) for (const t of extra) off[t] = share(fetched[t]! / price[t]! - sum[t]!, brought[t]!)
    // Within a millionth is close enough: the protocol fee stays in the contract and is 200 times that.
    if (tokens.every((t) => Math.abs(off[t]!) <= 1e-6)) return { prices: strings(price), swaps, spare: Object.fromEntries(extra.map((t) => [t, sum[t]!])) }
    for (const t of tokens) {
      const p = pace[t]!
      p.step = p.up !== null && p.up !== off[t]! > 0 ? p.step * 0.5 : Math.min(p.step * 1.3, 200)
      p.up = off[t]! > 0
      const move = Math.max(-0.2, Math.min(0.2, off[t]! * p.step))
      price[t] = price[t]! + (price[t]! * BigInt(Math.round(move * 1e15))) / 10n ** 15n
    }
  }
  return null
}

// ---- Coming up with ideas.

interface Auction { orders: Wish[]; pools: PoolData[]; /** Wei of ETH for 10^18 units of each token. */ reference: Record<string, string>; feeBps: bigint }
const pairOf = (o: Pick<Wish, 'sellToken' | 'buyToken'>) => `${o.sellToken}>${o.buyToken}`

/** CoW's score of one order: what it gets beyond its minimum plus the protocol fee, in wei of ETH. */
const worth = (o: Wish, gets: bigint, { reference, feeBps }: Auction) => ((gets + (gets * feeBps) / (BPS - feeBps) - BigInt(o.buyAmount)) * BigInt(reference[o.buyToken]!)) / 10n ** 18n

function attempt(strategy: Strategy, group: Wish[], auction: Auction, allowed: Set<Strategy>): Idea {
  const idea: Idea = { strategy, orders: group.map((o) => o.uid), works: false, why: null, score: '0', receives: {}, prices: {}, swaps: [], matched: 0, solutionId: null }
  const pairs = new Set(group.map(pairOf)).size
  let orders = group
  while (new Set(orders.map(pairOf)).size === pairs) {
    const deal = balance(orders, auction.pools, auction.reference, allowed)
    if (!deal) return { ...idea, why: idea.why ?? 'no pool' }
    const gets = orders.map((o) => ({ o, x: payout(deal.prices, o, auction.feeBps) }))
    const unhappy = gets.filter(({ o, x }) => x < BigInt(o.buyAmount))
    if (!unhappy.length) {
      const value = (t: string, x: bigint) => x * BigInt(deal.prices[t]!)
      const all = orders.reduce((s, o) => s + value(o.sellToken, BigInt(o.sellAmount)), 0n)
      const pooled = Object.entries(deal.spare).reduce((s, [t, x]) => s + value(t, x), 0n)
      return {
        ...idea, orders: orders.map((o) => o.uid), works: true, why: null, prices: deal.prices, swaps: deal.swaps,
        score: String(gets.reduce((s, { o, x }) => s + worth(o, x, auction), 0n)),
        receives: Object.fromEntries(gets.map(({ o, x }) => [o.uid, String(x)])),
        matched: Number(((all - pooled) * 1000n) / all) / 10,
      }
    }
    // Everybody in it gets the same price. Whoever is furthest from being happy leaves, and the rest try again.
    const ratio = ({ o, x }: { o: Wish; x: bigint }) => (x * 10n ** 9n) / BigInt(o.buyAmount)
    const worst = unhappy.reduce((a, b) => (ratio(b) < ratio(a) ? b : a))
    idea.why ??= { order: worst.o.uid, offered: String(worst.x) }
    orders = orders.filter((o) => o !== worst.o)
  }
  return idea
}

/** Circles of three or more tokens, each found once. */
function circles(pairs: Map<string, Wish[]>): string[][] {
  const next = (t: string) => [...pairs.values()].map((o) => o[0]!).filter((o) => o.sellToken === t).map((o) => o.buyToken)
  const found: string[][] = []
  const walk = (path: string[]) => {
    for (const t of next(path.at(-1)!)) {
      if (t === path[0] && path.length > 2) found.push(path)
      else if (t > path[0]! && !path.includes(t)) walk([...path, t])
    }
  }
  for (const t of [...new Set([...pairs.values()].map((o) => o[0]!.sellToken))].sort()) walk([t])
  return found
}

/** Tries every allowed strategy on every group of orders it could serve, and picks what to propose. */
export function think(auction: Auction, enabled: Strategy[]): Idea[] {
  const on = new Set(enabled)
  const pairs = new Map<string, Wish[]>()
  for (const o of auction.orders) pairs.set(pairOf(o), [...(pairs.get(pairOf(o)) ?? []), o])
  const ideas: Idea[] = []
  const lonely = (strategy: Strategy): Idea => ({ strategy, orders: [], works: false, why: 'no partner', score: '0', receives: {}, prices: {}, swaps: [], matched: 0, solutionId: null })

  for (const s of ['direct', 'split', 'hop'] as const) if (on.has(s)) for (const group of pairs.values()) ideas.push(attempt(s, group, auction, new Set([s])))
  const groups: Partial<Record<Strategy, string[][]>> = {
    cow: [...pairs.keys()].filter((p) => { const [a, b] = p.split('>') as [string, string]; return a < b && pairs.has(`${b}>${a}`) }).map((p) => [p, p.split('>').reverse().join('>')]),
    ring: circles(pairs).map((c) => c.map((t, i) => `${t}>${c[(i + 1) % c.length]}`)),
    middle: [...pairs.keys()].flatMap((p) => [...pairs.keys()].filter((q) => p.split('>')[1] === q.split('>')[0] && p.split('>')[0] !== q.split('>')[1]).map((q) => [p, q])),
  }
  for (const [s, list] of Object.entries(groups) as [Strategy, string[][]][]) {
    if (!on.has(s)) continue
    ideas.push(...(list.length ? list.map((g) => attempt(s, g.flatMap((p) => pairs.get(p)!), auction, on)) : [lonely(s)]))
  }

  // The autopilot throws out a match if one of its directions scores less than somebody who serves only that one.
  const byUid = new Map(auction.orders.map((o) => [o.uid, o]))
  const direction = (idea: Idea) => {
    const sum = new Map<string, bigint>()
    for (const [uid, x] of Object.entries(idea.receives)) { const o = byUid.get(uid)!; sum.set(pairOf(o), (sum.get(pairOf(o)) ?? 0n) + worth(o, BigInt(x), auction)) }
    return sum
  }
  const alone = new Map<string, bigint>()
  for (const idea of ideas.filter((i) => i.works)) { const d = direction(idea); if (d.size === 1) for (const [p, x] of d) if (x > (alone.get(p) ?? -1n)) alone.set(p, x) }
  for (const idea of ideas.filter((i) => i.works)) {
    const d = direction(idea)
    if (d.size > 1 && [...d].some(([p, x]) => x < (alone.get(p) ?? 0n))) Object.assign(idea, { works: false, why: 'unfair' })
  }

  // Of the ideas that do not touch the same pair, the set with the highest total score.
  const good = ideas.filter((i) => i.works).map((idea) => ({ idea, pairs: [...direction(idea).keys()], score: BigInt(idea.score) }))
  let best = { total: 0n, set: [] as Idea[] }
  const pick = (from: number, set: Idea[], taken: Set<string>, total: bigint) => {
    if (total > best.total) best = { total, set }
    if (set.length === MOST_SOLUTIONS) return
    for (let i = from; i < good.length; i++) {
      const g = good[i]!
      if (!g.pairs.some((p) => taken.has(p))) pick(i + 1, [...set, g.idea], new Set([...taken, ...g.pairs]), total + g.score)
    }
  }
  pick(0, [], new Set(), 0n)
  best.set.forEach((idea, i) => { idea.solutionId = i + 1 })
  return ideas
}
