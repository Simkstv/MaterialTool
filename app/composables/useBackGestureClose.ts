import { onBeforeUnmount, onMounted, watch } from 'vue'
import type { Ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'

interface OverlayStackEntry {
  id: string
  hasHistoryEntry: boolean
  onBack: () => void
}

const HISTORY_STATE_KEY = '__vpOverlayId'

const stack: OverlayStackEntry[] = []
let listenerAttached = false
let ignorePopstateCount = 0
let pendingHistoryBackCount = 0
let flushScheduled = false
let idCounter = 0

function createOverlayId(): string {
  idCounter += 1
  return `vp-ov-${idCounter}`
}

function getCurrentHistoryOverlayId(): string | null {
  if (typeof window === 'undefined') return null
  const state = window.history.state
  if (state && typeof state === 'object' && HISTORY_STATE_KEY in state) {
    const value = (state as Record<string, unknown>)[HISTORY_STATE_KEY]
    return typeof value === 'string' ? value : null
  }
  return null
}

function pushOverlayState(id: string) {
  if (typeof window === 'undefined') return
  const baseState = window.history.state && typeof window.history.state === 'object'
    ? { ...(window.history.state as Record<string, unknown>) }
    : {}
  window.history.pushState({ ...baseState, [HISTORY_STATE_KEY]: id }, '')
}

function flushHistoryBack() {
  flushScheduled = false
  if (typeof window === 'undefined' || pendingHistoryBackCount <= 0) {
    pendingHistoryBackCount = 0
    return
  }
  const steps = pendingHistoryBackCount
  pendingHistoryBackCount = 0
  ignorePopstateCount += 1
  window.history.go(-steps)
}

function scheduleHistoryBack() {
  pendingHistoryBackCount += 1
  if (!flushScheduled) {
    flushScheduled = true
    queueMicrotask(flushHistoryBack)
  }
}

function handlePopState() {
  if (ignorePopstateCount > 0) {
    ignorePopstateCount -= 1
    return
  }

  if (stack.length === 0) return

  const top = stack[stack.length - 1]
  if (!top || !top.hasHistoryEntry) return

  // History entry for the top overlay was just consumed by the back gesture
  top.hasHistoryEntry = false

  // Close the topmost overlay (respects preventClose / confirmClose via Escape)
  top.onBack()

  // If the overlay remained open (e.g. preventClose, loading, or confirmClose dialog didn't unmount it),
  // restore its sentinel history entry on the next tick so a subsequent back gesture doesn't leave the page.
  window.setTimeout(() => {
    const stillInStack = stack.some(entry => entry.id === top.id)
    if (!stillInStack || top.hasHistoryEntry) return
    // Only restore if this overlay is still the topmost entry (no ConfirmDialog pushed above it)
    if (stack[stack.length - 1]?.id === top.id) {
      pushOverlayState(top.id)
      top.hasHistoryEntry = true
    }
  }, 80)
}

function ensureListener() {
  if (listenerAttached || typeof window === 'undefined') return
  window.addEventListener('popstate', handlePopState)
  listenerAttached = true
}

function removeEntry(id: string) {
  const index = stack.findIndex(entry => entry.id === id)
  if (index === -1) return

  const entry = stack[index]!
  const wasTop = index === stack.length - 1
  stack.splice(index, 1)

  if (!entry.hasHistoryEntry) return
  entry.hasHistoryEntry = false

  // Only step history back when the entry being removed corresponds to the active browser history entry
  if (wasTop && getCurrentHistoryOverlayId() === id) {
    scheduleHistoryBack()
  }
}

function dispatchEscapeKey() {
  if (typeof document === 'undefined') return
  const target = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : document
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  )
}

/**
 * Registers an open modal / drawer / sheet in the mobile history stack so that
 * the hardware Back button or system swipe-back gesture closes the topmost
 * overlay instead of navigating away from the current page.
 */
export function useBackGestureClose(
  onBack: () => void = dispatchEscapeKey,
  active?: Ref<boolean>,
) {
  const isMobile = useMediaQuery('(max-width: 767px)')
  let entryId: string | null = null

  function register() {
    if (!import.meta.client || !isMobile.value || entryId) return
    ensureListener()
    entryId = createOverlayId()
    const entry: OverlayStackEntry = {
      id: entryId,
      hasHistoryEntry: true,
      onBack,
    }
    stack.push(entry)
    pushOverlayState(entryId)
  }

  function unregister() {
    if (!entryId) return
    removeEntry(entryId)
    entryId = null
  }

  onMounted(() => {
    if (active) {
      if (active.value) register()
      return
    }
    register()
  })

  if (active) {
    watch(active, (isOpen) => {
      if (isOpen) register()
      else unregister()
    })
  }

  onBeforeUnmount(unregister)
}
