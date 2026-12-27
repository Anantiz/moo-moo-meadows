// What the world remembers right now, written out for the ground of the map: balances, queues, rows.
// Everything here is read from the state of the services. Nothing in the world depends on it.
import { COW, DAI, LABELS, TOKENS, TRADERS, USDC, WETH, type Trader } from './chain/addresses.ts'
import type { World } from './kernel/types.ts'
import { amount, blockNo, SOLVER_NAMES, SOLVERS } from './services/common.ts'
import { units } from './units.ts'

/** One table. Every row has as many cells as there are columns; a table without rows is empty. */
export interface Table {
  /** The building whose memory this is. */
  id: string
  title: string
  /** The zone it stands next to. */
  zone: 'A' | 'C' | 'D' | 'E' | 'F'
  columns: string[]
  rows: string[][]
  /** How many older rows are left out. */
  older?: number
}

const MOST = 4
/** The newest few, and how many more there are. */
const newest = <T>(list: T[], row: (x: T) => string[]) => ({ rows: list.slice(-MOST).map(row), older: Math.max(0, list.length - MOST) })
const plain = (atoms: string, token: string) => {
  const { decimals } = TOKENS[token]!
  return units(atoms, decimals, BigInt(atoms) >= 10_000n * 10n ** BigInt(decimals) ? 0 : 2)
}
/** Equal ones once, with their number. */
const counted = (list: string[]) => [...new Set(list)].map((x) => { const n = list.filter((y) => y === x).length; return n > 1 ? `${n} × ${x}` : x }).join(', ')
const who = (address: string) => LABELS[address] ?? 'somebody'

export function ledger({ services: s }: World): Table[] {
  const tokens = [WETH, USDC, COW, DAI]
  const { autopilot, postgres, chain, breaker } = s
  const awake = SOLVERS.filter((x) => autopilot.drivers.includes(x))
  /** The tables that hold something, two next to each other to save height, the long names on the left. */
  const counts = (tables: Record<string, unknown[]>) => {
    const cells = Object.entries(tables).filter(([, rows]) => rows.length).sort(([a], [b]) => b.length - a.length).map(([name, rows]) => [name, String(rows.length)])
    const half = Math.ceil(cells.length / 2)
    return { columns: ['table', 'rows', 'table', 'rows'], rows: cells.slice(0, half).map((x, i) => [...x, ...(cells[half + i] ?? ['', ''])]) }
  }
  const { auction, openOrders, settling } = autopilot // open orders are ids, with the owner after the 32 bytes of hash
  return [
    { id: 'wallet', zone: 'A', title: 'Wallets: balances', columns: ['owner', ...tokens.map((t) => TOKENS[t]!.symbol)],
      rows: (Object.keys(TRADERS) as Trader[]).map((t) => [TRADERS[t], ...tokens.map((x) => plain(s.wallet.accounts[t].balances[x], x))]) },
    { id: 'cowswap', zone: 'A', title: 'CoW Swap: orders', columns: ['owner', 'sells', 'buys', 'status'],
      ...newest(s.cowswap.orders as any[], (o) => [TRADERS[o.owner as Trader], amount(o.order.sellAmount, o.order.sellToken), TOKENS[o.order.buyToken]!.symbol, o.status]) },

    { id: 'autopilot', zone: 'C', title: `Autopilot: queues (${autopilot.phase})`, columns: ['queue', 'length', 'holds'], rows: [
      ['open orders', String(openOrders.length), openOrders.length ? `from ${counted(openOrders.map((uid: string) => who(`0x${uid.slice(66, 106)}`)))}` : ''],
      ['bids', String(auction?.bids.length ?? 0), auction ? `auction ${auction.id}, asked ${auction.invited.length}` : ''],
      ['to be settled', String(settling.length), counted(settling.map((x: any) => `auction ${x.auctionId}, ${x.name}`))],
    ] },
    { id: 'postgres', zone: 'C', title: 'Postgres: tables', ...counts(postgres.tables) },

    { id: 'driver-daisy', zone: 'D', title: 'Solvers', columns: ['solver', 'auctions', 'sent', 'COW earned'],
      rows: awake.map((x) => { const d = s[`driver-${x}`]; return [SOLVER_NAMES[x], String(Object.keys(d.solutions).length), String(d.nonce), units(d.cowEarned, 18, 2)] }) },
    { id: 'pool-indexer', zone: 'D', title: `Pool indexer: pools at block ${blockNo(s['pool-indexer'].block)}`, columns: ['pool', 'reserve0', 'token0', 'reserve1', 'token1'],
      rows: s['pool-indexer'].pools.map((p: any) => [p.name, ...Object.entries(p.reserves as Record<string, string>).flatMap(([t, v]) => [plain(v, t), TOKENS[t]!.symbol])]) },

    { id: 'chain', zone: 'E', title: `The chain: transactions after block ${blockNo(chain.height)}`, columns: ['call', 'from', 'state'],
      ...newest([...(chain.building?.transactions ?? []), ...chain.mempool] as any[], (t) => [t.method, who(t.from), t.status ? (t.status === 'success' ? 'in the next block' : 'refused') : 'waiting']) },

    { id: 'breaker', zone: 'F', title: 'Circuit breaker: checks', columns: ['auction', 'solver', 'verdict'],
      ...newest(breaker.checks as any[], (c) => [String(c.auctionId), who(c.solver), c.verdict ? (c.verdict.valid ? 'kept its promise' : 'broke its promise') : 'checking']) },
    { id: 'dune', zone: 'F', title: 'Dune: tables', ...counts(s.dune.tables) },
    { id: 'safe', zone: 'F', title: 'Payout Safe: payments', columns: ['to', 'amount'], ...newest(s.safe.executed as any[], (p) => [who(p.to), amount(p.amount, p.token, 4)]) },
  ]
}
