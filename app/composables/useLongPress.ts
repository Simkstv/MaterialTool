import { onBeforeUnmount, type Ref } from 'vue'

interface UseLongPressOptions<T> {
  enabled: Ref<boolean>
  onLongPress: (payload: T, element: HTMLElement) => void
  delay?: number
}

/** Movement in px that turns a press into a scroll or swipe. */
const MOVE_TOLERANCE = 10

/**
 * Long press on elements that also react to a tap. The tap that would follow the
 * long press and the native link menu are suppressed.
 */
export function useLongPress<T>(options: UseLongPressOptions<T>) {
  const delay = options.delay ?? 400
  let timer: ReturnType<typeof setTimeout> | null = null
  let releaseTimer: ReturnType<typeof setTimeout> | null = null
  let startX = 0
  let startY = 0

  function cancel() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function swallowClick(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()
  }

  function stopSwallowing() {
    if (releaseTimer) clearTimeout(releaseTimer)
    releaseTimer = null
    window.removeEventListener('click', swallowClick, true)
    window.removeEventListener('pointerup', onRelease, true)
    window.removeEventListener('pointercancel', onRelease, true)
  }

  // The click arrives shortly after the finger lifts
  function onRelease() {
    if (releaseTimer) clearTimeout(releaseTimer)
    releaseTimer = setTimeout(stopSwallowing, 50)
  }

  function startSwallowing() {
    stopSwallowing()
    window.addEventListener('click', swallowClick, true)
    window.addEventListener('pointerup', onRelease, true)
    window.addEventListener('pointercancel', onRelease, true)
  }

  function longPressHandlers(payload: T) {
    return {
      pointerdown(event: PointerEvent) {
        cancel()
        if (!options.enabled.value || !event.isPrimary || event.button !== 0) return
        const element = event.currentTarget as HTMLElement
        startX = event.clientX
        startY = event.clientY
        timer = setTimeout(() => {
          timer = null
          startSwallowing()
          options.onLongPress(payload, element)
        }, delay)
      },
      pointermove(event: PointerEvent) {
        if (timer && Math.hypot(event.clientX - startX, event.clientY - startY) > MOVE_TOLERANCE) cancel()
      },
      pointerup: cancel,
      pointercancel: cancel,
      contextmenu(event: MouseEvent) {
        if (options.enabled.value) event.preventDefault()
      },
      dragstart(event: DragEvent) {
        if (options.enabled.value) event.preventDefault()
      },
    }
  }

  onBeforeUnmount(() => {
    cancel()
    if (import.meta.client) stopSwallowing()
  })

  return { longPressHandlers }
}
