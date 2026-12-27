// Compiles the two toy contracts and bundles the page. Takes a second or two.
// It is a program of its own, so that the memory the compiler needs is gone before the world opens.
import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { compileToyContracts } from './chain/compile.ts'

const root = new URL('../', import.meta.url)
const out = new URL('build/ui/', root)

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
compileToyContracts()
await build({
  entryPoints: [fileURLToPath(new URL('src/ui/main.ts', root))], outfile: fileURLToPath(new URL('main.js', out)),
  bundle: true, minify: true, format: 'esm', target: 'firefox128', logLevel: 'warning',
})
const copy = (from: string) => cp(new URL(from, root), new URL(from.split('/').at(-1)!, out))
const fonts = ['sans-latin-400', 'sans-latin-500', 'sans-latin-600', 'sans-latin-700', 'mono-latin-400', 'mono-latin-500']
await Promise.all([
  copy('src/ui/index.html'), copy('src/ui/style.css'), copy('src/ui/intents.css'),
  ...fonts.map((f) => copy(`node_modules/@fontsource/fira-${f.split('-')[0]}/files/fira-${f}-normal.woff2`)),
])
