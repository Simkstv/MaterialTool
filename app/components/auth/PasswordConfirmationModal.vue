<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppModal from '@/components/common/AppModal.vue'
import PasswordConfirmationForm from '@/components/auth/PasswordConfirmationForm.vue'
import { Button } from '@/components/ui/button'
import { HOME_ROUTE } from '@/lib/homePath'
import { requiresPasswordConfirmation } from '@/lib/passwordConfirmation'

// Erneute Abfrage, wenn die Bestätigung auf einer offenen Verwaltungsseite
// abläuft. Die Seite bleibt darunter stehen, Eingaben gehen nicht verloren.
const formId = 'password-confirmation-modal'
const route = useRoute()
const { authenticated, frontendOnly } = useCurrentUser()
const { state, expire } = usePasswordConfirmation()

const mounted = ref(false)
const loading = ref(false)
const open = computed(() => mounted.value && !frontendOnly && authenticated.value
  && requiresPasswordConfirmation(route.path) && state.value.seconds <= 0)

function leave() {
  void navigateTo(HOME_ROUTE)
}

// Uhrzeitvergleich statt eines langen Timers, weil dieser im Ruhezustand stehen
// bleibt. Die Abfrage kommt kurz vor dem Ablauf im Backend.
const EXPIRY_MARGIN_SECONDS = 5
let deadline = 0
let timer: ReturnType<typeof setInterval> | undefined

function updateDeadline() {
  deadline = Date.now() + (state.value.seconds - EXPIRY_MARGIN_SECONDS) * 1000
}

onMounted(() => {
  mounted.value = true
  updateDeadline()
  timer = setInterval(() => {
    if (state.value.seconds > 0 && Date.now() >= deadline) expire()
  }, 1000)
})
watch(state, () => { if (mounted.value) updateDeadline() })
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <!--
    v-if hängt das Modal erst beim Öffnen ein, damit es über bereits offenen Dialogen liegt.
    Nur über die Buttons zu schließen, damit ein Klick daneben keine Eingaben verwirft.
  -->
  <AppModal
    v-if="open"
    :open="open"
    title="Passwort bestätigen"
    size="sm"
    prevent-close
    :show-close-button="false"
  >
    <PasswordConfirmationForm v-model:loading="loading" :form-id="formId" />
    <template #footer>
      <Button type="button" variant="outline" :disabled="loading" @click="leave">
        Verwaltung verlassen
      </Button>
      <Button type="submit" :form="formId" :disabled="loading">
        {{ loading ? 'Wird geprüft ...' : 'Bestätigen' }}
      </Button>
    </template>
  </AppModal>
</template>
