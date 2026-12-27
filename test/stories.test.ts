// The stories a viewer can play, from the first tick to the last, and back.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fingerprint } from '../src/kernel/kernel.ts'
import { bids, open, until } from './helpers.ts'

test('a normal trade runs to the payout, and undoes to an identical start', async (t) => {
  const { game, setup } = await open(t, 'normal')
  const pools = async () => JSON.stringify((await game.inspect('pools')).state)
  const poolsBefore = await pools()
  const seen = [game.view().fingerprint]
  const end = await until(game, (v) => {
    seen.push(v.fingerprint)
    return v.quiet && v.chapters.includes(12)
  })
  const { minimum, delivered, missing, contract, breaker } = end.scoreboard!
  assert.deepEqual({ minimum, delivered, missing, contract, breaker }, { minimum: '2,982.39 USDC', delivered: '2,997.38 USDC', missing: null, contract: { accepted: true, reason: null }, breaker: 'valid' })
  assert.deepEqual([...new Set(end.chapters)].filter((c) => c !== null).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'every step of the story happens')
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
  assert.equal(((await game.inspect('allowlist')).state as any).solvers.Bramble.isSolver, false)
  const { USDC, WETH } = await import('../src/chain/addresses.ts')
  await until(game, (v) => v.tick!.message.name === 'seal')
  await game.act('order', { sellToken: WETH, buyToken: USDC, sellAmount: '1000000000000000000' })
  const second = await until(game, (v) => v.scoreboard?.breaker === 'valid')
  assert.deepEqual(Object.keys(bids(second)), ['Daisy'])
})

test('going back and making Bramble honest leads somewhere else', async (t) => {
  const { game } = await open(t, 'broken')
  const first = await until(game, (v) => v.scoreboard?.breaker === 'invalid')
  await game.move('chapter-1')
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
  for (const to of ['start', 'next-auction', 'next-block', 'chapter-11', 'previous-block', 'chapter-12', '3']) {
    await game.move(to)
    for (const b of [...BUILDINGS, { id: 'chain', reality: 'simplified' }]) {
      const inside = await game.inspect(b.id)
      if (b.reality !== 'absent') assert.ok(inside.state && typeof inside.state === 'object', `${b.id} has a state`)
    }
  }
  assert.equal(game.timeline.cursor, 3)
  await assert.rejects(game.move('sideways'))
})
