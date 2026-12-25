import { computed, onBeforeUnmount, ref } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'

export const DRAG_WIGGLE_CONFIG = {
  maxDeg: 3.5,
  maxLagPx: 4,
  sensitivity: 0.3,
  lagSensitivity: 0.2,
  resetDelayMs: 100,
  transitionClass: 'transition-transform duration-100 ease-out will-change-transform',
} as const

function clamp(value: number, limit: number) {
  return Math.max(-limit, Math.min(limit, value))
}

export interface UseDragWiggleOptions {
  reactive?: boolean
  onUpdate?: () => void
}

export function useDragWiggle(options: UseDragWiggleOptions = {}) {
  const isReactive = options.reactive ?? true
  const onUpdate = options.onUpdate
  const preferredMotion = usePreferredReducedMotion()
  const isReducedMotion = computed(() => preferredMotion.value === 'reduce')

  const tiltDeg = ref(0)
  const verticalTiltDeg = ref(0)
  const lagY = ref(0)
  const pointerX = ref(0)
  const pointerY = ref(0)
  let rawTiltDeg = 0
  let rawVerticalTiltDeg = 0
  let rawLagY = 0
  let rawPointerX = 0
  let rawPointerY = 0
  let resetTimer: ReturnType<typeof setTimeout> | null = null
  let rafId: number | null = null
  let pendingX = 0
  let pendingY = 0
  let lastRawX = 0
  let lastRawY = 0

  function setState(nextTilt: number, nextVerticalTilt: number, nextLagY: number) {
    rawTiltDeg = nextTilt
    rawVerticalTiltDeg = nextVerticalTilt
    rawLagY = nextLagY
    if (isReactive) {
      tiltDeg.value = nextTilt
      verticalTiltDeg.value = nextVerticalTilt
      lagY.value = nextLagY
    }
  }

  function setPointer(x: number, y: number) {
    rawPointerX = x
    rawPointerY = y
    if (isReactive) {
      pointerX.value = x
      pointerY.value = y
    }
  }

  function clearTimer() {
    if (resetTimer) {
      clearTimeout(resetTimer)
      resetTimer = null
    }
  }

  function clearRaf() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  function start(clientX: number, clientY: number) {
    clearTimer()
    clearRaf()
    pendingX = clientX
    pendingY = clientY
    lastRawX = clientX
    lastRawY = clientY
    setPointer(clientX, clientY)
    setState(0, 0, 0)
  }

  function applySample(clientX: number, clientY: number) {
    const vx = clientX - lastRawX
    const vy = clientY - lastRawY
    lastRawX = clientX
    lastRawY = clientY
    setPointer(clientX, clientY)

    if (isReducedMotion.value) {
      setState(0, 0, 0)
      return
    }

    setState(
      clamp(vx * DRAG_WIGGLE_CONFIG.sensitivity, DRAG_WIGGLE_CONFIG.maxDeg),
      clamp(vy * DRAG_WIGGLE_CONFIG.sensitivity, DRAG_WIGGLE_CONFIG.maxDeg),
      clamp(-vy * DRAG_WIGGLE_CONFIG.lagSensitivity, DRAG_WIGGLE_CONFIG.maxLagPx),
    )

    clearTimer()
    resetTimer = setTimeout(() => {
      setState(0, 0, 0)
      onUpdate?.()
    }, DRAG_WIGGLE_CONFIG.resetDelayMs)
  }

  function flushUpdate() {
    rafId = null
    applySample(pendingX, pendingY)
    onUpdate?.()
  }

  function update(clientX: number, clientY: number) {
    pendingX = clientX
    pendingY = clientY
    if (rafId === null) {
      rafId = requestAnimationFrame(flushUpdate)
    }
  }

  function updateSync(clientX: number, clientY: number) {
    clearRaf()
    pendingX = clientX
    pendingY = clientY
    applySample(clientX, clientY)
  }

  function reset() {
    clearTimer()
    clearRaf()
    setState(0, 0, 0)
  }

  function getPointer() {
    return { x: rawPointerX, y: rawPointerY }
  }

  function getWiggleStyle(
    containerLeft: number,
    containerTop: number,
    containerHeight?: number,
    containerWidth?: number,
  ) {
    if (isReducedMotion.value) return {}
    const currentPointerX = isReactive ? pointerX.value : rawPointerX
    const currentPointerY = isReactive ? pointerY.value : rawPointerY
    const currentTiltDeg = isReactive ? tiltDeg.value : rawTiltDeg
    const currentVerticalTiltDeg = isReactive ? verticalTiltDeg.value : rawVerticalTiltDeg
    const currentLagY = isReactive ? lagY.value : rawLagY
    const originX = currentPointerX - containerLeft
    const originY = currentPointerY - containerTop
    // Flip pendulum direction when grabbing below the vertical center so the free end always trails behind.
    const dirX = containerHeight !== undefined && originY > containerHeight / 2 ? -1 : 1
    // When grabbing left of horizontal center, downward motion tilts the free right end upward (-1).
    const dirY = containerWidth !== undefined
      ? (originX < containerWidth * 0.4 ? -1 : originX > containerWidth * 0.6 ? 1 : 0)
      : 0
    const totalDeg = clamp(
      currentTiltDeg * dirX + currentVerticalTiltDeg * dirY,
      DRAG_WIGGLE_CONFIG.maxDeg,
    )
    return {
      transformOrigin: `${originX}px ${originY}px`,
      transform: `translate3d(0, ${currentLagY}px, 0) rotate(${totalDeg}deg)`,
    }
  }

  const wiggleStyle = computed(() => (
    isReducedMotion.value ? {} : { transform: `rotate(${tiltDeg.value}deg)` }
  ))

  const transitionClass = computed(() => (
    isReducedMotion.value ? '' : DRAG_WIGGLE_CONFIG.transitionClass
  ))

  onBeforeUnmount(() => {
    clearTimer()
    clearRaf()
  })

  return {
    tiltDeg,
    pointerX,
    pointerY,
    isReducedMotion,
    wiggleStyle,
    getWiggleStyle,
    getPointer,
    start,
    update,
    updateSync,
    reset,
    transitionClass,
  }
}
