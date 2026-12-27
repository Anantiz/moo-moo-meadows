// Every address in the world, and the toy keys behind the ones that sign.
import { keccak256, stringToHex, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

/** A key anyone can derive from a public label. It guards nothing outside this toy chain. */
export const toyAccount = (label: string) => privateKeyToAccount(keccak256(stringToHex(`moo-moo-meadows/${label}`)))

export const ACCOUNTS = {
  user: toyAccount('user'),
  goat: toyAccount('neighbour-goat'),
  hen: toyAccount('neighbour-hen'),
  duck: toyAccount('neighbour-duck'),
  daisy: toyAccount('solver-daisy'),
  bramble: toyAccount('solver-bramble'),
  buttercup: toyAccount('solver-buttercup'),
  breaker: toyAccount('circuit-breaker'),
  safe: toyAccount('payout-safe'),
}

const lower = (s: string) => s.toLowerCase() as Hex

/** Same addresses as Ethereum mainnet. The CoW contracts land there on their own (see genesis). */
export const SETTLEMENT = lower('0x9008D19f58AAbD9eD0D60971565AA8510560ab41')
export const ALLOWLIST = lower('0x2c4c28DDBdAc9C5E7055b4C863b72eA0149D8aFE')
export const WETH = lower('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2')
export const USDC = lower('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
export const COW = lower('0xDEf1CA1fb7FBcDC777520aa7f396b4E015F497aB')
export const DAI = lower('0x6B175474E89094C44Da98b954EedeAC495271d0F')

export const TOKENS: Record<string, { symbol: string; decimals: number }> = {
  [WETH]: { symbol: 'WETH', decimals: 18 },
  [USDC]: { symbol: 'USDC', decimals: 6 },
  [COW]: { symbol: 'COW', decimals: 18 },
  [DAI]: { symbol: 'DAI', decimals: 18 },
}

/** Everybody who can want something. */
export const TRADERS = { user: 'You', goat: 'Goat', hen: 'Hen', duck: 'Duck' } as const
export type Trader = keyof typeof TRADERS
export const traderOf = (address: string): Trader | undefined => (Object.keys(TRADERS) as Trader[]).find((t) => ACCOUNTS[t].address.toLowerCase() === address)

/**
 * The exchange pools, all invented. Holdings are in whole tokens. Two pools share the busy pair, one
 * is far too small for its pair, and one trades two dollars for each other at a low fee: enough for
 * every road a solver could take to be the best one some day.
 */
export const POOLS: { address: Hex; name: string; feeBps: number; tokens: [Hex, Hex]; holds: [number, number] }[] = [
  { address: lower('0x00000000000000000000000000000000000000a1'), name: 'Clover', feeBps: 30, tokens: [WETH, USDC], holds: [1_000, 3_010_000] },
  { address: lower('0x00000000000000000000000000000000000000b2'), name: 'Thistle', feeBps: 30, tokens: [WETH, USDC], holds: [400, 1_202_400] },
  { address: lower('0x00000000000000000000000000000000000000c3'), name: 'Sorrel', feeBps: 30, tokens: [COW, WETH], holds: [2_008_000, 200] },
  { address: lower('0x00000000000000000000000000000000000000d4'), name: 'Nettle', feeBps: 30, tokens: [COW, USDC], holds: [100_000, 30_100] },
  { address: lower('0x00000000000000000000000000000000000000e5'), name: 'Burdock', feeBps: 30, tokens: [WETH, DAI], holds: [150, 451_200] },
  { address: lower('0x00000000000000000000000000000000000000f6'), name: 'Yarrow', feeBps: 5, tokens: [USDC, DAI], holds: [900_000, 900_450] },
]
export const [POOL_A, POOL_B] = [POOLS[0]!.address, POOLS[1]!.address]

export const CHAIN_ID = 1

export const LABELS: Record<string, string> = {
  [SETTLEMENT]: 'GPv2Settlement',
  [ALLOWLIST]: 'Solver allowlist',
  [lower('0xC92E8bdf79f0507f65a392b0ab4667716BFE0110')]: 'Vault relayer',
  [WETH]: 'WETH token',
  [USDC]: 'USDC token',
  [COW]: 'COW token',
  [DAI]: 'DAI token',
  ...Object.fromEntries(POOLS.map((p) => [p.address, `${p.name} pool`])),
  ...Object.fromEntries((Object.keys(TRADERS) as Trader[]).map((t) => [lower(ACCOUNTS[t].address), TRADERS[t]])),
  [lower(ACCOUNTS.daisy.address)]: 'Daisy',
  [lower(ACCOUNTS.bramble.address)]: 'Bramble',
  [lower(ACCOUNTS.buttercup.address)]: 'Buttercup',
  [lower(ACCOUNTS.breaker.address)]: 'Circuit breaker',
  [lower(ACCOUNTS.safe.address)]: 'Payout Safe',
}
