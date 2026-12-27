// Turns raw logs and calldata into named values. All numbers come out as decimal strings.
import { decodeEventLog, decodeFunctionData, slice, size, hexToBigInt, type Abi, type Hex } from 'viem'
import { ALLOWLIST, SETTLEMENT, TOKENS } from './addresses.ts'
import { allowlistAbi, poolAbi, settlementAbi, tokenAbi, type Log } from './evm.ts'

export interface DecodedLog { address: string; event: string; args: Record<string, any>; logIndex: number }

const abiFor = (address: string): Abi => {
  if (address === SETTLEMENT) return settlementAbi
  if (address === ALLOWLIST) return allowlistAbi
  return address in TOKENS ? tokenAbi : poolAbi
}
export const plain = (v: any): any =>
  typeof v === 'bigint' ? v.toString()
  : Array.isArray(v) ? v.map(plain)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  : typeof v === 'string' && /^0x[0-9a-fA-F]*$/.test(v) ? v.toLowerCase()
  : v

export function decodeLog(log: Log): DecodedLog {
  try {
    const { eventName, args } = decodeEventLog({ abi: abiFor(log.address), topics: log.topics as [Hex, ...Hex[]], data: log.data })
    return { address: log.address, event: String(eventName), args: plain(args ?? {}), logIndex: log.logIndex }
  } catch {
    return { address: log.address, event: 'unknown', args: { topics: log.topics, data: log.data }, logIndex: log.logIndex }
  }
}

export interface SettleCall {
  /** The driver appends the auction id behind the calldata. The contract ignores it. */
  auctionId: number
  tokens: string[]
  clearingPrices: string[]
  trades: { sellTokenIndex: string; buyTokenIndex: string; receiver: string; sellAmount: string; buyAmount: string; validTo: number; appData: string; feeAmount: string; flags: string; executedAmount: string; signature: string }[]
  interactions: { target: string; value: string; callData: string }[][]
}
export function decodeSettle(input: Hex): SettleCall {
  const { args } = decodeFunctionData({ abi: settlementAbi, data: input })
  const [tokens, clearingPrices, trades, interactions] = plain(args)
  return { auctionId: Number(hexToBigInt(slice(input, size(input) - 8))), tokens, clearingPrices, trades, interactions }
}
