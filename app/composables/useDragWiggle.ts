import { computed, onBeforeUnmount, ref } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'

export const DRAG_WIGGLE_CONFIG = {
  maxDeg: 5,
  sensitivity: 0.45,
  resetDelayMs: 100,
  transitionClass: 'transition-transform duration-100 ease-out will-change-transform',
} as const

export function useDragWiggle() {
  const preferredMotion = usePreferredReducedMotion()
  const isReducedMotion = computed(() => preferredMotion.value === 'reduce')

  const tiltDeg = ref(0)
  const pointerX = ref(0)
  const pointerY = ref(0)
  let resetTimer: ReturnType<typeof setTimeout> | null = null

  function clearTimer() {
    if (resetTimer) {
      clearTimeout(resetTimer)
      resetTimer = null
    }
  }

  function start(clientX: number, clientY: number) {
    clearTimer()
    pointerX.value = clientX
    pointerY.value = clientY
    tiltDeg.value = 0
  }

  function update(clientX: number, clientY: number) {
    const vx = clientX - pointerX.value
    pointerX.value = clientX
    pointerY.value = clientY

    if (isReducedMotion.value) {
      tiltDeg.value = 0
      return
    }

    const raw = vx * DRAG_WIGGLE_CONFIG.sensitivity
    tiltDeg.value = Math.max(-DRAG_WIGGLE_CONFIG.maxDeg, Math.min(DRAG_WIGGLE_CONFIG.maxDeg, raw))

    clearTimer()
    resetTimer = setTimeout(() => {
      tiltDeg.value = 0
    }, DRAG_WIGGLE_CONFIG.resetDelayMs)
  }

  function reset() {
    clearTimer()
    tiltDeg.value = 0
  }

  function getWiggleStyle(containerLeft: number, containerTop: number, containerHeight?: number) {
    if (isReducedMotion.value) return {}
    const originX = pointerX.value - containerLeft
    const originY = pointerY.value - containerTop
    // Flip pendulum direction when grabbing below the vertical center so the free end always trails behind.
    const direction = containerHeight !== undefined && originY > containerHeight / 2 ? -1 : 1
    return {
      transformOrigin: `${originX}px ${originY}px`,
      transform: `rotate(${tiltDeg.value * direction}deg)`,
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
