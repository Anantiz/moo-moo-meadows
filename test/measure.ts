// Measures what one tick costs. `python3 governance/bin/gov.py run tick-cost -- node test/measure.ts`
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { open } from './helpers.ts'

const { game, setup } = await open(null, 'broken')
const times: number[] = []
for (let i = 0; i < 100; i++) {
  const began = performance.now()
  await game.timeline.forward()
  times.push(performance.now() - began)
}
const undo: number[] = []
while (game.timeline.cursor) { const began = performance.now(); game.timeline.back(); undo.push(performance.now() - began) }
setup.validator.stop()
times.sort((a, b) => a - b)
const values = {
  ticks: times.length,
  tick_ms_median: Number(times[50]!.toFixed(2)), tick_ms_worst: Number(times.at(-1)!.toFixed(1)),
  undo_ms_worst: Number(Math.max(...undo).toFixed(3)),
  world_kb: Math.round(JSON.stringify(game.timeline.frames.at(-1)!.world).length / 1024),
  server_rss_mb: Math.round(process.memoryUsage().rss / 1e6),
}
console.log(values)
if (process.env.GOV_RUN) {
  const inputs = Object.fromEntries(['package-lock.json', 'src/kernel/kernel.ts', 'src/chain/evm.ts'].map((f) => [f, createHash('sha256').update(readFileSync(new URL(`../${f}`, import.meta.url))).digest('hex')]))
  writeFileSync(process.env.GOV_RUN, JSON.stringify({ inputs, caches: [], values }))
}
