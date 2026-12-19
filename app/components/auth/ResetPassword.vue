
<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { LoaderCircle } from '@lucide/vue'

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

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()

// Form data
const email = ref('')

// States
const loading = ref(false)
const errorMessage = ref('')
const successMessage = ref('')

// Reset password
async function handleResetPassword() {
  if (loading.value || successMessage.value) return

  errorMessage.value = ''
  successMessage.value = ''
  loading.value = true

  try {
    const response = await $fetch.raw('/api/auth/forgot-password', {
      method: 'POST',
      body: {
        email: email.value.trim(),
      },
    })

    if (response.status !== 202) {
      throw new Error('Unexpected API response')
    }

    successMessage.value =
      'Wenn ein Account mit dieser E-Mail-Adresse existiert, erhältst du einen Link zum Zurücksetzen deines Passworts.'

  } catch {
    errorMessage.value =
      'Die Anfrage konnte nicht gesendet werden. Bitte versuche es erneut.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div :class="cn('flex flex-col gap-6', props.class)">
    <Card class="rounded-xl shadow-sm">

      <!-- Header -->
      <CardHeader class="gap-1 text-center">
        <CardTitle class="text-xl font-medium">
          Passwort vergessen?
        </CardTitle>

        <CardDescription>
          Gib deine E-Mail-Adresse ein, um dein
          Passwort zurückzusetzen.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form @submit.prevent="handleResetPassword">
          <FieldGroup class="gap-7">

            <!-- E-Mail -->
            <Field class="gap-2">
              <FieldLabel for="email">
                E-Mail
              </FieldLabel>

              <Input
                id="email"
                v-model="email"
                type="email"
                placeholder="m@example.com"
                autocomplete="email"
                :disabled="loading || !!successMessage"
                :aria-invalid="!!errorMessage"
                class="rounded-lg"
                required
              />

              <!-- Error message -->
              <p
                v-if="errorMessage"
                role="alert"
                class="text-sm font-medium text-destructive"
              >
                {{ errorMessage }}
              </p>
            </Field>

            <!-- Success message -->
            <div
              v-if="successMessage"
              role="status"
              class="rounded-lg border border-brand-mint-ring
                     bg-brand-mint p-3 text-sm
                     text-brand-mint-foreground"
            >
              {{ successMessage }}
            </div>

            <!-- Reset button -->
            <Field>
              <Button
                type="submit"
                class="w-full rounded-lg"
                :disabled="loading || !!successMessage"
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

            <!-- Back to login -->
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

    <!-- Footer -->
    <div class="mx-auto max-w-[329px] text-center text-xs text-white">
      <p>
        <NuxtLink
          to="/rechtliches/nutzungsbedingungen"
          class="underline underline-offset-4"
        >
          Nutzungsbedingungen
        </NuxtLink>

        <span class="mx-2">·</span>

        <NuxtLink
          to="/rechtliches/datenschutz"
          class="underline underline-offset-4"
        >
          Datenschutzerklärung
        </NuxtLink>
      </p>
    </div>
  </div>
</template>
