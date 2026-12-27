// Every address in the world, and the toy keys behind the ones that sign.
import { keccak256, stringToHex, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

/** A key anyone can derive from a public label. It guards nothing outside this toy chain. */
export const toyAccount = (label: string) => privateKeyToAccount(keccak256(stringToHex(`moo-moo-meadows/${label}`)))

export const ACCOUNTS = {
  user: toyAccount('user'),
  daisy: toyAccount('solver-daisy'),
  bramble: toyAccount('solver-bramble'),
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
export const POOL_A = lower('0x00000000000000000000000000000000000000a1')
export const POOL_B = lower('0x00000000000000000000000000000000000000b2')

export const TOKENS: Record<string, { symbol: string; decimals: number }> = {
  [WETH]: { symbol: 'WETH', decimals: 18 },
  [USDC]: { symbol: 'USDC', decimals: 6 },
  [COW]: { symbol: 'COW', decimals: 18 },
}

export const CHAIN_ID = 1

export const LABELS: Record<string, string> = {
  [SETTLEMENT]: 'GPv2Settlement',
  [ALLOWLIST]: 'Solver allowlist',
  [lower('0xC92E8bdf79f0507f65a392b0ab4667716BFE0110')]: 'Vault relayer',
  [WETH]: 'WETH token',
  [USDC]: 'USDC token',
  [COW]: 'COW token',
  [POOL_A]: 'Clover pool',
  [POOL_B]: 'Thistle pool',
  [lower(ACCOUNTS.user.address)]: 'You',
  [lower(ACCOUNTS.daisy.address)]: 'Daisy',
  [lower(ACCOUNTS.bramble.address)]: 'Bramble',
  [lower(ACCOUNTS.breaker.address)]: 'Circuit breaker',
  [lower(ACCOUNTS.safe.address)]: 'Payout Safe',
}
