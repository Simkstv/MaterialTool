import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { DeviceTilt } from '@/composables/useDeviceTilt'

interface UseCardTiltOptions {
  enabled: Ref<boolean>
  maxTilt?: number
  scale?: number
  /** Gyroscope tilt, applied while no pointer is on the card. */
  deviceTilt?: Ref<DeviceTilt | null | undefined>
}

export function useCardTilt(
  cardRef: Ref<HTMLElement | { $el?: HTMLElement | null } | null>,
  options: UseCardTiltOptions,
) {
  const maxTilt = options.maxTilt ?? 9
  const hoverScale = options.scale ?? 1.022

  const transformStyle = ref<string | undefined>(undefined)
  const sheenX = ref('50%')
  const sheenY = ref('50%')
  const sheenOpacity = ref(0)

  let targetRx = 0
  let targetRy = 0
  let targetScale = 1
  let rx = 0
  let ry = 0
  let scale = 1
  let rafId: number | null = null
  let reducedMotion = false
  let pointerActive = false

  if (import.meta.client) {
    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  function step() {
    const lerp = targetScale < 0.99 ? 0.42 : 0.18
    rx += (targetRx - rx) * lerp
    ry += (targetRy - ry) * lerp
    scale += (targetScale - scale) * lerp

    const settled = Math.abs(targetRx - rx) < 0.02
      && Math.abs(targetRy - ry) < 0.02
      && Math.abs(targetScale - scale) < 0.0005

    if (settled && targetRx === 0 && targetRy === 0 && targetScale === 1) {
      transformStyle.value = undefined
      rafId = null
      return
    }

    transformStyle.value = `perspective(950px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`
    if (!settled) {
      rafId = requestAnimationFrame(step)
    }
    else {
      rafId = null
    }
  }

  function kick() {
    if (typeof window === 'undefined' || reducedMotion) return
    if (rafId === null) {
      rafId = requestAnimationFrame(step)
    }
  }

  function reset() {
    targetRx = 0
    targetRy = 0
    targetScale = 1
    sheenOpacity.value = 0
    kick()
  }

  function applyDeviceTilt(tilt: DeviceTilt) {
    if (!options.enabled.value || reducedMotion || pointerActive) return
    sheenX.value = `${(50 + tilt.x * 50).toFixed(1)}%`
    sheenY.value = `${(50 + tilt.y * 50).toFixed(1)}%`
    sheenOpacity.value = Math.min(1, Math.hypot(tilt.x, tilt.y) * 2.5)
    targetRy = tilt.x * maxTilt
    targetRx = -tilt.y * maxTilt
    targetScale = 1
    kick()
  }

  function onPointerEnter() {
    pointerActive = true
    if (!options.enabled.value || reducedMotion) return
    targetScale = hoverScale
    sheenOpacity.value = 1
    kick()
  }

  function onPointerMove(event: PointerEvent) {
    if (!options.enabled.value || reducedMotion) return
    const raw = cardRef.value
    const el = raw instanceof HTMLElement ? raw : raw?.$el
    if (!el || typeof el.getBoundingClientRect !== 'function') return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    const nx = (event.clientX - rect.left) / rect.width
    const ny = (event.clientY - rect.top) / rect.height

    sheenX.value = `${(nx * 100).toFixed(1)}%`
    sheenY.value = `${(ny * 100).toFixed(1)}%`
    sheenOpacity.value = 1

    targetRy = (nx - 0.5) * 2 * maxTilt
    targetRx = (0.5 - ny) * 2 * maxTilt
    targetScale = hoverScale
    kick()
  }

  function onPointerDown() {
    if (!options.enabled.value || reducedMotion) return
    targetScale = 0.935
    kick()
  }

  function triggerImpactPress() {
    if (!options.enabled.value || reducedMotion) return
    targetScale = 0.935
    scale = Math.min(scale, 0.95)
    kick()
  }

  function onPointerUp() {
    if (!options.enabled.value || reducedMotion) return
    targetScale = hoverScale
    kick()
  }

  function onPointerLeave() {
    pointerActive = false
    reset()
  }

  watch(options.enabled, (enabled) => {
    if (!enabled) {
      reset()
    }
  })

  if (options.deviceTilt) {
    watch(options.deviceTilt, (tilt) => {
      if (tilt) applyDeviceTilt(tilt)
      else if (!pointerActive) reset()
    })
  }

  onBeforeUnmount(() => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  })

  return {
    transformStyle,
    sheenX,
    sheenY,
    sheenOpacity,
    onPointerEnter,
    onPointerMove,
    onPointerDown,
    onPointerUp,
    triggerImpactPress,
    onPointerLeave,
    reset,
  }
}
