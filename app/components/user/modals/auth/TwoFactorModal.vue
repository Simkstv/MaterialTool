<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
} from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import PasswordInput from '@/components/auth/PasswordInput.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import {
  RECOVERY_CODE_COUNT,
  TOTP_CODE_LENGTH,
  formatManualEntryKey,
  formatRecoveryCode,
  isValidOtpauthUri,
  isValidRecoveryCode,
  isValidTotpCode,
  normalizeRecoveryCode,
  normalizeTotpCode,
  twoFactorErrorMessage,
} from '@/lib/twoFactor'
import { twoFactorApi, type TwoFactorSetupResponse } from '@/services/twoFactorApi'

type ModalView =
  | 'loading'
  | 'setup-password'
  | 'setup-verify'
  | 'recovery-codes'
  | 'manage-overview'
  | 'manage-regenerate'
  | 'manage-disable'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  enabled: []
  disabled: []
}>()

const { user, frontendOnly, fetchUser } = useCurrentUser()

const view = ref<ModalView>('setup-password')
const loading = ref(false)
const error = ref('')

// Form & ephemeral secret state (always cleared on close/unmount)
const password = ref('')
const verificationCode = ref('')
const recoveryInput = ref('')
const useRecoveryForDisable = ref(false)
const setup = ref<TwoFactorSetupResponse | null>(null)
const recoveryCodes = ref<string[]>([])
const recoveryCodesTitle = ref('2FA erfolgreich aktiviert')
const recoveryCodesSubtitle = ref('Dein Benutzerkonto ist jetzt zusätzlich geschützt.')
const confirmedSaved = ref(false)
const recoveryCodesRemaining = ref(0)

const copied = ref<'secret' | 'otpauth' | 'codes' | null>(null)
let copyTimer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | null = null

const isSetupStep = computed(() =>
  view.value === 'setup-password'
  || view.value === 'setup-verify'
  || (view.value === 'recovery-codes' && recoveryCodesTitle.value === '2FA erfolgreich aktiviert'),
)

const setupStepNumber = computed(() => {
  if (view.value === 'setup-password') return 1
  if (view.value === 'setup-verify') return 2
  return 3
})

const modalTitle = computed(() => {
  switch (view.value) {
    case 'manage-overview':
      return '2-Faktor-Authentifizierung verwalten'
    case 'manage-regenerate':
      return 'Wiederherstellungscodes erneuern'
    case 'manage-disable':
      return '2-Faktor-Authentifizierung deaktivieren'
    case 'recovery-codes':
      return recoveryCodesTitle.value
    default:
      return '2-Faktor-Authentifizierung einrichten'
  }
})

const modalDescription = computed(() => {
  switch (view.value) {
    case 'loading':
      return 'Aktueller Sicherheitsstatus wird geladen.'
    case 'setup-password':
      return 'Bestätige deine Identität, um 2FA einzurichten.'
    case 'setup-verify':
      return 'Verbinde dein Konto mit einer Authenticator-App.'
    case 'recovery-codes':
      return 'Sichere deine Wiederherstellungscodes — sie werden nur einmal angezeigt.'
    case 'manage-overview':
      return 'Übersicht über deinen 2FA-Schutz und deine Wiederherstellungscodes.'
    case 'manage-regenerate':
      return 'Alle bisherigen Wiederherstellungscodes werden ungültig.'
    case 'manage-disable':
      return 'Bestätige dein Passwort und einen aktuellen Code, um 2FA zu deaktivieren.'
    default:
      return ''
  }
})

const formattedManualKey = computed(() =>
  setup.value ? formatManualEntryKey(setup.value.manualEntryKey) : '',
)

const safeOtpauthUri = computed(() =>
  setup.value && isValidOtpauthUri(setup.value.otpauthUri) ? setup.value.otpauthUri : '',
)

const mustConfirmCodes = computed(() =>
  view.value === 'recovery-codes' && recoveryCodes.value.length > 0 && !confirmedSaved.value,
)

const saveLabel = computed(() => {
  switch (view.value) {
    case 'setup-password':
      return 'Weiter'
    case 'setup-verify':
      return '2FA aktivieren'
    case 'recovery-codes':
      return 'Fertig'
    case 'manage-regenerate':
      return 'Neue Codes erzeugen'
    case 'manage-disable':
      return '2FA deaktivieren'
    default:
      return 'Schließen'
  }
})

const canContinue = computed(() => {
  if (loading.value || frontendOnly) return false

  switch (view.value) {
    case 'setup-password':
      return password.value.length > 0
    case 'setup-verify':
      return Boolean(setup.value && isValidTotpCode(verificationCode.value))
    case 'recovery-codes':
      return !mustConfirmCodes.value
    case 'manage-regenerate':
      return password.value.length > 0 && isValidTotpCode(verificationCode.value)
    case 'manage-disable':
      return password.value.length > 0 && (
        useRecoveryForDisable.value
          ? isValidRecoveryCode(recoveryInput.value)
          : isValidTotpCode(verificationCode.value)
      )
    default:
      return true
  }
})

const modalOpen = computed({
  get: () => open.value,
  set: (value: boolean) => {
    if (!loading.value && (value || !mustConfirmCodes.value)) {
      open.value = value
    }
  },
})

function clearSensitiveInputs() {
  password.value = ''
  verificationCode.value = ''
  recoveryInput.value = ''
}

function reset() {
  request?.abort()
  request = null
  clearTimeout(copyTimer)
  view.value = user.value.twoFactorEnabled ? 'manage-overview' : 'setup-password'
  loading.value = false
  error.value = ''
  clearSensitiveInputs()
  useRecoveryForDisable.value = false
  setup.value = null
  recoveryCodes.value = []
  recoveryCodesTitle.value = '2FA erfolgreich aktiviert'
  recoveryCodesSubtitle.value = 'Dein Benutzerkonto ist jetzt zusätzlich geschützt.'
  confirmedSaved.value = false
  recoveryCodesRemaining.value = 0
  copied.value = null
}

async function loadStatus() {
  if (frontendOnly) {
    view.value = user.value.twoFactorEnabled ? 'manage-overview' : 'setup-password'
    return
  }

  const controller = new AbortController()
  request = controller
  view.value = 'loading'
  loading.value = true
  error.value = ''

  try {
    const status = await twoFactorApi.getStatus(controller.signal)
    if (controller.signal.aborted) return
    recoveryCodesRemaining.value = status.recoveryCodesRemaining
    view.value = status.enabled ? 'manage-overview' : 'setup-password'
  } catch (e: unknown) {
    if (controller.signal.aborted) return
    view.value = user.value.twoFactorEnabled ? 'manage-overview' : 'setup-password'
    error.value = twoFactorErrorMessage(
      e,
      'Der 2FA-Status konnte nicht abgerufen werden.',
      'status',
    )
  } finally {
    if (request === controller) {
      request = null
      loading.value = false
    }
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    void loadStatus()
  } else {
    reset()
  }
})

onBeforeUnmount(reset)

function goToManageView(target: 'manage-overview' | 'manage-regenerate' | 'manage-disable') {
  clearSensitiveInputs()
  useRecoveryForDisable.value = false
  error.value = ''
  view.value = target
}

function toggleDisableMethod() {
  useRecoveryForDisable.value = !useRecoveryForDisable.value
  verificationCode.value = ''
  recoveryInput.value = ''
  error.value = ''
}

function handleRecoveryInputUpdate(value: string | number) {
  recoveryInput.value = String(value)
  error.value = ''
}

async function handlePrimaryAction() {
  if (view.value === 'manage-overview') {
    open.value = false
    return
  }
  if (view.value === 'recovery-codes') {
    if (!mustConfirmCodes.value) {
      open.value = false
    }
    return
  }
  if (!canContinue.value) return

  const controller = new AbortController()
  request = controller
  loading.value = true
  error.value = ''

  try {
    if (view.value === 'setup-password') {
      const response = await twoFactorApi.setup(password.value, controller.signal)
      if (controller.signal.aborted) return
      if (!response.manualEntryKey || !isValidOtpauthUri(response.otpauthUri)) {
        throw new Error('Invalid 2FA setup response')
      }
      setup.value = response
      password.value = ''
      verificationCode.value = ''
      view.value = 'setup-verify'
    } else if (view.value === 'setup-verify' && setup.value) {
      const response = await twoFactorApi.enable(
        normalizeTotpCode(verificationCode.value),
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (response.enabled !== true) {
        error.value = 'Der Bestätigungscode konnte nicht verifiziert werden.'
        return
      }
      recoveryCodes.value = Array.isArray(response.recoveryCodes)
        ? response.recoveryCodes.map(formatRecoveryCode)
        : []
      recoveryCodesRemaining.value = recoveryCodes.value.length
      recoveryCodesTitle.value = '2FA erfolgreich aktiviert'
      recoveryCodesSubtitle.value = 'Dein Benutzerkonto ist jetzt zusätzlich geschützt.'
      setup.value = null
      clearSensitiveInputs()
      confirmedSaved.value = false
      copied.value = null
      view.value = 'recovery-codes'
      emit('enabled')
      void fetchUser().catch(() => {})
    } else if (view.value === 'manage-regenerate') {
      const response = await twoFactorApi.regenerateRecoveryCodes(
        password.value,
        normalizeTotpCode(verificationCode.value),
        controller.signal,
      )
      if (controller.signal.aborted) return
      recoveryCodes.value = Array.isArray(response.recoveryCodes)
        ? response.recoveryCodes.map(formatRecoveryCode)
        : []
      recoveryCodesRemaining.value = recoveryCodes.value.length
      recoveryCodesTitle.value = 'Neue Wiederherstellungscodes erstellt'
      recoveryCodesSubtitle.value = 'Alle bisherigen Wiederherstellungscodes sind ab sofort ungültig.'
      clearSensitiveInputs()
      confirmedSaved.value = false
      copied.value = null
      view.value = 'recovery-codes'
    } else if (view.value === 'manage-disable') {
      const code = useRecoveryForDisable.value
        ? normalizeRecoveryCode(recoveryInput.value)
        : normalizeTotpCode(verificationCode.value)
      const method = useRecoveryForDisable.value ? 'recovery' : 'totp'
      const response = await twoFactorApi.disable(
        password.value,
        code,
        method,
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (response.enabled) {
        error.value = 'Die Zwei-Faktor-Authentifizierung konnte nicht deaktiviert werden.'
        return
      }
      clearSensitiveInputs()
      emit('disabled')
      void fetchUser().catch(() => {})
      open.value = false
    }
  } catch (e: unknown) {
    if (controller.signal.aborted) return
    const context =
      view.value === 'setup-password'
        ? 'setup'
        : view.value === 'setup-verify'
          ? 'enable'
          : view.value === 'manage-regenerate'
            ? 'regenerate'
            : 'disable'
    error.value = twoFactorErrorMessage(
      e,
      'Die Aktion konnte nicht abgeschlossen werden. Bitte versuche es erneut.',
      context,
    )
  } finally {
    if (request === controller) {
      request = null
      loading.value = false
    }
  }
}

async function copyText(kind: 'secret' | 'otpauth' | 'codes') {
  const value =
    kind === 'secret'
      ? setup.value?.manualEntryKey
      : kind === 'otpauth'
        ? safeOtpauthUri.value
        : recoveryCodes.value.join('\n')
  if (!value) return

  try {
    await navigator.clipboard.writeText(value)
    if (!open.value) return
    copied.value = kind
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => { copied.value = null }, 2000)
  } catch {
    error.value = 'Kopieren nicht möglich. Du kannst den Text manuell auswählen.'
  }
}

function downloadRecoveryCodes() {
  if (!recoveryCodes.value.length) return
  const content = [
    'VatiPlani – Wiederherstellungscodes',
    '',
    'Jeder Code kann nur einmal verwendet werden.',
    'Bewahre diese Datei sicher auf.',
    '',
    ...recoveryCodes.value,
    '',
  ].join('\n')

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'VatiPlani-Recovery-Codes.txt'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <AppModal
    v-model:open="modalOpen"
    :title="modalTitle"
    :description="modalDescription"
    :save-label="saveLabel"
    :loading="loading"
    :disabled="!canContinue"
    :show-close-button="!loading && !mustConfirmCodes"
    :prevent-close="loading || mustConfirmCodes"
    @save="handlePrimaryAction"
  >
    <div class="flex flex-col gap-4">
      <Alert v-if="frontendOnly">
        <AlertDescription>
          Im Frontend-Only-Modus ist die Zwei-Faktor-Authentifizierung nicht verfügbar, da sie eine sichere Server-Verifizierung benötigt.
        </AlertDescription>
      </Alert>

      <!-- Setup progress indicator -->
      <div
        v-if="isSetupStep && !frontendOnly"
        class="flex flex-col gap-2"
        aria-label="Einrichtungsfortschritt"
      >
        <div class="grid grid-cols-3 gap-1.5" aria-hidden="true">
          <div
            v-for="n in 3"
            :key="n"
            class="h-1 rounded-full transition-colors"
            :class="n <= setupStepNumber ? 'bg-primary' : 'bg-border'"
          />
        </div>
        <p class="text-xs text-muted-foreground" aria-live="polite">
          Schritt {{ setupStepNumber }} von 3
        </p>
      </div>

      <!-- Loading status -->
      <div
        v-if="view === 'loading'"
        class="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"
      >
        <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
        <span>Status wird geladen ...</span>
      </div>

      <!-- Setup step 1: Confirm password -->
      <form
        v-else-if="view === 'setup-password'"
        class="flex flex-col gap-4"
        @submit.prevent="handlePrimaryAction"
      >
        <div class="flex flex-col gap-1.5">
          <h3 class="text-sm font-medium text-foreground">
            Identität bestätigen
          </h3>
          <p class="text-sm leading-5 text-muted-foreground">
            Bestätige dein aktuelles Passwort, um einen geheimen Schlüssel für deine Authenticator-App zu erzeugen.
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="two-factor-password">Aktuelles Passwort</Label>
          <PasswordInput
            id="two-factor-password"
            v-model="password"
            placeholder="Aktuelles Passwort eingeben"
            autocomplete="current-password"
            :disabled="loading || frontendOnly"
            required
          />
        </div>
      </form>

      <!-- Setup step 2: Manual secret + otpauth URI + TOTP verification -->
      <form
        v-else-if="view === 'setup-verify' && setup"
        class="flex flex-col gap-4"
        @submit.prevent="handlePrimaryAction"
      >
        <div class="flex flex-col gap-1.5">
          <h3 class="text-sm font-medium text-foreground">
            Authenticator-App verbinden
          </h3>
          <p class="text-sm leading-5 text-muted-foreground">
            Füge den Einrichtungsschlüssel oder die otpauth-URI in deiner Authenticator-App (z. B. 1Password, Bitwarden, Aegis, Google Authenticator) hinzu.
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="two-factor-secret">Manueller Einrichtungsschlüssel</Label>
          <div class="flex items-center gap-2">
            <Input
              id="two-factor-secret"
              :model-value="formattedManualKey"
              readonly
              class="font-mono text-xs tracking-wider"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="shrink-0"
              aria-label="Einrichtungsschlüssel kopieren"
              @click="copyText('secret')"
            >
              <Check v-if="copied === 'secret'" class="size-4 text-status-in-stock-foreground" aria-hidden="true" />
              <Copy v-else class="size-4" aria-hidden="true" />
            </Button>
          </div>
          <p class="text-xs text-muted-foreground">
            Verwende typbasiert (TOTP), 6 Stellen, 30 Sekunden Intervall (SHA-1).
          </p>
        </div>

        <div v-if="safeOtpauthUri" class="grid gap-1.5">
          <Label for="two-factor-otpauth">otpauth-URI</Label>
          <div class="flex items-center gap-2">
            <Input
              id="two-factor-otpauth"
              :model-value="safeOtpauthUri"
              readonly
              class="font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="shrink-0"
              aria-label="otpauth-URI kopieren"
              @click="copyText('otpauth')"
            >
              <Check v-if="copied === 'otpauth'" class="size-4 text-status-in-stock-foreground" aria-hidden="true" />
              <Copy v-else class="size-4" aria-hidden="true" />
            </Button>
            <Button
              as="a"
              :href="safeOtpauthUri"
              variant="outline"
              size="icon"
              class="shrink-0"
              aria-label="In Authenticator-App öffnen"
            >
              <ExternalLink class="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <Label for="two-factor-code">Bestätigungscode</Label>
          <div class="flex justify-center">
            <InputOTP
              id="two-factor-code"
              v-model="verificationCode"
              :maxlength="TOTP_CODE_LENGTH"
              pattern="^[0-9]*$"
              inputmode="numeric"
              autocomplete="one-time-code"
              :disabled="loading"
              aria-label="Sechsstelliger Bestätigungscode"
            >
              <InputOTPGroup>
                <InputOTPSlot v-for="n in 3" :key="n" :index="n - 1" />
              </InputOTPGroup>
              <InputOTPGroup>
                <InputOTPSlot v-for="n in 3" :key="n" :index="n + 2" />
              </InputOTPGroup>
            </InputOTP>
          </div>
          <p class="text-xs text-muted-foreground">
            Gib den sechsstelligen Code aus deiner Authenticator-App ein, um die Einrichtung abzuschließen.
          </p>
        </div>
      </form>

      <!-- One-time recovery codes display (setup step 3 & regeneration result) -->
      <div v-else-if="view === 'recovery-codes'" class="flex flex-col gap-4">
        <div class="flex flex-col items-center gap-2 text-center">
          <div class="flex size-12 items-center justify-center rounded-full bg-brand-mint text-brand-mint-foreground">
            <ShieldCheck class="size-6" aria-hidden="true" />
          </div>
          <h3 class="text-base font-semibold text-foreground">
            {{ recoveryCodesTitle }}
          </h3>
          <p class="text-sm text-muted-foreground">
            {{ recoveryCodesSubtitle }}
          </p>
        </div>

        <Alert>
          <AlertTriangle class="size-4" aria-hidden="true" />
          <AlertDescription>
            Diese Wiederherstellungscodes werden nur <strong>einmal</strong> angezeigt. Speichere sie an einem sicheren Ort, bevor du dieses Fenster schließt.
          </AlertDescription>
        </Alert>

        <template v-if="recoveryCodes.length">
          <div class="grid grid-cols-1 gap-2 rounded-lg border border-border bg-muted/50 p-4 sm:grid-cols-2">
            <span
              v-for="code in recoveryCodes"
              :key="code"
              class="select-all text-center font-mono text-sm tracking-wide text-foreground"
            >
              {{ code }}
            </span>
          </div>

          <div class="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" class="gap-1.5" @click="copyText('codes')">
              <Check v-if="copied === 'codes'" class="size-4 text-status-in-stock-foreground" aria-hidden="true" />
              <Copy v-else class="size-4" aria-hidden="true" />
              {{ copied === 'codes' ? 'Kopiert' : 'Codes kopieren' }}
            </Button>
            <Button type="button" variant="outline" size="sm" class="gap-1.5" @click="downloadRecoveryCodes">
              <Download class="size-4" aria-hidden="true" />
              Codes herunterladen
            </Button>
          </div>

          <div class="flex items-start gap-2.5 rounded-lg border border-border bg-background p-3">
            <Checkbox
              id="two-factor-codes-confirmed"
              :model-value="confirmedSaved"
              class="mt-0.5"
              @update:model-value="confirmedSaved = $event === true"
            />
            <Label
              for="two-factor-codes-confirmed"
              class="cursor-pointer text-sm font-normal leading-5 text-foreground"
            >
              Ich habe meine Wiederherstellungscodes sicher gespeichert und weiß, dass jeder Code nur einmal verwendet werden kann.
            </Label>
          </div>
        </template>

        <p v-else role="alert" class="text-sm text-destructive">
          Der Server hat keine Wiederherstellungscodes geliefert. Wende dich an die Administration, bevor du den Zugang zu deiner App verlierst.
        </p>
      </div>

      <!-- Manage overview (when 2FA is already enabled) -->
      <div v-else-if="view === 'manage-overview'" class="flex flex-col gap-4">
        <div class="flex items-start justify-between gap-3 rounded-lg border border-border bg-muted/40 p-4">
          <div class="flex items-start gap-3">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-mint text-brand-mint-foreground">
              <ShieldCheck class="size-4" aria-hidden="true" />
            </div>
            <div class="flex flex-col gap-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-medium text-foreground">Status</span>
                <Badge variant="success" size="sm">Aktiv</Badge>
              </div>
              <p class="text-sm text-muted-foreground">
                Verbleibende Wiederherstellungscodes:
                <strong
                  :class="recoveryCodesRemaining <= 2 ? 'text-destructive' : 'text-foreground'"
                >
                  {{ recoveryCodesRemaining }} von {{ RECOVERY_CODE_COUNT }}
                </strong>
              </p>
            </div>
          </div>
        </div>

        <Alert v-if="!frontendOnly && recoveryCodesRemaining <= 2" variant="destructive">
          <AlertTriangle class="size-4" aria-hidden="true" />
          <AlertDescription>
            Dir stehen nur noch wenige Wiederherstellungscodes zur Verfügung. Erzeuge rechtzeitig neue Codes.
          </AlertDescription>
        </Alert>

        <div class="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            class="justify-start gap-2"
            :disabled="frontendOnly"
            @click="goToManageView('manage-regenerate')"
          >
            <RefreshCw class="size-4" aria-hidden="true" />
            Wiederherstellungscodes neu generieren
          </Button>
          <Button
            type="button"
            variant="outline"
            class="justify-start gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
            :disabled="frontendOnly"
            @click="goToManageView('manage-disable')"
          >
            <ShieldOff class="size-4" aria-hidden="true" />
            2-Faktor-Authentifizierung deaktivieren
          </Button>
        </div>
      </div>

      <!-- Manage: Regenerate recovery codes -->
      <form
        v-else-if="view === 'manage-regenerate'"
        class="flex flex-col gap-4"
        @submit.prevent="handlePrimaryAction"
      >
        <div class="flex flex-col gap-1">
          <p class="text-sm leading-5 text-muted-foreground">
            Bestätige dein Passwort und einen aktuellen 6-stelligen Code aus deiner Authenticator-App. Bisherige Wiederherstellungscodes werden sofort ungültig.
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="two-factor-regen-password">Aktuelles Passwort</Label>
          <PasswordInput
            id="two-factor-regen-password"
            v-model="password"
            placeholder="Aktuelles Passwort eingeben"
            autocomplete="current-password"
            :disabled="loading"
            required
          />
        </div>

        <div class="flex flex-col gap-2">
          <Label for="two-factor-regen-code">Authenticator-Code</Label>
          <div class="flex justify-center">
            <InputOTP
              id="two-factor-regen-code"
              v-model="verificationCode"
              :maxlength="TOTP_CODE_LENGTH"
              pattern="^[0-9]*$"
              inputmode="numeric"
              autocomplete="one-time-code"
              :disabled="loading"
              aria-label="Sechsstelliger Bestätigungscode"
            >
              <InputOTPGroup>
                <InputOTPSlot v-for="n in 3" :key="n" :index="n - 1" />
              </InputOTPGroup>
              <InputOTPGroup>
                <InputOTPSlot v-for="n in 3" :key="n" :index="n + 2" />
              </InputOTPGroup>
            </InputOTP>
          </div>
        </div>
      </form>

      <!-- Manage: Disable 2FA -->
      <form
        v-else-if="view === 'manage-disable'"
        class="flex flex-col gap-4"
        @submit.prevent="handlePrimaryAction"
      >
        <Alert variant="destructive">
          <AlertTriangle class="size-4" aria-hidden="true" />
          <AlertDescription>
            Wenn du 2FA deaktivierst, ist dein Konto nur noch durch dein Passwort geschützt. Alle Wiederherstellungscodes werden gelöscht.
          </AlertDescription>
        </Alert>

        <div class="grid gap-1.5">
          <Label for="two-factor-disable-password">Aktuelles Passwort</Label>
          <PasswordInput
            id="two-factor-disable-password"
            v-model="password"
            placeholder="Aktuelles Passwort eingeben"
            autocomplete="current-password"
            :disabled="loading"
            required
          />
        </div>

        <div v-if="!useRecoveryForDisable" class="flex flex-col gap-2">
          <Label for="two-factor-disable-code">Authenticator-Code</Label>
          <div class="flex justify-center">
            <InputOTP
              id="two-factor-disable-code"
              v-model="verificationCode"
              :maxlength="TOTP_CODE_LENGTH"
              pattern="^[0-9]*$"
              inputmode="numeric"
              autocomplete="one-time-code"
              :disabled="loading"
              aria-label="Sechsstelliger Bestätigungscode"
            >
              <InputOTPGroup>
                <InputOTPSlot v-for="n in 3" :key="n" :index="n - 1" />
              </InputOTPGroup>
              <InputOTPGroup>
                <InputOTPSlot v-for="n in 3" :key="n" :index="n + 2" />
              </InputOTPGroup>
            </InputOTP>
          </div>
        </div>

        <div v-else class="grid gap-1.5">
          <Label for="two-factor-disable-recovery">Wiederherstellungscode</Label>
          <Input
            id="two-factor-disable-recovery"
            :model-value="recoveryInput"
            placeholder="XXXX-XXXX-XXXX"
            autocomplete="off"
            class="font-mono"
            :disabled="loading"
            required
            @update:model-value="handleRecoveryInputUpdate"
          />
        </div>

        <Button
          type="button"
          variant="link"
          size="sm"
          class="w-fit gap-1.5 px-0 text-muted-foreground"
          :disabled="loading"
          @click="toggleDisableMethod"
        >
          <KeyRound class="size-3.5" aria-hidden="true" />
          {{ useRecoveryForDisable ? 'Authenticator-App verwenden' : 'Stattdessen Wiederherstellungscode verwenden' }}
        </Button>
      </form>

      <Alert v-if="error" variant="destructive">
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>
    </div>

    <template #footer>
      <template v-if="view === 'manage-regenerate' || view === 'manage-disable'">
        <Button
          type="button"
          variant="outline"
          class="mr-auto gap-1.5 rounded-lg"
          :disabled="loading"
          @click="goToManageView('manage-overview')"
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
          Zurück
        </Button>
      </template>

      <Button
        v-else-if="view !== 'recovery-codes' && view !== 'manage-overview'"
        type="button"
        variant="outline"
        class="rounded-lg"
        :disabled="loading"
        @click="modalOpen = false"
      >
        Abbrechen
      </Button>

      <Button
        type="button"
        class="rounded-lg"
        :variant="view === 'manage-disable' ? 'destructive' : 'default'"
        :disabled="view === 'manage-overview' ? false : !canContinue"
        @click="handlePrimaryAction"
      >
        {{ loading ? 'Wird verarbeitet ...' : saveLabel }}
      </Button>
    </template>
  </AppModal>
</template>
