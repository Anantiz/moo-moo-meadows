// The solvers' side: a driver and an engine each, and the pool indexer that feeds them.
//
// Daisy runs CoW's own driver. Bramble runs its own, as many real solvers do ("colocated").
// That is why only Bramble is able to lie: CoW's driver works out the bid from the very
// transaction it is going to send. Buttercup is the house solver: CoW's driver as well, and an
// engine that tries every strategy in src/solver/strategies.ts and shows its notes.
import { decodeFunctionResult, encodeFunctionData, keccak256, type Hex } from 'viem'
import { serializeTransaction } from 'viem'
import { ACCOUNTS, CHAIN_ID, COW, LABELS, POOL_A, POOL_B, POOLS, SETTLEMENT, TOKENS } from '../chain/addresses.ts'
import { poolAbi } from '../chain/evm.ts'
import { envelope, type Context, type Envelope, type Service } from '../kernel/types.ts'
import { ALL, MOST_SOLUTIONS, poolGives, STRATEGIES, think, type Idea, type PoolData, type Strategy, type Wish } from '../solver/strategies.ts'
import { score } from './arbitrator.ts'
import { NATIVE_PRICES } from './autopilot.ts'
import { blockNo, amount, driverOf, engineOf, listing, plural, PROTOCOL_FEE_BPS, SOLVER_NAMES, SOLVERS, take, TWO_SOLVERS, units, type Solver } from './common.ts'
import { encodeSettlement, executedBuy, type Plan } from './settlement-encoding.ts'

export type Pool = Omit<PoolData, 'id'> & { address: Hex }
const HOME_POOL: Record<'daisy' | 'bramble', Hex> = { daisy: POOL_A, bramble: POOL_B }

export async function readPools(read: (what: string, call: { to: string; data: string }) => Promise<{ data: string }>): Promise<Pool[]> {
  return Promise.all(POOLS.map(async ({ address, name, feeBps, tokens: [one, two] }) => {
    const { data } = await read(`reserves of the ${LABELS[address]}`, { to: address, data: encodeFunctionData({ abi: poolAbi, functionName: 'reserves' }) })
    const [r1, r2] = decodeFunctionResult({ abi: poolAbi, functionName: 'reserves', data: data as Hex }) as [bigint, bigint]
    return { address, name, feeBps, reserves: { [one]: r1.toString(), [two]: r2.toString() } }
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
  /** By the raw transaction's hash: one auction can be won with several solutions. */
  submitted: Record<string, { client: Envelope; auctionId: number }>
  cowEarned: string
}

function makeDriver(solver: Solver): Service<DriverState> {
  const name = SOLVER_NAMES[solver]
  const account = ACCOUNTS[solver]
  return {
    id: driverOf(solver),
    init: async (g) => ({
      solver: account.address.toLowerCase(), runs: solver === 'bramble' ? 'its own driver' : "CoW's driver", behaviour: 'honest',
      pools: await readPools((_, c) => g.read(c)), nonce: 0, solutions: {}, waiting: {}, submitted: {}, cowEarned: '0',
    }),
    async handle(state, ctx) {
      const { message: m } = ctx
      const liquidity = () => state.pools.map((p, i) => ({
        kind: 'constantProduct', id: String(i), address: p.address, router: p.address, fee: String(p.feeBps / 10_000), gasEstimate: '110000',
        tokens: Object.fromEntries(Object.entries(p.reserves).map(([t, balance]) => [t, { balance }])),
      }))
      const askEngine = (body: any) => ctx.send(engineOf(solver), 'http', 'POST /solve', {
        tokens: Object.fromEntries(Object.entries(TOKENS).map(([t, { decimals, symbol }]) => [t, { decimals, symbol, referencePrice: NATIVE_PRICES[t], availableBalance: '0', trusted: true }])),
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
        state.submitted[keccak256(raw)] = { client: envelope(m), auctionId: m.body.auctionId }
        const [uid] = Object.keys(solution.delivers)
        const lied = solution.delivers[uid!] !== solution.promises[uid!]
        const buy = solution.plan.orders[0].buyToken
        ctx.milestone('The winner signs a transaction')
        return ctx.say(
          lied
            ? `${name} signs a transaction that delivers ${amount(solution.delivers[uid!]!, buy)}, not the ${amount(solution.promises[uid!]!, buy)} it promised.`
            : `${name}'s driver signs the settlement transaction and sends it to the chain. It delivers ${what(solution)}, as promised.`,
          lied ? `At this moment only ${name} knows.` : 'A solver earns the right to settle by winning, and pays for the transaction itself.',
        )
      }
      if (m.kind === 'block') {
        const { receipt, cowReceived } = m.body
        if (cowReceived) {
          state.cowEarned = (BigInt(state.cowEarned) + BigInt(cowReceived)).toString()
          return ctx.say(`${name} receives ${amount(cowReceived, COW, 4)} for its work.`, 'That is the end of the road for this trade: from the signature to the solver being paid.')
        }
        const job = state.submitted[receipt.txHash]
        if (!job) return
        delete state.submitted[receipt.txHash]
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
        const swaps = s.interactions.map((x: any) => ({ pool: state.pools[Number(x.id)]!.address, tokenIn: x.inputToken, tokenOut: x.outputToken, amountIn: x.inputAmount, amountOut: x.outputAmount }))
        const plan: Plan = { orders, prices: s.prices, swaps }
        solutions.push(await prepare(state, ctx, s.id, plan, job.auction.id))
      }
      state.solutions = { [job.auction.id]: solutions }
      const bids = solutions.map((s) => {
        const orders = Object.fromEntries(s.plan.orders.map((o: any) => [o.uid, {
          side: 'sell', sellToken: o.sellToken, buyToken: o.buyToken, limitSell: o.sellAmount, limitBuy: o.buyAmount, executedSell: o.sellAmount, executedBuy: s.promises[o.uid]!,
        }]))
        const bid = { solver: state.solver, driver: driverOf(solver), solutionId: s.id, orders }
        return { solutionId: s.id, score: safeScore(bid), submissionAddress: state.solver, orders, clearingPrices: s.plan.prices, gas: 0 }
      })
      ctx.reply({ solutions: bids }, { to: job.client })
      const [first] = solutions
      if (!first) return ctx.say(`${name} finds nothing that beats the limits and bids nothing.`)
      const [uid] = Object.keys(first.promises)
      const promise = solutions.length > 1 ? `${plural(solutions.length, 'solution')}: ${solutions.map(what).join('; ')}` : what(first)
      if (first.promises[uid!] !== first.delivers[uid!]) ctx.milestone(`${name} promises more than it will pay`)
      ctx.say(
        first.promises[uid!] === first.delivers[uid!]
          ? `${name}'s driver builds the transaction, tries it out on the current chain and bids ${promise}.`
          : `${name} knows its transaction will pay ${amount(first.delivers[uid!]!, first.plan.orders[0].buyToken)}, and bids ${promise}.`,
        first.promises[uid!] === first.delivers[uid!] ? 'The protocol fee is already taken out of that amount.' : 'The bid carries only the number. Nothing in it shows how the solver got there.',
      )
    },
    face: (s) => ({
      doing: Object.keys(s.submitted).length ? 'waiting for its transaction' : Object.keys(s.waiting).length ? 'waiting for its engine' : 'ready',
      facts: [
        ['runs', s.runs], ['behaviour', s.behaviour],
        ...Object.values(s.solutions).flat().slice(0, 1).flatMap((x): [string, string][] => {
          const [uid] = Object.keys(x.promises)
          return [['promises', amount(x.promises[uid!]!, x.plan.orders[0].buyToken)], ['will deliver', amount(x.delivers[uid!]!, x.plan.orders[0].buyToken)]]
        }),
        ['earned', amount(s.cowEarned, COW, 4)],
      ],
    }),
  }
}

/** Everything a solution hands out, in words. */
const what = (s: Solution) => listing(s.plan.orders.map((o) => amount(s.promises[o.uid]!, o.buyToken)))

/** Turns the engine's route into a transaction, and decides what to claim about it. */
async function prepare(state: DriverState, ctx: Context, id: number, plan: Plan, auctionId: number): Promise<Solution> {
  let delivers = Object.fromEntries(plan.orders.map((o): [string, bigint] => [o.uid, executedBuy(plan, o)]))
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
const THINKING_MS: Record<Solver, number> = { daisy: 1500, bramble: 1900, buttercup: 2100 }

function makeEngine(solver: 'daisy' | 'bramble'): Service<EngineState> {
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
        if (!(sellToken in pool.tokens && buyToken in pool.tokens)) continue // it only knows its one pool
        // Everyone on the same pair gets the same price, so drop whoever cannot be satisfied and try again.
        let batch = all
        while (batch.length) {
          const sold = batch.reduce((s, o) => s + BigInt(o.sellAmount), 0n)
          const bought = poolGives(BigInt(pool.tokens[sellToken].balance), BigInt(pool.tokens[buyToken].balance), sold, Math.round(Number(pool.fee) * 10_000))
          const prices = { [sellToken]: bought.toString(), [buyToken]: sold.toString() }
          const happy = batch.filter((o) => executedBuy({ prices }, o) >= BigInt(o.buyAmount))
          if (happy.length === batch.length) {
            solutions.push({
              id: solutions.length + 1, prices, gas: 0,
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

// ---- Buttercup's engine: the micro-solver.

export interface Note { auction: string; orders: (Wish & { owner: string })[]; ideas: Idea[] }
export interface HouseState {
  strategies: Strategy[]
  solved: number
  /** What it thought about the latest auctions, good ideas and bad ones. A real engine keeps this to itself. */
  notes: Note[]
}
const KEEP_NOTES = 6
const eth = (wei: string) => `${units(wei, 18, 5)} ETH`

const houseEngine: Service<HouseState> = {
  id: engineOf('buttercup'),
  init: () => ({ strategies: [...ALL], solved: 0, notes: [] }),
  handle(state, ctx) {
    const { message: m } = ctx
    if (m.kind === 'player') {
      state.strategies = ALL.filter((s) => m.body.strategies.includes(s))
      ctx.milestone('You choose what Buttercup may do')
      return ctx.say(`Buttercup may now use: ${listing(state.strategies.map((s) => STRATEGIES[s].title.toLowerCase())) || 'nothing at all'}.`, 'Strategies are what solvers compete on. The protocol does not care how a solution was found.')
    }
    const { orders, liquidity, tokens, id: auction = null } = m.body
    const pools: PoolData[] = liquidity.map((l: any) => ({
      id: l.id, address: l.address, name: LABELS[l.address]!.replace(' pool', ''), feeBps: Math.round(Number(l.fee) * 10_000),
      reserves: Object.fromEntries(Object.entries(l.tokens).map(([t, x]: any) => [t, x.balance])),
    }))
    const reference = Object.fromEntries(Object.entries(tokens).map(([t, x]: any) => [t, x.referencePrice]))
    const ideas = think({ orders, pools, reference, feeBps: PROTOCOL_FEE_BPS }, state.strategies)
    const chosen = ideas.filter((i) => i.solutionId !== null)
    state.solved++
    // The request numbers the pools. In the notes they go by address, so that they can be read later.
    const named = ideas.map((i) => ({ ...i, swaps: i.swaps.map((s) => ({ ...s, pool: pools.find((p) => p.id === s.pool)!.address })) }))
    if (auction !== null) state.notes = [...state.notes, { auction, orders: orders.map(({ uid, owner, sellToken, buyToken, sellAmount, buyAmount }: any) => ({ uid, owner, sellToken, buyToken, sellAmount, buyAmount })), ideas: named }].slice(-KEEP_NOTES)
    ctx.reply({
      solutions: chosen.map((i) => ({
        id: i.solutionId, prices: i.prices, gas: 0,
        trades: Object.keys(i.receives).map((uid) => ({ kind: 'fulfillment', order: uid, executedAmount: orders.find((o: any) => o.uid === uid).sellAmount, fee: '0' })),
        interactions: i.swaps.map((s) => ({ kind: 'liquidity', internalize: false, id: Number(s.pool), inputToken: s.tokenIn, outputToken: s.tokenOut, inputAmount: s.amountIn, outputAmount: s.amountOut })),
      })),
    }, { delay: auction === null ? 300 : THINKING_MS.buttercup })
    if (auction === null) return ctx.say(chosen[0] ? `Buttercup's engine prices the trade: ${STRATEGIES[chosen[0].strategy].title.toLowerCase()} is best.` : "Buttercup's engine finds no way to price this trade.")
    const works = ideas.filter((i) => i.works).length
    ctx.milestone('Buttercup weighs its strategies')
    ctx.say(
      `Buttercup tries ${plural(ideas.length, 'idea')}. ${works} would work. It proposes ${chosen.length ? listing(chosen.map((i) => `${STRATEGIES[i.strategy].title.toLowerCase()} for ${plural(Object.keys(i.receives).length, 'order')} (${eth(i.score)})`)) : 'nothing'}.`,
      chosen.some((i) => STRATEGIES[i.strategy].family === 'match')
        ? 'When orders feed each other, only the difference visits a pool, and nobody pays a pool fee on the rest.'
        : `Of all ideas that do not overlap, it picks the set with the highest score, at most ${MOST_SOLUTIONS}.`,
    )
  },
  face: (s) => {
    const last = s.notes.at(-1)
    const sent = last?.ideas.filter((i) => i.solutionId !== null) ?? []
    return {
      doing: !last ? 'idle' : sent.length ? `proposed: ${listing(sent.map((i) => STRATEGIES[i.strategy].title.toLowerCase()))}` : 'found nothing',
      facts: [['strategies', `${s.strategies.length} of ${ALL.length} allowed`], ['problems solved', String(s.solved)], ...(last ? [['ideas for the last auction', `${last.ideas.filter((i) => i.works).length} of ${last.ideas.length} work`]] as [string, string][] : [])],
    }
  },
}

const poolIndexer: Service<{ /** Who is told. In reality the drivers ask. */ drivers: Solver[]; pools: Pool[]; block: number }> = {
  id: 'pool-indexer',
  init: async (g) => ({ drivers: TWO_SOLVERS, pools: await readPools((_, c) => g.read(c)), block: g.block }),
  async handle(state, ctx) {
    state.pools = await readPools(ctx.read)
    state.block = ctx.message.body.number
    for (const s of state.drivers) ctx.send(driverOf(s), 'http', 'pools', { block: state.block, pools: state.pools })
    ctx.say(`A trade moved a pool in block ${blockNo(state.block)}. The pool indexer tells the drivers.`)
  },
  face: (s) => ({
    doing: `up to date with block ${blockNo(s.block)}`,
    facts: s.pools.map((p) => [p.name, Object.entries(p.reserves).map(([t, v]) => amount(v, t, 0)).join(' / ')]),
  }),
}

export const solverServices: Service[] = [...SOLVERS.map(makeDriver), makeEngine('daisy'), makeEngine('bramble'), houseEngine, poolIndexer]
