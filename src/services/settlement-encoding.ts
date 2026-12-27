// Builds the calldata of `GPv2Settlement.settle`, the way CoW's driver does
// (`crates/driver/src/domain/competition/solution/encoding.rs`).
import { concat, encodeFunctionData, toHex, type Hex } from 'viem'
import { SETTLEMENT } from '../chain/addresses.ts'
import { poolAbi, settlementAbi } from '../chain/evm.ts'
import { payout } from '../solver/strategies.ts'
import { PROTOCOL_FEE_BPS } from './common.ts'

export interface Plan {
  /** Orders as received in the auction. They may be on several token pairs. */
  orders: any[]
  /** One price per token. Whoever trades the same two tokens trades at the same price. */
  prices: Record<string, string>
  /** What goes through the pools, in this order. Empty when the orders cover each other. */
  swaps: { pool: Hex; tokenIn: string; tokenOut: string; amountIn: string; amountOut: string }[]
}

/** What one order receives: its amount at the plan's prices, minus the protocol fee, rounded up like the contract does. */
export const executedBuy = (plan: Pick<Plan, 'prices'>, o: any): bigint => payout(plan.prices, o, PROTOCOL_FEE_BPS)

/** `payShare` scales what users get, in basis points. An honest driver always passes 10,000. */
export function encodeSettlement(plan: Plan, auctionId: number, payShare = 10_000n): Hex {
  // The uniform prices come first, then the prices each order really gets, after fees.
  const uniform = Object.keys(plan.prices)
  const pairs = [...new Set(plan.orders.map((o) => `${o.sellToken}>${o.buyToken}`))].map((p) => p.split('>') as [string, string])
  const tokens = [...uniform, ...pairs.flat()]
  const prices = [
    ...uniform.map((t) => BigInt(plan.prices[t]!)),
    ...pairs.flatMap(([sell, buy]) => [BigInt(plan.prices[sell]!) * (10_000n - PROTOCOL_FEE_BPS) * payShare, BigInt(plan.prices[buy]!) * 10_000n * 10_000n]),
  ]
  const trades = plan.orders.map((o) => {
    const at = uniform.length + 2 * pairs.findIndex(([sell, buy]) => sell === o.sellToken && buy === o.buyToken)
    return {
      sellTokenIndex: BigInt(at), buyTokenIndex: BigInt(at + 1), receiver: o.receiver, sellAmount: BigInt(o.sellAmount), buyAmount: BigInt(o.buyAmount),
      validTo: o.validTo, appData: o.appData, feeAmount: 0n,
      flags: 0n, // sell order, fill or kill, plain ERC-20 balances, EIP-712 signature
      executedAmount: BigInt(o.sellAmount), signature: o.signature,
    }
  })
  const swaps = plan.swaps.map((s) => ({
    target: s.pool, value: 0n,
    callData: encodeFunctionData({ abi: poolAbi, functionName: 'swap', args: [s.tokenIn, BigInt(s.amountIn), (BigInt(s.amountOut) * 995n) / 1000n, SETTLEMENT] }),
  }))
  const call = encodeFunctionData({ abi: settlementAbi, functionName: 'settle', args: [tokens, prices, trades, [[], swaps, []]] })
  return concat([call, toHex(auctionId, { size: 8 })])
}
