<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { Copy, Check, ShieldCheck, Eye, EyeOff } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'

// API contract: implement these endpoints in ASP.NET Core before enabling 2FA.
interface SetupResponse {
  enrollmentId: string
  secret: string
  qrCode: string // server-generated data:image/png;base64,...
}
interface VerifyResponse {
  enabled: boolean
  recoveryCodes: string[]
}

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ enabled: [] }>()

const step = ref<1 | 2 | 3>(1)
const loading = ref(false)
const error = ref('')
const password = ref('')
const showPassword = ref(false)
const verificationCode = ref('')
const setup = ref<SetupResponse | null>(null)
const recoveryCodes = ref<string[]>([])
const copied = ref<'secret' | 'codes' | null>(null)
let copyTimer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | null = null

const description = computed(() => ({
  1: 'Bestätige deine Identität, um 2FA einzurichten.',
  2: 'Verbinde dein Konto mit einer Authenticator-App.',
  3: 'Sichere deine Wiederherstellungscodes.',
})[step.value])

const saveLabel = computed(() => ({ 1: 'Weiter', 2: '2FA aktivieren', 3: 'Fertig' })[step.value])
const canContinue = computed(() => !loading.value && (
  step.value === 1 ? password.value.length > 0 :
  step.value === 2 ? Boolean(setup.value && /^\d{6}$/.test(verificationCode.value)) : true
))

// Do not accidentally dismiss the one-time recovery codes via Escape or backdrop.
const modalOpen = computed({
  get: () => open.value,
  set: (value: boolean) => {
    if (!loading.value && (value || step.value !== 3)) open.value = value
  },
})

function reset() {
  request?.abort()
  request = null
  clearTimeout(copyTimer)
  step.value = 1
  loading.value = false
  error.value = ''
  password.value = ''
  showPassword.value = false
  verificationCode.value = ''
  setup.value = null
  recoveryCodes.value = []
  copied.value = null
}
watch(open, (isOpen) => { if (!isOpen) reset() })
onBeforeUnmount(reset)

async function nextStep() {
  if (!canContinue.value) return
  if (step.value === 3) {
    open.value = false
    return
  }
  const controller = new AbortController()
  request = controller
  loading.value = true
  error.value = ''
  try {
    if (step.value === 1) {
      const response = await $fetch<SetupResponse>('/api/auth/2fa/setup', {
        method: 'POST', body: { password: password.value }, signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!response.enrollmentId || !response.secret || !response.qrCode?.startsWith('data:image/png;base64,')) {
        throw new Error('Invalid enrollment response')
      }
      setup.value = response
      password.value = ''
      showPassword.value = false
      step.value = 2
    } else if (step.value === 2 && setup.value) {
      const response = await $fetch<VerifyResponse>('/api/auth/2fa/verify', {
        method: 'POST', signal: controller.signal,
        body: { enrollmentId: setup.value.enrollmentId, code: verificationCode.value },
      })
      if (controller.signal.aborted) return
      if (response.enabled !== true) {
        error.value = 'Der Bestätigungscode konnte nicht verifiziert werden.'
        return
      }
      recoveryCodes.value = Array.isArray(response.recoveryCodes) ? response.recoveryCodes : []
      setup.value = null
      verificationCode.value = ''
      copied.value = null
      step.value = 3
      emit('enabled')
    }
  } catch (e: unknown) {
    if (controller.signal.aborted) return
    const status = (e as { statusCode?: number; status?: number } | null)?.statusCode ??
      (e as { status?: number } | null)?.status
    if (status === 404 || status === 501) {
      error.value = 'Die 2FA-Schnittstelle ist noch nicht verfügbar.'
    } else if (status === 429) {
      error.value = 'Zu viele Versuche. Bitte versuche es später erneut.'
    } else {
      error.value = step.value === 1
        ? 'Die Einrichtung konnte nicht gestartet werden. Überprüfe dein Passwort und versuche es erneut.'
        : 'Der Code konnte nicht bestätigt werden. Prüfe den Code und versuche es erneut.'
    }
  } finally {
    if (request === controller) {
      request = null
      loading.value = false
    }
  }
}

async function copyText(kind: 'secret' | 'codes') {
  const value = kind === 'secret' ? setup.value?.secret : recoveryCodes.value.join('\n')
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
  const blob = new Blob(['MaterialTool – Wiederherstellungscodes\n\n', recoveryCodes.value.join('\n')], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'MaterialTool-Recovery-Codes.txt'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <AppModal
    v-model:open="modalOpen"
    title="2-Faktor-Authentifizierung einrichten"
    :description="description" :save-label="saveLabel"
    :loading="loading" :disabled="!canContinue"
    :show-close-button="!loading && step !== 3"
    :prevent-close="loading || step === 3"
    @save="nextStep"
  >
    <div class="flex flex-col gap-4">
      <!-- Identical progress layout across the three Figma frames. -->
      <div class="flex flex-col gap-4" aria-label="Einrichtungsfortschritt">
        <div class="grid grid-cols-3 gap-1" aria-hidden="true">
          <div v-for="n in 3" :key="n" class="h-1 rounded-full"
            :class="n <= step ? 'bg-primary' : 'bg-border'" />
        </div>
        <p class="text-xs text-muted-foreground" aria-live="polite">Schritt {{ step }} von 3</p>
      </div>

      <!-- Step 1: Confirm identity -->
      <form v-if="step === 1" class="flex flex-col gap-4" @submit.prevent="nextStep">
        <div class="flex flex-col gap-1.5">
          <h3 class="text-sm font-medium">Identität bestätigen</h3>
          <p class="text-sm leading-5 text-muted-foreground">
            Bestätige dein aktuelles Passwort, um die Einrichtung zu starten.
          </p>
        </div>
        <div class="grid gap-1.5">
          <Label for="two-factor-password">Aktuelles Passwort</Label>
          <div class="relative">
            <Input id="two-factor-password" v-model="password"
              :type="showPassword ? 'text' : 'password'" autocomplete="current-password"
              placeholder="Aktuelles Passwort eingeben" class="h-9 rounded-[10px] pr-10"
              :disabled="loading" required />
            <Button type="button" variant="ghost" size="icon"
              class="absolute inset-y-0 right-0 size-9 text-muted-foreground"
              :aria-label="showPassword ? 'Passwort ausblenden' : 'Passwort anzeigen'"
              :aria-pressed="showPassword" :disabled="loading" @click="showPassword = !showPassword">
              <EyeOff v-if="showPassword" class="size-4" />
              <Eye v-else class="size-4" />
            </Button>
          </div>
        </div>
      </form>

      <!-- Step 2: Scan QR and enter a six-digit TOTP -->
      <form v-else-if="step === 2 && setup" class="flex flex-col gap-4" @submit.prevent="nextStep">
        <div class="flex flex-col gap-1.5">
          <h3 class="text-sm font-medium">Authenticator-App verbinden</h3>
          <p class="text-sm leading-5 text-muted-foreground">
            Scanne den QR-Code mit deiner Authenticator-App.
          </p>
        </div>
        <div class="flex justify-center">
          <div class="flex size-[200px] items-center justify-center rounded-[10px] border bg-white p-3">
            <img :src="setup.qrCode" alt="QR-Code für deine Authenticator-App" class="size-full object-contain" />
          </div>
        </div>
        <div class="grid gap-1.5">
          <Label for="two-factor-secret">Manueller Einrichtungsschlüssel</Label>
          <div class="relative">
            <Input id="two-factor-secret" :model-value="setup.secret" readonly class="h-9 rounded-[10px] pr-10 font-mono text-xs" />
            <Button type="button" variant="ghost" size="icon"
              class="absolute inset-y-0 right-0 size-9" aria-label="Einrichtungsschlüssel kopieren"
              @click="copyText('secret')">
              <Check v-if="copied === 'secret'" class="size-4 text-green-600" />
              <Copy v-else class="size-4" />
            </Button>
          </div>
          <p class="text-xs text-muted-foreground">Alternativ kannst du diesen Schlüssel manuell eingeben.</p>
        </div>
        <div class="flex flex-col gap-2.5">
          <Label for="two-factor-code">Bestätigungscode</Label>
          <div class="flex justify-center">
            <InputOTP id="two-factor-code" v-model="verificationCode" :max-length="6"
              pattern="^[0-9]*$" inputmode="numeric" autocomplete="one-time-code"
              :disabled="loading" class="gap-3" aria-label="Sechsstelliger Bestätigungscode">
              <InputOTPGroup><InputOTPSlot v-for="n in 3" :key="n" :index="n - 1" /></InputOTPGroup>
              <InputOTPGroup><InputOTPSlot v-for="n in 3" :key="n" :index="n + 2" /></InputOTPGroup>
            </InputOTP>
          </div>
          <p class="text-xs text-muted-foreground">Gib den sechsstelligen Code aus deiner Authenticator-App ein.</p>
        </div>
      </form>

      <!-- Step 3: The server has confirmed activation. -->
      <div v-else-if="step === 3" class="flex flex-col gap-4">
        <div class="flex flex-col items-center gap-2 text-center">
          <div class="flex size-14 items-center justify-center rounded-full bg-green-500/10">
            <ShieldCheck class="size-7 text-foreground" />
          </div>
          <h3 class="text-lg font-semibold leading-[27px]">2FA erfolgreich aktiviert</h3>
          <p class="text-sm text-muted-foreground">Dein Benutzerkonto ist jetzt zusätzlich geschützt.</p>
        </div>
        <div class="flex flex-col gap-2">
          <h3 class="text-sm font-medium">Wiederherstellungscodes</h3>
          <p class="text-sm leading-5 text-muted-foreground">
            Bewahre die Codes sicher auf, falls du keinen Zugriff mehr auf deine Authenticator-App hast.
          </p>
          <template v-if="recoveryCodes.length">
            <div class="grid grid-cols-2 gap-2 rounded-[10px] border bg-muted/50 p-4">
              <span v-for="code in recoveryCodes" :key="code" class="break-all text-center font-mono text-sm select-all">{{ code }}</span>
            </div>
            <div class="flex flex-wrap gap-2">
              <Button type="button" variant="outline" class="rounded-[10px]" @click="copyText('codes')">
                {{ copied === 'codes' ? 'Kopiert' : 'Codes kopieren' }}
              </Button>
              <Button type="button" variant="outline" class="rounded-[10px]" @click="downloadRecoveryCodes">Codes herunterladen</Button>
            </div>
            <p class="text-xs text-muted-foreground">Jeder Wiederherstellungscode kann nur einmal verwendet werden.</p>
          </template>
          <p v-else role="alert" class="text-sm text-destructive">
            Der Server hat keine Wiederherstellungscodes geliefert. Wende dich an die Administration, bevor du den Zugang zu deiner App verlierst.
          </p>
        </div>
      </div>
      <p v-if="error" role="alert" class="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">{{ error }}</p>
    </div>
    <template #footer>
      <Button v-if="step !== 3" type="button" variant="outline" class="rounded-[10px]" :disabled="loading" @click="modalOpen = false">Abbrechen</Button>
      <Button type="button" class="rounded-[10px]" :disabled="!canContinue" @click="nextStep">
        {{ loading ? 'Wird verarbeitet ...' : saveLabel }}
      </Button>
    </template>
  </AppModal>
</template>
