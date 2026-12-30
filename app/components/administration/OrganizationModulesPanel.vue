<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import OrganizationModuleList from '@/components/administration/OrganizationModuleList.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  createModuleSettings, isModuleSettings, organizationModules,
  type OrganizationModuleKey, type OrganizationModules, type OrganizationModuleSettings,
} from '@/lib/organizationModules'
import { accountApiError } from '@/services/accountApi'
import { organizationApi } from '@/services/organizationApi'

const props = defineProps<{ organizationId: string }>()
const { activeOrganization, fetchUser, frontendOnly } = useCurrentUser()

const stored = ref<OrganizationModules | null>(null)
const draft = ref<OrganizationModuleSettings | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const dirty = computed(() => organizationModules.some(({ key }) => draft.value?.[key] !== stored.value?.settings[key]))
const activeCount = computed(() => organizationModules
  .filter(({ key }) => stored.value?.settings[key] && !stored.value.locked[key]).length)
let request = 0

function adopt(value: OrganizationModules) {
  if (!isModuleSettings(value?.settings) || !isModuleSettings(value.locked)) throw new Error('Unerwartete API-Antwort')
  stored.value = value
  draft.value = { ...value.settings }
}
async function load() {
  const ticket = ++request
  error.value = ''
  // Die Demo ohne Backend zeigt nur den Stand der Mock-Daten.
  if (frontendOnly) {
    const settings = activeOrganization.value?.modules ?? createModuleSettings(false)
    return adopt({ settings, locked: createModuleSettings(false) })
  }
  loading.value = true
  try {
    const result = await organizationApi.getModules(props.organizationId)
    if (ticket === request) adopt(result)
  }
  catch (e) {
    if (ticket === request) error.value = accountApiError(e, 'Die Module konnten nicht geladen werden.')
  }
  finally { if (ticket === request) loading.value = false }
}
function change(key: OrganizationModuleKey, enabled: boolean) {
  if (!draft.value || stored.value?.locked[key]) return
  notice.value = ''
  draft.value[key] = enabled
}
async function save() {
  if (!stored.value || !draft.value || !dirty.value || saving.value) return
  const ticket = ++request
  loading.value = false
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await organizationApi.updateModules(props.organizationId, { ...draft.value }, { ...stored.value.settings })
    if (ticket !== request) return
    adopt(result)
    notice.value = 'Die Module wurden gespeichert.'
    // Navigation mit den bestätigten Modulen aktualisieren.
    try { await fetchUser() }
    catch { notice.value += ' Lade die Seite neu, um die Navigation zu aktualisieren.' }
  }
  catch (e) {
    if (ticket === request) error.value = accountApiError(e, 'Die Module konnten nicht gespeichert werden.')
  }
  finally { saving.value = false }
}

onMounted(load)
// Sperren oder Freigaben der Tool-Verwaltung kommen live über die Mitgliedschaft an.
watch(() => JSON.stringify(activeOrganization.value?.modules), () => {
  if (!saving.value && !dirty.value) void load()
})
onBeforeUnmount(() => { request++ })
</script>

<template>
  <Card variant="tonal">
    <CardHeader>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex flex-col gap-1">
          <CardTitle>Module</CardTitle>
          <CardDescription>Ausgeschaltete Module sind für alle Mitglieder ausgeblendet.</CardDescription>
        </div>
        <Badge v-if="stored" variant="secondary">{{ activeCount }} / {{ organizationModules.length }} aktiv</Badge>
      </div>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <p v-if="loading && !stored" role="status" class="text-sm text-muted-foreground">Module werden geladen …</p>
      <OrganizationModuleList
        v-if="stored && draft"
        :settings="draft"
        :locked="stored.locked"
        :disabled="saving || frontendOnly"
        @change="change"
      />
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <p v-if="notice" role="status" class="text-sm text-muted-foreground">{{ notice }}</p>
      <div v-if="!frontendOnly" class="flex flex-wrap gap-2">
        <Button v-if="stored" :disabled="!dirty || saving" @click="save">{{ saving ? 'Wird gespeichert …' : 'Speichern' }}</Button>
        <Button v-if="error || dirty" variant="outline" :disabled="saving || loading" @click="load">
          {{ dirty ? 'Verwerfen und neu laden' : 'Erneut laden' }}
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
