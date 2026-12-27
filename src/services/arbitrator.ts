// Winner selection, ported from `crates/winner-selection` in cowprotocol/services.
// Left out: filtering of unfair batched bids, because no solver here bids on two token pairs
// in one solution; buy orders; fee policies other than the volume fee.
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

/** Score = (surplus over the limit + protocol fee), converted to wei of the native token. */
export function score(bid: Bid, nativePrices: Record<string, string>): bigint {
  return Object.values(bid.orders).reduce((sum, o) => {
    const limit = (BigInt(o.limitBuy) * BigInt(o.executedSell) + BigInt(o.limitSell) - 1n) / BigInt(o.limitSell)
    const surplus = BigInt(o.executedBuy) - limit
    if (surplus < 0n) throw new Error('bid is worse than the limit price')
    return sum + ((surplus + feeInBuyToken(BigInt(o.executedBuy))) * BigInt(nativePrices[o.buyToken]!)) / 10n ** 18n
  }, 0n)
}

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

/** Ranks bids by score. A bid wins if no better winner already covers one of its token pairs. */
export function arbitrate(bids: Bid[], nativePrices: Record<string, string>) {
  const ranked: RankedBid[] = []
  const discarded: { bid: Bid; why: string }[] = []
  for (const bid of bids) {
    try {
      ranked.push({ ...bid, score: score(bid, nativePrices).toString(), isWinner: false })
    } catch (e) {
      discarded.push({ bid, why: (e as Error).message })
    }
  }
  // CoW shuffles before sorting to break ties at random. Here the solver's address decides,
  // because the same start must always give the same outcome.
  ranked.sort((a, b) => (BigInt(b.score) > BigInt(a.score) ? 1 : BigInt(b.score) < BigInt(a.score) ? -1 : a.solver < b.solver ? -1 : 1))
  const winners = pickWinners(ranked)
  ranked.forEach((b) => { b.isWinner = winners.has(b) })
  /** What the auction would have been worth without this solver. Rewards are measured against it. */
  const referenceScores: Record<string, string> = {}
  for (const { solver } of winners) {
    const without = pickWinners(ranked.filter((b) => b.solver !== solver))
    referenceScores[solver] = [...without].reduce((s, b) => s + BigInt(b.score), 0n).toString()
  }
  return { ranked: [...ranked].sort((a, b) => Number(b.isWinner) - Number(a.isWinner)), referenceScores, discarded }
}
