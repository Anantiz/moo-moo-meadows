// Small helpers shared by the services: amounts, orders, and the SQL-shaped messages.
import { hashTypedData, type Hex } from 'viem'
import { CHAIN_ID, LABELS, SETTLEMENT, TOKENS } from '../chain/addresses.ts'

export const SOLVERS = ['daisy', 'bramble', 'buttercup'] as const
export type Solver = (typeof SOLVERS)[number]
export const SOLVER_NAMES: Record<Solver, string> = { daisy: 'Daisy', bramble: 'Bramble', buttercup: 'Buttercup' }
/** Who takes part when a world does not say otherwise. In reality this is a list in the configuration of each service. */
export const TWO_SOLVERS: Solver[] = ['daisy', 'bramble']
export const driverOf = (s: Solver) => `driver-${s}`
export const engineOf = (s: Solver) => `engine-${s}`

/** The protocol keeps 0.02% of what the user buys. CoW reads this from a fee policy per order. */
export const PROTOCOL_FEE_BPS = 2n

/** `2997381416` of USDC becomes `2,997.38 USDC`. */
export function amount(atoms: string | bigint, token: string, digits?: number): string {
  const { symbol, decimals } = TOKENS[token.toLowerCase()] ?? { symbol: '?', decimals: 0 }
  // One WETH is worth thousands, so its third and fourth digit still matter.
  const text = units(atoms, decimals, digits ?? (symbol === 'WETH' ? 4 : 2))
  return `${digits === undefined ? text.replace(/(\.\d\d\d*?)0+$/, '$1') : text} ${symbol}`
}
export function units(atoms: string | bigint, decimals: number, digits = 2): string {
  const value = BigInt(atoms)
  const abs = value < 0n ? -value : value
  const base = 10n ** BigInt(decimals)
  // Truncates. Rounding up could show an amount nobody ever had.
  const fraction = (abs % base).toString().padStart(decimals, '0').slice(0, digits)
  const whole = (abs / base).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${value < 0n ? '-' : ''}${whole}${digits && fraction ? `.${fraction}` : ''}`
}

/** `You get`, but `Goat gets`. */
export const does = (address: string, verb: string) => {
  const name = LABELS[address] ?? 'somebody'
  return name === 'You' ? `You ${verb}` : `${name} ${verb}s`
}
export const listing = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)
export const short = (hex: string) => `${hex.slice(0, 8)}…${hex.slice(-4)}`
export const iso = (ms: number) => new Date(ms).toISOString()
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** The twelve signed fields of a CoW order. */
export interface OrderData {
  sellToken: Hex; buyToken: Hex; receiver: Hex; sellAmount: string; buyAmount: string; validTo: number
  appData: Hex; feeAmount: string; kind: 'sell'; partiallyFillable: boolean
  sellTokenBalance: 'erc20'; buyTokenBalance: 'erc20'
}
export const orderTypedData = (o: OrderData) => ({
  domain: { name: 'Gnosis Protocol', version: 'v2', chainId: CHAIN_ID, verifyingContract: SETTLEMENT },
  types: {
    Order: [
      { name: 'sellToken', type: 'address' }, { name: 'buyToken', type: 'address' }, { name: 'receiver', type: 'address' },
      { name: 'sellAmount', type: 'uint256' }, { name: 'buyAmount', type: 'uint256' }, { name: 'validTo', type: 'uint32' },
      { name: 'appData', type: 'bytes32' }, { name: 'feeAmount', type: 'uint256' }, { name: 'kind', type: 'string' },
      { name: 'partiallyFillable', type: 'bool' }, { name: 'sellTokenBalance', type: 'string' }, { name: 'buyTokenBalance', type: 'string' },
    ],
  } as const,
  primaryType: 'Order' as const,
  message: { ...o, sellAmount: BigInt(o.sellAmount), buyAmount: BigInt(o.buyAmount), feeAmount: BigInt(o.feeAmount) },
})
/** 32 bytes of hash, 20 of owner, 4 of expiry. */
export const orderUid = (o: OrderData, owner: Hex): Hex =>
  `${hashTypedData(orderTypedData(o))}${owner.slice(2).toLowerCase()}${o.validTo.toString(16).padStart(8, '0')}`

// ---- SQL-shaped messages. The database is a set of JSON tables; the SQL text says what each
// statement would be in Postgres. Table and column names are CoW's.

export type Statement =
  | { op: 'insert'; table: string; rows: Record<string, any>[]; sql: string }
  | { op: 'update'; table: string; where: Record<string, any>; set: Record<string, any>; sql: string }
  | { op: 'query'; query: string; params: Record<string, any>; sql: string }

export const insert = (table: string, ...rows: Record<string, any>[]): Statement => ({
  op: 'insert', table, rows,
  sql: `INSERT INTO ${table} (${Object.keys(rows[0] ?? {}).join(', ')}) VALUES …`,
})
export const update = (table: string, where: Record<string, any>, set: Record<string, any>): Statement => ({
  op: 'update', table, where, set,
  sql: `UPDATE ${table} SET ${Object.keys(set).map((k) => `${k} = …`).join(', ')} WHERE ${Object.keys(where).map((k) => `${k} = …`).join(' AND ')}`,
})

/** Waiting for an answer: what the service needs to remember to pick up where it left off. */
export function take<T>(waiting: Record<number, T>, id: number | null): T | undefined {
  if (id === null) return undefined
  const found = waiting[id]
  delete waiting[id]
  return found
}

/** `24000001` becomes `24,000,001`. */
export const blockNo = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
