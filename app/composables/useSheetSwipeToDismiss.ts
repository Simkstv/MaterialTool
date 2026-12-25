import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'

export type SheetSide = 'top' | 'right' | 'bottom' | 'left'

type ElementLike = HTMLElement | { $el?: HTMLElement | null } | null

interface UseSheetSwipeToDismissOptions {
  target: Ref<ElementLike>
  side: () => SheetSide
  enabled?: () => boolean
  onDismiss?: () => void
}

const LOCK_DISTANCE = 10
const DISMISS_PROGRESS_THRESHOLD = 0.35
const DISMISS_VELOCITY_THRESHOLD = 0.5 // px/ms
const DISMISS_VELOCITY_MIN_DISTANCE = 24
const SETTLE_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)'
const SNAP_BACK_MS = 240
const DISMISS_MS = 180

const INTERACTIVE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[role="slider"]',
  '[data-no-swipe]',
].join(',')

function resolveElement(value: ElementLike): HTMLElement | null {
  if (!value) return null
  if (value instanceof HTMLElement) return value
  if (value.$el instanceof HTMLElement) return value.$el
  return null
}

function canScrollInDirection(
  el: HTMLElement | null,
  boundary: HTMLElement,
  side: SheetSide,
  delta: number,
): boolean {
  let node: HTMLElement | null = el
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node)
    if (side === 'left' || side === 'right') {
      const overflowX = style.overflowX
      if ((overflowX === 'auto' || overflowX === 'scroll') && node.scrollWidth > node.clientWidth) {
        if (side === 'right' && delta > 0 && node.scrollLeft > 0) return true
        if (side === 'left' && delta < 0 && node.scrollLeft + node.clientWidth < node.scrollWidth - 1) return true
      }
    } else {
      const overflowY = style.overflowY
      if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
        if (side === 'bottom' && delta > 0 && node.scrollTop > 0) return true
        if (side === 'top' && delta < 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true
      }
    }
    node = node.parentElement
  }
  return false
}

function dispatchEscapeKey() {
  if (typeof document === 'undefined') return
  const active = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : document
  active.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  )
}

function getLatestSheetOverlay(): HTMLElement | null {
  const overlays = document.querySelectorAll<HTMLElement>('[data-slot="sheet-overlay"]')
  return overlays.length > 0 ? overlays[overlays.length - 1]! : null
}

function getParallaxTargets(): HTMLElement[] {
  const inset = document.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')
  const nav = document.querySelector<HTMLElement>('[data-slot="mobile-bottom-nav"]')
  const targets: HTMLElement[] = []
  if (inset) targets.push(inset)
  if (nav) targets.push(nav)
  return targets
}

/**
 * Adds native mobile pointer-driven swipe-to-dismiss to SheetContent,
 * keeping overlay opacity and background parallax synchronized 1:1 with the finger.
 */
export function useSheetSwipeToDismiss(options: UseSheetSwipeToDismissOptions) {
  const isMobile = useMediaQuery('(max-width: 767px)')

  let attachedEl: HTMLElement | null = null
  let pointerId: number | null = null
  let startX = 0
  let startY = 0
  let startTime = 0
  let lastOffset = 0
  let lastMoveTime = 0
  let prevOffset = 0
  let prevMoveTime = 0
  let isLocked = false
  let isCancelled = false
  let isSettling = false
  let settleTimer: number | null = null
  let activeOverlay: HTMLElement | null = null
  let activeParallax: HTMLElement[] = []

  function clearInlineStyles(el: HTMLElement) {
    delete el.dataset.swiping
    el.style.transform = ''
    el.style.transition = ''

    if (activeOverlay) {
      activeOverlay.style.opacity = ''
      activeOverlay.style.transition = ''
    }

    for (const node of activeParallax) {
      node.style.transform = ''
      node.style.filter = ''
      node.style.transition = ''
    }

    activeOverlay = null
    activeParallax = []
  }

  function applyProgress(el: HTMLElement, side: SheetSide, offset: number, progress: number) {
    if (side === 'right' || side === 'left') {
      el.style.transform = `translate3d(${offset}px, 0, 0)`
    } else {
      el.style.transform = `translate3d(0, ${offset}px, 0)`
    }

    if (activeOverlay) {
      activeOverlay.style.opacity = String(Math.max(0, 1 - progress))
    }

    if (side === 'right' || side === 'left') {
      const direction = side === 'right' ? -1 : 1
      const shift = direction * 12 * (1 - progress)
      const scale = 0.97 + 0.03 * progress
      const brightness = 0.97 + 0.03 * progress
      for (const node of activeParallax) {
        node.style.transform = `translate3d(${shift}%, 0, 0) scale(${scale})`
        node.style.filter = `brightness(${brightness})`
      }
    }
  }

  function resetTracking() {
    pointerId = null
    isLocked = false
    isCancelled = false
    lastOffset = 0
    prevOffset = 0
    startTime = 0
    lastMoveTime = 0
    prevMoveTime = 0
  }

  function handlePointerDown(event: PointerEvent) {
    if (!isMobile.value || isSettling) return
    if (options.enabled && !options.enabled()) return
    if (event.pointerType === 'mouse' || !event.isPrimary) return

    const el = attachedEl
    if (!el || el.dataset.state !== 'open') return

    const target = event.target instanceof HTMLElement ? event.target : null
    if (target?.closest(INTERACTIVE_SELECTOR)) return

    pointerId = event.pointerId
    startX = event.clientX
    startY = event.clientY
    startTime = event.timeStamp
    lastMoveTime = event.timeStamp
    prevMoveTime = event.timeStamp
    lastOffset = 0
    prevOffset = 0
    isLocked = false
    isCancelled = false
  }

  function handlePointerMove(event: PointerEvent) {
    if (pointerId !== event.pointerId || isCancelled) return
    const el = attachedEl
    if (!el) return

    const side = options.side()
    const dx = event.clientX - startX
    const dy = event.clientY - startY

    if (!isLocked) {
      const absX = Math.abs(dx)
      const absY = Math.abs(dy)
      if (Math.max(absX, absY) < LOCK_DISTANCE) return

      const isHorizontal = side === 'left' || side === 'right'
      const primary = isHorizontal ? dx : dy
      const primaryAbs = isHorizontal ? absX : absY
      const secondaryAbs = isHorizontal ? absY : absX
      const towardDismiss = side === 'right' || side === 'bottom' ? primary > 0 : primary < 0

      if (!towardDismiss || primaryAbs <= secondaryAbs * 1.2) {
        isCancelled = true
        return
      }

      const target = event.target instanceof HTMLElement ? event.target : null
      if (canScrollInDirection(target, el, side, primary)) {
        isCancelled = true
        return
      }

      isLocked = true
      activeOverlay = getLatestSheetOverlay()
      activeParallax = getParallaxTargets()

      el.dataset.swiping = 'true'
      el.style.transition = 'none'
      if (activeOverlay) activeOverlay.style.transition = 'none'
      for (const node of activeParallax) {
        node.style.transition = 'none'
      }

      try {
        el.setPointerCapture(event.pointerId)
      } catch {
        // Ignore if capture is not supported/allowed
      }
    }

    const isHorizontal = side === 'left' || side === 'right'
    const rawDelta = isHorizontal ? dx : dy
    const offset = side === 'right' || side === 'bottom'
      ? Math.max(0, rawDelta)
      : Math.min(0, rawDelta)

    const dimension = isHorizontal ? el.offsetWidth : el.offsetHeight
    const progress = dimension > 0 ? Math.min(1, Math.abs(offset) / dimension) : 0

    prevOffset = lastOffset
    prevMoveTime = lastMoveTime
    lastOffset = offset
    lastMoveTime = event.timeStamp

    applyProgress(el, side, offset, progress)
  }

  function finishDrag(event: PointerEvent, aborted: boolean) {
    if (pointerId !== event.pointerId) return
    const el = attachedEl
    const wasLocked = isLocked
    const currentOffset = lastOffset
    const dt = Math.max(1, event.timeStamp - (prevMoveTime || startTime))
    const rawVelocity = (currentOffset - prevOffset) / dt

    if (el && wasLocked) {
      try {
        el.releasePointerCapture(event.pointerId)
      } catch {
        // Ignore release errors
      }
    }

    resetTracking()

    if (!el || !wasLocked) return

    const side = options.side()
    const isHorizontal = side === 'left' || side === 'right'
    const dimension = isHorizontal ? el.offsetWidth : el.offsetHeight
    const progress = dimension > 0 ? Math.abs(currentOffset) / dimension : 0
    const velocityTowardDismiss = side === 'right' || side === 'bottom' ? rawVelocity : -rawVelocity

    const shouldDismiss = !aborted && (
      progress >= DISMISS_PROGRESS_THRESHOLD
      || (Math.abs(currentOffset) >= DISMISS_VELOCITY_MIN_DISTANCE && velocityTowardDismiss >= DISMISS_VELOCITY_THRESHOLD)
    )

    isSettling = true
    const duration = shouldDismiss ? DISMISS_MS : SNAP_BACK_MS
    const transition = `transform ${duration}ms ${SETTLE_EASING}`
    el.style.transition = transition
    if (activeOverlay) {
      activeOverlay.style.transition = `opacity ${duration}ms ${SETTLE_EASING}`
    }
    for (const node of activeParallax) {
      node.style.transition = `transform ${duration}ms ${SETTLE_EASING}, filter ${duration}ms ${SETTLE_EASING}`
    }

    if (shouldDismiss) {
      const targetOffset = side === 'right' || side === 'bottom' ? dimension : -dimension
      applyProgress(el, side, targetOffset, 1)
    } else {
      applyProgress(el, side, 0, 0)
    }

    if (settleTimer !== null) {
      window.clearTimeout(settleTimer)
    }

    settleTimer = window.setTimeout(() => {
      settleTimer = null
      isSettling = false
      if (shouldDismiss) {
        const onDismiss = options.onDismiss ?? dispatchEscapeKey
        onDismiss()
        // If closing was prevented (e.g. unsaved changes confirmation), restore resting open state
        window.setTimeout(() => {
          if (attachedEl && attachedEl.isConnected) {
            clearInlineStyles(attachedEl)
          }
        }, 60)
      } else if (attachedEl) {
        clearInlineStyles(attachedEl)
      }
    }, duration + 20)
  }

  function handlePointerUp(event: PointerEvent) {
    finishDrag(event, false)
  }

  function handlePointerCancel(event: PointerEvent) {
    finishDrag(event, true)
  }

  onMounted(() => {
    if (!import.meta.client) return
    const el = resolveElement(options.target.value)
    if (!el) return
    attachedEl = el
    el.addEventListener('pointerdown', handlePointerDown, { passive: true })
    el.addEventListener('pointermove', handlePointerMove, { passive: true })
    el.addEventListener('pointerup', handlePointerUp, { passive: true })
    el.addEventListener('pointercancel', handlePointerCancel, { passive: true })
  })

  onBeforeUnmount(() => {
    if (settleTimer !== null) {
      window.clearTimeout(settleTimer)
      settleTimer = null
    }
    if (attachedEl) {
      attachedEl.removeEventListener('pointerdown', handlePointerDown)
      attachedEl.removeEventListener('pointermove', handlePointerMove)
      attachedEl.removeEventListener('pointerup', handlePointerUp)
      attachedEl.removeEventListener('pointercancel', handlePointerCancel)
      clearInlineStyles(attachedEl)
      attachedEl = null
    }
  })
}
