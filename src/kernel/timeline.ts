// The past, and the part of the future already seen.
import { Kernel } from './kernel.ts'
import type { Tick, World } from './types.ts'

export interface Frame { world: World; tick: Tick | null }

export class Timeline {
  frames: Frame[]
  cursor = 0
  private readonly kernel: Kernel
  constructor(kernel: Kernel, start: World) {
    this.kernel = kernel
    this.frames = [{ world: start, tick: null }]
  }
  get current(): Frame { return this.frames[this.cursor]! }

  async forward(): Promise<void> {
    if (this.cursor === this.frames.length - 1) this.frames.push(await this.kernel.step(this.current.world))
    this.cursor++
  }

  /** Going back is only a pointer move: the older world was never modified. */
  back(): boolean {
    if (this.cursor === 0) return false
    this.cursor--
    return true
  }

  /** Doing something in the past discards the future that followed it. */
  async act(to: string, name: string, body: any): Promise<void> {
    const next = await this.kernel.act(this.current.world, to, name, body)
    this.frames.length = this.cursor + 1
    this.frames.push(next)
    this.cursor++
  }
}
