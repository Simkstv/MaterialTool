<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { cn } from '@/lib/utils'
import { Info, LoaderCircle, RefreshCw } from '@lucide/vue'
import AuthFooter from '@/components/auth/AuthFooter.vue'
import PasswordInput from '@/components/auth/PasswordInput.vue'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  isValidPassword,
} from '@/lib/passwordPolicy'
import {
  ACCOUNT_REQUEST_ACCEPTED_MESSAGE,
  ACCOUNT_REQUEST_MAX_NAME_LENGTH,
  type RegistrationOrganization,
  accountRequestErrorMessage,
  isOrganizationId,
  isValidEmail,
  isValidPersonName,
  validateSignupRequest,
} from '@/lib/accountRequests'
import { ORGANIZATION_NAME_MAX_LENGTH, isValidOrganizationName } from '@/lib/organizationSlug'
import { accountRequestApi } from '@/services/accountRequestApi'
import { platformSettingsApi } from '@/services/platformSettingsApi'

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

const props = withDefaults(defineProps<{
  /** account: bestehender Organisation beitreten, organization: neue Organisation anfragen */
  mode?: 'account' | 'organization'
  class?: HTMLAttributes['class']
}>(), {
  mode: 'account',
})

// Registration data
const firstName = ref('')
const lastName = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const organizationId = ref('')
const newOrganizationName = ref('')

const requestsNewOrganization = computed(() => props.mode === 'organization')

// Organizations state
const organizations = ref<RegistrationOrganization[]>([])
const signupEnabled = ref(false)
const signupNotice = ref('')
const orgsLoading = ref(true)
const orgsError = ref('')
let orgLoadController: AbortController | undefined

// Submission states
const loading = ref(false)
const errorMessage = ref('')
const successMessage = ref('')

const minPasswordLength = PASSWORD_MIN_LENGTH

// Validation
const passwordsMatch = computed(() => password.value === confirmPassword.value)
const passwordValid = computed(() => isValidPassword(password.value))
const signupDisabled = computed(
  () => !orgsLoading.value && !orgsError.value && !signupEnabled.value,
)
const noOrganizationsAvailable = computed(
  () => !requestsNewOrganization.value && !orgsLoading.value && !orgsError.value
    && signupEnabled.value && organizations.value.length === 0,
)

const formValid = computed(() =>
  signupEnabled.value
  && isValidPersonName(firstName.value)
  && isValidPersonName(lastName.value)
  && isValidEmail(email.value)
  && passwordValid.value
  && confirmPassword.value !== ''
  && passwordsMatch.value
  && (requestsNewOrganization.value
    ? isValidOrganizationName(newOrganizationName.value)
    : isOrganizationId(organizationId.value)
      && organizations.value.some(item => item.id === organizationId.value)),
)

async function loadOrganizations() {
  orgLoadController?.abort()
  const controller = new AbortController()
  orgLoadController = controller

  orgsLoading.value = true
  orgsError.value = ''

  try {
    const settings = await platformSettingsApi.registration(controller.signal)
    if (controller.signal.aborted) return
    signupEnabled.value = requestsNewOrganization.value
      ? settings.organizationSignupEnabled
      : settings.signupEnabled
    signupNotice.value = settings.signupNotice
    const items = signupEnabled.value && !requestsNewOrganization.value
      ? await accountRequestApi.getRegistrationOrganizations(controller.signal)
      : []
    if (controller.signal.aborted) return

    organizations.value = items
    if (items.length === 1 && !organizationId.value) {
      organizationId.value = items[0]!.id
    }
    else if (organizationId.value && !items.some(item => item.id === organizationId.value)) {
      organizationId.value = ''
    }
  }
  catch (error) {
    if (controller.signal.aborted) return
    signupEnabled.value = false
    signupNotice.value = ''
    organizations.value = []
    organizationId.value = ''
    orgsError.value = accountRequestErrorMessage(
      error,
      requestsNewOrganization.value
        ? 'Das Formular konnte nicht geladen werden.'
        : 'Die verfügbaren Organisationen konnten nicht geladen werden.',
    )
  }
  finally {
    if (orgLoadController === controller) {
      orgsLoading.value = false
      orgLoadController = undefined
    }
  }
}

onMounted(() => {
  void loadOrganizations()
})

onScopeDispose(() => {
  orgLoadController?.abort()
})

// Registration submission
async function handleSignup() {
  if (loading.value || successMessage.value || orgsLoading.value || !signupEnabled.value || !formValid.value) return

  errorMessage.value = ''

  const validation = validateSignupRequest({
    ...(requestsNewOrganization.value
      ? { newOrganizationName: newOrganizationName.value }
      : { organizationId: organizationId.value }),
    firstName: firstName.value,
    lastName: lastName.value,
    email: email.value,
    password: password.value,
    confirmPassword: confirmPassword.value,
  })

  if (!validation.valid) {
    errorMessage.value = validation.error
    return
  }

  loading.value = true

  try {
    const response = await accountRequestApi.submitSignupRequest(validation.payload)
    successMessage.value = response?.message?.trim() || ACCOUNT_REQUEST_ACCEPTED_MESSAGE
    password.value = ''
    confirmPassword.value = ''
  }
  catch (error) {
    errorMessage.value = accountRequestErrorMessage(
      error,
      'Deine Account-Anfrage konnte nicht übermittelt werden.',
    )
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div :class="cn('flex flex-col gap-6', props.class)">
    <Card>
      <!-- Header -->
      <CardHeader class="space-y-2 text-center">
        <CardTitle class="text-2xl font-semibold">
          {{ requestsNewOrganization ? 'Organisation anfragen' : 'Account erstellen' }}
        </CardTitle>

        <CardDescription>
          {{ requestsNewOrganization
            ? 'Beantrage eine neue Organisation und deinen Zugang dazu'
            : 'Beantrage deinen Zugang für deine Organisation' }}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form @submit.prevent="handleSignup">
          <FieldGroup class="gap-5">
            <Alert v-if="signupNotice" role="status">
              <AlertDescription>{{ signupNotice }}</AlertDescription>
            </Alert>
            <!-- Name -->
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field class="gap-2">
                <FieldLabel for="firstname">
                  Vorname
                  <span class="text-destructive">*</span>
                </FieldLabel>

                <Input
                  id="firstname"
                  v-model="firstName"
                  type="text"
                  placeholder="Max"
                  autocomplete="given-name"
                  :maxlength="ACCOUNT_REQUEST_MAX_NAME_LENGTH"
                  :disabled="loading || !!successMessage"
                  required
                />
              </Field>

              <Field class="gap-2">
                <FieldLabel for="lastname">
                  Nachname
                  <span class="text-destructive">*</span>
                </FieldLabel>

                <Input
                  id="lastname"
                  v-model="lastName"
                  type="text"
                  placeholder="Mustermann"
                  autocomplete="family-name"
                  :maxlength="ACCOUNT_REQUEST_MAX_NAME_LENGTH"
                  :disabled="loading || !!successMessage"
                  required
                />
              </Field>
            </div>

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

            <!-- Organization Selection -->
            <Field v-if="!requestsNewOrganization" class="gap-2">
              <FieldLabel for="signup-organization">
                Organisation
                <span class="text-destructive">*</span>
              </FieldLabel>

              <Select
                v-model="organizationId"
                :disabled="loading || orgsLoading || !!orgsError || signupDisabled || noOrganizationsAvailable || !!successMessage"
              >
                <SelectTrigger
                  id="signup-organization"
                  class="w-full"
                >
                  <SelectValue
                    :placeholder="orgsLoading
                      ? 'Organisationen werden geladen...'
                      : 'Organisation auswählen'"
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="item in organizations"
                    :key="item.id"
                    :value="item.id"
                  >
                    {{ item.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <Field v-else class="gap-2">
              <FieldLabel for="signup-new-organization">
                Name der neuen Organisation
                <span class="text-destructive">*</span>
              </FieldLabel>

              <Input
                id="signup-new-organization"
                v-model="newOrganizationName"
                type="text"
                placeholder="DPSG Stamm Beispiel"
                autocomplete="organization"
                :maxlength="ORGANIZATION_NAME_MAX_LENGTH"
                :disabled="loading || !!successMessage"
                aria-describedby="signup-new-organization-hint"
                required
              />

              <p id="signup-new-organization-hint" class="text-xs text-muted-foreground">
                Nach der Freigabe verwaltest du die Organisation als Admin.
              </p>
            </Field>

            <div
              v-if="orgsError"
              class="flex flex-col gap-2"
            >
              <Alert variant="destructive">
                <AlertDescription>{{ orgsError }}</AlertDescription>
              </Alert>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="self-start"
                :disabled="orgsLoading"
                @click="loadOrganizations"
              >
                <RefreshCw class="size-3.5" />
                Erneut laden
              </Button>
            </div>

            <p
              v-else-if="signupDisabled"
              role="status"
              class="text-xs text-muted-foreground"
            >
              {{ requestsNewOrganization ? 'Anfragen für neue Organisationen sind derzeit deaktiviert.' : 'Öffentliche Account-Anfragen sind derzeit deaktiviert.' }}
            </p>

            <p
              v-else-if="noOrganizationsAvailable"
              role="status"
              class="text-xs text-muted-foreground"
            >
              Derzeit sind keine Organisationen für die Registrierung verfügbar.
            </p>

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
                :disabled="loading || orgsLoading || !!orgsError || !formValid || !!successMessage"
              >
                <LoaderCircle
                  v-if="loading"
                  class="mr-2 size-4 animate-spin"
                />

                {{
                  loading
                    ? 'Anfrage wird gesendet...'
                    : requestsNewOrganization ? 'Organisation anfragen' : 'Account anfragen'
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
