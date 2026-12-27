// The console and the explanations: nothing in the world may be left without words, and every
// place in CoW's code must be where we say it is.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BUILDINGS, CHAIN } from '../src/atlas.ts'
import { explain } from '../src/explain.ts'
import { allDocs, allPlaces, CONTRACT_PLACES, REPOS } from '../src/real.ts'
import { ALL } from '../src/solver/strategies.ts'
import { intentsOf, open, type Play } from './helpers.ts'

test('every field of every message and every service has an explanation', async (t) => {
  const { game } = await open(t, 'normal')
  const missing = new Set<string>()
  const walk = (value: any, path: string[]) => {
    if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) {
      if (!Array.isArray(value) && !explain(k, path)) missing.add(`${k}, in ${path.join(' > ').slice(0, 80)}`)
      walk(v, [...path, k])
    }
  }
  for (const story of ['normal', 'broken', 'free']) {
    await game.start(story)
    if (story === 'free') await game.act('intents', { intents: intentsOf('market', game), strategies: ALL.slice(1) })
    for (let i = 0; i < 110; i++) await game.timeline.forward()
    for (const { tick } of game.timeline.frames.slice(1)) walk(tick!.message.body, [tick!.message.kind === 'reply' ? `answer ${tick!.message.name}` : tick!.message.name])
    for (const [id, state] of Object.entries(game.timeline.current.world.services)) walk(state, [`state:${id}`])
    for (const id of ['settlement', 'allowlist', 'pools', 'relayer']) walk((await game.inspect(id)).state, [`state:${id}`])
  }
  assert.deepEqual([...missing], [], 'write these into src/explain.ts')
})

test('every message is written down with a request, a content and its real counterpart', async (t) => {
  const { game } = await open(t, 'free')
  await game.act('intents', { intents: intentsOf('market', game), strategies: ALL.slice(1) })
  const look = async () => { for (let i = 0; i < 110; i++) await game.timeline.forward(); describe(game) }
  await look()
  await game.start('broken')
  await look()
  const settle = game.timeline.frames.find((f) => f.tick?.message.name === 'execute')!.tick!.n
  assert.deepEqual(game.detail(settle).calls.filter((c) => c.depth === 1).map((c) => c.call), ['isSolver', 'ecrecover', 'transferFromAccounts', 'swap', 'transfer'])
})
function describe(game: Play) {
  for (const { n } of game.timeline.frames.slice(1).map((f) => f.tick!)) {
    const d = game.detail(n)
    const what = `tick ${n}, ${d.kind} ${d.name}`
    assert.ok(d.wire && d.title && d.gist, `${what} needs a line in src/console.ts`)
    assert.ok(d.real.places.length || d.real.differs, what)
    assert.doesNotMatch(d.real.differs ?? '', /Nobody has written down/, `${what} needs an entry in src/real.ts`)
    assert.doesNotMatch(d.wire + d.gist, /undefined|\[object|NaN/, what)
  }
}

test('the logs say who heard and said what, for everything and for one building', async (t) => {
  const { game } = await open(t, 'broken')
  await game.move('70')
  const all = game.logs('all').entries
  assert.deepEqual(all.map((e) => e.n), Array.from({ length: 70 }, (_, i) => i + 1), 'every message once, in order')
  const autopilot = game.logs('autopilot').entries
  assert.ok(autopilot.every((e) => (e.way === 'in' ? e.to : e.from) === 'autopilot'))
  const heard = autopilot.filter((e) => e.way === 'in')
  assert.deepEqual(heard.map((e) => e.n), all.filter((e) => e.to === 'autopilot').map((e) => e.n))
  assert.ok(heard.every((e) => e.did), 'and what it did about it')
  assert.ok(autopilot.some((e) => e.way === 'out' && e.name === 'POST /solve' && e.to === 'driver-bramble'))
  // A contract has no program of its own. Its log is the calls that reached it.
  assert.ok(game.logs('pools').entries.some((e) => e.calls.some((c) => c.includes('swap('))))
  assert.ok(game.logs('allowlist').entries.some((e) => e.calls.some((c) => c.includes('isSolver('))))
  for (const b of [...BUILDINGS, CHAIN]) for (const e of game.logs(b.id).entries) assert.doesNotMatch(`${e.wire} ${e.gist} ${e.did} ${e.calls}`, /undefined|\[object|NaN/, b.id)
  await game.move('3')
  assert.ok(game.logs('cowswap').entries.some((e) => e.way === 'out') && game.logs('all').entries.length === 3, 'going back takes the lines away')
  assert.throws(() => game.logs('nobody'))
})

test('the ground shows balances, queues and rows as they are at that moment', async (t) => {
  const { game } = await open(t, 'normal')
  const cell = (id: string, row: string, column = 1) => game.view().ledger.find((e) => e.id === id)!.rows.find((r) => r[0] === row)?.[column]
  assert.equal(cell('wallet', 'You'), '5.00')
  await game.move('21')
  assert.equal(cell('autopilot', 'bids', 2), 'auction 5001, asked 2')
  await game.move('74')
  assert.equal(cell('wallet', 'You'), '4.00')
  assert.equal(cell('wallet', 'You', 2), '3,997.38')
  await game.move('start')
  assert.equal(cell('wallet', 'You'), '5.00')
  for (const story of ['broken', 'free']) {
    await game.start(story)
    if (story === 'free') await game.act('intents', { intents: intentsOf('market', game), strategies: ALL })
    for (let i = 0; i < 110; i++) { await game.move('forward'); 
      for (const table of game.view().ledger) assert.ok(table.rows.every((r) => r.length === table.columns.length), `${table.title}: a cell for every column`)
      assert.doesNotMatch(JSON.stringify(game.view().ledger), /undefined|null|\[object|NaN|somebody/)
    }
  }
})

test('the real functions are on the lines we link to', (t) => {
  const places = [...allPlaces(), ...Object.values(CONTRACT_PLACES)]
  assert.ok(places.every((p) => p.line > 0 && REPOS[p.repo].length === 40))
  assert.ok(allDocs().every((d) => d.url.startsWith('https://docs.cow.fi/') && d.look))
  let looked = 0
  for (const p of places) {
    const file = new URL(`../vendor/${p.repo}/${p.file}`, import.meta.url)
    if (!existsSync(new URL(`../vendor/${p.repo}/README.md`, import.meta.url))) continue
    looked++
    assert.ok(readFileSync(file, 'utf8').split('\n')[p.line - 1]?.includes(p.symbol), `${p.symbol} is not on line ${p.line} of ${p.repo}/${p.file}`)
  }
  t.diagnostic(`${looked} of ${places.length} looked up; the others need repositories that are not in vendor/`)
})
