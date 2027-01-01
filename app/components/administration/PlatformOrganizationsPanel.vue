<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ChevronRight, Plus, RefreshCw } from '@lucide/vue'

import AppModal from '@/components/common/AppModal.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import OrganizationLogoPicker from '@/components/administration/OrganizationLogoPicker.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import OrganizationIdentity from '@/components/administration/OrganizationIdentity.vue'
import { organizationStatusLabels, platformOrganizationPath } from '@/lib/administrationTabs'
import { isValidOrganizationName, isValidOrganizationSlug, suggestOrganizationSlug } from '@/lib/organizationSlug'
import { accountApiError } from '@/services/accountApi'
import { organizationApi } from '@/services/organizationApi'
import type { OrganizationStatus, PlatformOrganization } from '@/types/dto/organizationCreation'

const { user, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const platformAdmin = computed(() => user.value.platformRoles.includes('PlatformAdmin'))
const canRead = computed(() => !frontendOnly && hasPermission('Organization.view', 'platform'))

const organizations = ref<PlatformOrganization[]>([])
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const search = ref('')
const statusFilter = ref<'all' | OrganizationStatus>('all')
const statusFilters = [
  { value: 'all', label: 'Alle' },
  ...(Object.keys(organizationStatusLabels) as OrganizationStatus[])
    .map(value => ({ value, label: organizationStatusLabels[value] })),
] as const
const activeCount = computed(() => organizations.value.filter(org => org.status === 'active').length)
const filteredOrganizations = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('de-DE')
  return organizations.value.filter(org => (statusFilter.value === 'all' || org.status === statusFilter.value)
    && org.name.toLocaleLowerCase('de-DE').includes(query))
})
let generation = 0

async function load() {
  const ticket = ++generation
  organizations.value = []
  loaded.value = false
  error.value = ''
  loading.value = canRead.value
  if (!canRead.value) return
  try {
    const result = await organizationApi.list()
    if (ticket !== generation) return
    organizations.value = result
    loaded.value = true
  }
  catch (e) {
    if (ticket === generation) error.value = accountApiError(e, 'Die Organisationen konnten nicht geladen werden.')
  }
  finally { if (ticket === generation) loading.value = false }
}
onMounted(load)
watch([() => user.value.id, canRead], load)

const createOpen = ref(false)
const saving = ref(false)
const createError = ref('')
const name = ref('')
const slug = ref('')
const slugEdited = ref(false)
const description = ref('')
const logo = ref('')
const logoValid = ref(true)
const validCreate = computed(() => platformAdmin.value && isValidOrganizationName(name.value.trim())
  && isValidOrganizationSlug(slug.value) && description.value.trim().length <= 2000 && logoValid.value)
watch(name, (value) => { if (!slugEdited.value) slug.value = suggestOrganizationSlug(value) })

function openCreate() {
  name.value = slug.value = description.value = logo.value = createError.value = ''
  slugEdited.value = false
  logoValid.value = true
  createOpen.value = true
}
async function create() {
  if (!validCreate.value || saving.value) return
  saving.value = true
  createError.value = ''
  try {
    const result = await organizationApi.create({
      name: name.value.trim(), slug: slug.value, description: description.value.trim() || null,
      logoPngBase64: logo.value ? logo.value.split(',')[1] : null,
    })
    createOpen.value = false
    // A new organization has no members yet, so continue there.
    await navigateTo(`${platformOrganizationPath(result.id)}?tab=mitglieder`)
  }
  catch (e) {
    createError.value = accountApiError(e, 'Die Organisation konnte nicht angelegt werden. Prüfe vor einem erneuten Versuch die Organisationsliste.')
  }
  finally { saving.value = false }
}
</script>

<template>
  <div class="flex flex-col gap-4 py-4">
    <Card variant="tonal">
      <CardHeader>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex flex-col gap-1">
            <CardTitle>Organisationen</CardTitle>
            <CardDescription>Öffne eine Organisation, um Daten, Module, Mitglieder und Protokoll zu verwalten.</CardDescription>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Badge v-if="loaded" variant="secondary">{{ activeCount }} aktiv</Badge>
            <Button v-if="platformAdmin" :disabled="saving || loading" @click="openCreate">
              <Plus class="size-4" aria-hidden="true" /> Organisation anlegen
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <p v-if="!canRead" class="text-sm text-muted-foreground">Die Organisationsliste benötigt eine Backend-Verbindung und Leserechte.</p>
        <template v-else>
          <div class="flex flex-wrap items-center gap-2">
            <SearchInput v-model="search" placeholder="Organisation suchen …" clearable wrapper-class="min-w-0 flex-1" />
            <Button variant="outline" :disabled="loading" @click="load">
              <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
            </Button>
          </div>
          <div class="flex flex-wrap gap-2" role="group" aria-label="Organisationsstatus filtern">
            <Button
              v-for="filter in statusFilters" :key="filter.value" size="sm"
              :variant="statusFilter === filter.value ? 'secondary' : 'ghost'"
              :aria-pressed="statusFilter === filter.value" @click="statusFilter = filter.value"
            >
              {{ filter.label }}
            </Button>
          </div>
          <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
          <p v-else-if="loading" role="status" class="text-sm text-muted-foreground">Organisationen werden geladen …</p>
          <p v-else-if="loaded && !filteredOrganizations.length" class="text-sm text-muted-foreground">
            {{ organizations.length ? 'Keine passenden Organisationen gefunden.' : 'Keine Organisationen vorhanden.' }}
          </p>
          <ul v-if="filteredOrganizations.length" class="flex flex-col gap-1">
            <li v-for="org in filteredOrganizations" :key="org.id">
              <NuxtLink
                :to="platformOrganizationPath(org.id)"
                class="flex min-h-14 items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <OrganizationIdentity class="flex-1" :name="org.name" :logo-key="org.status === 'active' ? org.logoKey : null" />
                <Badge :variant="org.status === 'suspended' ? 'destructive' : 'secondary'">{{ organizationStatusLabels[org.status] }}</Badge>
                <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </NuxtLink>
            </li>
          </ul>
        </template>
      </CardContent>
    </Card>

    <AppModal
      v-if="platformAdmin"
      v-model:open="createOpen"
      title="Organisation anlegen"
      description="Erstelle einen neuen Stamm mit den vorhandenen Standardrollen."
      save-label="Organisation anlegen"
      :loading="saving"
      :prevent-close="saving"
      :disabled="!validCreate"
      @save="create"
    >
      <div class="flex flex-col gap-4">
        <p v-if="createError" role="alert" class="text-sm text-destructive">{{ createError }}</p>
        <OrganizationLogoPicker id="org-logo-picker" v-model="logo" label="Organisationsbild (optional)" :disabled="saving" @valid="logoValid = $event" />
        <div class="flex flex-col gap-2">
          <Label for="org-name">Name der Organisation</Label>
          <Input id="org-name" v-model="name" placeholder="DPSG Stamm Don Bosco" maxlength="150" required :disabled="saving" />
        </div>
        <div class="flex flex-col gap-2">
          <Label for="org-slug">Eindeutige Kennung</Label>
          <Input
            id="org-slug" :model-value="slug" placeholder="dpsg-stamm-don-bosco" maxlength="100"
            required :disabled="saving" aria-describedby="org-slug-help"
            @update:model-value="value => { slugEdited = true; slug = String(value) }"
          />
          <p id="org-slug-help" class="text-xs text-muted-foreground">Kleinbuchstaben, Zahlen und Bindestriche. Die Kennung wird aus dem Namen vorgeschlagen.</p>
        </div>
        <div class="flex flex-col gap-2">
          <Label for="org-description">Beschreibung (optional)</Label>
          <Textarea id="org-description" v-model="description" maxlength="2000" :disabled="saving" />
        </div>
        <p class="text-sm text-muted-foreground">
          Der Stamm wird aktiv angelegt. Standardrollen und ihre Berechtigungen werden automatisch übernommen.
          Anschließend kannst du Mitglieder und Organisationsadministratoren zuordnen.
        </p>
      </div>
    </AppModal>
  </div>
</template>
