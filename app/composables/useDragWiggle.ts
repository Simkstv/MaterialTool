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

export function useDragWiggle() {
  const preferredMotion = usePreferredReducedMotion()
  const isReducedMotion = computed(() => preferredMotion.value === 'reduce')

  const tiltDeg = ref(0)
  const verticalTiltDeg = ref(0)
  const lagY = ref(0)
  const pointerX = ref(0)
  const pointerY = ref(0)
  let resetTimer: ReturnType<typeof setTimeout> | null = null
  let rafId: number | null = null
  let pendingX = 0
  let pendingY = 0
  let lastRawX = 0
  let lastRawY = 0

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
    pointerX.value = clientX
    pointerY.value = clientY
    tiltDeg.value = 0
    verticalTiltDeg.value = 0
    lagY.value = 0
  }

  function flushUpdate() {
    rafId = null
    const vx = pendingX - lastRawX
    const vy = pendingY - lastRawY
    lastRawX = pendingX
    lastRawY = pendingY
    pointerX.value = pendingX
    pointerY.value = pendingY

    if (isReducedMotion.value) {
      tiltDeg.value = 0
      verticalTiltDeg.value = 0
      lagY.value = 0
      return
    }

    tiltDeg.value = clamp(vx * DRAG_WIGGLE_CONFIG.sensitivity, DRAG_WIGGLE_CONFIG.maxDeg)
    verticalTiltDeg.value = clamp(vy * DRAG_WIGGLE_CONFIG.sensitivity, DRAG_WIGGLE_CONFIG.maxDeg)
    lagY.value = clamp(-vy * DRAG_WIGGLE_CONFIG.lagSensitivity, DRAG_WIGGLE_CONFIG.maxLagPx)

    clearTimer()
    resetTimer = setTimeout(() => {
      tiltDeg.value = 0
      verticalTiltDeg.value = 0
      lagY.value = 0
    }, DRAG_WIGGLE_CONFIG.resetDelayMs)
  }

  function update(clientX: number, clientY: number) {
    pendingX = clientX
    pendingY = clientY
    if (rafId === null) {
      rafId = requestAnimationFrame(flushUpdate)
    }
  }

  function reset() {
    clearTimer()
    clearRaf()
    tiltDeg.value = 0
    verticalTiltDeg.value = 0
    lagY.value = 0
  }

  function getWiggleStyle(
    containerLeft: number,
    containerTop: number,
    containerHeight?: number,
    containerWidth?: number,
  ) {
    if (isReducedMotion.value) return {}
    const originX = pointerX.value - containerLeft
    const originY = pointerY.value - containerTop
    // Flip pendulum direction when grabbing below the vertical center so the free end always trails behind.
    const dirX = containerHeight !== undefined && originY > containerHeight / 2 ? -1 : 1
    // When grabbing left of horizontal center, downward motion tilts the free right end upward (-1).
    const dirY = containerWidth !== undefined
      ? (originX < containerWidth * 0.4 ? -1 : originX > containerWidth * 0.6 ? 1 : 0)
      : 0
    const totalDeg = clamp(
      tiltDeg.value * dirX + verticalTiltDeg.value * dirY,
      DRAG_WIGGLE_CONFIG.maxDeg,
    )
    return {
      transformOrigin: `${originX}px ${originY}px`,
      transform: `translate3d(0, ${lagY.value}px, 0) rotate(${totalDeg}deg)`,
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
    start,
    update,
    reset,
    transitionClass,
  }
}
