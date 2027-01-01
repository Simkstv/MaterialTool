import { onBeforeUnmount, onMounted, watch } from 'vue'
import type { Ref } from 'vue'
import type { Router } from 'vue-router'
import { useMediaQuery } from '@vueuse/core'

interface OverlayStackEntry {
  id: string
  /** Adresse beim Öffnen des Overlays */
  url: string
  hasHistoryEntry: boolean
  onBack: () => void
}

const HISTORY_STATE_KEY = '__vpOverlayId'

const stack: OverlayStackEntry[] = []
let listenerAttached = false
let ignorePopstateCount = 0
let pendingHistoryBackCount = 0
let urlChangedWhileOpen = false
/** Adresse, die nach dem Rückschritt auf dem darunterliegenden Eintrag gelten soll */
let urlAfterHistoryBack: string | null = null
let flushScheduled = false
let idCounter = 0
let guardedRouter: Router | null = null
let historyBackDone: Promise<void> | null = null
let resolveHistoryBack: (() => void) | null = null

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

function finishHistoryBack() {
  resolveHistoryBack?.()
  resolveHistoryBack = null
  historyBackDone = null
}

function flushHistoryBack() {
  flushScheduled = false
  if (typeof window === 'undefined' || pendingHistoryBackCount <= 0) {
    pendingHistoryBackCount = 0
    finishHistoryBack()
    return
  }
  const steps = pendingHistoryBackCount
  pendingHistoryBackCount = 0
  ignorePopstateCount += 1
  // Ohne den Router zu benachrichtigen: er würde sonst zur selben Seite navigieren
  // und einen gerade gestarteten Seitenwechsel abbrechen
  if (guardedRouter) {
    // Die neue Adresse steht nur auf dem Eintrag des Overlays und ginge mit dem Rückschritt verloren:
    // Ein geschlossenes Rezept (?recipe=…) würde sich sonst sofort wieder öffnen
    urlAfterHistoryBack = urlChangedWhileOpen ? guardedRouter.options.history.location : null
    guardedRouter.options.history.go(-steps, false)
  }
  else {
    window.history.go(-steps)
  }
  urlChangedWhileOpen = false
}

function scheduleHistoryBack(openedAtUrl: string) {
  if (openedAtUrl !== window.location.href) urlChangedWhileOpen = true
  pendingHistoryBackCount += 1
  if (!flushScheduled) {
    flushScheduled = true
    historyBackDone ??= new Promise((resolve) => {
      resolveHistoryBack = resolve
      // Falls der Browser kein popstate meldet, darf die Navigation nicht hängen bleiben
      window.setTimeout(() => {
        if (resolveHistoryBack === resolve) finishHistoryBack()
      }, 300)
    })
    queueMicrotask(flushHistoryBack)
  }
}

function handlePopState() {
  if (ignorePopstateCount > 0) {
    ignorePopstateCount -= 1
    if (urlAfterHistoryBack !== null) {
      guardedRouter?.options.history.replace(urlAfterHistoryBack)
      urlAfterHistoryBack = null
    }
    finishHistoryBack()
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

function ensureListener(router: Router) {
  if (guardedRouter !== router) {
    guardedRouter = router
    // Schließt ein Tipp auf einen Link zugleich das Overlay, erst den Rückschritt in der History abwarten
    router.beforeEach(async () => {
      await historyBackDone
    })
  }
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
    scheduleHistoryBack(entry.url)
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
  const router = useRouter()
  let entryId: string | null = null

  function register() {
    if (!import.meta.client || !isMobile.value || entryId) return
    ensureListener(router)
    entryId = createOverlayId()
    const entry: OverlayStackEntry = {
      id: entryId,
      url: window.location.href,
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
