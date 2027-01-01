<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { HOME_ROUTE } from '@/lib/homePath'
import { cn } from '@/lib/utils'
import { LoaderCircle } from '@lucide/vue'
import { platformSettingsApi } from '@/services/platformSettingsApi'
import type { LoginRequestDto, LoginResponseDto } from '@/types/dto'

import AuthFooter from '@/components/auth/AuthFooter.vue'
import AuthNoticeBanner from '@/components/auth/AuthNoticeBanner.vue'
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

const programData = useProgramData()
const props = defineProps<{
  class?: HTMLAttributes['class']
}>()

// Registrierung nur anbieten, wenn die Tool-Verwaltung sie zulässt. Ist die
// Einstellung nicht abrufbar, bleibt der Link: Die Anfrageseite prüft selbst.
const { frontendOnly } = useCurrentUser()
const { data: registration, error: registrationError } = useAsyncData(
  'registration-settings',
  async () => frontendOnly ? { signupEnabled: true, organizationSignupEnabled: true, signupNotice: '' } : platformSettingsApi.registration(),
)
const showSignup = computed(() => registration.value?.signupEnabled ?? !!registrationError.value)
const showOrganizationSignup = computed(() =>
  registration.value?.organizationSignupEnabled ?? !!registrationError.value)

// Login data
const email = ref('')
const password = ref('')

// States
const loading = ref(false)
const errorMessage = ref('')

// Login
async function handleLogin() {
  if (loading.value) return

  loading.value = true
  errorMessage.value = ''

  try {
    const payload: LoginRequestDto = {
      email: email.value.trim(),
      password: password.value,
    }

    const response = await $fetch<LoginResponseDto>('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      body: payload,
    })

    if (response.requiresTwoFactor) {
      await navigateTo('/auth/2fa')
      return
    }

    await navigateTo(HOME_ROUTE)
  } catch (error: unknown) {
    const failure = error as {
      statusCode?: number
      status?: number
      response?: { status?: number }
      data?: { message?: string; detail?: string }
    } | null
    const status = failure?.statusCode ?? failure?.status ?? failure?.response?.status
    const detail = failure?.data?.message?.trim() || failure?.data?.detail?.trim()

    if (status === 429) {
      errorMessage.value =
        'Zu viele Anmeldeversuche. Bitte warte einen Moment und versuche es dann erneut.'
    } else if (status === 502 || status === 503 || status === 504 || !status) {
      errorMessage.value =
        'Der Server ist derzeit nicht erreichbar. Bitte versuche es später erneut.'
    } else if (status === 401) {
      errorMessage.value =
        detail || 'E-Mail-Adresse oder Passwort ist ungültig.'
    } else {
      errorMessage.value =
        detail || 'Die Anmeldung ist fehlgeschlagen. Bitte überprüfe deine Zugangsdaten.'
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div :class="cn('flex flex-col gap-6', props.class)">
    <Card class="overflow-hidden">
      <AuthNoticeBanner :notice="registration?.signupNotice" />

      <!-- Header -->
      <CardHeader class="space-y-2 text-center">
        <CardTitle class="text-2xl font-semibold">
          Willkommen zurück
        </CardTitle>

        <CardDescription>
          Melde dich mit deiner E-Mail-Adresse und
          deinem Passwort bei {{ programData.name }} an.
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

              <PasswordInput
                id="password"
                v-model="password"
                placeholder="Passwort eingeben"
                autocomplete="current-password"
                :disabled="loading"
                required
              />
            </Field>

            <!-- Error message -->
            <Alert
              v-if="errorMessage"
              variant="destructive"
            >
              <AlertDescription>{{ errorMessage }}</AlertDescription>
            </Alert>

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
            <FieldDescription v-if="showSignup || showOrganizationSignup" class="text-center">
              <span v-if="showSignup" class="block">
                Du hast noch keinen Account?

                <NuxtLink
                  to="/auth/signup"
                  class="font-medium underline-offset-4 hover:underline"
                >
                  Account anfragen
                </NuxtLink>
              </span>
              <span v-if="showOrganizationSignup" class="block">
                Neue Organisation?

                <NuxtLink
                  to="/auth/signup-organization"
                  class="font-medium underline-offset-4 hover:underline"
                >
                  Organisation anfragen
                </NuxtLink>
              </span>
            </FieldDescription>

          </FieldGroup>
        </form>
      </CardContent>
    </Card>

    <!-- Footer -->
    <AuthFooter />
  </div>
</template>