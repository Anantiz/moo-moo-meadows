// Several intents at once, and the strategies of the house solver.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POOLS, USDC, WETH } from '../src/chain/addresses.ts'
import { PRESETS } from '../src/solver/presets.ts'
import { ALL, STRATEGIES, type Strategy } from '../src/solver/strategies.ts'
import { intentsOf, open, until, type Play } from './helpers.ts'

const filled = (v: ReturnType<Play['view']>) => v.basket!.rows.every((r) => r.got) && v.basket!.verdicts.every((x) => x.breaker && x.breaker !== 'checking')
const without = (...off: Strategy[]) => ALL.filter((s) => !off.includes(s))

test('every example shows its strategy, on the board and on the chain', async (t) => {
  const { game } = await open(t, 'free')
  for (const preset of PRESETS) {
    await game.start('free')
    const intents = intentsOf(preset.id, game)
    const { ideas, short } = await game.preview({ intents, strategies: ALL })
    assert.deepEqual(short, [], `${preset.title}: everybody can pay`)
    assert.ok(ideas.some((i) => i.strategy === preset.shows && i.solutionId !== null), `${preset.title}: proposes ${preset.shows}`)

    await game.act('intents', { intents, strategies: ALL })
    const { basket } = await until(game, filled, 260)
    assert.ok(basket!.named)
    const { notes } = (await game.inspect('engine-buttercup')).state as any
    assert.ok(notes.flatMap((n: any) => n.ideas).flatMap((i: any) => i.swaps).every((s: any) => POOLS.some((p) => p.address === s.pool)), 'the notes name real pools')
    assert.ok(basket!.verdicts.some((v) => v.how === preset.shows && v.solver === 'Buttercup'), `${preset.title}: ${preset.shows} wins the auction`)
    assert.ok(basket!.verdicts.every((v) => v.breaker === 'valid'), `${preset.title}: CoW's validator agrees with every settlement`)
  }
})

test('the preview keeps its word: nobody below the minimum, and nothing out of thin air', async (t) => {
  const { game } = await open(t, 'free')
  for (const preset of PRESETS) {
    const intents = intentsOf(preset.id, game)
    const { ideas } = await game.preview({ intents, strategies: ALL })
    for (const idea of ideas.filter((i) => i.works)) {
      const balance: Record<string, bigint> = {}
      const move = (token: string, by: bigint) => { balance[token] = (balance[token] ?? 0n) + by }
      for (const [n, gets] of Object.entries(idea.receives)) {
        const o = intents[Number(n)]!
        assert.ok(BigInt(gets) >= BigInt(o.buyAmount), `${preset.title}, ${idea.strategy}`)
        move(o.sellToken, BigInt(o.sellAmount)); move(o.buyToken, -BigInt(gets))
      }
      for (const s of idea.swaps) { move(s.tokenIn, -BigInt(s.amountIn)); move(s.tokenOut, BigInt(s.amountOut)) }
      // What comes in covers what goes out, up to a millionth, which the protocol fee pays for.
      for (const [token, left] of Object.entries(balance)) assert.ok(left >= 0n, `${preset.title}, ${idea.strategy}: ${left} of ${token} is missing`)
    }
  }
})

test('without its strategy, an example ends differently', async (t) => {
  const { game } = await open(t, 'free')
  const proposed = async (id: string, strategies: Strategy[]) => (await game.preview({ intents: intentsOf(id, game), strategies })).ideas.filter((i) => i.solutionId !== null)
  const served = (ideas: { orders: string[]; receives: object }[]) => new Set(ideas.flatMap((i) => Object.keys(i.receives))).size
  assert.equal(served(await proposed('cow', ALL)), 2)
  assert.equal(served(await proposed('cow', without('cow'))), 1, 'you ask for more than any pool can give')
  assert.equal((await proposed('perfect', ALL))[0]!.swaps.length, 0, 'nothing visits a pool')
  assert.equal(served(await proposed('perfect', without('cow'))), 0)
  assert.equal(served(await proposed('ring', ALL)), 3)
  assert.ok(served(await proposed('ring', without('ring'))) < 3)
  const total = (ideas: { score: string }[]) => ideas.reduce((s, i) => s + BigInt(i.score), 0n)
  assert.ok(total(await proposed('split', ALL)) > total(await proposed('split', without('split'))))
  assert.ok(total(await proposed('hop', ALL)) > total(await proposed('hop', ['direct'])))
  assert.deepEqual(await proposed('market', []), [])
  assert.deepEqual(Object.keys(STRATEGIES), ALL)
})

test('intents undo to an identical start, and Buttercup forgets what you told it', async (t) => {
  const { game } = await open(t, 'free')
  const start = game.view()
  await game.act('intents', { intents: intentsOf('ring', game), strategies: without('ring') })
  assert.deepEqual(game.view().house.strategies, without('ring'))
  await until(game, (v) => v.basket!.rows.some((r) => r.got))
  const back = await game.move('start')
  assert.equal(back.fingerprint, start.fingerprint)
  assert.deepEqual(back.house.strategies, ALL)
  assert.equal(back.basket, null)
})

test('Buttercup sleeps through the scripted trades', async (t) => {
  const { game } = await open(t, 'normal')
  assert.equal(game.view().house.awake, false)
  await until(game, (v) => v.scoreboard?.breaker === 'valid')
  assert.ok(game.timeline.frames.every((f) => !f.tick || ![f.tick.message.from, f.tick.message.to].some((x) => x.endsWith('buttercup'))))
})

test('the board refuses nonsense, and nothing changes', async (t) => {
  const { game } = await open(t, 'free')
  const good = intentsOf('cow', game)[0]!
  const bad: [object, RegExp][] = [
    [{ intents: [], strategies: ALL }, /no intent yet/],
    [{ strategies: ALL }, /no intent yet/],
    [{ intents: Array(9).fill(good), strategies: ALL }, /at most 8/],
    [{ intents: [{ ...good, trader: 'toString' }], strategies: ALL }, /nobody by that name/],
    [{ intents: [{ ...good, buyToken: good.sellToken }], strategies: ALL }, /two different tokens/],
    [{ intents: [{ ...good, sellAmount: '-1' }], strategies: ALL }, /more than zero/],
    [{ intents: [{ ...good, buyAmount: 5 }], strategies: ALL }, /more than zero/],
    [{ intents: [{ ...good, validFor: 1e9 }], strategies: ALL }, /good for/],
    [{ intents: [good], strategies: ['magic'] }, /unknown strategy/],
  ]
  const before = game.view().fingerprint
  for (const [body, why] of bad) {
    await assert.rejects(game.act('intents', body), why)
    await assert.rejects(game.preview(body), why)
  }
  assert.equal(game.view().fingerprint, before)
  assert.equal(game.timeline.frames.length, 1)
  const { short } = await game.preview({ intents: [{ ...good, sellAmount: '4000000000000000000' }, { ...good, sellAmount: '4000000000000000000' }], strategies: ALL })
  assert.deepEqual(short, [1], 'the second one spends what the first one already took')
})

test('a trade moves the pools it used, and only those', async (t) => {
  const { game } = await open(t, 'free')
  const reserves = async () => Object.fromEntries(((await game.inspect('pools')).state as any).pools.map((p: any) => [p.address, JSON.stringify(p.reserves)]))
  const before = await reserves()
  await game.act('intents', { intents: [{ trader: 'goat', sellToken: USDC, buyToken: WETH, sellAmount: '300000000', buyAmount: '1', validFor: 120 }], strategies: ['direct'] })
  await until(game, (v) => !!v.basket!.rows[0]!.got)
  const after = await reserves()
  assert.equal(POOLS.filter((p) => before[p.address] !== after[p.address]).length, 1)
})
