import { onBeforeUnmount, ref } from 'vue'

const LOCK_DISTANCE = 8

interface HorizontalSwipeOptions {
  disabled: () => boolean
  /** Verschiebung, mit der die Geste beginnt */
  getOffset: () => number
  /** Begrenzt die Verschiebung, z. B. auf die Breite einer Aktion */
  clamp?: (offset: number) => number
  /** Losgelassen; `velocity` in px/ms, `startOffset` wie zu Beginn der Geste */
  onRelease: (offset: number, startOffset: number, velocity: number) => void
}

/** Waagerechtes Wischen einer Listenzeile; senkrechtes Scrollen bleibt beim Browser. */
export function useHorizontalSwipe(options: HorizontalSwipeOptions) {
  /** `null`, solange nicht gewischt wird */
  const swipeOffset = ref<number | null>(null)

  let start: { x: number, y: number, offset: number, pointerId: number } | null = null
  let last = { x: 0, time: 0, velocity: 0 }
  let suppressClick = false
  let suppressTimer: ReturnType<typeof setTimeout> | undefined

  function onPointerDown(event: PointerEvent) {
    suppressClick = false
    if (options.disabled() || event.button !== 0 || !event.isPrimary) return
    start = { x: event.clientX, y: event.clientY, offset: options.getOffset(), pointerId: event.pointerId }
    last = { x: event.clientX, time: event.timeStamp, velocity: 0 }
  }

  function onPointerMove(event: PointerEvent) {
    if (!start || event.pointerId !== start.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (swipeOffset.value === null) {
      if (Math.abs(dy) > LOCK_DISTANCE && Math.abs(dy) >= Math.abs(dx)) {
        start = null
        return
      }
      if (Math.abs(dx) <= LOCK_DISTANCE) return
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    }
    const elapsed = event.timeStamp - last.time
    if (elapsed > 0) last = { x: event.clientX, time: event.timeStamp, velocity: (event.clientX - last.x) / elapsed }
    const offset = start.offset + dx
    swipeOffset.value = options.clamp ? options.clamp(offset) : offset
  }

  function onPointerEnd(event: PointerEvent) {
    if (!start || event.pointerId !== start.pointerId) return
    const startOffset = start.offset
    start = null
    if (swipeOffset.value === null) return
    if (event.type === 'pointerup') {
      suppressClick = true
      clearTimeout(suppressTimer)
      suppressTimer = setTimeout(() => { suppressClick = false }, 50)
      // Wer vor dem Loslassen innehält, wischt nicht mehr mit Schwung
      const velocity = event.timeStamp - last.time > 100 ? 0 : last.velocity
      options.onRelease(swipeOffset.value, startOffset, velocity)
    }
    swipeOffset.value = null
  }

  /** Der Klick am Ende einer Geste zählt nicht; `true`, wenn er geschluckt werden muss. */
  function consumeClick() {
    const suppressed = suppressClick
    suppressClick = false
    return suppressed
  }

  onBeforeUnmount(() => clearTimeout(suppressTimer))

  return {
    swipeOffset,
    consumeClick,
    handlers: {
      pointerdown: onPointerDown,
      pointermove: onPointerMove,
      pointerup: onPointerEnd,
      pointercancel: onPointerEnd,
    },
  }
}
