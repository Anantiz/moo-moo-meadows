// The stories a viewer can play, from the first tick to the last, and back.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { ROAD } from '../src/atlas.ts'
import { ACCOUNTS } from '../src/chain/addresses.ts'
import { fingerprint } from '../src/kernel/kernel.ts'
import { ALL } from '../src/solver/strategies.ts'
import { bids, intentsOf, open, until } from './helpers.ts'

test('a normal trade runs to the payout, and undoes to an identical start', async (t) => {
  const { game, setup } = await open(t, 'normal')
  const pools = async () => JSON.stringify((await game.inspect('pools')).state)
  const poolsBefore = await pools()
  const seen = [game.view().fingerprint]
  const end = await until(game, (v) => {
    seen.push(v.fingerprint)
    return v.idle
  })
  const { minimum, delivered, missing, contract, breaker } = end.scoreboard!
  assert.deepEqual({ minimum, delivered, missing, contract, breaker }, { minimum: '2,982.39 USDC', delivered: '2,997.38 USDC', missing: null, contract: { accepted: true, reason: null }, breaker: 'valid' })
assert.deepEqual(end.steps.map((x) => x.title), [...ROAD, 'The reward arrives'], 'every step of the road happens, once and in order')
  assert.deepEqual((end.faces as any)['driver-daisy'].facts.at(-1), ['earned', '0.9993 COW'])
  assert.notEqual(await pools(), poolsBefore)

  // The fingerprint is worked out again from the whole world at every tick, not looked up.
  for (let n = seen.length - 2; n >= 0; n--) assert.equal((await game.move('back')).fingerprint, seen[n], `tick ${n} is the same on the way back`)
  assert.equal(await pools(), poolsBefore, 'the contracts are back too')
  assert.equal(fingerprint(setup.genesis), seen[0])
  const fresh = await open(t, 'normal')
  assert.equal(fresh.game.view().fingerprint, seen[0], 'the start equals that of a new world')
})

test('a broken promise: the contract accepts, CoW\'s validator objects', async (t) => {
  const { game } = await open(t, 'broken')
  const verdict = await until(game, (v) => v.scoreboard?.breaker === 'invalid')
  const s = verdict.scoreboard!
  assert.equal(s.contract!.accepted, true)
  assert.deepEqual(bids(verdict), { Daisy: '2,997.38 USDC', Bramble: '3,009.85 USDC' })
  assert.equal(s.delivered, '2,988.93 USDC')
  assert.equal(s.missing, '20.92 USDC')
  assert.deepEqual(s.verdict!.checks, { check_solver: true, check_execution: true, check_orders: false, check_hooks: true })
  assert.match(s.verdict!.error!, /^Invalid settlement: id 5001/)
  // The solver is off the list in the next block, and does not win again.
  await until(game, (v) => (v.faces as any).allowlist.doing === 'Bramble was removed')
  assert.equal(((await game.inspect('allowlist')).state as any).solvers[ACCOUNTS.bramble.address.toLowerCase()].isSolver, false)
  const { USDC, WETH } = await import('../src/chain/addresses.ts')
  await until(game, (v) => v.tick!.message.name === 'seal')
  await game.act('order', { sellToken: WETH, buyToken: USDC, sellAmount: '1000000000000000000' })
  const second = await until(game, (v) => v.scoreboard?.breaker === 'valid')
  assert.deepEqual(Object.keys(bids(second)), ['Daisy'])
})

test('going back and making Bramble honest leads somewhere else', async (t) => {
  const { game } = await open(t, 'broken')
  const first = await until(game, (v) => v.scoreboard?.breaker === 'invalid')
  await game.move(String(first.steps.find((x) => x.title === ROAD[0])!.n))
  await game.act('behaviour', { behaviour: 'honest' })
  assert.ok(game.view().last < first.last, 'the old future is gone')
  const second = await until(game, (v) => v.scoreboard?.breaker === 'valid')
  assert.equal(second.scoreboard!.bids.find((b) => b.winner)!.solver, 'Daisy')
  assert.equal(second.scoreboard!.missing, null)
})

test('below the limit: the contract refuses and nothing moves', async (t) => {
  const { game } = await open(t, 'normal')
  await game.move('forward')
  const before = (game.view().faces as any).wallet.doing
  await game.act('behaviour', { behaviour: 'below-limit' })
  const v = await until(game, (x) => x.scoreboard?.contract != null)
  assert.deepEqual(v.scoreboard!.contract, { accepted: false, reason: 'GPv2: limit price not respected' })
  const later = await until(game, (x) => x.tick!.message.name === 'seal')
  assert.equal((later.faces as any).wallet.doing, before)
})

test('the same actions give the same states in another process', async (t) => {
  const { game } = await open(t, 'broken')
  const here: string[] = []
  for (let i = 0; i < 70; i++) here.push((await game.move('forward')).fingerprint)
  const script = `const { open } = await import(${JSON.stringify(new URL('./helpers.ts', import.meta.url).href)})
    const { game, setup } = await open(null, 'broken'); const out = []
    for (let i = 0; i < 70; i++) out.push((await game.move('forward')).fingerprint)
    setup.validator.stop(); console.log(JSON.stringify(out))`
  const there = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: 'Asia/Tokyo', LANG: 'fr_FR.UTF-8' }, encoding: 'utf8' }))
  assert.deepEqual(there, here)
})

test('jumps, and every building opens at every stage', async (t) => {
  const { BUILDINGS } = await import('../src/atlas.ts')
  const { game } = await open(t, 'broken')
  for (const to of ['start', 'next-auction', 'next-block', '48', 'previous-block', 'previous-step', 'next-step', '70', '3']) {
    await game.move(to)
    for (const b of [...BUILDINGS, { id: 'chain', reality: 'simplified' }]) {
      const inside = await game.inspect(b.id)
      if (b.reality !== 'absent') assert.ok(inside.state && typeof inside.state === 'object', `${b.id} has a state`)
    }
  }
  assert.equal(game.timeline.cursor, 3)
  await assert.rejects(game.move('sideways'))
})

test('major steps stop where something matters, and an idle world stays put', async (t) => {
  const { game } = await open(t, 'broken')
  const titles: string[] = []
  for (;;) {
    const v = await game.move('next-step')
    if (v.notice) break
    titles.push(v.tick!.milestone!)
  }
  assert.deepEqual(titles, [
    'You change how Bramble behaves', ...ROAD.slice(0, 5), 'Bramble promises more than it will pay', ...ROAD.slice(5, 10), 'The solver loses its place', ROAD[10],
  ])
  const v = game.view()
  assert.equal(v.cursor, v.last, 'looking ahead in vain leaves no empty ticks behind')
  while (game.timeline.cursor) await game.move('previous-step')
  assert.equal((await game.move(String(v.plan.steps[6]!.n))).tick!.milestone, 'Bramble promises more than it will pay')
})

test('the number of steps is known from the start and does not grow on the way', async (t) => {
  const { game } = await open(t, 'normal')
  for (const [story, total] of [['normal', 12], ['broken', 14]] as const) {
    const { plan } = await game.start(story)
    assert.equal(plan.steps.length, total)
    for (;;) {
      const v = await game.move('next-step')
      if (v.notice) break
      assert.deepEqual(v.plan, plan)
      assert.deepEqual(v.steps.map((s) => s.n), plan.steps.slice(0, v.steps.length).map((s) => s.n), 'the rehearsal was right')
    }
    assert.equal(game.view().steps.length, total, 'and all of them happen')
  }
  assert.equal((await game.start('free')).plan.steps.length, 0)
  // Nobody accepts this price, so the auctions go on until the order expires.
  const hopeless = { ...intentsOf('cow', game)[0]!, buyAmount: '9'.repeat(25) }
  assert.equal((await game.act('intents', { intents: [hopeless], strategies: ALL })).plan.ends, false)
})
