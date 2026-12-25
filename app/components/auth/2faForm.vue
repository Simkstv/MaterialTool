<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { LoaderCircle } from '@lucide/vue'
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

// Verification data
const code = ref('')
const recoveryCode = ref('')

// States
const loading = ref(false)
const useRecoveryCode = ref(false)
const errorMessage = ref('')

// Validation
const isValid = computed(() => {
  return useRecoveryCode.value
    ? recoveryCode.value.trim().length > 0
    : /^[0-9]{6}$/.test(code.value)
})

// Switch verification method
function toggleVerificationMethod() {
  useRecoveryCode.value = !useRecoveryCode.value
  code.value = ''
  recoveryCode.value = ''
  errorMessage.value = ''
}

// Verify 2FA
async function handleVerification() {
  if (loading.value || !isValid.value) return

  loading.value = true
  errorMessage.value = ''

  try {
    await $fetch('/api/auth/2fa/verify', {
      method: 'POST',
      body: {
        code: useRecoveryCode.value
          ? recoveryCode.value.trim()
          : code.value,
        method: useRecoveryCode.value
          ? 'recovery'
          : 'totp',
      },
    })

    await navigateTo('/dashboard')
  } catch {
    errorMessage.value = useRecoveryCode.value
      ? 'Der Wiederherstellungscode ist ungültig.'
      : 'Der Bestätigungscode ist ungültig oder abgelaufen.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div :class="cn('flex flex-col gap-6', props.class)">
    <Card class="rounded-xl shadow-xl">

      <!-- Header -->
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
                v-model="code"
                :maxlength="6"
                pattern="[0-9]*"
                inputmode="numeric"
                autocomplete="one-time-code"
                :disabled="loading"
              >
                <InputOTPGroup
                  class="grid w-full grid-cols-6 gap-2"
                >
                  <InputOTPSlot
                    v-for="index in 6"
                    :key="index"
                    :index="index - 1"
                    class="h-11 w-full rounded-md border border-input text-lg"
                  />
                </InputOTPGroup>
              </InputOTP>

              <FieldDescription>
                Gib den 6-stelligen Code aus deiner
                Authenticator-App ein.
              </FieldDescription>
            </Field>

            <!-- Recovery code -->
            <Field v-else>
              <FieldLabel for="recovery-code">
                Wiederherstellungscode
              </FieldLabel>

              <Input
                id="recovery-code"
                v-model="recoveryCode"
                type="text"
                placeholder="Wiederherstellungscode"
                autocomplete="off"
                :disabled="loading"
                required
              />

              <FieldDescription>
                Verwende einen deiner gespeicherten
                Wiederherstellungscodes.
              </FieldDescription>
            </Field>

            <!-- Error message -->
            <Alert
              v-if="errorMessage"
              variant="destructive"
            >
              <AlertDescription>{{ errorMessage }}</AlertDescription>
            </Alert>

            <!-- Verify button -->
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
                />

                {{ loading ? 'Verifizieren...' : 'Bestätigen' }}
              </Button>
            </Field>

            <!-- Alternative verification -->
            <div class="flex flex-col items-center gap-3 text-sm">
              <button
                type="button"
                class="underline underline-offset-4
                       hover:text-muted-foreground"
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
                class="underline underline-offset-4
                       hover:text-muted-foreground"
              >
                Zurück zum Login
              </NuxtLink>
            </div>

          </FieldGroup>
        </form>
      </CardContent>
    </Card>

    <!-- Footer -->
    <AuthFooter />
  </div>
</template>