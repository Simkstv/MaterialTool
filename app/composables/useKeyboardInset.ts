import { onBeforeUnmount, ref, watch } from 'vue'
import type { Ref } from 'vue'

/** Darunter ist es nur eine ein-/ausblendende Browser-Leiste, keine Bildschirmtastatur. */
const MIN_KEYBOARD_HEIGHT = 100

/**
 * Höhe (px), um die die Bildschirmtastatur den unteren Seitenrand verdeckt.
 * Bleibt 0, wenn der Browser den Inhalt selbst verkleinert (Android: interactive-widget=resizes-content).
 */
export function useKeyboardInset(active: Ref<boolean>) {
  const keyboardInset = ref(0)

  function update() {
    const viewport = window.visualViewport
    if (!viewport) return
    const inset = Math.round(document.documentElement.clientHeight - (viewport.height + viewport.offsetTop))
    keyboardInset.value = inset > MIN_KEYBOARD_HEIGHT ? inset : 0
  }

  function detach() {
    window.visualViewport?.removeEventListener('resize', update)
    window.visualViewport?.removeEventListener('scroll', update)
    keyboardInset.value = 0
  }

  watch(active, (isActive) => {
    if (!import.meta.client) return
    detach()
    if (!isActive) return
    update()
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
  })

  onBeforeUnmount(() => {
    if (import.meta.client) detach()
  })

  return keyboardInset
}
