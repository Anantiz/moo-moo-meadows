// Builds the calldata of `GPv2Settlement.settle`, the way CoW's driver does
// (`crates/driver/src/domain/competition/solution/encoding.rs`).
import { concat, encodeFunctionData, toHex, type Hex } from 'viem'
import { SETTLEMENT } from '../chain/addresses.ts'
import { poolAbi, settlementAbi } from '../chain/evm.ts'
import { PROTOCOL_FEE_BPS } from './common.ts'

export interface Plan {
  orders: any[] // orders as received in the auction, all on the same token pair
  sellToken: Hex
  buyToken: Hex
  sold: string // what goes into the pool, all orders together
  bought: string // what the pool should give for it
  pool: Hex
}

/** What one order receives: its share of the pool's output, minus the protocol fee, rounded up like the contract does. */
export function executedBuy(plan: Plan, sellAmount: string): bigint {
  const numerator = BigInt(sellAmount) * BigInt(plan.bought) * (10_000n - PROTOCOL_FEE_BPS)
  const denominator = BigInt(plan.sold) * 10_000n
  return (numerator + denominator - 1n) / denominator
}

/** `payShare` scales what users get, in basis points. An honest driver always passes 10,000. */
export function encodeSettlement(plan: Plan, auctionId: number, payShare = 10_000n): Hex {
  const { sellToken, buyToken } = plan
  // The uniform price comes first, then the price each order really gets, after fees.
  const tokens = [sellToken, buyToken, sellToken, buyToken]
  const prices = [
    BigInt(plan.bought), BigInt(plan.sold),
    BigInt(plan.bought) * (10_000n - PROTOCOL_FEE_BPS) * payShare, BigInt(plan.sold) * 10_000n * 10_000n,
  ]
  const trades = plan.orders.map((o) => ({
    sellTokenIndex: 2n, buyTokenIndex: 3n, receiver: o.receiver, sellAmount: BigInt(o.sellAmount), buyAmount: BigInt(o.buyAmount),
    validTo: o.validTo, appData: o.appData, feeAmount: 0n,
    flags: 0n, // sell order, fill or kill, plain ERC-20 balances, EIP-712 signature
    executedAmount: BigInt(o.sellAmount), signature: o.signature,
  }))
  const swap = {
    target: plan.pool, value: 0n,
    callData: encodeFunctionData({
      abi: poolAbi, functionName: 'swap',
      args: [sellToken, BigInt(plan.sold), (BigInt(plan.bought) * 995n) / 1000n, SETTLEMENT],
    }),
  }
  const call = encodeFunctionData({ abi: settlementAbi, functionName: 'settle', args: [tokens, prices, trades, [[], [swap], []]] })
  return concat([call, toHex(auctionId, { size: 8 })])
}
