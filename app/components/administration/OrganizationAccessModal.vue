<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { ShieldAlert } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ACCESS_REASON_MAX_LENGTH, ACCESS_REASON_MIN_LENGTH, accessDurations, accessReasonError } from '@/lib/organizationAccess'
import { accountApiError } from '@/services/accountApi'

/** Einmal im Layout: fragt nach Grund und Dauer, bevor ein Tool-Admin eine fremde Organisation öffnet. */
const formId = 'organization-access'
const defaultMinutes = String(accessDurations[0].minutes)
const router = useRouter()
const passwordConfirmation = usePasswordConfirmationState()
const { cleared } = useAdminNotice()
const { pending, startAccess, cancelAccess, cancelAll, cancelViewQuestions, tick } = useOrganizationAccess()

const reason = ref('')
const minutes = ref(defaultMinutes)
const saving = ref(false)
const reasonError = ref('')
const error = ref('')
// Passwortabfrage und Sicherheitshinweis haben Vorrang. Die Eingaben bleiben solange stehen.
const open = computed(() => !!pending.value && passwordConfirmation.value.seconds > 0 && cleared.value)

async function start() {
  if (saving.value) return
  error.value = ''
  reasonError.value = accessReasonError(reason.value) ?? ''
  if (reasonError.value) return
  saving.value = true
  try {
    await startAccess(reason.value, Number(minutes.value))
  }
  catch (e) {
    error.value = accountApiError(e, 'Der Zugriff konnte nicht gestartet werden. Bitte versuche es erneut.')
  }
  finally { saving.value = false }
}

watch(() => pending.value?.id, () => {
  reason.value = reasonError.value = error.value = ''
  minutes.value = defaultMinutes
})
watch(reason, () => { reasonError.value = '' })
// Die Frage einer Ansicht endet mit ihr. Die eines Zugangs gehört zur Organisation und bleibt.
watch(() => router.currentRoute.value.fullPath, cancelViewQuestions)
onBeforeUnmount(cancelAll)
useIntervalFn(tick, 1000)
</script>

<template>
  <!-- v-if hängt das Modal erst beim Öffnen ein, damit es über bereits offenen Dialogen liegt. -->
  <AppModal
    v-if="open && pending"
    :open="open"
    title="Zugriff auf fremde Organisation"
    prevent-close
    :show-close-button="false"
  >
    <form :id="formId" class="flex flex-col gap-5" @submit.prevent="start">
      <Alert>
        <ShieldAlert aria-hidden="true" />
        <AlertDescription>
          Du bist kein Mitglied von {{ pending.name }}. Mit dem Zugriff kannst du alle Daten dieser Organisation sehen, ändern und löschen.
          Er wird protokolliert und den Administratoren dort angezeigt.
        </AlertDescription>
      </Alert>
      <div class="flex flex-col gap-2">
        <Label for="organization-access-reason">Grund</Label>
        <Textarea
          id="organization-access-reason" v-model="reason" required :disabled="saving"
          :aria-invalid="!!reasonError" aria-describedby="organization-access-reason-hint"
        />
        <p v-if="reasonError" id="organization-access-reason-hint" role="alert" class="text-xs text-destructive">{{ reasonError }}</p>
        <p v-else id="organization-access-reason-hint" class="text-xs text-muted-foreground">
          {{ ACCESS_REASON_MIN_LENGTH }} bis {{ ACCESS_REASON_MAX_LENGTH }} Zeichen.
        </p>
      </div>
      <div class="flex flex-col gap-2">
        <Label for="organization-access-duration">Dauer</Label>
        <Select v-model="minutes" :disabled="saving">
          <SelectTrigger id="organization-access-duration" class="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="duration in accessDurations" :key="duration.minutes" :value="String(duration.minutes)">
              {{ duration.label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Alert v-if="error" variant="destructive">
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>
    </form>
    <template #footer>
      <Button type="button" variant="outline" :disabled="saving" @click="cancelAccess">Abbrechen</Button>
      <Button type="submit" :form="formId" :disabled="saving">
        {{ saving ? 'Wird gestartet ...' : 'Zugriff starten' }}
      </Button>
    </template>
  </AppModal>
</template>
