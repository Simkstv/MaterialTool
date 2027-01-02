<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { RouteLocationNormalized } from 'vue-router'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'

/** Schützt Entwürfe vor Tabwechsel, Verlassen der Seite und Neuladen. */
const props = defineProps<{
  dirty: boolean
  /** Ziele, bei denen der Entwurf erhalten bleibt. Ohne Angabe fragt jeder Wechsel nach. */
  keeps?: (to: RouteLocationNormalized) => boolean
}>()

const open = ref(false)
// Jede Frage hängt den Dialog neu ein, damit er auch über später geöffneten Modals liegt.
const questions = ref(0)
let pending: { discard: () => void; stay?: () => void } | null = null
let leaving = false

/** Führt die Aktion sofort aus oder erst nach dem Verwerfen des Entwurfs. */
function guard(discard: () => void, stay?: () => void) {
  if (!props.dirty) return discard()
  cancelPending()
  pending = { discard, stay }
  questions.value++
  open.value = true
}
function confirmDiscard() {
  const action = pending?.discard
  pending = null
  action?.()
}
function cancelPending() {
  const stay = pending?.stay
  pending = null
  stay?.()
}
// Läuft erst nach confirmDiscard, das beim selben Klick ausgelöst wird.
watch(open, (value) => { if (!value) cancelPending() })
function guardNavigation(to: RouteLocationNormalized) {
  if (leaving || !props.dirty) return true
  guard(() => {
    leaving = true
    void navigateTo(to.fullPath)
  })
  return false
}
onBeforeRouteLeave(guardNavigation)
onBeforeRouteUpdate(to => props.keeps?.(to) || guardNavigation(to))

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (props.dirty) event.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  cancelPending()
})
// Die Frage erscheint auch, wenn der Zugriff inzwischen abgelaufen ist.
provideAlwaysAccessible()
useDraftGuard({
  ask: () => new Promise(resolve => guard(() => resolve(true), () => resolve(false))),
  release: () => { leaving = true },
  arm: () => { leaving = false },
})

defineExpose({ guard })
</script>

<template>
  <ConfirmDialog
    :key="questions"
    v-model:open="open"
    title="Änderungen verwerfen?"
    description="Deine ungespeicherten Änderungen gehen verloren."
    confirm-label="Verwerfen"
    @confirm="confirmDiscard"
  />
</template>
