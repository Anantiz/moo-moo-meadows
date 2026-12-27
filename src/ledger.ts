// What the world remembers right now, written out for the ground of the map: balances, queues, rows.
// Everything here is read from the state of the services. Nothing in the world depends on it.
import { COW, DAI, LABELS, TOKENS, TRADERS, USDC, WETH, type Trader } from './chain/addresses.ts'
import type { World } from './kernel/types.ts'
import { amount, blockNo, plural, SOLVER_NAMES, SOLVERS } from './services/common.ts'
import { units } from './units.ts'

export interface Entry {
  /** The building whose memory this is. */
  id: string
  title: string
  /** The zone it stands next to. */
  zone: 'A' | 'C' | 'D' | 'E' | 'F'
  /** Names of the columns, when there are several. */
  head?: string[]
  rows: string[][]
}

const MOST = 4
/** The newest few, and how many more there are. */
function newest<T>(list: T[], row: (x: T) => string[], none: string): string[][] {
  if (!list.length) return [[none]]
  return [...(list.length > MOST ? [[`… ${list.length - MOST} older`]] : []), ...list.slice(-MOST).map(row)]
}
const plain = (atoms: string, token: string) => {
  const { decimals } = TOKENS[token]!
  return units(atoms, decimals, BigInt(atoms) >= 10_000n * 10n ** BigInt(decimals) ? 0 : 2)
}
/** Equal ones once, with their number. */
const counted = (list: string[]) => [...new Set(list)].map((x) => { const n = list.filter((y) => y === x).length; return n > 1 ? `${n} × ${x}` : x }).join(', ')
const who = (address: string) => LABELS[address] ?? 'somebody'

export function ledger({ services: s }: World): Entry[] {
  const tokens = [WETH, USDC, COW, DAI]
  const { autopilot, postgres, chain, breaker } = s
  const awake = SOLVERS.filter((x) => autopilot.drivers.includes(x))
  const rowsIn = (tables: Record<string, unknown[]>) => {
    const full = Object.entries(tables).filter(([, rows]) => rows.length)
    if (!full.length) return [['empty']]
    // Two columns, the long names on the left, so that both fit.
    const cells = full.sort(([a], [b]) => b.length - a.length).map(([name, rows]) => `${String(rows.length).padStart(2)} ${name}`)
    const half = Math.ceil(cells.length / 2)
    return cells.slice(0, half).map((x, i) => ['', x, cells[half + i] ?? ''])
  }
  const inBlock = chain.building?.transactions ?? []
  return [
    { id: 'wallet', zone: 'A', title: 'Wallets', head: ['', ...tokens.map((t) => TOKENS[t]!.symbol)],
      rows: (Object.keys(TRADERS) as Trader[]).map((t) => [TRADERS[t], ...tokens.map((x) => plain(s.wallet.accounts[t].balances[x], x))]) },
    { id: 'cowswap', zone: 'A', title: 'CoW Swap, orders',
      rows: newest(s.cowswap.orders as any[], (o) => [TRADERS[o.owner as Trader], `${amount(o.order.sellAmount, o.order.sellToken)} → ${TOKENS[o.order.buyToken]!.symbol}`, o.status], 'none') },

    { id: 'autopilot', zone: 'C', title: 'Autopilot, queues', rows: [
      ['phase', autopilot.phase],
      ['open orders', String(autopilot.openOrders.length)],
      ['auction', autopilot.auction ? `${autopilot.auction.id}, ${autopilot.auction.bids.length} of ${plural(autopilot.auction.invited.length, 'bid')}` : 'none'],
      ['to be settled', autopilot.settling.length ? counted(autopilot.settling.map((x: any) => `auction ${x.auctionId} by ${x.name}`)) : 'none'],
    ] },
    { id: 'postgres', zone: 'C', title: 'Postgres, rows', rows: rowsIn(postgres.tables) },

    { id: 'driver-daisy', zone: 'D', title: 'Solvers', head: ['', 'auctions', 'sent', 'COW earned'],
      rows: awake.map((x) => { const d = s[`driver-${x}`]; return [SOLVER_NAMES[x], String(Object.keys(d.solutions).length), String(d.nonce), units(d.cowEarned, 18, 2)] }) },
    { id: 'pool-indexer', zone: 'D', title: `Pool indexer, as of block ${blockNo(s['pool-indexer'].block)}`,
      rows: s['pool-indexer'].pools.map((p: any) => [p.name, ...Object.entries(p.reserves as Record<string, string>).map(([t, v]) => `${plain(v, t)} ${TOKENS[t]!.symbol}`)]) },

    { id: 'chain', zone: 'E', title: `The chain, block ${blockNo(chain.height)}`, rows: [
      ...(chain.mempool.length ? newest(chain.mempool as any[], (t) => ['waiting', `${t.method} from ${who(t.from)}`], '') : [['waiting', 'nothing']]),
      ['in this block', inBlock.length ? inBlock.map((t: any) => `${t.method}${t.status === 'success' ? '' : ' (refused)'}`).join(', ') : 'nothing'],
    ] },

    { id: 'breaker', zone: 'F', title: 'Circuit breaker, checks', rows: newest(breaker.checks as any[], (c) => [`auction ${c.auctionId}`, who(c.solver), c.verdict ? (c.verdict.valid ? 'kept its promise' : 'broke its promise') : 'checking'], 'none') },
    { id: 'dune', zone: 'F', title: 'Dune, rows', rows: rowsIn(s.dune.tables) },
    { id: 'safe', zone: 'F', title: 'Payout Safe, paid', rows: newest(s.safe.executed as any[], (p) => [who(p.to), amount(p.amount, p.token, 4)], 'nothing yet') },
  ]
}
