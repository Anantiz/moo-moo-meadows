// The solvers' side: a driver and an engine each, and the pool indexer that feeds them.
//
// Daisy runs CoW's own driver. Bramble runs its own, as many real solvers do ("colocated").
// That is why only Bramble is able to lie: CoW's driver works out the bid from the very
// transaction it is going to send.
import { decodeFunctionResult, encodeFunctionData, type Hex } from 'viem'
import { serializeTransaction } from 'viem'
import { ACCOUNTS, CHAIN_ID, COW, LABELS, POOL_A, POOL_B, SETTLEMENT, USDC, WETH } from '../chain/addresses.ts'
import { poolAbi } from '../chain/evm.ts'
import { envelope, type Context, type Envelope, type Service } from '../kernel/types.ts'
import { score } from './arbitrator.ts'
import { NATIVE_PRICES } from './autopilot.ts'
import { blockNo, amount, driverOf, engineOf, SOLVER_NAMES, SOLVERS, take, type Solver } from './common.ts'
import { encodeSettlement, executedBuy, type Plan } from './settlement-encoding.ts'

export interface Pool { address: Hex; reserves: Record<string, string> }
const POOLS = [POOL_A, POOL_B]
const HOME_POOL: Record<Solver, Hex> = { daisy: POOL_A, bramble: POOL_B }

export async function readPools(read: (what: string, call: { to: string; data: string }) => Promise<{ data: string }>): Promise<Pool[]> {
  return Promise.all(POOLS.map(async (address) => {
    const { data } = await read(`reserves of the ${LABELS[address]}`, { to: address, data: encodeFunctionData({ abi: poolAbi, functionName: 'reserves' }) })
    const [weth, usdc] = decodeFunctionResult({ abi: poolAbi, functionName: 'reserves', data: data as Hex }) as [bigint, bigint]
    return { address, reserves: { [WETH]: weth.toString(), [USDC]: usdc.toString() } }
  }))
}

/** Signs a transaction with a toy key. Gas is free here, so all fees are zero. */
export async function signTransaction(ctx: Context, account: (typeof ACCOUNTS)[keyof typeof ACCOUNTS], nonce: number, to: Hex, data: Hex): Promise<Hex> {
  return account.signTransaction({ chainId: CHAIN_ID, type: 'eip1559', nonce, to, data, gas: 2_000_000n, maxFeePerGas: 0n, maxPriorityFeePerGas: 0n, value: 0n }, { serializer: serializeTransaction }) as Promise<Hex>
}

// ---- Behaviours you can give to a solver that runs its own driver ----

export const BEHAVIOURS = {
  honest: 'Honest: bids exactly what it will deliver',
  overpromise: 'Promises 0.7% more than its pool can give',
  'below-limit': "Promises 0.7% more, then tries to pay 1% less than the user's minimum",
} as const
export type Behaviour = keyof typeof BEHAVIOURS

interface Solution { id: number; plan: Plan; calldata: Hex; delivers: Record<string, string>; promises: Record<string, string>; simulation: string }
interface DriverState {
  solver: string
  runs: "CoW's driver" | 'its own driver'
  behaviour: Behaviour
  pools: Pool[]
  nonce: number
  solutions: Record<number, Solution[]>
  waiting: Record<number, { step: 'quote' | 'solve'; client: Envelope; auction?: any }>
  submitted: Record<string, { client: Envelope; auctionId: number }>
  cowEarned: string
}

function makeDriver(solver: Solver): Service<DriverState> {
  const name = SOLVER_NAMES[solver]
  const account = ACCOUNTS[solver]
  return {
    id: driverOf(solver),
    init: async (g) => ({
      solver: account.address.toLowerCase(), runs: solver === 'daisy' ? "CoW's driver" : 'its own driver', behaviour: 'honest',
      pools: await readPools((_, c) => g.read(c)), nonce: 0, solutions: {}, waiting: {}, submitted: {}, cowEarned: '0',
    }),
    async handle(state, ctx) {
      const { message: m } = ctx
      const liquidity = () => state.pools.map((p, i) => ({
        kind: 'constantProduct', id: String(i), address: p.address, router: p.address, fee: '0.003', gasEstimate: '110000',
        tokens: Object.fromEntries(Object.entries(p.reserves).map(([t, balance]) => [t, { balance }])),
      }))
      const askEngine = (body: any) => ctx.send(engineOf(solver), 'http', 'POST /solve', {
        tokens: Object.fromEntries([WETH, USDC].map((t) => [t, { decimals: t === WETH ? 18 : 6, symbol: t === WETH ? 'WETH' : 'USDC', referencePrice: NATIVE_PRICES[t], availableBalance: '0', trusted: true }])),
        liquidity: liquidity(), effectiveGasPrice: '0', surplusCapturingJitOrderOwners: [], ...body,
      })

      if (m.kind === 'player') {
        if (state.runs !== 'its own driver') return ctx.say(`${name} runs CoW's driver, which cannot be told to cheat.`)
        state.behaviour = m.body.behaviour
        ctx.milestone(`You change how ${name} behaves`)
        return ctx.say(`You change how ${name} behaves. ${BEHAVIOURS[state.behaviour]}.`, 'Nobody else in the world is told.')
      }
      if (m.name === 'pools') {
        state.pools = m.body.pools
        return ctx.say(`${name}'s driver learns the new pool balances.`)
      }
      if (m.name === 'GET /quote' && m.kind === 'http') {
        const q = m.body
        const id = askEngine({ quoteId: String(q.quoteId), priceQuality: q.priceQuality, deadline: q.deadline, orders: [quoteOrder(q)] })
        state.waiting[id] = { step: 'quote', client: envelope(m) }
        return ctx.say(`${name}'s driver adds what it knows about the pools and asks its engine for a price.`)
      }
      if (m.name === 'POST /solve' && m.kind === 'http') {
        const id = askEngine({ id: String(m.body.id), deadline: m.body.deadline, orders: m.body.orders.map(toEngineOrder) })
        state.waiting[id] = { step: 'solve', client: envelope(m), auction: m.body }
        return ctx.say(`${name}'s driver adds pool balances to the auction and hands it to its engine.`)
      }
      if (m.name === 'POST /settle' && m.kind === 'http') {
        const solution = state.solutions[m.body.auctionId]?.find((s) => s.id === m.body.solutionId)
        if (!solution) {
          ctx.reply({ kind: 'SolutionNotAvailable', description: 'no such solution' }, { status: 400 })
          return ctx.say(`${name}'s driver does not know that solution.`)
        }
        const raw = await signTransaction(ctx, account, state.nonce++, SETTLEMENT, solution.calldata)
        ctx.send('chain', 'rpc', 'eth_sendRawTransaction', { raw, method: 'settle', from: state.solver, to: SETTLEMENT }, { site: 'settlement', delay: 300 })
        state.submitted[m.body.auctionId] = { client: envelope(m), auctionId: m.body.auctionId }
        const [uid] = Object.keys(solution.delivers)
        const lied = solution.delivers[uid!] !== solution.promises[uid!]
        const buy = solution.plan.buyToken
        ctx.milestone('The winner signs a transaction')
        return ctx.say(
          lied
            ? `${name} signs a transaction that delivers ${amount(solution.delivers[uid!]!, buy)}, not the ${amount(solution.promises[uid!]!, buy)} it promised.`
            : `${name}'s driver signs the settlement transaction and sends it to the chain. It delivers ${amount(solution.delivers[uid!]!, buy)}, as promised.`,
          lied ? `At this moment only ${name} knows.` : 'A solver earns the right to settle by winning, and pays for the transaction itself.',
        )
      }
      if (m.kind === 'block') {
        const { receipt, cowReceived } = m.body
        if (cowReceived) {
          state.cowEarned = (BigInt(state.cowEarned) + BigInt(cowReceived)).toString()
          return ctx.say(`${name} receives ${amount(cowReceived, COW, 4)} for its work.`, 'That is the end of the road for this trade: from your signature to the solver being paid.')
        }
        const job = state.submitted[receipt.auctionId]
        if (!job) return
        delete state.submitted[receipt.auctionId]
        const ok = receipt.status === 'success'
        ctx.reply(ok ? { txHash: receipt.txHash, blockNumber: receipt.blockNumber } : { kind: 'FailedToSubmit', description: receipt.revertReason, blockNumber: receipt.blockNumber }, { status: ok ? 200 : 400, to: job.client })
        return ctx.say(ok ? `${name}'s driver sees its transaction in block ${blockNo(receipt.blockNumber)} and reports back.` : `${name}'s driver sees that its transaction was undone: "${receipt.revertReason}".`)
      }

      const job = take(state.waiting, m.replyTo)
      if (!job) return
      if (job.step === 'quote') {
        const [s] = m.body.solutions
        ctx.reply(s ? { clearingPrices: s.prices, preInteractions: [], interactions: [], solver: state.solver, gas: 0, jitOrders: [], supportsFastPath: false } : { kind: 'QuotingFailed', description: 'no route' }, { to: job.client })
        return ctx.say(s ? `${name} answers the quote request.` : `${name} cannot price this trade.`)
      }

      const solutions: Solution[] = []
      for (const s of m.body.solutions) {
        const orders = s.trades.map((t: any) => job.auction.orders.find((o: any) => o.uid === t.order))
        const [swap] = s.interactions
        const plan: Plan = { orders, sellToken: swap.inputToken, buyToken: swap.outputToken, sold: swap.inputAmount, bought: swap.outputAmount, pool: state.pools[Number(swap.id)]!.address }
        solutions.push(await prepare(state, ctx, s.id, plan, job.auction.id))
      }
      state.solutions = { [job.auction.id]: solutions }
      const bids = solutions.map((s) => {
        const orders = Object.fromEntries(s.plan.orders.map((o: any) => [o.uid, {
          side: 'sell', sellToken: o.sellToken, buyToken: o.buyToken, limitSell: o.sellAmount, limitBuy: o.buyAmount, executedSell: o.sellAmount, executedBuy: s.promises[o.uid]!,
        }]))
        const bid = { solver: state.solver, driver: driverOf(solver), solutionId: s.id, orders }
        return { solutionId: s.id, score: safeScore(bid), submissionAddress: state.solver, orders, clearingPrices: { [s.plan.sellToken]: s.plan.bought, [s.plan.buyToken]: s.plan.sold }, gas: 0 }
      })
      ctx.reply({ solutions: bids }, { to: job.client })
      const [first] = solutions
      if (!first) return ctx.say(`${name} finds nothing that beats the limits and bids nothing.`)
      const [uid] = Object.keys(first.promises)
      const promise = amount(first.promises[uid!]!, first.plan.buyToken)
      if (first.promises[uid!] !== first.delivers[uid!]) ctx.milestone(`${name} promises more than it will pay`)
      ctx.say(
        first.promises[uid!] === first.delivers[uid!]
          ? `${name}'s driver builds the transaction, tries it out on the current chain and bids ${promise}.`
          : `${name} knows its transaction will pay ${amount(first.delivers[uid!]!, first.plan.buyToken)}, and bids ${promise}.`,
        first.promises[uid!] === first.delivers[uid!] ? 'The protocol fee is already taken out of that amount.' : 'The bid carries only the number. Nothing in it shows how the solver got there.',
      )
    },
    face: (s) => ({
      doing: Object.keys(s.submitted).length ? 'waiting for its transaction' : Object.keys(s.waiting).length ? 'waiting for its engine' : 'ready',
      facts: [
        ['runs', s.runs], ['behaviour', s.behaviour],
        ...Object.values(s.solutions).flat().slice(0, 1).flatMap((x): [string, string][] => {
          const [uid] = Object.keys(x.promises)
          return [['promises', amount(x.promises[uid!]!, x.plan.buyToken)], ['will deliver', amount(x.delivers[uid!]!, x.plan.buyToken)]]
        }),
        ['earned', amount(s.cowEarned, COW, 4)],
      ],
    }),
  }
}

/** Turns the engine's route into a transaction, and decides what to claim about it. */
async function prepare(state: DriverState, ctx: Context, id: number, plan: Plan, auctionId: number): Promise<Solution> {
  let delivers = Object.fromEntries(plan.orders.map((o): [string, bigint] => [o.uid, executedBuy(plan, o.sellAmount)]))
  let promises = delivers
  let calldata = encodeSettlement(plan, auctionId)
  if (state.behaviour !== 'honest') promises = mapValues(delivers, (v) => (v * 1007n) / 1000n)
  if (state.behaviour === 'below-limit') {
    // One price for the whole batch, set 1% under the minimum of the first order in it.
    const [first] = plan.orders
    const share = (BigInt(first.buyAmount) * 9_900n) / delivers[first.uid]!
    calldata = encodeSettlement(plan, auctionId, share)
    delivers = mapValues(delivers, (v) => (v * share) / 10_000n)
  }
  const simulated = await ctx.read('would this settlement go through?', { from: state.solver, to: SETTLEMENT, data: calldata })
  const strings = (r: Record<string, bigint>) => mapValues(r, String)
  return { id, plan, calldata, delivers: strings(delivers), promises: strings(promises), simulation: simulated.ok ? 'passes' : `fails: ${simulated.error}` }
}
const mapValues = <A, B>(o: Record<string, A>, f: (v: A) => B): Record<string, B> => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]))
const safeScore = (bid: Parameters<typeof score>[0]) => { try { return score(bid, NATIVE_PRICES).toString() } catch { return '0' } }

const toEngineOrder = (o: any) => ({
  uid: o.uid, sellToken: o.sellToken, buyToken: o.buyToken, sellAmount: o.sellAmount, fullSellAmount: o.sellAmount, buyAmount: o.buyAmount, fullBuyAmount: o.buyAmount,
  validTo: o.validTo, kind: o.kind, receiver: o.receiver, owner: o.owner, partiallyFillable: o.partiallyFillable, preInteractions: [], postInteractions: [],
  sellTokenSource: 'erc20', buyTokenDestination: 'erc20', class: 'limit', appData: o.appData, signingScheme: o.signingScheme, signature: o.signature,
  penaltyCapNative: o.penaltyCapNative,
})
/** A quote has no signed order yet, so the driver makes up a placeholder that accepts any price. */
const quoteOrder = (q: any) => ({
  uid: `0x${'00'.repeat(56)}`, sellToken: q.sellToken, buyToken: q.buyToken, sellAmount: q.amount, fullSellAmount: q.amount, buyAmount: '1', fullBuyAmount: '1',
  validTo: 4294967295, kind: 'sell', owner: `0x${'00'.repeat(20)}`, partiallyFillable: false, preInteractions: [], postInteractions: [],
  sellTokenSource: 'erc20', buyTokenDestination: 'erc20', class: 'limit', appData: `0x${'00'.repeat(32)}`, signingScheme: 'eip712', signature: '0x',
})

interface EngineState { homePool: string; solved: number; last: { auction: string | null; route: string; output: string } | null }
const THINKING_MS: Record<Solver, number> = { daisy: 1500, bramble: 1900 }

function makeEngine(solver: Solver): Service<EngineState> {
  const name = SOLVER_NAMES[solver]
  return {
    id: engineOf(solver),
    init: () => ({ homePool: HOME_POOL[solver], solved: 0, last: null }),
    handle(state, ctx) {
      const { orders, liquidity, id: auction = null } = ctx.message.body
      const pool = liquidity.find((l: any) => l.address === state.homePool)
      const pairs = new Map<string, any[]>()
      for (const o of orders) pairs.set(`${o.sellToken}>${o.buyToken}`, [...(pairs.get(`${o.sellToken}>${o.buyToken}`) ?? []), o])
      const solutions: any[] = []
      for (const all of pairs.values()) {
        const { sellToken, buyToken } = all[0]
        // Everyone on the same pair gets the same price, so drop whoever cannot be satisfied and try again.
        let batch = all
        while (batch.length) {
          const sold = batch.reduce((s, o) => s + BigInt(o.sellAmount), 0n)
          const bought = poolOutput(pool, sellToken, buyToken, sold)
          const plan = { sold: sold.toString(), bought: bought.toString() } as Plan
          const happy = batch.filter((o) => executedBuy(plan, o.sellAmount) >= BigInt(o.buyAmount))
          if (happy.length === batch.length) {
            solutions.push({
              id: solutions.length + 1, prices: { [sellToken]: bought.toString(), [buyToken]: sold.toString() }, gas: 0,
              trades: batch.map((o) => ({ kind: 'fulfillment', order: o.uid, executedAmount: o.sellAmount, fee: '0' })),
              interactions: [{ kind: 'liquidity', internalize: false, id: Number(pool.id), inputToken: sellToken, outputToken: buyToken, inputAmount: sold.toString(), outputAmount: bought.toString() }],
            })
            state.last = { auction, route: LABELS[state.homePool]!, output: amount(bought, buyToken) }
            break
          }
          batch = happy
        }
      }
      state.solved++
      ctx.reply({ solutions }, { delay: auction === null ? 300 : THINKING_MS[solver] })
      ctx.say(
        solutions.length ? `${name}'s engine finds a route: the ${LABELS[state.homePool]} would give ${state.last!.output}.` : `${name}'s engine finds no route that respects the limits.`,
        auction === null ? undefined : 'The engine only does the maths. It never touches keys, money or the chain.',
      )
    },
    face: (s) => ({ doing: s.last ? `last route: ${s.last.output}` : 'idle', facts: [['trades with', LABELS[s.homePool]!], ['problems solved', String(s.solved)]] }),
  }
}
function poolOutput(pool: any, sellToken: string, buyToken: string, sold: bigint): bigint {
  const withFee = sold * 997n
  return (withFee * BigInt(pool.tokens[buyToken].balance)) / (BigInt(pool.tokens[sellToken].balance) * 1000n + withFee)
}

const poolIndexer: Service<{ pools: Pool[]; block: number }> = {
  id: 'pool-indexer',
  init: async (g) => ({ pools: await readPools((_, c) => g.read(c)), block: g.block }),
  async handle(state, ctx) {
    state.pools = await readPools(ctx.read)
    state.block = ctx.message.body.number
    for (const s of SOLVERS) ctx.send(driverOf(s), 'http', 'pools', { block: state.block, pools: state.pools })
    ctx.say(`A trade moved a pool in block ${blockNo(state.block)}. The pool indexer tells the drivers.`)
  },
  face: (s) => ({
    doing: `up to date with block ${blockNo(s.block)}`,
    facts: s.pools.map((p) => [LABELS[p.address]!, `${amount(p.reserves[WETH]!, WETH, 1)} / ${amount(p.reserves[USDC]!, USDC, 0)}`]),
  }),
}

export const solverServices: Service[] = [...SOLVERS.flatMap((s) => [makeDriver(s), makeEngine(s)]), poolIndexer]
