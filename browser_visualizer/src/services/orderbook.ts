// The order book API: quotes, orders, and what happened in past auctions.
import { decodeFunctionResult, encodeFunctionData, recoverTypedDataAddress, type Hex } from 'viem'
import { LABELS, SETTLEMENT, traderOf } from '../chain/addresses.ts'
import { tokenAbi } from '../chain/evm.ts'
import { envelope, type Envelope, type Service } from '../kernel/types.ts'
import {
  amount, driverOf, insert, iso, orderTypedData, orderUid, plural, PROTOCOL_FEE_BPS, short, SOLVER_NAMES, take, TWO_SOLVERS,
  type OrderData, type Solver, type Statement,
} from './common.ts'

const RELAYER = '0xc92e8bdf79f0507f65a392b0ab4667716bfe0110'

interface QuoteJob { client: Envelope; request: any; quoteId: number; answers: { solver: string; name: string; buyAmount: string }[]; asked: number }
interface State {
  /** Whom to ask for quotes. In reality, a list in the configuration. */
  drivers: Solver[]
  nextQuoteId: number
  quoting: Record<string, QuoteJob>
  waiting: Record<number, { step: 'quote' | 'insert' | 'status' | 'competition'; client?: Envelope; uid?: string; quoteId?: number; solver?: string }>
}
const query = (name: string, params: Record<string, any>, sql: string): Statement => ({ op: 'query', query: name, params, sql })

export const orderbook: Service<State> = {
  id: 'orderbook',
  init: () => ({ drivers: TWO_SOLVERS, nextQuoteId: 1, quoting: {}, waiting: {} }),
  async handle(state, ctx) {
    const { message: m } = ctx
    const sql = (...statements: Statement[]) => ctx.send('postgres', 'sql', statements[0]!.sql.split(' ')[0]!, { statements, ack: true })

    if (m.name === 'POST /api/v1/quote' && m.kind === 'http') {
      const quoteId = state.nextQuoteId++
      state.quoting[quoteId] = { client: envelope(m), request: m.body, quoteId, answers: [], asked: state.drivers.length }
      for (const solver of state.drivers) {
        const id = ctx.send(driverOf(solver), 'http', 'GET /quote', {
          sellToken: m.body.sellToken, buyToken: m.body.buyToken, kind: 'sell', amount: m.body.sellAmountBeforeFee,
          deadline: iso(ctx.now + 3000), priceQuality: 'optimal', quoteId,
        })
        state.waiting[id] = { step: 'quote', quoteId, solver: SOLVER_NAMES[solver] }
      }
      return ctx.say(`The order book passes the question to every solver: what would you give for ${amount(m.body.sellAmountBeforeFee, m.body.sellToken)}?`)
    }

    if (m.name === 'POST /api/v1/orders' && m.kind === 'http') {
      const o = m.body as OrderData & { from: Hex; signature: Hex; quoteId?: number; appDataHash: Hex }
      const order: OrderData = { ...o, appData: o.appDataHash }
      const signer = (await recoverTypedDataAddress({ ...orderTypedData(order), signature: o.signature })).toLowerCase()
      if (signer !== o.from.toLowerCase()) {
        ctx.reply({ errorType: 'WrongOwner', description: 'the signature belongs to somebody else' }, { status: 400 })
        return ctx.say('The order book refuses the order: the signature belongs to somebody else.')
      }
      const balance = await readUint(ctx.read, 'balance of the seller', o.sellToken, 'balanceOf', [signer])
      const allowance = await readUint(ctx.read, 'allowance for the vault relayer', o.sellToken, 'allowance', [signer, RELAYER])
      if (balance < BigInt(o.sellAmount) || allowance < BigInt(o.sellAmount)) {
        ctx.reply({ errorType: 'InsufficientBalance', description: `you only have ${amount(balance, o.sellToken)}` }, { status: 400 })
        return ctx.say(`The order book refuses the order: the seller only has ${amount(balance, o.sellToken)}.`)
      }
      const uid = orderUid(order, signer as Hex)
      const id = sql(
        insert('orders', {
          uid, owner: signer, creation_timestamp: iso(ctx.now), sell_token: o.sellToken, buy_token: o.buyToken, sell_amount: o.sellAmount,
          buy_amount: o.buyAmount, valid_to: iso(o.validTo * 1000), true_valid_to: o.validTo, fee_amount: o.feeAmount, kind: o.kind,
          partially_fillable: o.partiallyFillable, signature: o.signature, signing_scheme: 'eip712', receiver: o.receiver, app_data: o.appDataHash,
          settlement_contract: SETTLEMENT, sell_token_balance: 'erc20', buy_token_balance: 'erc20', cancellation_timestamp: null,
        }),
        insert('app_data', { contract_app_data: o.appDataHash, full_app_data: m.body.appData }),
        ...(o.quoteId === undefined ? [] : [insert('order_quotes', { order_uid: uid, quote_id: o.quoteId })]),
      )
      state.waiting[id] = { step: 'insert', client: envelope(m), uid }
      if (traderOf(signer) === 'user') ctx.milestone('The order book accepts the order')
      return ctx.say(
        `The order book checks the signature, the balance and the approval of ${LABELS[signer] === 'You' ? 'your account' : LABELS[signer] ?? 'the owner'}, then stores the order.`,
        'Anyone can recompute who signed from the order and the signature. No login is needed.',
      )
    }

    if (m.name === 'GET /api/v1/orders/{uid}' && m.kind === 'http') {
      const id = sql(query('order_with_trades', { uid: m.body.uid }, 'SELECT o.*, t.* FROM orders o LEFT JOIN trades t ON t.order_uid = o.uid WHERE o.uid = $1'))
      state.waiting[id] = { step: 'status', client: envelope(m), uid: m.body.uid }
      return ctx.say(`The order book looks up order ${short(m.body.uid)}.`)
    }

    if (m.name === 'GET /api/v2/solver_competition/by_tx_hash/{tx_hash}' && m.kind === 'http') {
      const id = sql(query('competition_by_tx', { tx_hash: m.body.tx_hash },
        'SELECT … FROM settlements s JOIN proposed_solutions p USING (auction_id) JOIN proposed_trade_executions e USING (auction_id) WHERE s.tx_hash = $1'))
      state.waiting[id] = { step: 'competition', client: envelope(m) }
      return ctx.say('The order book looks up which auction this transaction belongs to.')
    }

    const job = take(state.waiting, m.replyTo)
    if (!job) return
    if (job.step === 'quote') {
      const quote = state.quoting[job.quoteId!]!
      const { clearingPrices, solver } = m.body
      const { sellToken, buyToken, sellAmountBeforeFee, validFor, appData, appDataHash, from } = quote.request
      const gross = clearingPrices ? (BigInt(sellAmountBeforeFee) * BigInt(clearingPrices[sellToken])) / BigInt(clearingPrices[buyToken]) : 0n
      const buyAmount = ((gross * (10_000n - PROTOCOL_FEE_BPS)) / 10_000n).toString()
      if (gross > 0n) quote.answers.push({ solver, name: job.solver!, buyAmount })
      quote.asked--
      if (quote.asked > 0) return ctx.say(`${job.solver} would give ${amount(buyAmount, buyToken)}. The order book waits for ${quote.asked === 1 ? 'the last solver' : `${quote.asked} more solvers`}.`)
      delete state.quoting[job.quoteId!]
      const best = quote.answers.sort((a, b) => (BigInt(b.buyAmount) > BigInt(a.buyAmount) ? 1 : -1))[0]
      if (!best) {
        ctx.reply({ errorType: 'NoLiquidity', description: 'no solver could price this trade' }, { status: 404, to: quote.client })
        return ctx.say('No solver could price this trade.')
      }
      const expiration = iso(ctx.now + 60_000)
      ctx.send('postgres', 'sql', 'INSERT', {
        ack: false,
        statements: [insert('quotes', {
          id: quote.quoteId, sell_token: sellToken, sell_amount: sellAmountBeforeFee, buy_token: buyToken, buy_amount: best.buyAmount,
          expiration_timestamp: expiration, order_kind: 'sell', gas_amount: 0, gas_price: 0, solver: best.solver, verified: false, quote_kind: 'standard',
        })],
      })
      ctx.reply({
        quote: {
          sellToken, buyToken, receiver: from, sellAmount: sellAmountBeforeFee, buyAmount: best.buyAmount, validTo: Math.floor(ctx.now / 1000) + validFor,
          appData, appDataHash, feeAmount: '0', gasAmount: '0', gasPrice: '0', sellTokenPrice: '1', kind: 'sell', partiallyFillable: false,
          sellTokenBalance: 'erc20', buyTokenBalance: 'erc20', signingScheme: 'eip712',
        },
        from, expiration, id: quote.quoteId, verified: false, protocolFeeBps: PROTOCOL_FEE_BPS.toString(),
      }, { to: quote.client })
      return ctx.say(`Best answer: ${best.name}, with ${amount(best.buyAmount, buyToken)}. That becomes your quote.`)
    }
    if (job.step === 'insert') {
      ctx.reply(job.uid, { status: 201, to: job.client })
      return ctx.say(`The order is stored. The order book answers with its id, ${short(job.uid!)}.`)
    }
    const [found] = m.body.results
    if (!found) {
      ctx.reply({ errorType: 'NotFound', description: 'not found' }, { status: 404, to: job.client })
      return ctx.say('The order book has nothing to show for that.')
    }
    if (job.step === 'status') {
      const { order: o, trades } = found
      const sold = trades.reduce((s: bigint, t: any) => s + BigInt(t.sell_amount), 0n)
      const bought = trades.reduce((s: bigint, t: any) => s + BigInt(t.buy_amount), 0n)
      const status = trades.length ? 'fulfilled' : o.true_valid_to * 1000 < ctx.now ? 'expired' : 'open'
      ctx.reply({
        uid: o.uid, owner: o.owner, creationDate: o.creation_timestamp, sellToken: o.sell_token, buyToken: o.buy_token, sellAmount: o.sell_amount,
        buyAmount: o.buy_amount, validTo: o.true_valid_to, feeAmount: o.fee_amount, kind: o.kind, partiallyFillable: o.partially_fillable,
        appData: o.app_data, signingScheme: o.signing_scheme, signature: o.signature, receiver: o.receiver, class: 'limit', status,
        executedSellAmount: sold.toString(), executedSellAmountBeforeFees: sold.toString(), executedBuyAmount: bought.toString(), executedFeeAmount: '0', invalidated: false, settlementContract: SETTLEMENT,
      }, { to: job.client })
      return ctx.say(`The order book reports the order as ${status}.`)
    }
    const { settlement, auction, solutions, executions, reference_scores } = found
    ctx.reply({
      auctionId: auction.id, auctionStartBlock: auction.block, auctionDeadlineBlock: auction.deadline, fastPath: false,
      transactionHashes: [settlement.tx_hash],
      referenceScores: Object.fromEntries(reference_scores.map((r: any) => [r.solver, r.reference_score])),
      auction: { orders: auction.order_uids, prices: Object.fromEntries(auction.price_tokens.map((t: string, i: number) => [t, auction.price_values[i]])) },
      solutions: solutions.map((s: any, i: number) => ({
        ranking: i + 1, solverAddress: s.solver, score: s.score, referenceScore: reference_scores.find((r: any) => r.solver === s.solver)?.reference_score ?? null,
        txHash: s.uid === settlement.solution_uid ? settlement.tx_hash : null, clearingPrices: {}, isWinner: s.is_winner, filteredOut: s.filtered_out,
        orders: executions.filter((e: any) => e.solution_uid === s.uid).map((e: any) => ({ id: e.order_uid, sellAmount: e.executed_sell, buyAmount: e.executed_buy })),
      })),
    }, { to: job.client })
    ctx.say(`The order book replies with every bid of auction ${auction.id}, winners and losers.`, 'Bids are public after the auction. This is how a promise can be checked later.')
  },
  face: (s) => ({
    doing: Object.keys(s.quoting).length ? 'collecting quotes' : Object.keys(s.waiting).length ? 'waiting for Postgres' : 'listening',
    facts: [['quotes given', String(s.nextQuoteId - 1 - Object.keys(s.quoting).length)], ['open requests', String(Object.keys(s.waiting).length)]],
  }),
}

async function readUint(read: any, what: string, to: string, functionName: string, args: any[]): Promise<bigint> {
  const { data } = await read(what, { to, data: encodeFunctionData({ abi: tokenAbi, functionName, args }) })
  return decodeFunctionResult({ abi: tokenAbi, functionName, data }) as bigint
}
