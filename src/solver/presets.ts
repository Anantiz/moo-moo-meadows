// Ready-made sets of intents for the board. Each is built so that one strategy shines.
import { TOKENS, type Trader } from '../chain/addresses.ts'
import type { Strategy } from './strategies.ts'

export type Symbol = 'WETH' | 'USDC' | 'COW' | 'DAI'
/** `below` is how far under the market price the owner is willing to go, in percent. */
export interface Draft { trader: Trader; sell: Symbol; amount: string; buy: Symbol; below: number }
export interface Preset { id: string; shows: Strategy; title: string; look: string; intents: Draft[] }

const d = (trader: Trader, amount: string, sell: Symbol, buy: Symbol, below: number): Draft => ({ trader, amount, sell, buy, below })

export const addressOf = Object.fromEntries(Object.entries(TOKENS).map(([a, t]) => [t.symbol, a])) as Record<Symbol, string>

/** Decimal text to the smallest unit, without going through floating point. `null` if it is no amount. */
export function atoms(text: string, symbol: Symbol): bigint | null {
  const { decimals } = TOKENS[addressOf[symbol]]!
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text.replaceAll(/[ ,]/g, ''))
  if (!match || (match[2] ?? '').length > decimals) return null
  return BigInt(match[1]! + (match[2] ?? '').padEnd(decimals, '0')) || null
}
/** The least the owner accepts, worked out from the market price. */
export function minimum(d: Draft, prices: Record<string, string>): bigint | null {
  const sells = atoms(d.amount, d.sell)
  if (!sells) return null
  const fair = (sells * BigInt(prices[addressOf[d.sell]]!)) / BigInt(prices[addressOf[d.buy]]!)
  return (fair * BigInt(Math.round((100 - d.below) * 100))) / 10_000n || null
}
/** What is sent. An amount that cannot be read becomes an empty text. */
export const toIntent = (d: Draft, prices: Record<string, string>, validFor: number) => ({
  trader: d.trader, sellToken: addressOf[d.sell], buyToken: addressOf[d.buy], sellAmount: String(atoms(d.amount, d.sell) ?? ''), buyAmount: String(minimum(d, prices) ?? ''), validFor,
})

export const PRESETS: Preset[] = [
  {
    id: 'cow', shows: 'cow', title: 'Two opposite wishes',
    look: 'You ask for almost the full market price. No pool can give that, because every pool keeps a fee. Goat can. Now switch the coincidence of wants off.',
    intents: [d('user', '2', 'WETH', 'USDC', 0.1), d('goat', '9000', 'USDC', 'WETH', 1)],
  },
  {
    id: 'perfect', shows: 'cow', title: 'A perfect match',
    look: 'Both sides are worth the same. Nothing visits a pool at all.',
    intents: [d('user', '2', 'WETH', 'USDC', 0.1), d('goat', '6020', 'USDC', 'WETH', 0.1)],
  },
  {
    id: 'ring', shows: 'ring', title: 'A ring of three',
    look: 'No two of them want opposite things. Still, what each one sells is what the next one wants.',
    intents: [d('user', '1', 'WETH', 'USDC', 0.1), d('hen', '3100', 'USDC', 'COW', 1), d('duck', '11000', 'COW', 'WETH', 1)],
  },
  {
    id: 'middle', shows: 'middle', title: 'A shared middle',
    look: 'You want to leave COW for USDC, Goat wants to leave USDC for WETH. Your USDC comes straight from Goat, who pays no pool for that part.',
    intents: [d('user', '20000', 'COW', 'USDC', 1.5), d('goat', '10000', 'USDC', 'WETH', 1)],
  },
  {
    id: 'split', shows: 'split', title: 'Too big for one pool',
    look: 'The more you push into one pool, the worse its price gets. Compare "One pool" with "Split".',
    intents: [d('goat', '80', 'WETH', 'USDC', 7)],
  },
  {
    id: 'hop', shows: 'hop', title: 'The long way round',
    look: 'There is a pool for exactly this trade, but it is tiny. Going through WETH costs two fees and is still far better.',
    intents: [d('user', '20000', 'COW', 'USDC', 3)],
  },
  {
    id: 'market', shows: 'cow', title: 'Market day',
    look: 'Six wishes at once. A solver may propose three solutions at most, so it has to choose. They are separate transactions: the first can move a pool under the next one.',
    intents: [d('user', '2', 'WETH', 'USDC', 1), d('goat', '9000', 'USDC', 'WETH', 1), d('hen', '6000', 'USDC', 'COW', 2), d('duck', '30000', 'COW', 'WETH', 2), d('goat', '5000', 'DAI', 'WETH', 2), d('hen', '1', 'WETH', 'DAI', 2)],
  },
]
