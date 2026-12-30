<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { computed, ref, watch } from 'vue'
import { LoaderCircle } from '@lucide/vue'
import { cn } from '@/lib/utils'
import AuthFooter from '@/components/auth/AuthFooter.vue'
import PasswordInput from '@/components/auth/PasswordInput.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_REQUIREMENT_HINT,
} from '@/lib/passwordPolicy'
import {
  NEUTRAL_PASSWORD_RESET_MESSAGE,
  isValidActionToken,
  isValidEmail,
  validatePasswordResetConfirm,
} from '@/lib/accountTokens'
import {
  accountTokenApi,
  accountTokenApiError,
} from '@/services/accountTokenApi'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()

const route = useRoute()
const router = useRouter()

// Mode & token state
const resetToken = ref('')
const isConfirmMode = computed(() => resetToken.value.length > 0)
const hasValidTokenFormat = computed(() => isValidActionToken(resetToken.value))

// Form fields
const email = ref('')
const newPassword = ref('')
const confirmPassword = ref('')

// Feedback states
const loading = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const confirmCompleted = ref(false)

watch(
  () => route.query.token,
  (raw) => {
    if (confirmCompleted.value) return
    const value = Array.isArray(raw) ? raw[0] : raw
    resetToken.value = typeof value === 'string' ? value.trim() : ''
    errorMessage.value = ''
    successMessage.value = ''
  },
  { immediate: true },
)

const canSubmitRequest = computed(() => !loading.value && !successMessage.value && isValidEmail(email.value))
const canSubmitConfirm = computed(
  () => !loading.value && !confirmCompleted.value && hasValidTokenFormat.value
    && validatePasswordResetConfirm(resetToken.value, newPassword.value, confirmPassword.value) === null,
)

function clearSensitiveFormState() {
  newPassword.value = ''
  confirmPassword.value = ''
  resetToken.value = ''
}

async function handleRequestReset() {
  if (loading.value || successMessage.value) return

  if (!isValidEmail(email.value)) {
    errorMessage.value = 'Bitte gib eine gültige E-Mail-Adresse ein.'
    return
  }

  errorMessage.value = ''
  successMessage.value = ''
  loading.value = true

  try {
    const response = await accountTokenApi.requestPasswordReset(email.value)
    successMessage.value = response?.message?.trim() || NEUTRAL_PASSWORD_RESET_MESSAGE
  } catch (error) {
    errorMessage.value = accountTokenApiError(
      error,
      'Die Anfrage konnte nicht gesendet werden. Bitte versuche es erneut.',
    )
  } finally {
    loading.value = false
  }
}

async function handleConfirmReset() {
  if (loading.value || confirmCompleted.value) return

  const validationError = validatePasswordResetConfirm(
    resetToken.value,
    newPassword.value,
    confirmPassword.value,
  )
  if (validationError) {
    errorMessage.value = validationError
    return
  }

  errorMessage.value = ''
  successMessage.value = ''
  loading.value = true

  try {
    const response = await accountTokenApi.confirmPasswordReset(
      resetToken.value,
      newPassword.value,
    )
    confirmCompleted.value = true
    clearSensitiveFormState()
    successMessage.value = response?.message?.trim()
      || 'Dein Passwort wurde erfolgreich zurückgesetzt. Du kannst dich jetzt anmelden.'

    // Token aus der Adressleiste entfernen, sobald das Passwort geändert wurde.
    if (route.query.token) {
      await router.replace({ query: { ...route.query, token: undefined } })
    }
  } catch (error) {
    errorMessage.value = accountTokenApiError(
      error,
      'Das Passwort konnte nicht zurückgesetzt werden. Bitte fordere einen neuen Link an.',
    )
  } finally {
    loading.value = false
  }
}

async function switchToRequestMode() {
  clearSensitiveFormState()
  confirmCompleted.value = false
  errorMessage.value = ''
  successMessage.value = ''
  if (route.query.token) {
    await router.replace({ query: { ...route.query, token: undefined } })
  }
}
</script>

<template>
  <div :class="cn('flex flex-col gap-6', props.class)">
    <Card variant="tonal">
      <!-- Header -->
      <CardHeader class="space-y-2 text-center">
        <CardTitle class="text-2xl font-semibold">
          {{ confirmCompleted ? 'Passwort zurückgesetzt' : isConfirmMode ? 'Neues Passwort vergeben' : 'Passwort vergessen?' }}
        </CardTitle>

        <CardDescription>
          {{
            confirmCompleted
              ? 'Du kannst dich ab sofort mit deinem neuen Passwort anmelden.'
              : isConfirmMode
                ? 'Lege ein neues Passwort für dein Benutzerkonto fest.'
                : 'Gib deine E-Mail-Adresse ein, um dein Passwort zurückzusetzen.'
          }}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <!-- Bestätigung abgeschlossen -->
        <div v-if="confirmCompleted" class="flex flex-col gap-6">
          <Alert variant="success" role="status">
            <AlertDescription>{{ successMessage }}</AlertDescription>
          </Alert>

          <Button as-child size="lg" class="w-full rounded-lg">
            <NuxtLink to="/auth/login">
              Zum Login
            </NuxtLink>
          </Button>
        </div>

        <!-- Bestätigungsmodus (?token=...) -->
        <form v-else-if="isConfirmMode" @submit.prevent="handleConfirmReset">
          <FieldGroup class="gap-6">
            <template v-if="!hasValidTokenFormat">
              <Alert variant="destructive" role="alert">
                <AlertDescription>
                  Der Link zum Zurücksetzen ist ungültig oder unvollständig. Bitte fordere einen neuen Link an.
                </AlertDescription>
              </Alert>

              <Button
                type="button"
                size="lg"
                class="w-full rounded-lg"
                @click="switchToRequestMode"
              >
                Neuen Link anfordern
              </Button>
            </template>

            <template v-else>
              <Field class="gap-2">
                <FieldLabel for="reset-new-password">
                  Neues Passwort
                </FieldLabel>

                <PasswordInput
                  id="reset-new-password"
                  v-model="newPassword"
                  placeholder="Neues Passwort eingeben"
                  autocomplete="new-password"
                  :minlength="PASSWORD_MIN_LENGTH"
                  :disabled="loading"
                  :aria-invalid="!!errorMessage"
                  input-class="rounded-lg"
                  required
                />
              </Field>

              <Field class="gap-2">
                <FieldLabel for="reset-confirm-password">
                  Neues Passwort bestätigen
                </FieldLabel>

                <PasswordInput
                  id="reset-confirm-password"
                  v-model="confirmPassword"
                  placeholder="Neues Passwort erneut eingeben"
                  autocomplete="new-password"
                  :minlength="PASSWORD_MIN_LENGTH"
                  :disabled="loading"
                  :aria-invalid="!!confirmPassword && newPassword !== confirmPassword"
                  input-class="rounded-lg"
                  required
                />

                <p
                  v-if="confirmPassword && newPassword !== confirmPassword"
                  role="alert"
                  class="text-sm font-medium text-destructive"
                >
                  Die Passwörter stimmen nicht überein.
                </p>
              </Field>

              <p class="text-[13px] leading-5 text-muted-foreground">
                {{ PASSWORD_REQUIREMENT_HINT }}
              </p>

              <p
                v-if="errorMessage"
                role="alert"
                class="text-sm font-medium text-destructive"
              >
                {{ errorMessage }}
              </p>

              <Field>
                <Button
                  type="submit"
                  size="lg"
                  class="w-full rounded-lg"
                  :disabled="!canSubmitConfirm"
                >
                  <LoaderCircle
                    v-if="loading"
                    class="size-4 animate-spin"
                  />
                  {{ loading ? 'Wird gespeichert...' : 'Neues Passwort speichern' }}
                </Button>
              </Field>

              <FieldDescription class="text-center text-muted-foreground">
                <button
                  type="button"
                  class="underline underline-offset-4 hover:text-foreground"
                  :disabled="loading"
                  @click="switchToRequestMode"
                >
                  Neuen Link anfordern
                </button>
              </FieldDescription>
            </template>

            <FieldDescription class="text-center text-foreground">
              <NuxtLink
                to="/auth/login"
                class="underline underline-offset-4"
              >
                Zurück zum Login
              </NuxtLink>
            </FieldDescription>
          </FieldGroup>
        </form>

        <!-- Anfragemodus (Standard) -->
        <form v-else @submit.prevent="handleRequestReset">
          <FieldGroup class="gap-7">
            <Field class="gap-2">
              <FieldLabel for="email">
                E-Mail
              </FieldLabel>

              <Input
                id="email"
                v-model="email"
                type="email"
                placeholder="name@beispiel.de"
                autocomplete="email"
                :disabled="loading || !!successMessage"
                :aria-invalid="!!errorMessage"
                class="rounded-lg"
                required
              />

              <p
                v-if="errorMessage"
                role="alert"
                class="text-sm font-medium text-destructive"
              >
                {{ errorMessage }}
              </p>
            </Field>

            <Alert
              v-if="successMessage"
              variant="success"
              role="status"
            >
              <AlertDescription>{{ successMessage }}</AlertDescription>
            </Alert>

            <Field>
              <Button
                type="submit"
                size="lg"
                class="w-full rounded-lg"
                :disabled="!canSubmitRequest"
              >
                <LoaderCircle
                  v-if="loading"
                  class="size-4 animate-spin"
                />

                {{
                  loading
                    ? 'Anfrage wird gesendet...'
                    : successMessage
                      ? 'Anfrage gesendet'
                      : 'Passwort zurücksetzen'
                }}
              </Button>
            </Field>

            <FieldDescription class="text-center text-foreground">
              <NuxtLink
                to="/auth/login"
                class="underline underline-offset-4"
              >
                Zurück zum Login
              </NuxtLink>
            </FieldDescription>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>

    <AuthFooter :show-version="false" />
  </div>
</template>
