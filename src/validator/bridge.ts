// Keeps one Python process around that answers with CoW's own validator (see adapter.py).
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export interface Verdict {
  valid: boolean
  /** The message of the library's `InvalidSettlement` exception. */
  error: string | null
  checks: Record<string, boolean>
  log: { level: string; message: string }[]
}

/** Made by `play` on machines where Nix does not provide the one Python package the library needs. */
const VENV = fileURLToPath(new URL('../../build/venv/bin/python', import.meta.url))

export class Validator {
  private process: ChildProcessWithoutNullStreams | null = null
  private pending: { resolve: (v: Verdict) => void; reject: (e: Error) => void }[] = []
  private stderr = ''

  inspect(request: { onchain: any; offchain: any }): Promise<Verdict> {
    const process = (this.process ??= this.start())
    return new Promise((resolve, reject) => {
      this.pending.push({ resolve, reject })
      process.stdin.write(`${JSON.stringify(request)}\n`)
    })
  }
  stop() {
    this.process?.kill()
    this.process = null
  }

  private start() {
    const python = process.env.MOO_PYTHON ?? (existsSync(VENV) ? VENV : 'python3')
    const child = spawn(python, [fileURLToPath(new URL('./adapter.py', import.meta.url))])
    const fail = (why: string) => {
      if (this.process !== child) return
      this.process = null
      this.pending.splice(0).forEach((p) => p.reject(new Error(`CoW's validator did not answer: ${why}`)))
    }
    child.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-2000) })
    child.on('error', (e) => fail(e.message))
    child.on('exit', (code) => fail(`it stopped with code ${code}. ${this.stderr}`))
    child.stdin.on('error', () => {}) // the exit handler reports it
    createInterface({ input: child.stdout }).on('line', (line) => {
      const answer = JSON.parse(line)
      const job = this.pending.shift()
      if ('crash' in answer) job?.reject(new Error(`CoW's validator could not read the data: ${answer.crash}`))
      else job?.resolve(answer)
    })
    return child
  }
}
