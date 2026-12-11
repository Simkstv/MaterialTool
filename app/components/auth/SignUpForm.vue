<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { Info, LoaderCircle } from '@lucide/vue'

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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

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
const minPasswordLength = 12

// Groups
const groups = [
  {
    id: 'don-bosco',
    name: 'Stamm Don Bosco',
  },
  {
    id: 'dv-berlin',
    name: 'DPSG DV Berlin',
  },
  {
    id: 'st-dominicus',
    name: 'Stamm St. Dominicus',
  },
]

// Selected group
const selectedGroup = computed(() => {
  return groups.find(item => item.id === group.value)?.name
    ?? 'Gruppe auswählen'
})

// Validation
const passwordsMatch = computed(() => {
  return password.value === confirmPassword.value
})

const passwordValid = computed(() => {
  return password.value.length >= minPasswordLength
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
    <Card class="rounded-xl shadow-sm">

      <!-- Header -->
      <CardHeader class="gap-1 text-center">
        <CardTitle class="text-xl font-medium">
          Account Erstellen
        </CardTitle>

        <CardDescription>
          Erstelle deinen Account
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form @submit.prevent="handleSignup">
          <FieldGroup class="gap-7">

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
                placeholder="m@example.com"
                autocomplete="email"
                :disabled="loading"
                required
              />
            </Field>

            <!-- Password -->
            <Field class="gap-2">
              <FieldLabel for="password">
                Passwort
                <span class="text-destructive">*</span>
              </FieldLabel>

              <div class="relative">
                <Input
                  id="password"
                  v-model="password"
                  type="password"
                  placeholder="Passwort eingeben"
                  autocomplete="new-password"
                  :minlength="minPasswordLength"
                  :disabled="loading"
                  class="pr-10"
                  required
                />

                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger as-child>
                      <button
                        type="button"
                        aria-label="Passwortanforderungen"
                        class="absolute inset-y-0 right-0
                               flex items-center px-3
                               text-muted-foreground"
                      >
                        <Info class="size-4" />
                      </button>
                    </TooltipTrigger>

                    <TooltipContent>
                      Das Passwort muss mindestens
                      {{ minPasswordLength }} Zeichen enthalten.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>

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

              <Input
                id="confirm-password"
                v-model="confirmPassword"
                type="password"
                autocomplete="new-password"
                :disabled="loading"
                :aria-invalid="
                  confirmPassword !== '' && !passwordsMatch
                "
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
              <FieldLabel id="group-label">
                Gruppe
                <span class="text-destructive">*</span>
              </FieldLabel>

              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="w-full justify-center"
                    aria-labelledby="group-label selected-group"
                    :disabled="loading"
                  >
                    <span id="selected-group">
                      {{ selectedGroup }}
                    </span>
                  </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent
                  align="start"
                  :side-offset="4"
                  class="w-[var(--reka-dropdown-menu-trigger-width)]"
                >
                  <DropdownMenuLabel>
                    Gruppe
                  </DropdownMenuLabel>

                  <DropdownMenuRadioGroup v-model="group">
                    <DropdownMenuRadioItem
                      v-for="item in groups"
                      :key="item.id"
                      :value="item.id"
                      class="cursor-pointer"
                    >
                      {{ item.name }}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>

                </DropdownMenuContent>
              </DropdownMenu>
            </Field>

            <!-- Error Message -->
            <div
              v-if="errorMessage"
              role="alert"
              class="rounded-lg border border-destructive/30
                     bg-destructive/10 p-3 text-sm
                     text-destructive"
            >
              {{ errorMessage }}
            </div>

            <!-- Success Message -->
            <div
              v-if="successMessage"
              role="status"
              class="rounded-lg border border-green-600/30
                     bg-green-600/10 p-3 text-sm
                     text-green-700"
            >
              {{ successMessage }}
            </div>

            <!-- Signup Button -->
            <Field>
              <Button
                type="submit"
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
                    : 'Account Anfragen'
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
    <div class="mx-auto max-w-64 text-center text-xs text-white">
      Mit einem Klick auf „Account Anfragen“ stimmst du unseren

      <a href="#" class="underline underline-offset-4">
        Nutzungsbedingungen
      </a>

      und unserer

      <a href="#" class="underline underline-offset-4">
        Datenschutzerklärung
      </a>

      zu.
    </div>
  </div>
</template>