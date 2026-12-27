import type { TestContext } from 'node:test'
import { Game } from '../src/server.ts'
import { PRESETS, toIntent } from '../src/solver/presets.ts'
import { createSetup } from '../src/world.ts'

export type Play = Game

/** Opens a world that closes with the test, also when the test fails. */
export async function open(t: TestContext | null, story: string) {
  const setup = await createSetup()
  t?.after(() => setup.validator.stop())
  const game = new Game(setup)
  await game.start(story)
  return { game, setup }
}
/** Steps until the test is satisfied, and fails if that never happens. */
export async function until(game: Play, done: (v: ReturnType<Play['view']>) => boolean, max = 200) {
  for (let i = 0; i < max; i++) {
    const view = await game.move('forward')
    if (done(view)) return view
  }
  throw new Error(`did not happen within ${max} ticks`)
}
export const bids = (v: ReturnType<Play['view']>) => Object.fromEntries((v.scoreboard?.bids ?? []).map((b) => [b.solver, b.promised]))
/** An example from the intent board, as the board would send it. */
export const intentsOf = (preset: string, game: Play) => PRESETS.find((p) => p.id === preset)!.intents.map((d) => toIntent(d, game.view().prices, 120))
