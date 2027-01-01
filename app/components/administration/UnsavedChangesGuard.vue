<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { RouteLocationNormalized } from 'vue-router'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'

/** Schützt Entwürfe vor Tabwechsel, Verlassen der Seite und Neuladen. */
const props = defineProps<{
  dirty: boolean
  /** Ziele, bei denen der Entwurf erhalten bleibt. Ohne Angabe fragt jeder Wechsel nach. */
  keeps?: (to: RouteLocationNormalized) => boolean
}>()

const open = ref(false)
let pendingAction: (() => void) | null = null
let leaving = false

/** Führt die Aktion sofort aus oder erst nach dem Verwerfen des Entwurfs. */
function guard(action: () => void) {
  if (!props.dirty) return action()
  pendingAction = action
  open.value = true
}
function confirmDiscard() {
  const action = pendingAction
  pendingAction = null
  action?.()
}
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
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnBeforeUnload))

defineExpose({ guard })
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    title="Änderungen verwerfen?"
    description="Deine ungespeicherten Änderungen gehen verloren."
    confirm-label="Verwerfen"
    @confirm="confirmDiscard"
  />
</template>
