// Winner selection, ported from `crates/winner-selection` in cowprotocol/services.
// Left out: buy orders, fee policies other than the volume fee, and the limit of 20 winners.
import { PROTOCOL_FEE_BPS } from './common.ts'

export interface Bid {
  solver: string
  driver: string
  solutionId: number
  orders: Record<string, { sellToken: string; buyToken: string; limitSell: string; limitBuy: string; executedSell: string; executedBuy: string }>
}
export interface RankedBid extends Bid { score: string; isWinner: boolean }

/** The volume fee, worked back from what the user receives after it was taken. */
export const feeInBuyToken = (executedBuy: bigint) => (executedBuy * PROTOCOL_FEE_BPS) / (10_000n - PROTOCOL_FEE_BPS)

/** The score of each directed token pair in a bid: surplus over the limit plus the protocol fee, in wei of the native token. */
export function scoreByPair(bid: Bid, nativePrices: Record<string, string>): Map<string, bigint> {
  const scores = new Map<string, bigint>()
  for (const o of Object.values(bid.orders)) {
    const limit = (BigInt(o.limitBuy) * BigInt(o.executedSell) + BigInt(o.limitSell) - 1n) / BigInt(o.limitSell)
    const surplus = BigInt(o.executedBuy) - limit
    if (surplus < 0n) throw new Error('bid is worse than the limit price')
    const pair = `${o.sellToken}>${o.buyToken}`
    scores.set(pair, (scores.get(pair) ?? 0n) + ((surplus + feeInBuyToken(BigInt(o.executedBuy))) * BigInt(nativePrices[o.buyToken]!)) / 10n ** 18n)
  }
  return scores
}
export const score = (bid: Bid, nativePrices: Record<string, string>): bigint => [...scoreByPair(bid, nativePrices).values()].reduce((s, x) => s + x, 0n)

function pickWinners(ranked: RankedBid[]): Set<RankedBid> {
  const taken = new Set<string>()
  const winners = new Set<RankedBid>()
  for (const bid of ranked) {
    const pairs = [...new Set(Object.values(bid.orders).map((o) => `${o.sellToken}>${o.buyToken}`))]
    if (pairs.some((p) => taken.has(p))) continue
    pairs.forEach((p) => taken.add(p))
    winners.add(bid)
  }
  return winners
}

/**
 * Ranks bids by score. A bid wins if no better winner already covers one of its token pairs.
 * A bid on several pairs is thrown out if one of them would do better with a bid on that pair alone:
 * nobody may be made worse off so that the total looks better.
 */
export function arbitrate(bids: Bid[], nativePrices: Record<string, string>) {
  const fair: RankedBid[] = []
  const unfair: RankedBid[] = []
  const discarded: { bid: Bid; why: string }[] = []
  const scored: { bid: RankedBid; pairs: Map<string, bigint> }[] = []
  for (const bid of bids) {
    try {
      const pairs = scoreByPair(bid, nativePrices)
      scored.push({ bid: { ...bid, score: [...pairs.values()].reduce((s, x) => s + x, 0n).toString(), isWinner: false }, pairs })
    } catch (e) {
      discarded.push({ bid, why: (e as Error).message })
    }
  }
  const alone = new Map<string, bigint>()
  for (const { pairs } of scored) if (pairs.size === 1) for (const [p, x] of pairs) if (x > (alone.get(p) ?? 0n)) alone.set(p, x)
  for (const { bid, pairs } of scored) (pairs.size === 1 || [...pairs].every(([p, x]) => x >= (alone.get(p) ?? 0n)) ? fair : unfair).push(bid)
  // CoW shuffles before sorting to break ties at random. Here the solver's address decides,
  // because the same start must always give the same outcome.
  fair.sort((a, b) => (BigInt(b.score) > BigInt(a.score) ? 1 : BigInt(b.score) < BigInt(a.score) ? -1 : a.solver < b.solver ? -1 : a.solver > b.solver ? 1 : a.solutionId - b.solutionId))
  const winners = pickWinners(fair)
  fair.forEach((b) => { b.isWinner = winners.has(b) })
  /** What the auction would have been worth without this solver. Rewards are measured against it. */
  const referenceScores: Record<string, string> = {}
  for (const { solver } of winners) {
    const without = pickWinners(fair.filter((b) => b.solver !== solver))
    referenceScores[solver] = [...without].reduce((s, b) => s + BigInt(b.score), 0n).toString()
  }
  return { ranked: [...fair].sort((a, b) => Number(b.isWinner) - Number(a.isWinner)), referenceScores, unfair, discarded }
}
