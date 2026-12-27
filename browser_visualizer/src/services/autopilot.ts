// The autopilot runs the auctions: it collects open orders, asks every solver for a bid,
// picks the winner, tells it to settle, and writes down what the chain says happened.
import { decodeFunctionResult, encodeFunctionData, type Hex } from 'viem'
import { ACCOUNTS, ALLOWLIST, COW, DAI, SETTLEMENT, USDC, WETH } from '../chain/addresses.ts'
import { allowlistAbi, tokenAbi } from '../chain/evm.ts'
import type { DecodedLog, SettleCall } from '../chain/decode.ts'
import type { Context, Service } from '../kernel/types.ts'
import { arbitrate, feeInBuyToken, type Bid } from './arbitrator.ts'
import { blockNo, amount, driverOf, insert, listing, iso, plural, PROTOCOL_FEE_BPS, SOLVER_NAMES, SOLVERS, take, TWO_SOLVERS, units, update, type Solver, type Statement } from './common.ts'

/** Mainnet's rule: the winner's transaction must land in the very next block. */
export const SUBMISSION_DEADLINE_BLOCKS = 1

/** Wei of ETH for 10^18 atoms of each token, as CoW expresses it. ETH at 3,010 USDC, COW at 0.30 USDC, DAI at 1 USDC. */
export const NATIVE_PRICES: Record<string, string> = {
  [WETH]: (10n ** 18n).toString(),
  [USDC]: ((10n ** 36n) / (3010n * 10n ** 6n)).toString(),
  [COW]: ((10n ** 18n * 30n) / (3010n * 100n)).toString(),
  [DAI]: (10n ** 18n / 3010n).toString(),
}
/** The most a solver can lose for winning an order and not settling it: 0.01% of its volume. */
const penaltyCap = (sellAmount: string, sellToken: string) => ((BigInt(sellAmount) * BigInt(NATIVE_PRICES[sellToken]!)) / 10n ** 18n / 10_000n).toString()

interface Auction { id: number; block: number; orders: any[]; bids: Bid[]; invited: string[]; excluded: string[]; answered: number }
interface Settling { auctionId: number; solver: string; name: string; solutionUid: number; orders: string[]; deadlineBlock: number }
interface State {
  /** Who is asked for bids. In reality, a list in the configuration. */
  drivers: Solver[]
  block: number
  nextAuctionId: number
  phase: 'waiting for orders' | 'loading orders' | 'collecting bids' | 'choosing a winner'
  openOrders: string[]
  auction: Auction | null
  settling: Settling[]
  waiting: Record<number, { step: 'orders' | 'bid' | 'settle'; solver?: Solver; auctionId?: number; solutionUid?: number }>
}

export const autopilot: Service<State> = {
  id: 'autopilot',
  init: (g) => ({ drivers: TWO_SOLVERS, block: g.block, nextAuctionId: 5001, phase: 'waiting for orders', openOrders: [], auction: null, settling: [], waiting: {} }),
  async handle(state, ctx) {
    const { message: m } = ctx
    if (m.kind === 'notify') {
      state.openOrders.push(m.body.payload)
      if (state.phase === 'waiting for orders') {
        loadOrders(state, ctx)
        return ctx.say('Postgres tells the autopilot that an order arrived. It asks for everything that can be traded now.')
      }
      return ctx.say('Another order arrived. It has to wait for the next auction.')
    }
    if (m.kind === 'block') return onBlock(state, ctx)
    if (m.kind === 'timer') return chooseWinner(state, ctx)

    const job = take(state.waiting, m.replyTo)
    if (!job) return
    if (job.step === 'orders') return startAuction(state, ctx, m.body.results[0])
    if (job.step === 'bid') {
      const auction = state.auction!
      const name = SOLVER_NAMES[job.solver!]
      const solutions = (m.body.solutions ?? []) as any[]
      for (const s of solutions) auction.bids.push({ solver: s.submissionAddress, driver: driverOf(job.solver!), solutionId: s.solutionId, orders: s.orders })
      auction.answered++
      const missing = auction.invited.length - auction.answered
      if (missing === 0) ctx.timer(50, 'all bids are in')
      const first = Object.values(solutions[0]?.orders ?? {})[0] as any
      const wait = missing ? ` ${plural(missing, 'bid')} still to come.` : ' All bids are in.'
      return ctx.say(
        first ? `${name} promises ${solutions.map((s) => listing(Object.values(s.orders).map((o: any) => amount(o.executedBuy, o.buyToken)))).join('; and in another solution ')}.${wait}` : `${name} has nothing to offer.${wait}`,
        first ? 'A bid is only a claim about the future. Nobody can check it yet.' : undefined,
      )
    }
    // The driver reports on its transaction.
    const settling = state.settling.find((s) => s.auctionId === job.auctionId && s.solutionUid === job.solutionUid)
    if (!settling) return
    const ok = m.status === 200
    ctx.send('postgres', 'sql', 'UPDATE', {
      ack: false,
      statements: [update('settlement_executions', { auction_id: settling.auctionId, solution_uid: settling.solutionUid }, { end_timestamp: iso(ctx.now), end_block: m.body.blockNumber, outcome: ok ? 'success' : 'revert' })],
    })
    if (!ok) state.settling = state.settling.filter((s) => s !== settling)
    ctx.say(
      ok ? `${settling.name} reports that its transaction went through.` : `${settling.name} reports that its transaction failed: "${m.body.description}". The order is open again.`,
      ok ? undefined : 'You lost nothing but time. The contract undid everything.',
    )
  },
  face: (s) => ({
    doing: s.phase === 'waiting for orders' && s.settling.length ? `waiting for ${s.settling[0]!.name} to settle` : s.phase,
    facts: [
      ['block', String(s.block)], ['open orders', String(s.openOrders.length)],
      ['auction', s.auction ? `#${s.auction.id}, ${s.auction.answered} of ${s.auction.invited.length} bids` : 'none running'],
      ...s.settling.map((x): [string, string] => [`#${x.auctionId} due by`, `block ${blockNo(x.deadlineBlock)}`]),
    ],
  }),
}

function loadOrders(state: State, ctx: Context) {
  const statement: Statement = {
    op: 'query', query: 'solvable_orders', params: { now: Math.floor(ctx.now / 1000) },
    sql: 'SELECT * FROM orders o WHERE true_valid_to >= $1 AND cancellation_timestamp IS NULL AND NOT EXISTS (SELECT 1 FROM trades t WHERE t.order_uid = o.uid)',
  }
  state.waiting[ctx.send('postgres', 'sql', 'SELECT', { ack: true, statements: [statement] })] = { step: 'orders' }
  state.phase = 'loading orders'
}

async function startAuction(state: State, ctx: Context, rows: any[]) {
  const busy = new Set(state.settling.flatMap((s) => s.orders))
  const orders: any[] = []
  const funds = new Map<string, bigint>()
  let broke = 0
  for (const o of rows.filter((x) => !busy.has(x.uid))) {
    // An order whose owner can no longer pay would only make a settlement fail.
    const purse = `${o.owner} ${o.sell_token}`
    if (!funds.has(purse)) {
      const { data } = await ctx.read('can the owner still pay?', { to: o.sell_token, data: encodeFunctionData({ abi: tokenAbi, functionName: 'balanceOf', args: [o.owner] }) })
      funds.set(purse, decodeFunctionResult({ abi: tokenAbi, functionName: 'balanceOf', data: data as Hex }) as bigint)
    }
    const left = funds.get(purse)! - BigInt(o.sell_amount)
    if (left < 0n) { broke++; continue }
    funds.set(purse, left)
    orders.push(o)
  }
  state.openOrders = rows.map((o) => o.uid)
  if (!orders.length) {
    state.phase = 'waiting for orders'
    return ctx.say(broke ? `${plural(broke, 'order')} cannot be paid for any more. Nothing else needs an auction.` : 'No order needs an auction right now.')
  }
  const id = state.nextAuctionId++
  const auction: Auction = {
    id, block: state.block, bids: [], invited: [], excluded: [], answered: 0,
    orders: orders.map((o) => ({
      uid: o.uid, sellToken: o.sell_token, buyToken: o.buy_token, sellAmount: o.sell_amount, buyAmount: o.buy_amount,
      created: String(Math.floor(Date.parse(o.creation_timestamp) / 1000)), validTo: o.true_valid_to, kind: o.kind, receiver: o.receiver, owner: o.owner,
      partiallyFillable: false, executed: '0', preInteractions: [], postInteractions: [], sellTokenBalance: 'erc20', buyTokenBalance: 'erc20', class: 'limit',
      appData: o.app_data, signingScheme: 'eip712', signature: o.signature, protocolFees: [{ kind: 'volume', factor: Number(PROTOCOL_FEE_BPS) / 10_000 }],
      penaltyCapNative: penaltyCap(o.sell_amount, o.sell_token),
    })),
  }
  const request = {
    id, orders: auction.orders, deadline: iso(ctx.now + 9000), surplusCapturingJitOrderOwners: [],
    tokens: Object.entries(NATIVE_PRICES).map(([address, price]) => ({ address, price, trusted: true })),
  }
  for (const solver of state.drivers) {
    const name = SOLVER_NAMES[solver]
    const allowed = await ctx.read(`is ${name} an approved solver?`, {
      to: ALLOWLIST, data: encodeFunctionData({ abi: allowlistAbi, functionName: 'isSolver', args: [ACCOUNTS[solver].address] }),
    })
    if (!decodeFunctionResult({ abi: allowlistAbi, functionName: 'isSolver', data: allowed.data as Hex })) {
      auction.excluded.push(name)
      continue
    }
    auction.invited.push(name)
    state.waiting[ctx.send(driverOf(solver), 'http', 'POST /solve', request)] = { step: 'bid', solver }
  }
  ctx.send('postgres', 'sql', 'INSERT', { ack: false, statements: [insert('auctions', { id, json: { block: state.block, orders: auction.orders.map((o) => o.uid) } })] })
  state.auction = auction
  state.phase = auction.invited.length ? 'collecting bids' : 'waiting for orders'
  const who = auction.excluded.length ? ` ${auction.excluded.join(' and ')} is no longer on the allowlist and is left out.` : ''
  ctx.milestone('The auction opens')
  ctx.say(`Auction ${id} opens with ${plural(orders.length, 'order')}. The autopilot asks ${listing(auction.invited)} for a bid.${who}`, 'Every solver receives the same auction at the same moment, and none sees the bids of the others.')
}

function chooseWinner(state: State, ctx: Context) {
  const auction = state.auction!
  const { ranked, referenceScores, unfair, discarded } = arbitrate(auction.bids, NATIVE_PRICES)
  state.auction = null
  state.phase = 'waiting for orders'
  if (!ranked.length) return ctx.say('No usable bid. The orders stay open for the next auction.')

  const deadline = state.block + SUBMISSION_DEADLINE_BLOCKS
  const winners = ranked.filter((b) => b.isWinner)
  const tokens = Object.keys(NATIVE_PRICES)
  ctx.send('postgres', 'sql', 'INSERT', {
    ack: false,
    statements: [
      insert('competition_auctions', {
        id: auction.id, block: auction.block, deadline, order_uids: auction.orders.map((o) => o.uid), price_tokens: tokens, price_values: tokens.map((t) => NATIVE_PRICES[t]),
        surplus_capturing_jit_order_owners: [], penalty_caps_native: auction.orders.map((o) => o.penaltyCapNative),
      }),
      insert('proposed_solutions', ...[...ranked, ...unfair].map((b, uid) => ({ auction_id: auction.id, uid, id: b.solutionId, solver: b.solver, is_winner: b.isWinner, filtered_out: unfair.includes(b), score: b.score, price_tokens: [], price_values: [] }))),
      insert('proposed_trade_executions', ...[...ranked, ...unfair].flatMap((b, uid) => Object.entries(b.orders).map(([order_uid, o]) => ({ auction_id: auction.id, solution_uid: uid, order_uid, executed_sell: o.executedSell, executed_buy: o.executedBuy })))),
      insert('reference_scores', ...Object.entries(referenceScores).map(([solver, reference_score]) => ({ auction_id: auction.id, solver, reference_score }))),
      insert('settlement_executions', ...winners.map((b) => ({ auction_id: auction.id, solver: b.solver, solution_uid: ranked.indexOf(b), start_timestamp: iso(ctx.now), end_timestamp: null, start_block: state.block, end_block: null, deadline_block: deadline, outcome: null }))),
    ],
  })
  for (const winner of winners) {
    const solver = SOLVERS.find((s) => driverOf(s) === winner.driver)!
    const id = ctx.send(winner.driver, 'http', 'POST /settle', { solutionId: winner.solutionId, submissionDeadlineLatestBlock: deadline, auctionId: auction.id })
    state.waiting[id] = { step: 'settle', solver, auctionId: auction.id, solutionUid: ranked.indexOf(winner) }
    state.settling.push({ auctionId: auction.id, solver: winner.solver, name: SOLVER_NAMES[solver], solutionUid: ranked.indexOf(winner), orders: Object.keys(winner.orders), deadlineBlock: deadline })
  }
  const nameOf = (driver: string) => SOLVER_NAMES[SOLVERS.find((s) => driverOf(s) === driver)!]
  const scores = ranked.map((b) => `${nameOf(b.driver)} ${units(b.score, 18, 5)}`).join(', ')
  const dropped = discarded.length ? ` ${discarded.map((d) => nameOf(d.bid.driver)).join(', ')} bid below the limit and was dropped.` : ''
  const thrown = unfair.length ? ` ${plural(unfair.length, 'bid')} on several pairs thrown out: one side would do better on its own.` : ''
  const champions = [...new Set(winners.map((w) => nameOf(w.driver)))]
  const several = winners.length > champions.length ? ` with ${plural(winners.length, 'solution')}` : ''
  ctx.milestone('The best bid wins')
  ctx.say(
    `${listing(champions)} ${champions.length > 1 ? 'win' : 'wins'} the auction${several} and must settle by block ${blockNo(deadline)}. Scores in ETH: ${scores}.${dropped}${thrown}`,
    winners.length > 1 ? 'Several bids can win together, as long as no two of them serve the same token pair in the same direction.' : 'The highest score wins. A score is what users gain beyond their minimum, plus the protocol fee, going by what the solver promised.',
  )
}

/** The chain is the judge of what really happened. The autopilot copies its verdict into the database. */
function onBlock(state: State, ctx: Context) {
  const { number, settlements } = ctx.message.body as { number: number; settlements: { txHash: string; gasUsed: string; call: SettleCall; logs: DecodedLog[] }[] }
  state.block = number
  const statements: Statement[] = []
  const notes: string[] = []
  for (const { txHash, gasUsed, call, logs } of settlements) {
    const settled = logs.find((l) => l.address === SETTLEMENT && l.event === 'Settlement')!
    const trades = logs.filter((l) => l.address === SETTLEMENT && l.event === 'Trade')
    const mine = state.settling.find((s) => s.auctionId === call.auctionId && s.solver === settled.args.solver && s.orders.includes(trades[0]?.args.orderUid))
    statements.push(
      insert('settlements', { block_number: number, log_index: settled.logIndex, solver: settled.args.solver, tx_hash: txHash, auction_id: call.auctionId, solution_uid: mine?.solutionUid ?? null, gas_used: gasUsed, effective_gas_price: '0' }),
      insert('trades', ...trades.map((t) => ({ block_number: number, log_index: t.logIndex, order_uid: t.args.orderUid, sell_amount: t.args.sellAmount, buy_amount: t.args.buyAmount, fee_amount: t.args.feeAmount, gas_cost: '0' }))),
      insert('order_execution', ...trades.map((t) => ({
        order_uid: t.args.orderUid, auction_id: call.auctionId, executed_fee: '0', executed_fee_token: t.args.sellToken, block_number: number,
        protocol_fee_tokens: [t.args.buyToken], protocol_fee_amounts: [feeInBuyToken(BigInt(t.args.buyAmount)).toString()],
      }))),
    )
    const uids = trades.map((t) => t.args.orderUid)
    state.openOrders = state.openOrders.filter((u) => !uids.includes(u))
    state.settling = state.settling.filter((s) => s !== mine)
    notes.push(`sees auction ${call.auctionId} settled in block ${blockNo(number)} and files ${plural(trades.length, 'trade')}`)
  }
  for (const late of state.settling.filter((s) => s.deadlineBlock <= number)) {
    statements.push(update('settlement_executions', { auction_id: late.auctionId, solution_uid: late.solutionUid }, { end_timestamp: iso(ctx.now), end_block: number, outcome: 'timeout' }))
    state.settling = state.settling.filter((s) => s !== late)
    notes.push(`gives up on ${late.name}, which missed block ${blockNo(late.deadlineBlock)}`)
  }
  if (statements.length) ctx.send('postgres', 'sql', 'INSERT', { ack: false, statements })
  if (state.phase === 'waiting for orders' && state.openOrders.length) {
    loadOrders(state, ctx)
    notes.push(`still has ${plural(state.openOrders.length, 'open order')} and starts over`)
  }
  if (settlements.length) ctx.milestone('Everyone reads the result')
  ctx.say(
    notes.length ? `The autopilot ${notes.join('. It ')}.` : `Block ${blockNo(number)} holds nothing for the autopilot.`,
    settlements.length ? 'It records that the trade happened and how much moved. It does not compare that with the promise.' : undefined,
  )
}
