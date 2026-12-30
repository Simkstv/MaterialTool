<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { LoaderCircle } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import PasswordInput from '@/components/auth/PasswordInput.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  EMAIL_MAX_LENGTH,
  validateActionTokenInput,
  validateEmailChangeRequest,
} from '@/lib/accountTokens'
import {
  accountTokenApi,
  accountTokenApiError,
} from '@/services/accountTokenApi'

const props = withDefaults(defineProps<{
  currentEmail?: string
}>(), {
  currentEmail: '',
})

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  requested: [newEmail: string]
  changed: [email: string]
}>()

type Step = 'request' | 'confirm' | 'done'

const step = ref<Step>('request')
const currentPassword = ref('')
const newEmail = ref('')
const verificationToken = ref('')
const loading = ref(false)
const errorMessage = ref('')
const infoMessage = ref('')
const confirmedEmail = ref('')

const modalOpen = computed({
  get: () => open.value,
  set: (value: boolean) => {
    if (!loading.value) open.value = value
  },
})

const requestValidationError = computed(() =>
  validateEmailChangeRequest(currentPassword.value, newEmail.value, props.currentEmail),
)
const confirmValidationError = computed(() =>
  validateActionTokenInput(verificationToken.value),
)

const canSubmitRequest = computed(() => !loading.value && requestValidationError.value === null)
const canSubmitConfirm = computed(() => !loading.value && confirmValidationError.value === null)

const modalTitle = computed(() => {
  if (step.value === 'confirm') return 'E-Mail-Adresse bestätigen'
  if (step.value === 'done') return 'E-Mail-Adresse geändert'
  return 'E-Mail-Adresse ändern'
})

const modalDescription = computed(() => {
  if (step.value === 'confirm') {
    return 'Gib den Bestätigungscode aus der E-Mail an deine neue Adresse ein.'
  }
  if (step.value === 'done') {
    return 'Deine neue E-Mail-Adresse wurde erfolgreich bestätigt.'
  }
  return 'Bestätige dein aktuelles Passwort und gib deine neue E-Mail-Adresse ein.'
})

function resetState() {
  step.value = 'request'
  currentPassword.value = ''
  newEmail.value = ''
  verificationToken.value = ''
  errorMessage.value = ''
  infoMessage.value = ''
  confirmedEmail.value = ''
}

watch(open, (isOpen) => {
  if (!isOpen) resetState()
})

function switchStep(next: 'request' | 'confirm') {
  if (loading.value) return
  errorMessage.value = ''
  infoMessage.value = ''
  step.value = next
}

async function handleRequestChange() {
  if (loading.value) return

  const validationError = requestValidationError.value
  if (validationError) {
    errorMessage.value = validationError
    return
  }

  errorMessage.value = ''
  infoMessage.value = ''
  loading.value = true

  try {
    const normalizedEmail = newEmail.value.trim()
    const response = await accountTokenApi.requestEmailChange(
      currentPassword.value,
      normalizedEmail,
    )
    currentPassword.value = ''
    infoMessage.value = response?.message?.trim()
      || 'Wir haben einen Bestätigungslink an deine neue E-Mail-Adresse gesendet.'
    step.value = 'confirm'
    emit('requested', normalizedEmail)
  } catch (error) {
    errorMessage.value = accountTokenApiError(
      error,
      'Die E-Mail-Änderung konnte nicht angefordert werden. Bitte versuche es erneut.',
    )
  } finally {
    loading.value = false
  }
}

async function handleConfirmChange() {
  if (loading.value) return

  const validationError = confirmValidationError.value
  if (validationError) {
    errorMessage.value = validationError
    return
  }

  errorMessage.value = ''
  infoMessage.value = ''
  loading.value = true

  try {
    const response = await accountTokenApi.confirmEmailChange(verificationToken.value)
    verificationToken.value = ''
    confirmedEmail.value = response.email
    infoMessage.value = response?.message?.trim()
      || 'Deine E-Mail-Adresse wurde erfolgreich geändert und bestätigt.'
    step.value = 'done'
    emit('changed', response.email)
  } catch (error) {
    errorMessage.value = accountTokenApiError(
      error,
      'Der Bestätigungscode ist ungültig oder abgelaufen.',
    )
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AppModal
    v-model:open="modalOpen"
    :title="modalTitle"
    :description="modalDescription"
    :loading="loading"
    :show-close-button="!loading"
  >
    <!-- Schritt 1: Änderung anfordern -->
    <form v-if="step === 'request'" class="flex flex-col gap-4" @submit.prevent="handleRequestChange">
      <p v-if="props.currentEmail" class="text-sm text-muted-foreground">
        Aktuelle E-Mail-Adresse: <span class="font-medium text-foreground">{{ props.currentEmail }}</span>
      </p>

      <div class="grid gap-1.5">
        <Label for="email-change-password">Aktuelles Passwort</Label>
        <PasswordInput
          id="email-change-password"
          v-model="currentPassword"
          placeholder="Aktuelles Passwort eingeben"
          autocomplete="current-password"
          input-class="md:h-9 md:rounded-[10px]"
          :disabled="loading"
          required
        />
      </div>

      <div class="grid gap-1.5">
        <Label for="email-change-new-email">Neue E-Mail-Adresse</Label>
        <Input
          id="email-change-new-email"
          v-model="newEmail"
          type="email"
          placeholder="neu@beispiel.de"
          autocomplete="email"
          :maxlength="EMAIL_MAX_LENGTH"
          :disabled="loading"
          :aria-invalid="!!errorMessage"
          class="md:h-9 md:rounded-[10px]"
          required
        />
      </div>

      <p
        v-if="newEmail && props.currentEmail && newEmail.trim().toLowerCase() === props.currentEmail.trim().toLowerCase()"
        role="alert"
        class="text-sm text-destructive"
      >
        Die neue E-Mail-Adresse muss sich von der aktuellen unterscheiden.
      </p>

      <p v-if="errorMessage" role="alert" class="text-sm font-medium text-destructive">
        {{ errorMessage }}
      </p>

      <p class="text-[13px] leading-5 text-muted-foreground">
        Wir senden einen Bestätigungslink und einen Bestätigungscode an deine neue E-Mail-Adresse.
        Erst nach der Bestätigung wird die Änderung übernommen.
      </p>

      <button
        type="button"
        class="self-start text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        :disabled="loading"
        @click="switchStep('confirm')"
      >
        Ich habe bereits einen Bestätigungscode
      </button>
    </form>

    <!-- Schritt 2: Code bestätigen -->
    <form v-else-if="step === 'confirm'" class="flex flex-col gap-4" @submit.prevent="handleConfirmChange">
      <Alert v-if="infoMessage" variant="success" role="status">
        <AlertDescription>{{ infoMessage }}</AlertDescription>
      </Alert>

      <div class="grid gap-1.5">
        <Label for="email-change-token">Bestätigungscode</Label>
        <Input
          id="email-change-token"
          v-model="verificationToken"
          type="text"
          placeholder="Code aus der E-Mail einfügen"
          autocomplete="one-time-code"
          spellcheck="false"
          :disabled="loading"
          :aria-invalid="!!errorMessage"
          class="md:h-9 md:rounded-[10px]"
          required
        />
      </div>

      <p v-if="errorMessage" role="alert" class="text-sm font-medium text-destructive">
        {{ errorMessage }}
      </p>

      <p class="text-[13px] leading-5 text-muted-foreground">
        Aus Sicherheitsgründen werden bestehende Sitzungen nach dem Wechsel der E-Mail-Adresse beendet.
      </p>

      <button
        type="button"
        class="self-start text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        :disabled="loading"
        @click="switchStep('request')"
      >
        Neuen Bestätigungslink anfordern
      </button>
    </form>

    <!-- Schritt 3: Abgeschlossen -->
    <div v-else class="flex flex-col gap-4">
      <Alert variant="success" role="status">
        <AlertDescription>
          {{ infoMessage }}
          <template v-if="confirmedEmail">
            Neue Adresse: <span class="font-medium">{{ confirmedEmail }}</span>.
          </template>
        </AlertDescription>
      </Alert>

      <p class="text-sm text-muted-foreground">
        Bitte melde dich erneut an, falls du automatisch abgemeldet wurdest.
      </p>
    </div>

    <template #footer>
      <template v-if="step === 'request'">
        <Button
          type="button"
          variant="outline"
          class="rounded-[10px]"
          :disabled="loading"
          @click="modalOpen = false"
        >
          Abbrechen
        </Button>
        <Button
          type="button"
          class="rounded-[10px]"
          :disabled="!canSubmitRequest"
          @click="handleRequestChange"
        >
          <LoaderCircle v-if="loading" class="size-4 animate-spin" />
          {{ loading ? 'Wird gesendet ...' : 'Bestätigungslink senden' }}
        </Button>
      </template>

      <template v-else-if="step === 'confirm'">
        <Button
          type="button"
          variant="outline"
          class="rounded-[10px]"
          :disabled="loading"
          @click="modalOpen = false"
        >
          Abbrechen
        </Button>
        <Button
          type="button"
          class="rounded-[10px]"
          :disabled="!canSubmitConfirm"
          @click="handleConfirmChange"
        >
          <LoaderCircle v-if="loading" class="size-4 animate-spin" />
          {{ loading ? 'Wird bestätigt ...' : 'E-Mail bestätigen' }}
        </Button>
      </template>

      <template v-else>
        <Button
          type="button"
          class="rounded-[10px]"
          @click="modalOpen = false"
        >
          Schließen
        </Button>
      </template>
    </template>
  </AppModal>
</template>
