// The edge between the map and the logs. The width is kept in characters, so that a log line of
// 120 characters fits whatever the font measures on this machine.
const LEAST = 60
const MOST = 200
const USUAL = 120
/** The padding and the scroll bar, in pixels. */
const MARGIN = 44
/** The left menu and the map always keep this much. */
const MAP = 680

export function grip(edge: HTMLElement) {
  const ruler = document.createElement('span')
  ruler.style.cssText = 'position:absolute;visibility:hidden;font:400 12px "Fira Mono",monospace'
  ruler.textContent = '0'.repeat(100)
  document.body.append(ruler)
  const one = ruler.getBoundingClientRect().width / 100
  ruler.remove()

  const saved = Number(localStorage.getItem('log-width'))
  let chars = saved >= LEAST && saved <= MOST ? saved : USUAL
  const most = () => Math.max(LEAST, Math.min(MOST, Math.floor((innerWidth - MAP - MARGIN) / one)))
  const apply = () => {
    const now = Math.min(chars, most())
    document.documentElement.style.setProperty('--log', `${Math.round(now * one + MARGIN)}px`)
    edge.setAttribute('aria-valuemin', String(LEAST))
    edge.setAttribute('aria-valuemax', String(most()))
    edge.setAttribute('aria-valuenow', String(now))
  }
  const set = (n: number) => {
    chars = Math.round(Math.max(LEAST, Math.min(most(), n)))
    localStorage.setItem('log-width', String(chars))
    apply()
  }
  apply()
  addEventListener('resize', apply)
  edge.addEventListener('pointerdown', (e) => { edge.setPointerCapture(e.pointerId); edge.classList.add('held'); e.preventDefault(); edge.focus() })
  edge.addEventListener('pointermove', (e) => { if (edge.hasPointerCapture(e.pointerId)) set((innerWidth - e.clientX - MARGIN) / one) })
  for (const end of ['pointerup', 'pointercancel']) edge.addEventListener(end, () => edge.classList.remove('held'))
  edge.addEventListener('dblclick', () => set(USUAL))
  edge.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: 5, ArrowRight: -5 }[e.key]
    if (!by) return
    e.preventDefault(); e.stopPropagation()
    set(Math.min(chars, most()) + by)
  })
}
