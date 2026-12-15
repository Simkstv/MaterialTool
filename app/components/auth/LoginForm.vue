<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { Eye, EyeOff, LoaderCircle } from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { programData, profileImages, defaultAvatar } from '@/lib/commonVariables'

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

// Login data
const email = ref('')
const password = ref('')

// States
const loading = ref(false)
const showPassword = ref(false)
const errorMessage = ref('')

// Login
async function handleLogin() {
  if (loading.value) return

  loading.value = true
  errorMessage.value = ''

  try {
    const response = await $fetch<{
      requiresTwoFactor: boolean
    }>('/api/auth/login', {
      method: 'POST',
      body: {
        email: email.value.trim(),
        password: password.value,
      },
    })

    if (response.requiresTwoFactor) {
      await navigateTo('/auth/2fa')
      return
    }

    await navigateTo('/dashboard')
  } catch {
    errorMessage.value =
      'Die Anmeldung ist fehlgeschlagen. Bitte überprüfe deine Zugangsdaten.'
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
          Willkommen zurück
        </CardTitle>

        <CardDescription>
          Melde dich mit deiner E-Mail-Adresse und
          deinem Passwort bei VatiPlani an.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form @submit.prevent="handleLogin">
          <FieldGroup class="gap-5">

            <!-- E-Mail -->
            <Field>
              <FieldLabel for="email">
                E-Mail-Adresse
              </FieldLabel>

              <Input
                id="email"
                v-model="email"
                type="email"
                placeholder="name@beispiel.de"
                autocomplete="email"
                :disabled="loading"
                required
              />
            </Field>

            <!-- Password -->
            <Field>
              <div class="flex items-center">
                <FieldLabel for="password">
                  Passwort
                </FieldLabel>

                <NuxtLink
                  to="/auth/reset-password"
                  class="ml-auto text-xs text-muted-foreground
                        underline-offset-4 hover:underline"
                >
                  Passwort vergessen?
                </NuxtLink>
              </div>

              <div class="relative">
                <Input
                  id="password"
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="Passwort eingeben"
                  autocomplete="current-password"
                  class="pr-10"
                  :disabled="loading"
                  required
                />

                <button
                  type="button"
                  class="absolute inset-y-0 right-0 flex
                         items-center px-3 text-muted-foreground
                         hover:text-foreground"
                  :aria-label="showPassword
                    ? 'Passwort verbergen'
                    : 'Passwort anzeigen'"
                  @click="showPassword = !showPassword"
                >
                  <EyeOff
                    v-if="showPassword"
                    class="size-4"
                  />

                  <Eye
                    v-else
                    class="size-4"
                  />
                </button>
              </div>
            </Field>

            <!-- Error message -->
            <div
              v-if="errorMessage"
              role="alert"
              class="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {{ errorMessage }}
            </div>

            <!-- Login button -->
            <Field>
              <Button
                type="submit"
                size="lg"
                class="w-full"
                :disabled="loading"
              >
                <LoaderCircle
                  v-if="loading"
                  class="mr-2 size-4 animate-spin"
                />

                {{ loading ? 'Anmeldung läuft...' : 'Anmelden' }}
              </Button>
            </Field>

            <!-- Registration -->
            <FieldDescription class="text-center">
              Du hast noch keinen Account?

              <NuxtLink
                to="/auth/signup"
                class="font-medium underline-offset-4 hover:underline"
              >
                Account anfragen
              </NuxtLink>
            </FieldDescription>

          </FieldGroup>
        </form>
      </CardContent>
    </Card>

    <!-- Footer -->
    <div class="space-y-2 text-center text-xs text-white">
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

      <p class="opacity-70">
        {{ programData.programName }} · {{ programData.programDeveloper }} · {{ programData.programVersion }}
      </p>
    </div>
  </div>
</template>