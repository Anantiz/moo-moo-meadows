// The people's side of the map: your wallet, and the CoW Swap web app.
import { decodeFunctionResult, encodeFunctionData, keccak256, stringToHex, type Hex } from 'viem'
import { ACCOUNTS, COW, DAI, TOKENS, traderOf, TRADERS, USDC, WETH, type Trader } from '../chain/addresses.ts'
import { tokenAbi } from '../chain/evm.ts'
import type { Context, Service } from '../kernel/types.ts'
import { amount, listing, orderTypedData, plural, short, take, type OrderData } from './common.ts'

const addressOf = (t: Trader) => ACCOUNTS[t].address.toLowerCase() as Hex
const HELD = [WETH, USDC, COW, DAI]
const everybody = Object.keys(TRADERS) as Trader[]

/** Yours, and those of the neighbours. In reality each lives on its owner's own device. */
interface WalletState {
  accounts: Record<Trader, { address: string; balances: Record<string, string> }>
  signed: { by: string; hash: string; order: OrderData }[]
}
async function balances(read: (what: string, call: { to: string; data: string }) => Promise<{ data: string }>, owner: string) {
  const out: Record<string, string> = {}
  for (const token of HELD) {
    const { data } = await read(`${TOKENS[token]!.symbol}.balanceOf`, {
      to: token, data: encodeFunctionData({ abi: tokenAbi, functionName: 'balanceOf', args: [owner] }),
    })
    out[token] = String(decodeFunctionResult({ abi: tokenAbi, functionName: 'balanceOf', data: data as Hex }))
  }
  return out
}

export const wallet: Service<WalletState> = {
  id: 'wallet',
  init: async (g) => {
    const accounts = {} as WalletState['accounts']
    for (const t of everybody) accounts[t] = { address: addressOf(t), balances: await balances((_, c) => g.read(c), addressOf(t)) }
    return { accounts, signed: [] }
  },
  async handle(state, ctx) {
    if (ctx.message.name === 'eth_signTypedData_v4') {
      const order = ctx.message.body.message as OrderData
      const typed = orderTypedData(order)
      const who = traderOf(ctx.message.body.address)!
      const signature = await ACCOUNTS[who].signTypedData(typed)
      state.signed.push({ by: TRADERS[who], hash: keccak256(signature), order })
      ctx.reply({ signature })
      if (who === 'user') ctx.milestone('You sign the order')
      ctx.say(
        `${who === 'user' ? 'You sign' : `${TRADERS[who]} signs`}: sell ${amount(order.sellAmount, order.sellToken)} for at least ${amount(order.buyAmount, order.buyToken)}.`,
        'Signing sends nothing to the blockchain and costs nothing. That minimum is the only promise the contract will enforce for you.',
      )
      return
    }
    const notes: string[] = []
    for (const who of ctx.message.body.moved as Trader[]) {
      const account = state.accounts[who]
      const before = account.balances
      account.balances = await balances(ctx.read, account.address)
      const moved = HELD.flatMap((t) => {
        const d = BigInt(account.balances[t]!) - BigInt(before[t]!)
        return d === 0n ? [] : [`${d > 0n ? '+' : ''}${amount(d, t)}`]
      })
      notes.push(`${who === 'user' ? 'your wallet' : TRADERS[who]} ${moved.join(', ')}`)
    }
    ctx.say(`The new block changes what people own: ${notes.join('; ')}.`, 'None of them paid gas. The solver sent the transaction.')
  },
  face: (s) => ({
    doing: `${amount(s.accounts.user.balances[WETH]!, WETH)} · ${amount(s.accounts.user.balances[USDC]!, USDC)}`,
    facts: [
      ...HELD.map((t): [string, string] => [TOKENS[t]!.symbol, amount(s.accounts.user.balances[t]!, t)]), ['orders signed', String(s.signed.length)],
      ...everybody.filter((t) => t !== 'user').map((t): [string, string] => [TRADERS[t], `${amount(s.accounts[t].balances[WETH]!, WETH)} · ${amount(s.accounts[t].balances[USDC]!, USDC, 0)}`]),
    ],
  }),
}

interface Draft { sellToken: Hex; buyToken: Hex; sellAmount: string; slippageBps: number }
/** A wish from the intent board: the owner names the minimum, so nobody has to be asked for a price first. */
export interface Intent { trader: Trader; sellToken: Hex; buyToken: Hex; sellAmount: string; buyAmount: string; validFor: number }
interface AppState {
  /** `at` is the place of the order in the list below. */
  waiting: Record<number, { step: 'quote' | 'signature' | 'order' | 'status'; at?: number; draft?: Draft; quoteId?: number }>
  /** `group` counts the visits to the app: intents sent together share it. */
  orders: { group: number; owner: Trader; uid: string; order: OrderData; quotedBuy: string | null; status: string; receivedBuy: string | null }[]
}
const APP_DATA = JSON.stringify({ version: '1.6.0', appCode: 'Moo Moo Meadows', metadata: {} })
const POLL_MS = 14_000

const makeOrder = (owner: Trader, o: Pick<OrderData, 'sellToken' | 'buyToken' | 'sellAmount' | 'buyAmount' | 'validTo'>): OrderData => ({
  ...o, receiver: addressOf(owner), appData: keccak256(stringToHex(APP_DATA)), feeAmount: '0', kind: 'sell', partiallyFillable: false, sellTokenBalance: 'erc20', buyTokenBalance: 'erc20',
})
/** Puts an order in the list and asks its owner's wallet to sign it. */
function askToSign(state: AppState, ctx: Context, owner: Trader, group: number, order: OrderData, quote: { buyAmount: string; id: number } | null) {
  const at = state.orders.push({ group, owner, uid: '', order, quotedBuy: quote?.buyAmount ?? null, status: 'waiting for signature', receivedBuy: null }) - 1
  const id = ctx.send('wallet', 'rpc', 'eth_signTypedData_v4', { address: addressOf(owner), primaryType: 'Order', message: order })
  state.waiting[id] = { step: 'signature', at, quoteId: quote?.id }
}

export const cowswap: Service<AppState> = {
  id: 'cowswap',
  init: () => ({ waiting: {}, orders: [] }),
  handle(state, ctx) {
    const { message: m } = ctx
    const nextGroup = () => (state.orders.at(-1)?.group ?? 0) + 1
    if (m.name === 'place intents') {
      const intents = m.body.intents as Intent[]
      const group = nextGroup()
      for (const { trader, validFor, ...o } of intents) askToSign(state, ctx, trader, group, makeOrder(trader, { ...o, validTo: Math.floor(ctx.now / 1000) + validFor }), null)
      ctx.milestone('You place an order')
      return ctx.say(
        `${plural(intents.length, 'intent')} at once: ${listing(intents.map((i) => `${TRADERS[i.trader]}, ${amount(i.sellAmount, i.sellToken)} for ${TOKENS[i.buyToken]!.symbol}`))}. The app asks each owner for a signature.`,
        'An intent says what you want, not how to get it. The how is up to the solvers.',
      )
    }
    if (m.kind === 'player') {
      const draft = m.body as Draft
      const id = ctx.send('orderbook', 'http', 'POST /api/v1/quote', {
        sellToken: draft.sellToken, buyToken: draft.buyToken, from: addressOf('user'), receiver: addressOf('user'),
        kind: 'sell', sellAmountBeforeFee: draft.sellAmount, validFor: 1800,
        appData: APP_DATA, appDataHash: keccak256(stringToHex(APP_DATA)), priceQuality: 'optimal', signingScheme: 'eip712',
      })
      state.waiting[id] = { step: 'quote', draft }
      ctx.milestone('You place an order')
      ctx.say(`You ask CoW Swap to sell ${amount(draft.sellAmount, draft.sellToken)} for ${TOKENS[draft.buyToken]!.symbol}.`, 'The app first asks the protocol what a fair price is.')
      return
    }
    if (m.kind === 'timer') return poll(state, ctx, m.body.at)

    const job = take(state.waiting, m.replyTo)
    if (!job) return
    if (m.status! >= 400) return ctx.say(`CoW Swap shows an error: ${m.body.description}`)
    if (job.step === 'quote') {
      const { quote, id: quoteId } = m.body
      const minimum = (BigInt(quote.buyAmount) * BigInt(10_000 - job.draft!.slippageBps)) / 10_000n
      const order = makeOrder('user', { sellToken: quote.sellToken, buyToken: quote.buyToken, sellAmount: job.draft!.sellAmount, buyAmount: minimum.toString(), validTo: quote.validTo })
      askToSign(state, ctx, 'user', nextGroup(), order, { buyAmount: quote.buyAmount, id: quoteId })
      ctx.milestone('Solvers answer with a price')
      ctx.say(
        `The quote is ${amount(quote.buyAmount, quote.buyToken)}. The app sets your minimum ${job.draft!.slippageBps / 100}% lower: ${amount(minimum, quote.buyToken)}.`,
        'The quote is an estimate. The minimum is what you will sign.',
      )
    } else if (job.step === 'signature') {
      const { order, owner } = state.orders[job.at!]!
      const id = ctx.send('orderbook', 'http', 'POST /api/v1/orders', {
        ...order, appData: APP_DATA, appDataHash: order.appData, from: addressOf(owner), ...(job.quoteId === undefined ? {} : { quoteId: job.quoteId }),
        signingScheme: 'eip712', signature: m.body.signature,
      })
      state.waiting[id] = { step: 'order', at: job.at }
      ctx.say(`CoW Swap posts ${whose(owner)} signed order to the order book.`, 'Bots, DAOs and other sites use this same public API.')
    } else if (job.step === 'order') {
      const mine = state.orders[job.at!]!
      mine.uid = m.body
      mine.status = 'open'
      ctx.timer(POLL_MS, 'check the order', { at: job.at })
      ctx.say(`CoW Swap shows ${whose(mine.owner)} order ${short(mine.uid)} as open.`)
    } else {
      const mine = state.orders[job.at!]!
      mine.status = m.body.status
      if (m.body.status === 'open') ctx.timer(POLL_MS, 'check the order', { at: job.at })
      if (m.body.status === 'fulfilled') mine.receivedBuy = m.body.executedBuyAmount
      ctx.say(
        m.body.status === 'fulfilled' ? `CoW Swap shows ${whose(mine.owner)} order as filled: ${mine.owner === 'user' ? 'you' : TRADERS[mine.owner]} received ${amount(m.body.executedBuyAmount, mine.order.buyToken)}.` : `CoW Swap ${m.body.status === 'open' ? 'still shows' : 'now shows'} ${whose(mine.owner)} order as ${m.body.status}.`,
        m.body.status === 'fulfilled' ? 'This screen compares what you got with your minimum. It has no idea what the solver promised.' : undefined,
      )
    }
  },
  face: (s) => {
    const last = s.orders.at(-1)
    return {
      doing: last ? `${whose(last.owner)} order: ${last.status}` : 'waiting for a click',
      facts: [
        ['orders', String(s.orders.length)],
        ...(last?.quotedBuy ? [['quoted', amount(last.quotedBuy, last.order.buyToken)]] as [string, string][] : []),
        ...(last ? [['minimum', amount(last.order.buyAmount, last.order.buyToken)]] as [string, string][] : []),
        ...(last?.receivedBuy ? [['received', amount(last.receivedBuy, last.order.buyToken)]] as [string, string][] : []),
        ['waiting for', plural(Object.keys(s.waiting).length, 'answer')],
      ],
    }
  },
}
const whose = (t: Trader) => (t === 'user' ? 'your' : `${TRADERS[t]}'s`)
function poll(state: AppState, ctx: Context, at: number) {
  const { uid, owner } = state.orders[at]!
  const id = ctx.send('orderbook', 'http', `GET /api/v1/orders/{uid}`, { uid })
  state.waiting[id] = { step: 'status', at }
  ctx.say(`CoW Swap asks the order book how ${whose(owner)} order is doing.`)
}
