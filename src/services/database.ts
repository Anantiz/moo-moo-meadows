// Postgres, as JSON tables. Table and column names are CoW's (`database/README.md` in
// cowprotocol/services). A few columns nobody uses here are left out.
import type { Service } from '../kernel/types.ts'
import { plural, type Statement } from './common.ts'

type Row = Record<string, any>
interface DbState { tables: Record<string, Row[]>; statements: number }

const TABLES = [
  'app_data', 'quotes', 'orders', 'order_quotes', 'auctions', 'competition_auctions', 'proposed_solutions',
  'proposed_trade_executions', 'reference_scores', 'settlement_executions', 'settlements', 'trades', 'order_execution',
]

/** The joins the services need. Each names the SQL it stands for; the services send that text along. */
const QUERIES: Record<string, (t: Record<string, Row[]>, p: Row) => any> = {
  solvable_orders: (t, p) => t.orders!.filter((o) => o.true_valid_to >= p.now && !t.trades!.some((x) => x.order_uid === o.uid)),
  order_with_trades: (t, p) => {
    const order = t.orders!.find((o) => o.uid === p.uid)
    return order ? { order, trades: t.trades!.filter((x) => x.order_uid === p.uid) } : null
  },
  competition_by_tx: (t, p) => {
    const settlement = t.settlements!.find((s) => s.tx_hash === p.tx_hash)
    if (!settlement) return null
    const of = (name: string) => t[name]!.filter((r) => r.auction_id === settlement.auction_id)
    return {
      settlement,
      auction: t.competition_auctions!.find((a) => a.id === settlement.auction_id),
      solutions: of('proposed_solutions'),
      executions: of('proposed_trade_executions'),
      reference_scores: of('reference_scores'),
    }
  },
  scores_by_block_range: (t, p) =>
    t.competition_auctions!.filter((a) => a.block >= p.from && a.block < p.to).map((a) => ({
      auction: a,
      winners: t.proposed_solutions!.filter((s) => s.auction_id === a.id && s.is_winner),
      reference_scores: t.reference_scores!.filter((s) => s.auction_id === a.id),
      settlements: t.settlements!.filter((s) => s.auction_id === a.id),
      proposed: t.proposed_trade_executions!.filter((s) => s.auction_id === a.id),
      executions: t.order_execution!.filter((s) => s.auction_id === a.id),
    })),
}

export const postgres: Service<DbState> = {
  id: 'postgres',
  init: () => ({ tables: Object.fromEntries(TABLES.map((t) => [t, []])), statements: 0 }),
  handle(state, ctx) {
    const { statements, ack } = ctx.message.body as { statements: Statement[]; ack: boolean }
    const results: any[] = []
    const wrote: string[] = []
    for (const s of statements) {
      state.statements++
      if (s.op === 'insert') {
        const table = state.tables[s.table]
        if (!table) throw new Error(`no table ${s.table}`)
        table.push(...s.rows)
        wrote.push(`stores ${plural(s.rows.length, 'row')} into ${s.table}`)
        results.push({ inserted: s.rows.length })
        if (s.table === 'orders')
          for (const row of s.rows) ctx.send('autopilot', 'notify', 'NOTIFY new_order', { channel: 'new_order', payload: row.uid })
      } else if (s.op === 'update') {
        const hit = state.tables[s.table]!.filter((r) => Object.entries(s.where).every(([k, v]) => r[k] === v))
        hit.forEach((r) => Object.assign(r, s.set))
        wrote.push(`updates ${plural(hit.length, 'row')} of ${s.table}`)
        results.push({ updated: hit.length })
      } else {
        results.push(QUERIES[s.query]!(state.tables, s.params))
      }
    }
    if (ack) ctx.reply({ results })
    const notified = statements.some((s) => s.op === 'insert' && s.table === 'orders')
    if (wrote.length) ctx.say(`Postgres ${wrote.join(', ')}.`, notified ? 'Storing an order also wakes the autopilot. The order book never talks to it directly.' : undefined)
    else {
      const found = results.flat().filter((r) => r !== null).length
      ctx.say(`Postgres answers a query with ${plural(found, 'result')}.`)
    }
  },
  face: (s) => {
    const filled = Object.entries(s.tables).filter(([, rows]) => rows.length)
    return {
      doing: filled.length ? plural(filled.reduce((n, [, r]) => n + r.length, 0), 'row') : 'empty tables',
      facts: filled.map(([name, rows]) => [name, String(rows.length)]),
    }
  },
}
