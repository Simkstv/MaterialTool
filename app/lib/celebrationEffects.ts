/** Kurze Effekte für erledigte Aufgaben. Alle Elemente entfernen sich nach der Animation selbst. */

const COLORS = [
  'var(--brand-mint-solid)',
  'var(--status-damaged-dot)',
  'var(--status-out-dot)',
  'var(--status-empty-dot)',
  'var(--status-repair-dot)',
]

/** Unter den Hinweisen von vue-sonner, aber über Dialogen und Drawern */
const LAYER_BELOW_TOAST = '9999'
const LAYER_TOP = '1000000000'

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const random = (min: number, max: number) => min + Math.random() * (max - min)

/** Wartet das Ende ab, auch wenn die Animation abgebrochen wird. */
export async function play(element: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Promise<void> {
  await element.animate(keyframes, { fill: 'both', easing: 'ease-out', ...options }).finished.catch(() => {})
}

function createParticle(tag: 'span' | 'img', styles: Partial<CSSStyleDeclaration>): HTMLElement {
  const element = document.createElement(tag)
  element.setAttribute('aria-hidden', 'true')
  Object.assign(element.style, { position: 'fixed', pointerEvents: 'none', zIndex: LAYER_TOP, ...styles })
  document.body.append(element)
  return element
}

function createSticker(src: string, x: number, y: number, size: number, zIndex: string): HTMLElement {
  const element = createParticle('img', {
    left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px`, maxWidth: 'none', zIndex,
  }) as HTMLImageElement
  element.alt = ''
  element.src = src
  return element
}

export function centerOf(element: Element) {
  const rect = element.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width }
}

/** Striche, die von einem Punkt nach außen schießen */
export function burst(x: number, y: number, count: number, distance: number) {
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * 360
    const spark = createParticle('span', {
      left: `${x - 2}px`, top: `${y - 7}px`, width: '4px', height: '14px', borderRadius: '4px',
      background: COLORS[index % COLORS.length]!,
    })
    void play(spark, [
      { transform: `rotate(${angle}deg) translateY(${-distance * 0.4}px) scaleY(0.3)`, opacity: 1 },
      { transform: `rotate(${angle}deg) translateY(${-distance}px) scaleY(1)`, opacity: 1, offset: 0.5 },
      { transform: `rotate(${angle}deg) translateY(${-distance * 1.5}px) scaleY(0)`, opacity: 0 },
    ], { duration: 480 }).then(() => spark.remove())
  }
}

/** Sticker springen im Bogen aus einem Punkt heraus und fallen wieder herunter. */
export function stickerFountain(x: number, y: number, sources: readonly string[]) {
  const middle = (sources.length - 1) / 2
  const spread = window.innerWidth >= 768 ? 84 : 54
  sources.forEach((src, index) => {
    const sticker = createSticker(src, x, y, index % 2 ? 68 : 78, LAYER_BELOW_TOAST)
    const drift = (index - middle) * spread + random(-10, 10)
    const height = random(210, 380)
    const spin = random(-200, 200)
    const keyframes = Array.from({ length: 15 }, (_, step) => {
      const t = step / 14
      const rise = -4 * height * t * (1 - t) + 200 * t * t
      return { transform: `translate(${drift * t}px, ${rise}px) rotate(${spin * t}deg) scale(${Math.min(1, 0.3 + t * 3)})` }
    })
    void play(sticker, keyframes, { duration: 1500, delay: index * 70, easing: 'linear' }).then(() => sticker.remove())
  })
}

export function confetti() {
  const count = Math.min(140, Math.round(window.innerWidth / 6))
  for (let index = 0; index < count; index++) {
    const piece = createParticle('span', {
      left: `${random(0, 100)}%`, top: '-16px', width: '8px', height: '12px', borderRadius: '2px',
      background: COLORS[index % COLORS.length]!,
    })
    void play(piece, [
      { transform: 'none' },
      { transform: `translate(${random(-60, 60)}px, ${window.innerHeight + 40}px) rotate(${random(-900, 900)}deg)` },
    ], { duration: random(1700, 3200), delay: random(0, 700), easing: 'linear' }).then(() => piece.remove())
  }
}

/** Der oberste sichtbare Aufgaben-Ring, z. B. im Header oder im offenen Drawer */
function findTaskRing(): Element | undefined {
  return [...document.querySelectorAll('[data-task-count] svg')].filter((ring) => {
    const rect = ring.getBoundingClientRect()
    return rect.width > 0 && rect.top >= 0 && rect.left >= 0
      && rect.bottom <= window.innerHeight && rect.right <= window.innerWidth
  }).at(-1)
}

/** Lässt den Sticker in den Aufgaben-Ring fliegen; `false`, wenn gerade keiner zu sehen ist. */
export async function flyToTaskRing(source: HTMLImageElement, onLanded: () => void): Promise<boolean> {
  const ring = findTaskRing()
  if (!ring) return false
  const from = centerOf(source)
  const to = centerOf(ring)
  const size = source.offsetWidth
  // Am Desktop ist der Weg deutlich länger als am Handy: etwas mehr Zeit und ein weiterer Bogen.
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const duration = Math.min(950, 450 + distance * 0.35)
  const bend = Math.min(160, distance * 0.12) * (to.x < from.x ? 1 : -1)
  const sticker = createSticker(source.src, from.x, from.y, size, LAYER_TOP)
  source.style.visibility = 'hidden'
  const keyframes = Array.from({ length: 13 }, (_, step) => {
    const t = step / 12
    const arc = Math.sin(t * Math.PI)
    return {
      transform: `translate(${(to.x - from.x) * t - arc * bend}px, ${(to.y - from.y) * t}px) rotate(${t * 360 - 12}deg) scale(${1 + arc * 0.25 - t * 0.7})`,
    }
  })
  await play(sticker, keyframes, { duration, easing: 'cubic-bezier(0.5, 0, 0.6, 1)' })
  sticker.remove()
  onLanded()
  ring.parentElement?.animate(
    [{ transform: 'none' }, { transform: 'scale(1.5)' }, { transform: 'scale(0.9)' }, { transform: 'none' }],
    { duration: 450, easing: 'ease-out' },
  )
  burst(to.x, to.y, 8, 24)
  return true
}
