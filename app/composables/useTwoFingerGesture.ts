import { onBeforeUnmount, type Ref } from 'vue'

interface Point {
  x: number
  y: number
}

export interface TwoFingerChange {
  /** Finger distance relative to the start (1 = unchanged). */
  scale: number
  /** Rotation since the start in degrees, clockwise, not wrapped. */
  rotation: number
  /** Movement of the point between both fingers since the start, in px. */
  dx: number
  dy: number
}

interface UseTwoFingerGestureOptions {
  enabled: Ref<boolean>
  /** Receives the point between both fingers; return `false` when there is nothing to transform. */
  onStart: (center: Point) => boolean
  onChange: (change: TwoFingerChange) => void
  onEnd: () => void
}

/** Fingers closer than this would make scale and angle jump. */
const MIN_DISTANCE = 24

/** Pinch and rotate. Bind `onPointerDown` in the capture phase of an element with `touch-action: none`. */
export function useTwoFingerGesture(options: UseTwoFingerGestureOptions) {
  const fingers = new Map<number, Point>()
  let active = false
  let listening = false
  let startCenter: Point = { x: 0, y: 0 }
  let startDistance = 1
  let lastAngle = 0
  let rotation = 0

  function measure() {
    const [a, b] = [...fingers.values()] as [Point, Point]
    return {
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(MIN_DISTANCE, Math.hypot(b.x - a.x, b.y - a.y)),
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    }
  }

  function end() {
    if (!active) return
    active = false
    options.onEnd()
  }

  function stopListening() {
    if (!listening) return
    listening = false
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onRelease)
    window.removeEventListener('pointercancel', onRelease)
  }

  function onMove(event: PointerEvent) {
    if (!fingers.has(event.pointerId)) return
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (!active) return
    const { center, distance, angle } = measure()
    // Sum up small steps so turning past 180° does not jump
    rotation += ((angle - lastAngle + 540) % 360) - 180
    lastAngle = angle
    options.onChange({
      scale: distance / startDistance,
      rotation,
      dx: center.x - startCenter.x,
      dy: center.y - startCenter.y,
    })
  }

  function onRelease(event: PointerEvent) {
    if (!fingers.delete(event.pointerId)) return
    end()
    if (fingers.size === 0) stopListening()
  }

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType !== 'touch' || !options.enabled.value) return
    // A new first finger means that a missed release left stale entries behind
    if (event.isPrimary) {
      end()
      fingers.clear()
    }
    if (fingers.size >= 2) {
      event.stopPropagation()
      return
    }
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (!listening) {
      listening = true
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onRelease)
      window.addEventListener('pointercancel', onRelease)
    }
    if (fingers.size < 2) return

    // The second finger belongs to the gesture and must not grab anything itself
    event.stopPropagation()
    const { center, distance, angle } = measure()
    if (!options.onStart(center)) return
    active = true
    startCenter = center
    startDistance = distance
    lastAngle = angle
    rotation = 0
  }

  onBeforeUnmount(() => {
    end()
    fingers.clear()
    stopListening()
  })

  return { onPointerDown }
}
