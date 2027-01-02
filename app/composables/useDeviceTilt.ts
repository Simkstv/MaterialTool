import { onBeforeUnmount, onMounted, readonly, shallowRef, watch, type Ref } from 'vue'

export interface DeviceTilt {
  /** Horizontal tilt (-1 = left side down, 1 = right side down). */
  x: number
  /** Vertical tilt (-1 = top edge lowered, 1 = top edge raised). */
  y: number
}

interface UseDeviceTiltOptions {
  enabled: Ref<boolean>
  /**
   * iOS only shows the motion permission prompt after a tap, so we wait for one inside this element.
   * Without it we never prompt and only tilt once permission was granted elsewhere.
   */
  gestureTarget?: Ref<HTMLElement | null>
  /** Degrees away from the resting pose that count as full tilt. */
  range?: number
}

type PermissionedOrientationEvent = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

/** Time constant after which a newly held pose becomes the neutral one. */
const RECENTER_MS = 6000
const RAD = Math.PI / 180

// Shared across instances so a denied prompt is not repeated until the page reloads
let permissionDenied = false

function clamp(value: number): number {
  return Math.max(-1, Math.min(1, value))
}

/** Difference between two angles, wrapped to -180..180. */
function angleDelta(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180
}

/**
 * Reads the gyroscope as a tilt relative to how the phone is currently held.
 * Stays `null` without sensor, permission, secure context (HTTPS) or with reduced motion.
 */
export function useDeviceTilt(options: UseDeviceTiltOptions) {
  const range = options.range ?? 20
  const tilt = shallowRef<DeviceTilt | null>(null)

  let listening = false
  let mounted = false
  let gestureElement: HTMLElement | null = null
  let baseRoll: number | null = null
  let basePitch = 0
  let lastTime = 0
  let lastAngle = 0

  function onOrientation(event: DeviceOrientationEvent) {
    if (event.beta === null || event.gamma === null) return

    // Use the gravity direction instead of raw angles: gamma jumps when the phone is held upright
    const beta = event.beta * RAD
    const gamma = event.gamma * RAD
    const upX = -Math.cos(beta) * Math.sin(gamma)
    const upY = Math.sin(beta)
    const upZ = Math.cos(beta) * Math.cos(gamma)

    const angle = window.screen.orientation?.angle ?? 0
    const [screenX, screenY] = angle === 90
      ? [-upY, upX]
      : angle === 180
        ? [-upX, -upY]
        : angle === 270
          ? [upY, -upX]
          : [upX, upY]

    const roll = Math.asin(clamp(-screenX)) / RAD
    const pitch = Math.atan2(screenY, upZ) / RAD

    if (baseRoll === null || angle !== lastAngle) {
      baseRoll = roll
      basePitch = pitch
      lastTime = event.timeStamp
      lastAngle = angle
    }

    const follow = 1 - Math.exp(-Math.max(0, event.timeStamp - lastTime) / RECENTER_MS)
    lastTime = event.timeStamp
    baseRoll += (roll - baseRoll) * follow
    basePitch += angleDelta(pitch, basePitch) * follow

    tilt.value = {
      x: clamp((roll - baseRoll) / range),
      y: clamp(angleDelta(pitch, basePitch) / range),
    }
  }

  function listen() {
    if (listening || !mounted || !options.enabled.value) return
    listening = true
    baseRoll = null
    window.addEventListener('deviceorientation', onOrientation)
  }

  function stopWaitingForGesture() {
    gestureElement?.removeEventListener('click', onGesture, true)
    gestureElement = null
  }

  function onGesture() {
    stopWaitingForGesture()
    void requestAccess(false)
  }

  async function requestAccess(waitForGesture: boolean) {
    const orientationEvent = window.DeviceOrientationEvent as PermissionedOrientationEvent
    try {
      const result = await orientationEvent.requestPermission!()
      if (result === 'granted') listen()
      else permissionDenied = true
    }
    catch {
      // Not allowed without a tap: ask again on the first one
      if (!options.gestureTarget || !waitForGesture || !mounted || !options.enabled.value) return
      stopWaitingForGesture()
      gestureElement = options.gestureTarget.value
      gestureElement?.addEventListener('click', onGesture, true)
    }
  }

  function start() {
    if (!mounted || listening || permissionDenied) return
    if (!('DeviceOrientationEvent' in window)) return
    if (!window.matchMedia('(pointer: coarse)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const orientationEvent = window.DeviceOrientationEvent as PermissionedOrientationEvent
    if (typeof orientationEvent.requestPermission === 'function') void requestAccess(true)
    else listen()
  }

  function stop() {
    stopWaitingForGesture()
    if (listening) window.removeEventListener('deviceorientation', onOrientation)
    listening = false
    tilt.value = null
  }

  onMounted(() => {
    mounted = true
    if (options.enabled.value) start()
  })

  watch(options.enabled, (enabled) => {
    if (enabled) start()
    else if (mounted) stop()
  })

  onBeforeUnmount(() => {
    stop()
    mounted = false
  })

  return { tilt: readonly(tilt) }
}
