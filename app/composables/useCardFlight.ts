import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'

interface Box {
  left: number
  top: number
  width: number
}

interface UseCardFlightOptions {
  /** Card inside the sheet; the flying card lands exactly on it. */
  getTargetElement: () => HTMLElement | null
  /** The flying card itself, to pick up its position when closing mid-flight. */
  flyingElement: { value: HTMLElement | null }
}

const LIFT_MS = 200
const ENTER_MS = 500
const LEAVE_MS = 400
const LIFT_SCALE = 1.03
const SHEET_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)'

function toBox(element: HTMLElement): Box {
  const { left, top, width } = element.getBoundingClientRect()
  return { left, top, width }
}

/** Position of an element once the sheet it lives in has finished sliding. */
function toSettledBox(element: HTMLElement): Box {
  const box = toBox(element)
  const sheet = element.closest('[data-slot="drawer-content"]')
  if (!sheet) return box
  const { transform } = getComputedStyle(sheet)
  if (transform === 'none') return box
  const { m41, m42 } = new DOMMatrixReadOnly(transform)
  return { ...box, left: box.left - m41, top: box.top - m42 }
}

/**
 * Carries a card from its place in a list into a bottom sheet and back. The card always
 * stays above the sheet, which slides in behind it.
 */
export function useCardFlight(options: UseCardFlightOptions) {
  /** `idle` = no flight, `landed` = the card in the sheet is visible */
  const phase = ref<'idle' | 'lift' | 'enter' | 'landed' | 'leave'>('idle')
  const sheetOpen = ref(false)
  const box = shallowRef<Box>({ left: 0, top: 0, width: 0 })
  const baseWidth = ref(0)
  const duration = ref(0)

  let origin: HTMLElement | null = null
  let runId = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  const isActive = computed(() => phase.value !== 'idle')
  const isFlying = computed(() => isActive.value && phase.value !== 'landed')
  const scrimVisible = computed(() => isActive.value && phase.value !== 'leave')
  const flyingStyle = computed(() => {
    const scale = baseWidth.value > 0 ? box.value.width / baseWidth.value : 1
    return {
      width: `${baseWidth.value}px`,
      transform: `translate3d(${box.value.left}px, ${box.value.top}px, 0) scale(${scale})`,
      transition: duration.value > 0 ? `transform ${duration.value}ms ${SHEET_EASING}` : 'none',
    }
  })

  function clearTimer() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function wait(ms: number) {
    clearTimer()
    return new Promise<void>((resolve) => {
      timer = setTimeout(resolve, ms)
    })
  }

  function nextFrame() {
    return new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  }

  function moveTo(next: Box, ms: number) {
    duration.value = ms
    box.value = next
  }

  function reset() {
    clearTimer()
    if (origin) origin.style.visibility = ''
    origin = null
    phase.value = 'idle'
  }

  async function open(element: HTMLElement, targetWidth: number) {
    const id = ++runId
    reset()
    origin = element
    const start = toBox(element)
    baseWidth.value = targetWidth
    moveTo(start, 0)
    phase.value = 'lift'
    await nextTick()
    await nextFrame()
    if (id !== runId) return
    element.style.visibility = 'hidden'

    const lift = start.width * (LIFT_SCALE - 1)
    const height = element.getBoundingClientRect().height
    moveTo({
      left: start.left - lift / 2,
      top: start.top - (height * (LIFT_SCALE - 1)) / 2,
      width: start.width + lift,
    }, LIFT_MS)
    await wait(LIFT_MS)
    if (id !== runId) return

    phase.value = 'enter'
    sheetOpen.value = true
    let target: HTMLElement | null = null
    for (let frame = 0; frame < 20 && !target; frame++) {
      await nextFrame()
      if (id !== runId) return
      target = options.getTargetElement()
    }
    if (target) {
      moveTo(toSettledBox(target), ENTER_MS)
      await wait(ENTER_MS + 40)
      if (id !== runId) return
    }
    phase.value = 'landed'
  }

  async function close() {
    if (!isActive.value) {
      sheetOpen.value = false
      return
    }
    const id = ++runId
    clearTimer()
    const from = phase.value === 'landed' ? options.getTargetElement() : options.flyingElement.value
    if (from) moveTo(toBox(from), 0)
    phase.value = 'leave'
    sheetOpen.value = false
    await nextTick()
    await nextFrame()
    await nextFrame()
    if (id !== runId) return

    // The list may have changed meanwhile: without a place to return to, the card leaves with the sheet
    if (origin?.isConnected && origin.getClientRects().length > 0) {
      moveTo(toBox(origin), LEAVE_MS)
    }
    else {
      moveTo({ ...box.value, top: window.innerHeight }, LEAVE_MS)
    }
    await wait(LEAVE_MS + 20)
    if (id !== runId) return
    reset()
  }

  onBeforeUnmount(() => {
    runId++
    reset()
  })

  return { sheetOpen, isActive, isFlying, scrimVisible, flyingStyle, open, close }
}
