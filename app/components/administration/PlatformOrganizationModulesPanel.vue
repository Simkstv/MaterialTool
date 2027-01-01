<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import UnsavedChangesGuard from '@/components/administration/UnsavedChangesGuard.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { isModuleSettings, organizationModules, type OrganizationModuleSettings } from '@/lib/organizationModules'
import { accountApiError } from '@/services/accountApi'
import { organizationApi } from '@/services/organizationApi'

const props = defineProps<{ organizationId: string }>()
const { user } = useCurrentUser()

const stored = ref<OrganizationModuleSettings | null>(null)
const draft = ref<OrganizationModuleSettings | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const groups = [...new Set(organizationModules.map(module => module.group))]
  .map(title => ({ title, items: organizationModules.filter(module => module.group === title) }))
const activeCount = computed(() => Object.values(draft.value ?? {}).filter(Boolean).length)
const dirty = computed(() => organizationModules.some(({ key }) => draft.value?.[key] !== stored.value?.[key]))

function adopt(settings: OrganizationModuleSettings) {
  if (!isModuleSettings(settings)) throw new Error('Unerwartete API-Antwort')
  stored.value = { ...settings }
  draft.value = { ...settings }
}
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try { adopt(await organizationApi.getModules(props.organizationId)) }
  catch (e) { error.value = accountApiError(e, 'Die Moduleinstellungen konnten nicht geladen werden.') }
  finally { loading.value = false }
}
async function save() {
  if (!draft.value || !stored.value || !dirty.value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await organizationApi.updateModules(props.organizationId, { ...draft.value }, { ...stored.value })
    adopt(result)
    // Update only the matching member context after the server confirms the save.
    const membership = user.value.organizations.find(item => item.id === props.organizationId)
    if (membership) membership.modules = { ...result }
    toast.success('Die Moduleinstellungen wurden gespeichert.')
  }
  catch (e) {
    error.value = accountApiError(e, 'Die Moduleinstellungen konnten nicht gespeichert werden. Lade sie vor einem erneuten Versuch neu.')
  }
  finally { saving.value = false }
}
onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-4 py-4">
    <div v-if="error" role="alert" class="flex flex-wrap items-center gap-2 text-sm text-destructive">
      {{ error }}
      <Button variant="outline" size="sm" :disabled="loading || saving" @click="load">Neu laden</Button>
    </div>
    <p v-if="loading" role="status" class="text-sm text-muted-foreground">Moduleinstellungen werden geladen …</p>
    <Card v-if="draft" variant="tonal">
      <CardHeader>
        <div class="flex flex-wrap items-start justify-between gap-2">
          <CardTitle>Module</CardTitle>
          <Badge variant="secondary">{{ activeCount }} / {{ organizationModules.length }} aktiv</Badge>
        </div>
        <CardDescription>Deaktivierte Module verschwinden für alle Mitglieder aus der Navigation. Berechtigungen bleiben zusätzlich erforderlich.</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-6">
        <section v-for="group in groups" :key="group.title" class="flex flex-col gap-3">
          <h3 class="text-sm font-medium text-muted-foreground">{{ group.title }}</h3>
          <div v-for="module in group.items" :key="module.key" class="flex items-center gap-3">
            <component :is="module.icon" class="size-5 shrink-0" aria-hidden="true" />
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="text-sm font-medium">{{ module.title }}</span>
              <span class="text-xs text-muted-foreground">{{ module.description }}</span>
            </div>
            <Switch v-model="draft[module.key]" :disabled="saving || loading" :aria-label="`${module.title} aktivieren`" />
          </div>
        </section>
        <div class="flex flex-wrap gap-2">
          <Button :disabled="saving || loading || !dirty" @click="save">{{ saving ? 'Wird gespeichert …' : 'Speichern' }}</Button>
          <Button variant="outline" :disabled="saving || loading || !dirty" @click="draft = stored ? { ...stored } : null">Verwerfen</Button>
        </div>
      </CardContent>
    </Card>
    <UnsavedChangesGuard :dirty="dirty" />
  </div>
</template>
