<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AlwaysAccessible from '@/components/administration/AlwaysAccessible.vue'
import AppModal from '@/components/common/AppModal.vue'
import LegalText from '@/components/legal/LegalText.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { HOME_ROUTE } from '@/lib/homePath'
import { accountApiError } from '@/services/accountApi'

/** Zeigt den Inhalt erst, wenn der Sicherheitshinweis für Admins bestätigt ist. */
const { withModal = true } = defineProps<{
  /** `false`, wenn die Seite darunter den Hinweis schon selbst zeigt. */
  withModal?: boolean
}>()
const { user, frontendOnly } = useCurrentUser()
const { notice, cleared, load, acknowledge } = useAdminNotice()
const passwordConfirmation = usePasswordConfirmationState()
const programData = useProgramData()
const { usable } = useTemporaryOrganization()
const { cancelAll } = useOrganizationAccess()

// Einmal freigegebener Inhalt bleibt unter einem späteren Hinweis stehen, damit Eingaben nicht verloren gehen.
const opened = ref(cleared.value)
const accepted = ref(false)
const saving = ref(false)
const loadError = ref('')
const saveError = ref('')
// Die Passwortabfrage hat Vorrang.
const open = computed(() => !!notice.value?.required && passwordConfirmation.value.seconds > 0)

async function refresh() {
  if (frontendOnly || !user.value.id) return
  loadError.value = ''
  try {
    await load()
  }
  catch (error) {
    loadError.value = accountApiError(error, 'Der Hinweis zu Datenschutz und Sicherheit konnte nicht geladen werden.')
  }
}

async function confirm() {
  if (!accepted.value || saving.value) return
  saving.value = true
  saveError.value = ''
  try {
    await acknowledge()
  }
  catch (error) {
    saveError.value = accountApiError(error, 'Die Bestätigung konnte nicht gespeichert werden. Bitte versuche es erneut.')
    // Neue Fassung (409) oder keine Adminrolle mehr (403): den aktuellen Stand zeigen.
    if ([403, 409].includes((error as { statusCode?: number } | null)?.statusCode ?? 0)) {
      accepted.value = false
      await refresh()
    }
  }
  finally { saving.value = false }
}

function leave() {
  // Der Abbruch einer Verlängerung führt selbst zurück in die eigene Organisation.
  if (!usable.value && cancelAll()) return
  void navigateTo(HOME_ROUTE)
}

onMounted(() => { if (!notice.value) void refresh() })
watch([() => user.value.id, notice], ([id, current], [previousId]) => {
  if (id !== previousId) opened.value = cleared.value
  if (!current) void refresh()
  // Ein anderer Zugang kann ihn inzwischen geladen haben.
  else loadError.value = ''
})
watch(() => notice.value?.revision, () => { accepted.value = false })
watch(open, () => { saveError.value = '' })
watch(cleared, (value) => { if (value) opened.value = true })
</script>

<template>
  <div v-if="loadError" class="flex flex-wrap items-center gap-2 py-4">
    <p role="alert" class="text-sm text-destructive">{{ loadError }}</p>
    <Button variant="outline" size="sm" @click="refresh">Erneut versuchen</Button>
  </div>
  <p v-else-if="!opened && !open" role="status" class="py-4 text-sm text-muted-foreground">Verwaltung wird geladen …</p>

  <slot v-if="opened" />

  <!-- v-if hängt das Modal erst beim Öffnen ein, damit es über bereits offenen Dialogen liegt. -->
  <AlwaysAccessible>
  <AppModal
    v-if="withModal && open && notice"
    :open="open"
    title="Datenschutz und Sicherheit"
    prevent-close
    :show-close-button="false"
  >
    <div class="flex flex-col gap-5">
      <LegalText :source="notice.body" :program-data="programData" />
      <div class="flex items-start gap-2">
        <Checkbox id="admin-notice-accepted" v-model="accepted" :disabled="saving" />
        <Label for="admin-notice-accepted">Ich habe den Hinweis gelesen und halte mich daran.</Label>
      </div>
      <Alert v-if="saveError" variant="destructive">
        <AlertDescription>{{ saveError }}</AlertDescription>
      </Alert>
    </div>
    <template #footer>
      <Button type="button" variant="outline" :disabled="saving" @click="leave">
        Zur Startseite
      </Button>
      <Button type="button" :disabled="!accepted || saving" @click="confirm">
        {{ saving ? 'Wird gespeichert ...' : 'Bestätigen' }}
      </Button>
    </template>
  </AppModal>
  </AlwaysAccessible>
</template>
