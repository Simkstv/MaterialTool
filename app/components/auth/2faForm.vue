<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { computed, onBeforeUnmount, ref } from 'vue'
import { LoaderCircle } from '@lucide/vue'
import { HOME_ROUTE } from '@/lib/homePath'
import { cn } from '@/lib/utils'
import {
  TOTP_CODE_LENGTH,
  isValidRecoveryCode,
  isValidTotpCode,
  normalizeRecoveryCode,
  normalizeTotpCode,
  twoFactorErrorMessage,
} from '@/lib/twoFactor'
import { twoFactorApi } from '@/services/twoFactorApi'
import AuthFooter from '@/components/auth/AuthFooter.vue'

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
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()

const { fetchUser } = useCurrentUser()

const code = ref('')
const recoveryCode = ref('')

const loading = ref(false)
const useRecoveryCode = ref(false)
const errorMessage = ref('')
let request: AbortController | null = null

const isValid = computed(() =>
  useRecoveryCode.value
    ? isValidRecoveryCode(recoveryCode.value)
    : isValidTotpCode(code.value),
)

function clearError() {
  if (errorMessage.value) errorMessage.value = ''
}

function toggleVerificationMethod() {
  useRecoveryCode.value = !useRecoveryCode.value
  code.value = ''
  recoveryCode.value = ''
  errorMessage.value = ''
}

function onOtpUpdate(value: string) {
  code.value = value
  clearError()
}

function onRecoveryUpdate(value: string | number) {
  recoveryCode.value = String(value)
  clearError()
}

onBeforeUnmount(() => {
  request?.abort()
  request = null
  code.value = ''
  recoveryCode.value = ''
})

async function handleVerification() {
  if (loading.value || !isValid.value) return

  const controller = new AbortController()
  request = controller
  loading.value = true
  errorMessage.value = ''

  try {
    const method = useRecoveryCode.value ? 'recovery' : 'totp'
    const normalized = useRecoveryCode.value
      ? normalizeRecoveryCode(recoveryCode.value)
      : normalizeTotpCode(code.value)

    await twoFactorApi.verify(normalized, method, controller.signal)
    if (controller.signal.aborted) return

    code.value = ''
    recoveryCode.value = ''
    await fetchUser()
    await navigateTo(HOME_ROUTE)
  } catch (e: unknown) {
    if (controller.signal.aborted) return
    errorMessage.value = twoFactorErrorMessage(
      e,
      useRecoveryCode.value
        ? 'Der Wiederherstellungscode ist ungültig oder wurde bereits verwendet.'
        : 'Der Bestätigungscode ist ungültig oder abgelaufen.',
      'verify',
    )
  } finally {
    if (request === controller) {
      request = null
      loading.value = false
    }
  }
}
</script>

<template>
  <div :class="cn('flex flex-col gap-6', props.class)">
    <Card>
      <CardHeader class="space-y-2 text-center">
        <CardTitle class="text-2xl font-semibold">
          Zwei-Faktor-Authentifizierung
        </CardTitle>

        <CardDescription>
          Bestätige deine Identität, um dich anzumelden.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form @submit.prevent="handleVerification">
          <FieldGroup class="gap-5">
            <!-- Authenticator code -->
            <Field v-if="!useRecoveryCode">
              <FieldLabel for="otp">
                Bestätigungscode
              </FieldLabel>

              <InputOTP
                id="otp"
                :model-value="code"
                :maxlength="TOTP_CODE_LENGTH"
                pattern="^[0-9]*$"
                inputmode="numeric"
                autocomplete="one-time-code"
                :disabled="loading"
                @update:model-value="onOtpUpdate"
              >
                <InputOTPGroup class="grid w-full grid-cols-6 gap-2">
                  <InputOTPSlot
                    v-for="index in 6"
                    :key="index"
                    :index="index - 1"
                    class="h-11 w-full rounded-md border border-input text-lg"
                  />
                </InputOTPGroup>
              </InputOTP>

              <FieldDescription>
                Gib den 6-stelligen Code aus deiner Authenticator-App ein.
              </FieldDescription>
            </Field>

            <!-- Recovery code -->
            <Field v-else>
              <FieldLabel for="recovery-code">
                Wiederherstellungscode
              </FieldLabel>

              <Input
                id="recovery-code"
                :model-value="recoveryCode"
                type="text"
                placeholder="XXXX-XXXX-XXXX"
                autocomplete="off"
                class="font-mono"
                :disabled="loading"
                required
                @update:model-value="onRecoveryUpdate"
              />

              <FieldDescription>
                Verwende einen deiner gespeicherten Wiederherstellungscodes.
              </FieldDescription>
            </Field>

            <Alert
              v-if="errorMessage"
              variant="destructive"
            >
              <AlertDescription>{{ errorMessage }}</AlertDescription>
            </Alert>

            <Field>
              <Button
                type="submit"
                size="lg"
                class="w-full"
                :disabled="loading || !isValid"
              >
                <LoaderCircle
                  v-if="loading"
                  class="mr-2 size-4 animate-spin"
                  aria-hidden="true"
                />

                {{ loading ? 'Verifizieren ...' : 'Bestätigen' }}
              </Button>
            </Field>

            <div class="flex flex-col items-center gap-3 text-sm">
              <button
                type="button"
                class="underline underline-offset-4 hover:text-muted-foreground disabled:opacity-50"
                :disabled="loading"
                @click="toggleVerificationMethod"
              >
                {{
                  useRecoveryCode
                    ? 'Authenticator-App verwenden'
                    : 'Wiederherstellungscode verwenden'
                }}
              </button>

              <NuxtLink
                to="/auth/login"
                class="underline underline-offset-4 hover:text-muted-foreground"
              >
                Zurück zum Login
              </NuxtLink>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>

    <AuthFooter />
  </div>
</template>
