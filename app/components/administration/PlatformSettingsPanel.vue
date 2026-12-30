<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { formatDateDe } from '@/lib/format'
import { platformSettingsApi, validSignupNotice, type PlatformSettings } from '@/services/platformSettingsApi'

const { user, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const canView = computed(() => !frontendOnly && hasPermission('Platform.settings.view', 'platform'))
const canEdit = computed(() => canView.value && hasPermission('Platform.settings.edit', 'platform'))
const context = computed(() => canView.value ? JSON.stringify([user.value.id, canEdit.value]) : null)
const stored = ref<PlatformSettings | null>(null)
const signupEnabled = ref(false)
const organizationSignupEnabled = ref(false)
const signupNotice = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const success = ref('')
const dirty = computed(() => stored.value !== null &&
  (signupEnabled.value !== stored.value.signupEnabled
    || organizationSignupEnabled.value !== stored.value.organizationSignupEnabled
    || signupNotice.value.trim() !== stored.value.signupNotice))
const valid = computed(() => validSignupNotice(signupNotice.value))
let generation = 0
let controller: AbortController | undefined

function message(e: unknown, fallback: string) {
  const data = (e as { data?: { message?: unknown; detail?: unknown } })?.data
  return typeof data?.message === 'string' ? data.message : typeof data?.detail === 'string' ? data.detail : fallback
}
function adopt(value: PlatformSettings) {
  stored.value = value
  signupEnabled.value = value.signupEnabled
  organizationSignupEnabled.value = value.organizationSignupEnabled
  signupNotice.value = value.signupNotice
}
function reset() {
  generation++
  controller?.abort()
  stored.value = null
  signupEnabled.value = false
  organizationSignupEnabled.value = false
  signupNotice.value = ''
  loading.value = false
  saving.value = false
  error.value = ''
  success.value = ''
}
async function load() {
  reset()
  if (!context.value) return
  const ticket = generation
  controller = new AbortController()
  loading.value = true
  try {
    const result = await platformSettingsApi.get(controller.signal)
    if (ticket === generation) adopt(result)
  }
  catch (e) {
    if (ticket === generation) error.value = message(e, 'Die Systemeinstellungen konnten nicht geladen werden.')
  }
  finally { if (ticket === generation) loading.value = false }
}
async function save() {
  if (!canEdit.value || !stored.value || saving.value || loading.value || !dirty.value || !valid.value) return
  const ticket = generation
  saving.value = true
  error.value = ''
  success.value = ''
  try {
    const result = await platformSettingsApi.update({
      signupEnabled: signupEnabled.value,
      organizationSignupEnabled: organizationSignupEnabled.value,
      signupNotice: signupNotice.value,
    }, stored.value.revision)
    if (ticket !== generation) return
    adopt(result)
    success.value = 'Die Systemeinstellungen wurden gespeichert.'
  }
  catch (e) {
    if (ticket === generation) error.value = message(e, 'Die Systemeinstellungen konnten nicht gespeichert werden.')
  }
  finally { if (ticket === generation) saving.value = false }
}
onMounted(load)
watch(context, () => { void load() }, { flush: 'sync' })
onBeforeUnmount(reset)
</script>

<template>
  <Card variant="tonal">
    <CardHeader>
      <CardTitle>Globale Einstellungen</CardTitle>
      <CardDescription>Plattformweite Konfiguration der öffentlichen Anfragen.</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <p v-if="!canView" role="status" class="text-sm text-muted-foreground">Die Einstellungen benötigen eine Backend-Verbindung und Leserechte.</p>
      <template v-else>
        <p v-if="loading" role="status" class="text-sm text-muted-foreground">Einstellungen werden geladen …</p>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
        <p v-if="success" role="status" class="text-sm text-muted-foreground">{{ success }}</p>
        <form v-if="stored" class="flex flex-col gap-4" @submit.prevent="save">
          <div class="flex items-start justify-between gap-3">
            <div class="flex flex-col gap-1">
              <Label for="platform-signup-enabled">Öffentliche Account-Anfragen erlauben</Label>
              <p class="text-sm text-muted-foreground">Erlaubt Anfragen für einen Account in einer bestehenden Organisation. Bei Deaktivierung verschwindet „Account anfragen“ aus dem Login. Bestehende Konten und offene Anfragen bleiben unverändert.</p>
            </div>
            <Switch id="platform-signup-enabled" v-model="signupEnabled" :disabled="!canEdit || saving" />
          </div>
          <div class="flex items-start justify-between gap-3">
            <div class="flex flex-col gap-1">
              <Label for="platform-organization-signup-enabled">Anfragen für neue Organisationen erlauben</Label>
              <p class="text-sm text-muted-foreground">Bei Deaktivierung verschwindet „Organisation anfragen“ aus dem Login. Offene Anfragen bleiben unverändert.</p>
            </div>
            <Switch id="platform-organization-signup-enabled" v-model="organizationSignupEnabled" :disabled="!canEdit || saving" />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="platform-signup-notice">Öffentlicher Hinweis</Label>
            <Input id="platform-signup-notice" v-model="signupNotice" :disabled="!canEdit || saving" maxlength="500" placeholder="Optionaler Hinweis" />
            <p class="text-xs text-muted-foreground">Erscheint als Banner im Login und in den Formularen „Account anfragen“ und „Organisation anfragen“, auch wenn die Anfragen deaktiviert sind. Jeder kann ihn ohne Anmeldung lesen. Keine vertraulichen Informationen eintragen. {{ signupNotice.length }}/500 Zeichen.</p>
            <p v-if="!valid" role="alert" class="text-sm text-destructive">Der Hinweis enthält ungültige Zeichen oder ist zu lang.</p>
          </div>
          <p v-if="stored.updatedAt" class="text-xs text-muted-foreground">Zuletzt gespeichert: {{ formatDateDe(stored.updatedAt, { dateStyle: 'short', timeStyle: 'medium' }) }}</p>
          <p v-if="!canEdit" role="status" class="text-sm text-muted-foreground">Du hast nur Leserechte.</p>
          <div class="flex flex-wrap gap-2">
            <Button v-if="canEdit" type="submit" :disabled="saving || !dirty || !valid">{{ saving ? 'Wird gespeichert …' : 'Speichern' }}</Button>
            <Button type="button" variant="outline" :disabled="saving || loading" @click="load">Neu laden{{ dirty ? ' (Änderungen verwerfen)' : '' }}</Button>
          </div>
        </form>
        <div v-else-if="!loading"><Button variant="outline" @click="load">Erneut laden</Button></div>
      </template>
    </CardContent>
  </Card>
</template>
