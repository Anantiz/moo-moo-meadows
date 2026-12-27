// The console and the explanations: nothing in the world may be left without words, and every
// place in CoW's code must be where we say it is.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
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
