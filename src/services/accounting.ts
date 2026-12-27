// After the trade: analytics and paying the solvers.
//
// CoW does this weekly. Here a "week" lasts three blocks, so that you can watch it.
import { encodeFunctionData, type Hex } from 'viem'
import { ACCOUNTS, COW, LABELS } from '../chain/addresses.ts'
import { tokenAbi } from '../chain/evm.ts'
import type { Service } from '../kernel/types.ts'
import { NATIVE_PRICES } from './autopilot.ts'
import { blockNo, amount, plural, SOLVER_NAMES, SOLVERS, units } from './common.ts'
import { BLOCK_MS, type MinedTx } from './chain.ts'
import { signTransaction } from './solvers.ts'

export const PERIOD_BLOCKS = 3
/** Late enough that everyone has dealt with the period's last block. */
export const PERIOD_MS = PERIOD_BLOCKS * BLOCK_MS + 4000

/** Dune: the chain as tables. It only ever sees what is public on-chain. */
const dune: Service<{ tables: Record<string, any[]> }> = {
  id: 'dune',
  init: () => ({ tables: { transactions: [], gpv2_trades: [], gpv2_settlements: [], erc20_transfers: [], solver_changes: [] } }),
  handle(state, ctx) {
    const { message: m } = ctx
    const t = state.tables
    if (m.kind === 'block') {
      for (const tx of m.body.transactions as MinedTx[]) {
        const row = { block_number: m.body.number, tx_hash: tx.txHash }
        t.transactions!.push({ ...row, from: tx.from, to: tx.to, success: tx.status === 'success', gas_used: tx.gasUsed })
        for (const l of tx.logs) {
          if (l.event === 'Trade') t.gpv2_trades!.push({ ...row, ...l.args })
          if (l.event === 'Settlement') t.gpv2_settlements!.push({ ...row, solver: l.args.solver })
          if (l.event === 'Transfer') t.erc20_transfers!.push({ ...row, token: l.address, ...l.args })
          if (l.event === 'SolverRemoved' || l.event === 'SolverAdded') t.solver_changes!.push({ ...row, event: l.event, solver: l.args.solver })
        }
      }
      return ctx.say(`Dune copies block ${blockNo(m.body.number)} into its tables.`, 'Dune sees what was delivered. The bids never touch the chain, so the promise is missing here.')
    }
    const { from, to } = m.body
    const inPeriod = (r: any) => r.block_number > from && r.block_number <= to
    const removed = new Set<string>()
    for (const c of t.solver_changes!) c.event === 'SolverRemoved' ? removed.add(c.solver) : removed.delete(c.solver)
    ctx.reply({ rows: SOLVERS.map((s) => ACCOUNTS[s].address.toLowerCase()).map((solver) => ({ solver, settlements: t.gpv2_settlements!.filter((r) => inPeriod(r) && r.solver === solver).length, on_allowlist: !removed.has(solver) })) })
    ctx.say('Dune runs the weekly query over its tables.')
  },
  face: (s) => ({ doing: s.tables.transactions!.length ? `${plural(s.tables.transactions!.length, 'transaction')} indexed` : 'empty tables', facts: Object.entries(s.tables).map(([k, v]) => [k, String(v.length)]) }),
}

interface SchedulerState { periodStart: number; block: number; onchain: any[] | null; scores: any[] | null; asked: Record<number, 'dune' | 'postgres'>; periods: number }
const scheduler: Service<SchedulerState> = {
  id: 'scheduler',
  init: (g) => ({ periodStart: g.block, block: g.block, onchain: null, scores: null, asked: {}, periods: 0 }),
  handle(state, ctx) {
    const { message: m } = ctx
    if (m.kind === 'timer') {
      const from = state.periodStart
      const to = from + PERIOD_BLOCKS
      state.block = to
      state.asked = {
        [ctx.send('dune', 'http', 'run query: weekly settlements', { from, to })]: 'dune',
        [ctx.send('postgres', 'sql', 'SELECT', {
          ack: true,
          statements: [{ op: 'query', query: 'scores_by_block_range', params: { from, to }, sql: 'SELECT … FROM competition_auctions JOIN proposed_solutions JOIN reference_scores LEFT JOIN settlements WHERE block >= $1 AND block < $2' }],
        })]: 'postgres',
      }
      ctx.timer(PERIOD_BLOCKS * BLOCK_MS, 'the week is over')
      return ctx.say(`The accounting week ends at block ${blockNo(to)}. The scheduler collects what is needed to pay the solvers.`, 'A real week, Tuesday to Tuesday. Here it lasts three blocks.')
    }
    const source = state.asked[m.replyTo!]
    if (source === 'dune') state.onchain = m.body.rows
    if (source === 'postgres') state.scores = m.body.results[0]
    if (!state.onchain || !state.scores) return ctx.say(`The scheduler has the ${source === 'dune' ? 'on-chain' : 'auction'} side of the week.`)
    const { onchain, scores } = state
    const period = { from: state.periodStart, to: state.block }
    Object.assign(state, { periodStart: state.block, onchain: null, scores: null, asked: {}, periods: state.periods + 1 })
    if (!scores.length) return ctx.say('Nothing was auctioned this week. There is nobody to pay.')
    ctx.send('analytics-db', 'sql', 'INSERT', { period, onchain, scores })
    ctx.say('The scheduler joins on-chain facts with auction scores and loads them into the analytics database.')
  },
  face: (s) => ({ doing: Object.keys(s.asked).length ? 'collecting the week' : `next run at block ${blockNo(s.periodStart + PERIOD_BLOCKS)}`, facts: [['weeks closed', String(s.periods)]] }),
}

const analyticsDb: Service<{ tables: { weekly_scores: any[]; weekly_onchain: any[] } }> = {
  id: 'analytics-db',
  init: () => ({ tables: { weekly_scores: [], weekly_onchain: [] } }),
  handle(state, ctx) {
    const { period, onchain, scores } = ctx.message.body
    state.tables.weekly_onchain.push(...onchain.map((r: any) => ({ period, ...r })))
    state.tables.weekly_scores.push(...scores.map((r: any) => ({ period, ...r })))
    ctx.send('payouts', 'sql', 'weekly numbers', { period, onchain, scores })
    ctx.say(`The analytics database stores ${plural(scores.length, 'auction')} for this week.`)
  },
  face: (s) => ({ doing: plural(s.tables.weekly_scores.length, 'auction'), facts: [['weekly_scores', String(s.tables.weekly_scores.length)], ['weekly_onchain', String(s.tables.weekly_onchain.length)]] }),
}

export interface PayoutLine { solver: string; auctions: number; rawEth: string; cappedEth: string; cow: string; note: string }
const sum = (values: (string | bigint)[]): bigint => values.reduce<bigint>((s, v) => s + BigInt(v), 0n)
const min = (a: bigint, b: bigint) => (a < b ? a : b)
const max = (a: bigint, b: bigint) => (a > b ? a : b)

/**
 * CoW's performance reward, per auction the solver won: what the auction was worth, minus what it
 * would have been worth without this solver. At most half the protocol fee it brought in; at
 * least minus the penalty cap of the orders it won and failed to settle. A solver can win one
 * auction with several solutions, and only some of them may have settled.
 */
export function rewards(scores: any[], onchain: any[]): PayoutLine[] {
  return SOLVERS.map((s) => {
    const solver = ACCOUNTS[s].address.toLowerCase()
    let raw = 0n
    let capped = 0n
    const won = scores.filter((a) => a.winners.some((w: any) => w.solver === solver))
    for (const a of won) {
      const total = sum(a.winners.map((w: any) => w.score))
      const mine = a.winners.filter((w: any) => w.solver === solver)
      const kept = new Set(a.settlements.filter((x: any) => x.solver === solver && x.block_number <= a.auction.deadline).map((x: any) => x.solution_uid))
      const missed = sum(mine.filter((w: any) => !kept.has(w.uid)).map((w: any) => w.score))
      const reference = BigInt(a.reference_scores.find((r: any) => r.solver === solver)?.reference_score ?? 0)
      const ordersOf = (won: any[]) => a.proposed.filter((p: any) => won.some((w) => w.uid === p.solution_uid)).map((p: any) => p.order_uid)
      const settled = ordersOf(mine.filter((w: any) => kept.has(w.uid)))
      const fee = sum(a.executions.filter((e: any) => settled.includes(e.order_uid)).flatMap((e: any) => e.protocol_fee_tokens.map((t: string, i: number) => (BigInt(e.protocol_fee_amounts[i]) * BigInt(NATIVE_PRICES[t]!)) / 10n ** 18n)))
      const penalty = sum(ordersOf(mine.filter((w: any) => !kept.has(w.uid))).map((uid: string) => a.auction.penalty_caps_native[a.auction.order_uids.indexOf(uid)]))
      const reward = total - reference - missed
      raw += reward
      capped += max(min(reward, fee / 2n), -penalty)
    }
    const cow = capped > 0n ? (capped * 10n ** 18n) / BigInt(NATIVE_PRICES[COW]!) : 0n
    const barred = onchain.some((r) => r.solver === solver && !r.on_allowlist)
    return {
      solver, auctions: won.length, rawEth: raw.toString(), cappedEth: capped.toString(), cow: barred ? '0' : cow.toString(),
      note: barred ? 'removed by the circuit breaker, so held back for a person to decide' : capped < 0n ? 'owes a penalty for not settling' : won.length ? 'to be paid' : 'won nothing',
    }
  })
}

const payouts: Service<{ weeks: { period: any; lines: PayoutLine[] }[] }> = {
  id: 'payouts',
  init: () => ({ weeks: [] }),
  handle(state, ctx) {
    const { period, scores, onchain } = ctx.message.body
    const lines = rewards(scores, onchain)
    state.weeks.push({ period, lines })
    const pay = lines.filter((l) => l.cow !== '0')
    if (pay.length) ctx.send('safe', 'http', 'propose transfers', { transfers: pay.map((l) => ({ to: l.solver, token: COW, amount: l.cow })) })
    const say = lines.filter((l) => l.auctions).map((l) => {
      const name = LABELS[l.solver]
      if (l.cow !== '0') return `${name} earned ${units(l.cappedEth, 18, 6)} ETH, paid as ${amount(l.cow, COW, 4)}`
      return `${name} gets nothing: ${l.note}`
    })
    ctx.milestone('The week ends, rewards are worked out')
    ctx.say(`${say.join('. ')}.`, pay.length ? 'The reward is how much better the auction went because this solver took part, capped at half the protocol fee.' : undefined)
  },
  face: (s) => {
    const last = s.weeks.at(-1)
    return { doing: last ? 'week settled' : 'waits for the week to end', facts: last ? last.lines.map((l) => [LABELS[l.solver]!, l.cow === '0' ? l.note : amount(l.cow, COW, 4)]) : [] }
  },
}

const safe: Service<{ nonce: number; executed: any[] }> = {
  id: 'safe',
  init: () => ({ nonce: 0, executed: [] }),
  async handle(state, ctx) {
    const { transfers } = ctx.message.body
    for (const t of transfers) {
      const raw = await signTransaction(ctx, ACCOUNTS.safe, state.nonce++, t.token, encodeFunctionData({ abi: tokenAbi, functionName: 'transfer', args: [t.to as Hex, BigInt(t.amount)] }))
      ctx.send('chain', 'rpc', 'eth_sendRawTransaction', { raw, method: 'transfer', from: ACCOUNTS.safe.address.toLowerCase(), to: t.token }, { delay: 300 })
      state.executed.push(t)
    }
    ctx.say(`Enough owners of the Safe sign. ${plural(transfers.length, 'transfer')} of COW goes to the chain.`)
  },
  face: (s) => ({ doing: s.executed.length ? plural(s.executed.length, 'payout') : 'waits for signatures', facts: s.executed.slice(-3).map((t) => [SOLVER_NAMES[SOLVERS.find((x) => ACCOUNTS[x].address.toLowerCase() === t.to)!], amount(t.amount, COW, 4)]) }),
}

export const accountingServices: Service[] = [dune, scheduler, analyticsDb, payouts, safe]
