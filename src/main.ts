// Starts the world and says where to look. `play` builds first.
import { spawn } from 'node:child_process'
import { serve } from './server.ts'

const port = Number(process.env.PORT ?? 4680)
try {
  await serve(port)
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e
  console.error(`Port ${port} is taken. Is the world already open at http://localhost:${port}? Otherwise: PORT=4681 ./play`)
  process.exit(1)
}
const url = `http://localhost:${port}`
console.log(`\n  The meadows are open at ${url}\n  Press Ctrl+C to close them.\n`)
if (process.stdout.isTTY && !process.env.NO_OPEN) {
  const opener = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore', detached: true })
  opener.on('error', () => {}) // no way to open a browser from here; the address is printed
  opener.unref()
}
