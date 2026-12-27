// After the trade: the circuit breaker, which compares promise and delivery.
// CoW's own circuit breaker service is private. What it fetches and what it does with a verdict
// is reconstructed here from the README of its public validation library. The verdict itself is
// that library's, run unchanged.
import { encodeFunctionData, type Hex } from 'viem'
import { ACCOUNTS, ALLOWLIST, LABELS, SETTLEMENT } from '../chain/addresses.ts'
import { allowlistAbi } from '../chain/evm.ts'
import type { DecodedLog, SettleCall } from '../chain/decode.ts'
import type { Service } from '../kernel/types.ts'
import type { Validator, Verdict } from '../validator/bridge.ts'
import { amount, listing, plural, short, take } from './common.ts'
import { signTransaction } from './solvers.ts'

export interface Check {
  auctionId: number
  txHash: string
  solver: string
  buyToken: string
  promised: string | null
  delivered: string
  /** The two numbers above are the first of these. */
  trades: { uid: string; owner: string; buyToken: string; promised: string | null; delivered: string }[]
  verdict: Verdict | null
}
interface BreakerState {
  checks: Check[]
  removed: string[]
  nonce: number
  waiting: Record<number, { step: 'competition' | 'verdict'; onchain: any }>
}

export const breaker: Service<BreakerState> = {
  id: 'breaker',
  init: () => ({ checks: [], removed: [], nonce: 0, waiting: {} }),
  async handle(state, ctx) {
    const { message: m } = ctx
    if (m.kind === 'block') {
      const { txHash, call, logs } = m.body.settlement as { txHash: string; call: SettleCall; logs: DecodedLog[] }
      const mine = logs.filter((l) => l.address === SETTLEMENT)
      const solver = mine.find((l) => l.event === 'Settlement')!.args.solver
      // The contract emits one Trade event per trade in the calldata, in the same order.
      const trades = mine.filter((l) => l.event === 'Trade').map((l, i) => ({
        order_uid: l.args.orderUid, sell_amount: l.args.sellAmount, buy_amount: l.args.buyAmount, owner: l.args.owner,
        sell_token: l.args.sellToken, buy_token: l.args.buyToken, limit_sell_amount: call.trades[i]!.sellAmount, limit_buy_amount: call.trades[i]!.buyAmount, kind: 'sell',
      }))
      const onchain = { auction_id: call.auctionId, tx_hash: txHash, block_number: m.body.number, solver, trades, hook_candidates: { pre_hooks: [], post_hooks: [] } }
      const [first] = trades
      state.checks.push({ auctionId: call.auctionId, txHash, solver, buyToken: first!.buy_token, promised: null, delivered: first!.buy_amount, verdict: null,
        trades: trades.map((t) => ({ uid: t.order_uid, owner: t.owner, buyToken: t.buy_token, promised: null, delivered: t.buy_amount })) })
      state.waiting[ctx.send('orderbook', 'http', 'GET /api/v2/solver_competition/by_tx_hash/{tx_hash}', { tx_hash: txHash })] = { step: 'competition', onchain }
      return ctx.say(
        `The circuit breaker notices the settlement of auction ${call.auctionId}. On-chain, ${trades.length > 1 ? listing(trades.map((t) => `${LABELS[t.owner]} got ${amount(t.buy_amount, t.buy_token)}`)) : `the user got ${amount(first!.buy_amount, first!.buy_token)}`}. It asks what had been promised.`,
        'Until now, nobody has compared the two numbers.',
      )
    }
    const job = take(state.waiting, m.replyTo)
    if (!job) return
    const check = state.checks.find((c) => c.txHash === job.onchain.tx_hash)!
    if (job.step === 'competition') {
      if (m.status !== 200) return ctx.say('No auction is known for this settlement. A person would have to look at it.')
      const winner = m.body.solutions.find((s: any) => s.isWinner && s.txHash)
      const offchain = {
        auction_id: m.body.auctionId, solver: winner?.solverAddress ?? '0x', tx_hash: winner?.txHash ?? '0x',
        trades: (winner?.orders ?? []).map((o: any) => ({ order_uid: o.id, sell_amount: o.sellAmount, buy_amount: o.buyAmount, already_executed_amount: '0' })),
        order_hooks: {}, // no order in this version of the world asks for hooks
      }
      for (const t of check.trades) t.promised = winner?.orders.find((o: any) => o.id === t.uid)?.buyAmount ?? null
      check.promised = check.trades[0]!.promised
      state.waiting[ctx.send('validator', 'http', 'inspect', { onchain: job.onchain, offchain })] = { step: 'verdict', onchain: job.onchain }
      return ctx.say(`Promised: ${listing(check.trades.map((t) => (t.promised ? amount(t.promised, t.buyToken) : 'nothing')))}. Delivered: ${listing(check.trades.map((t) => amount(t.delivered, t.buyToken)))}. The breaker hands both to CoW's validator.`)
    }
    const verdict = (check.verdict = m.body as Verdict)
    const name = LABELS[check.solver] ?? short(check.solver)
    ctx.milestone('The circuit breaker compares')
    if (verdict.valid) return ctx.say(`${name} kept its promise. Nothing to do.`)
    state.removed.push(check.solver)
    const data = encodeFunctionData({ abi: allowlistAbi, functionName: 'removeSolver', args: [check.solver as Hex] })
    const raw = await signTransaction(ctx, ACCOUNTS.breaker, state.nonce++, ALLOWLIST, data)
    ctx.send('chain', 'rpc', 'eth_sendRawTransaction', { raw, method: 'removeSolver', from: ACCOUNTS.breaker.address.toLowerCase(), to: ALLOWLIST }, { site: 'allowlist', delay: 300 })
    const gaps = check.trades.map((t) => ({ t, by: t.promised ? BigInt(t.promised) - BigInt(t.delivered) : 0n })).filter((x) => x.by !== 0n)
    ctx.say(
      `The circuit breaker trips: ${name} delivered ${listing(gaps.map((x) => amount(x.by, x.t.buyToken))) || 'something'} less than it promised. It orders the solver's removal.`,
      'The trade itself stands. The contract had nothing against it. What the solver broke is a rule of the auction, and only this check catches it.',
    )
  },
  face: (s) => {
    const last = s.checks.at(-1)
    return {
      doing: !last ? 'watching the chain' : !last.verdict ? 'checking a settlement' : last.verdict.valid ? 'all promises kept' : `caught ${LABELS[last.solver]}`,
      facts: [
        ['settlements checked', String(s.checks.length)], ['solvers removed', String(s.removed.length)],
        ...(last ? [['promised', last.promised ? amount(last.promised, last.buyToken) : '?'], ['delivered', amount(last.delivered, last.buyToken)]] as [string, string][] : []),
      ],
    }
  },
}

interface ValidatorState { inspected: number; last: { auctionId: number; verdict: Verdict } | null }
export const makeValidator = (validator: Pick<Validator, 'inspect'>): Service<ValidatorState> => ({
  id: 'validator',
  init: () => ({ inspected: 0, last: null }),
  async handle(state, ctx) {
    const verdict = await validator.inspect(ctx.message.body)
    state.inspected++
    state.last = { auctionId: ctx.message.body.onchain.auction_id, verdict }
    ctx.reply(verdict)
    const failed = Object.entries(verdict.checks).filter(([, ok]) => !ok).map(([name]) => name)
    ctx.say(
      verdict.valid ? "CoW's validator finds the settlement valid. All four checks pass." : `CoW's validator rejects the settlement: ${failed.join(', ')} failed.`,
      'This is CoW\'s published library, running unchanged. It knows only the two sets of numbers it was handed.',
    )
  },
  face: (s) => ({
    doing: !s.last ? 'nothing to inspect yet' : s.last.verdict.valid ? 'last verdict: valid' : 'last verdict: invalid',
    facts: [['inspected', plural(s.inspected, 'settlement')], ...Object.entries(s.last?.verdict.checks ?? {}).map(([k, v]): [string, string] => [k, v ? 'pass' : 'FAIL'])],
  }),
})
