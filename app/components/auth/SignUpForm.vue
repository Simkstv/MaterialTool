<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { Info, LoaderCircle } from '@lucide/vue'
import AuthFooter from '@/components/auth/AuthFooter.vue'
import PasswordInput from '@/components/auth/PasswordInput.vue'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  isValidPassword,
} from '@/lib/passwordPolicy'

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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()

// Registration data
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const group = ref('don-bosco')

// States
const loading = ref(false)
const errorMessage = ref('')
const successMessage = ref('')

// Password requirements
const minPasswordLength = PASSWORD_MIN_LENGTH

// Groups
const groups = [
  {
    id: 'don-bosco',
    name: 'Stamm Don Bosco',
  }
]

// Validation
const passwordsMatch = computed(() => {
  return password.value === confirmPassword.value
})

const passwordValid = computed(() => {
  return isValidPassword(password.value)
})

const formValid = computed(() => {
  return (
    email.value.trim() !== '' &&
    passwordValid.value &&
    confirmPassword.value !== '' &&
    passwordsMatch.value &&
    group.value !== ''
  )
})

// Registration
async function handleSignup() {
  if (loading.value || successMessage.value) return

  errorMessage.value = ''

  if (!passwordsMatch.value) {
    errorMessage.value = 'Die Passwörter stimmen nicht überein.'
    return
  }

  if (!formValid.value) {
    errorMessage.value = 'Bitte überprüfe deine Eingaben.'
    return
  }

  loading.value = true

  try {
    await $fetch('/api/auth/register', {
      method: 'POST',
      body: {
        email: email.value.trim(),
        password: password.value,
        groupId: group.value,
      },
    })

    successMessage.value =
      'Deine Account-Anfrage wurde erfolgreich übermittelt.'

    password.value = ''
    confirmPassword.value = ''

  } catch {
    errorMessage.value =
      'Deine Account-Anfrage konnte nicht übermittelt werden.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div :class="cn('flex flex-col gap-6', props.class)">
    <Card variant="tonal">

      <!-- Header -->
      <CardHeader class="space-y-2 text-center">
        <CardTitle class="text-2xl font-semibold">
          Account erstellen
        </CardTitle>

        <CardDescription>
          Erstelle deinen Account
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form @submit.prevent="handleSignup">
          <FieldGroup class="gap-5">

            <!-- E-Mail -->
            <Field class="gap-2">
              <FieldLabel for="email">
                E-Mail
                <span class="text-destructive">*</span>
              </FieldLabel>

              <Input
                id="email"
                v-model="email"
                type="email"
                placeholder="name@beispiel.de"
                autocomplete="email"
                :disabled="loading || !!successMessage"
                required
              />
            </Field>

            <!-- Password -->
            <Field class="gap-2">
              <div class="flex items-center gap-1.5">
                <FieldLabel for="password">
                  Passwort
                  <span class="text-destructive">*</span>
                </FieldLabel>

                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger as-child>
                      <button
                        type="button"
                        aria-label="Passwortanforderungen"
                        class="inline-flex items-center text-muted-foreground hover:text-foreground"
                      >
                        <Info class="size-3.5" />
                      </button>
                    </TooltipTrigger>

                    <TooltipContent>
                      Das Passwort muss mindestens
                      {{ minPasswordLength }} Zeichen enthalten.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>

              <PasswordInput
                id="password"
                v-model="password"
                placeholder="Passwort eingeben"
                autocomplete="new-password"
                :minlength="minPasswordLength"
                :maxlength="PASSWORD_MAX_LENGTH"
                :disabled="loading || !!successMessage"
                :aria-invalid="password !== '' && !passwordValid"
                required
              />

              <p
                v-if="password && !passwordValid"
                class="text-xs text-destructive"
              >
                Mindestens {{ minPasswordLength }} Zeichen erforderlich.
              </p>
            </Field>

            <!-- Confirm Password -->
            <Field class="gap-2">
              <FieldLabel for="confirm-password">
                Passwort bestätigen
                <span class="text-destructive">*</span>
              </FieldLabel>

              <PasswordInput
                id="confirm-password"
                v-model="confirmPassword"
                placeholder="Passwort wiederholen"
                autocomplete="new-password"
                :disabled="loading || !!successMessage"
                :aria-invalid="confirmPassword !== '' && !passwordsMatch"
                required
              />

              <p
                v-if="confirmPassword && !passwordsMatch"
                role="alert"
                class="text-sm text-destructive"
              >
                Die Passwörter stimmen nicht überein.
              </p>
            </Field>

            <!-- Group Selection -->
            <Field class="gap-2">
              <FieldLabel for="signup-group">
                Gruppe
                <span class="text-destructive">*</span>
              </FieldLabel>

              <Select
                v-model="group"
                :disabled="loading || !!successMessage"
              >
                <SelectTrigger
                  id="signup-group"
                  class="w-full"
                >
                  <SelectValue placeholder="Gruppe auswählen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="item in groups"
                    :key="item.id"
                    :value="item.id"
                  >
                    {{ item.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <!-- Error Message -->
            <Alert
              v-if="errorMessage"
              variant="destructive"
            >
              <AlertDescription>{{ errorMessage }}</AlertDescription>
            </Alert>

            <!-- Success Message -->
            <Alert
              v-if="successMessage"
              variant="success"
              role="status"
            >
              <AlertDescription>{{ successMessage }}</AlertDescription>
            </Alert>

            <!-- Signup Button -->
            <Field>
              <Button
                type="submit"
                size="lg"
                class="w-full"
                :disabled="loading || !formValid || !!successMessage"
              >
                <LoaderCircle
                  v-if="loading"
                  class="mr-2 size-4 animate-spin"
                />

                {{
                  loading
                    ? 'Anfrage wird gesendet...'
                    : 'Account anfragen'
                }}
              </Button>
            </Field>

            <!-- Back to Login -->
            <FieldDescription class="text-center text-foreground">
              Bereits einen Account?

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
    <AuthFooter variant="consent" />
  </div>
</template>