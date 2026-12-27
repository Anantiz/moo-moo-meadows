// The people's side of the map: your wallet, and the CoW Swap web app.
import { decodeFunctionResult, encodeFunctionData, keccak256, stringToHex, type Hex } from 'viem'
import { ACCOUNTS, COW, TOKENS, USDC, WETH } from '../chain/addresses.ts'
import { tokenAbi } from '../chain/evm.ts'
import type { Context, Service } from '../kernel/types.ts'
import { amount, orderTypedData, plural, short, take, type OrderData } from './common.ts'

const USER = ACCOUNTS.user.address.toLowerCase() as Hex

interface WalletState {
  address: string
  balances: Record<string, string>
  signed: { hash: string; order: OrderData }[]
}
async function balances(read: (what: string, call: { to: string; data: string }) => Promise<{ data: string }>, owner: string) {
  const out: Record<string, string> = {}
  for (const token of [WETH, USDC, COW]) {
    const { data } = await read(`${TOKENS[token]!.symbol}.balanceOf`, {
      to: token, data: encodeFunctionData({ abi: tokenAbi, functionName: 'balanceOf', args: [owner] }),
    })
    out[token] = String(decodeFunctionResult({ abi: tokenAbi, functionName: 'balanceOf', data: data as Hex }))
  }
  return out
}

export const wallet: Service<WalletState> = {
  id: 'wallet',
  init: async (g) => ({ address: USER, balances: await balances((_, c) => g.read(c), USER), signed: [] }),
  async handle(state, ctx) {
    if (ctx.message.name === 'eth_signTypedData_v4') {
      const order = ctx.message.body.message as OrderData
      const typed = orderTypedData(order)
      const signature = await ACCOUNTS.user.signTypedData(typed)
      state.signed.push({ hash: keccak256(signature), order })
      ctx.reply({ signature })
      ctx.milestone('You sign the order')
      ctx.say(
        `You sign: sell ${amount(order.sellAmount, order.sellToken)} for at least ${amount(order.buyAmount, order.buyToken)}.`,
        'Signing sends nothing to the blockchain and costs nothing. That minimum is the only promise the contract will enforce for you.',
      )
      return
    }
    const before = state.balances
    state.balances = await balances(ctx.read, USER)
    const moved = [WETH, USDC, COW].flatMap((t) => {
      const d = BigInt(state.balances[t]!) - BigInt(before[t]!)
      return d === 0n ? [] : [`${d > 0n ? '+' : ''}${amount(d, t)}`]
    })
    ctx.say(`Your wallet sees the new block: ${moved.join(', ')}.`, 'You paid no gas. The solver sent the transaction.')
  },
  face: (s) => ({
    doing: `${amount(s.balances[WETH]!, WETH)} · ${amount(s.balances[USDC]!, USDC)}`,
    facts: [['WETH', amount(s.balances[WETH]!, WETH, 4)], ['USDC', amount(s.balances[USDC]!, USDC)], ['orders signed', String(s.signed.length)]],
  }),
}

interface Draft { sellToken: Hex; buyToken: Hex; sellAmount: string; slippageBps: number }
interface AppState {
  waiting: Record<number, { step: 'quote' | 'signature' | 'order' | 'status'; draft?: Draft; order?: OrderData; quoteId?: number; uid?: string }>
  orders: { uid: string; order: OrderData; quotedBuy: string; status: string; receivedBuy: string | null }[]
}
const APP_DATA = JSON.stringify({ version: '1.6.0', appCode: 'Moo Moo Meadows', metadata: {} })
const POLL_MS = 14_000

export const cowswap: Service<AppState> = {
  id: 'cowswap',
  init: () => ({ waiting: {}, orders: [] }),
  handle(state, ctx) {
    const { message: m } = ctx
    if (m.kind === 'player') {
      const draft = m.body as Draft
      const id = ctx.send('orderbook', 'http', 'POST /api/v1/quote', {
        sellToken: draft.sellToken, buyToken: draft.buyToken, from: USER, receiver: USER,
        kind: 'sell', sellAmountBeforeFee: draft.sellAmount, validFor: 1800,
        appData: APP_DATA, appDataHash: keccak256(stringToHex(APP_DATA)), priceQuality: 'optimal', signingScheme: 'eip712',
      })
      state.waiting[id] = { step: 'quote', draft }
      ctx.milestone('You place an order')
      ctx.say(`You ask CoW Swap to sell ${amount(draft.sellAmount, draft.sellToken)} for ${TOKENS[draft.buyToken]!.symbol}.`, 'The app first asks the protocol what a fair price is.')
      return
    }
    if (m.kind === 'timer') return poll(state, ctx, m.body.uid)

    const job = take(state.waiting, m.replyTo)
    if (!job) return
    if (m.status! >= 400) return ctx.say(`CoW Swap shows an error: ${m.body.description}`)
    if (job.step === 'quote') {
      const { quote, id: quoteId } = m.body
      const minimum = (BigInt(quote.buyAmount) * BigInt(10_000 - job.draft!.slippageBps)) / 10_000n
      const order: OrderData = {
        sellToken: quote.sellToken, buyToken: quote.buyToken, receiver: USER, sellAmount: job.draft!.sellAmount, buyAmount: minimum.toString(),
        validTo: quote.validTo, appData: quote.appDataHash, feeAmount: '0', kind: 'sell', partiallyFillable: false,
        sellTokenBalance: 'erc20', buyTokenBalance: 'erc20',
      }
      const id = ctx.send('wallet', 'rpc', 'eth_signTypedData_v4', { primaryType: 'Order', message: order })
      state.waiting[id] = { step: 'signature', order, quoteId }
      state.orders.push({ uid: '', order, quotedBuy: quote.buyAmount, status: 'waiting for signature', receivedBuy: null })
      ctx.milestone('Solvers answer with a price')
      ctx.say(
        `The quote is ${amount(quote.buyAmount, quote.buyToken)}. The app sets your minimum ${job.draft!.slippageBps / 100}% lower: ${amount(minimum, quote.buyToken)}.`,
        'The quote is an estimate. The minimum is what you will sign.',
      )
    } else if (job.step === 'signature') {
      const id = ctx.send('orderbook', 'http', 'POST /api/v1/orders', {
        ...job.order, appData: APP_DATA, appDataHash: job.order!.appData, from: USER, quoteId: job.quoteId,
        signingScheme: 'eip712', signature: m.body.signature,
      })
      state.waiting[id] = { step: 'order', order: job.order }
      ctx.say('CoW Swap posts your signed order to the order book.', 'Bots, DAOs and other sites use this same public API.')
    } else if (job.step === 'order') {
      const mine = state.orders.at(-1)!
      mine.uid = m.body
      mine.status = 'open'
      ctx.timer(POLL_MS, 'check the order', { uid: mine.uid })
      ctx.say(`CoW Swap shows your order ${short(mine.uid)} as open.`)
    } else {
      const mine = state.orders.find((o) => o.uid === job.uid)!
      mine.status = m.body.status
      if (m.body.status === 'open') ctx.timer(POLL_MS, 'check the order', { uid: mine.uid })
      if (m.body.status === 'fulfilled') mine.receivedBuy = m.body.executedBuyAmount
      ctx.say(
        m.body.status === 'fulfilled' ? `CoW Swap shows your order as filled: you received ${amount(m.body.executedBuyAmount, mine.order.buyToken)}.` : `CoW Swap still shows your order as ${m.body.status}.`,
        m.body.status === 'fulfilled' ? 'This screen compares what you got with your minimum. It has no idea what the solver promised.' : undefined,
      )
    }
  },
  face: (s) => {
    const last = s.orders.at(-1)
    return {
      doing: last ? `your order: ${last.status}` : 'waiting for a click',
      facts: [
        ['orders', String(s.orders.length)],
        ...(last ? [['quoted', amount(last.quotedBuy, last.order.buyToken)], ['your minimum', amount(last.order.buyAmount, last.order.buyToken)]] as [string, string][] : []),
        ...(last?.receivedBuy ? [['received', amount(last.receivedBuy, last.order.buyToken)]] as [string, string][] : []),
        ['waiting for', plural(Object.keys(s.waiting).length, 'answer')],
      ],
    }
  },
}
function poll(state: AppState, ctx: Context, uid: string) {
  const id = ctx.send('orderbook', 'http', `GET /api/v1/orders/{uid}`, { uid })
  state.waiting[id] = { step: 'status', uid }
  ctx.say('CoW Swap asks the order book how your order is doing.')
}
