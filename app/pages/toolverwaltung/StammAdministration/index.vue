<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowRight, Building2, RefreshCw } from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent,
} from '@/components/ui/card'
import { organizationModules } from '@/lib/organizationModules'
import { userManagementApi } from '@/services/userManagementApi'
import type { ManagedOrganization } from '@/types/dto/userManagement'

const { hasPermission } = usePermissions()
const { user } = useCurrentUser()
const platformAdmin = computed(() => user.value.platformRoles.includes('PlatformAdmin'))
const canEdit = computed(() => hasPermission('Organization.edit', 'platform'))
const organizations = ref<ManagedOrganization[]>([])
const search = ref('')
const loading = ref(false)
const error = ref('')
const loaded = ref(false)

const filteredOrganizations = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('de-DE')
  return organizations.value.filter(org => org.name.toLocaleLowerCase('de-DE').includes(query))
})

async function loadOrganizations() {
  if (loading.value || !platformAdmin.value) return
  loading.value = true
  error.value = ''
  try {
    const result = await userManagementApi.organizations()
    if (!Array.isArray(result)) throw new Error('Unerwartete API-Antwort')
    organizations.value = result
    loaded.value = true
  } catch {
    organizations.value = []
    loaded.value = false
    error.value = 'Die Organisationen konnten nicht geladen werden.'
  } finally {
    loading.value = false
  }
}

onMounted(loadOrganizations)

// Der bestehende Modulzustand ist nur eine lokale Vorschau, keine DB-Konfiguration.
const { modules, activeModuleCount, totalModuleCount, setModuleEnabled } = useOrganizationModules()
const groups = computed(() => [...new Set(organizationModules.map(module => module.group))]
  .map(group => ({ title: group, items: organizationModules.filter(module => module.group === group) })))
</script>

<template>
  <PageHeader
    title="Organisationsverwaltung"
    meta="Aktive Stämme und ihre Benutzerverwaltung."
    show-back
    parent-label="Administration"
    parent-to="/toolverwaltung"
    @back="navigateTo('/toolverwaltung')"
  >
    <div class="flex flex-col gap-4 py-4">
      <Card variant="tonal">
        <CardHeader>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex flex-col gap-1">
              <CardTitle>Organisationen</CardTitle>
              <CardDescription>Aktive Organisationen aus der Benutzerverwaltungs-API.</CardDescription>
            </div>
            <Badge v-if="loaded" variant="secondary">{{ organizations.length }} aktiv</Badge>
          </div>
        </CardHeader>
        <CardContent class="flex flex-col gap-4">
          <p v-if="!platformAdmin" class="text-sm text-muted-foreground">
            Die vorhandene Organisationsliste ist nur für Plattformadministratoren verfügbar.
          </p>
          <template v-else>
            <div class="flex flex-wrap items-center gap-2">
              <SearchInput v-model="search" placeholder="Organisation suchen …" clearable wrapper-class="min-w-0 flex-1" />
              <Button variant="outline" :disabled="loading" @click="loadOrganizations">
                <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
              </Button>
            </div>
            <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
            <p v-else-if="loading" role="status" class="text-sm text-muted-foreground">Organisationen werden geladen …</p>
            <p v-else-if="loaded && !filteredOrganizations.length" class="text-sm text-muted-foreground">
              {{ organizations.length ? 'Keine passenden Organisationen gefunden.' : 'Keine aktiven Organisationen vorhanden.' }}
            </p>
            <div v-if="!error && filteredOrganizations.length" class="rounded-lg border bg-background">
              <template v-for="(org, index) in filteredOrganizations" :key="org.id">
                <Separator v-if="index > 0" />
                <div class="flex flex-wrap items-center gap-3 p-4">
                  <Building2 class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span class="min-w-0 flex-1 break-words text-sm font-medium">{{ org.name }}</span>
                  <Button as-child variant="outline" size="sm">
                    <NuxtLink :to="{ path: '/admin/UserManagement', query: { organizationId: org.id } }">
                      Mitglieder <ArrowRight class="size-4" aria-hidden="true" />
                    </NuxtLink>
                  </Button>
                </div>
              </template>
            </div>
          </template>
        </CardContent>
      </Card>

      <Card variant="tonal">
        <CardHeader>
          <div class="flex items-start justify-between gap-3">
            <div class="flex flex-col gap-1">
              <CardTitle>Modulvorschau</CardTitle>
              <CardDescription>
                Die Schalter wirken nur im aktuellen Frontend-Zustand (Sidebar), nicht dauerhaft oder organisationsbezogen. Eine Speicher-API fehlt noch.
              </CardDescription>
            </div>
            <Badge variant="secondary" class="shrink-0">{{ activeModuleCount }} / {{ totalModuleCount }} aktiv</Badge>
          </div>
        </CardHeader>
        <CardContent class="flex flex-col gap-6">
          <section v-for="group in groups" :key="group.title" class="flex flex-col gap-2">
            <h3 class="text-sm font-medium text-muted-foreground">{{ group.title }}</h3>
            <div class="rounded-lg border">
              <template v-for="(module, index) in group.items" :key="module.key">
                <Separator v-if="index > 0" />
                <div class="flex items-center gap-3 p-4">
                  <div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <component :is="module.icon" class="size-5" aria-hidden="true" />
                  </div>
                  <div class="flex min-w-0 flex-1 flex-col gap-1">
                    <span class="text-sm font-medium">{{ module.title }}</span>
                    <span class="text-xs text-muted-foreground">{{ module.description }}</span>
                  </div>
                  <Switch
                    :model-value="modules[module.key]"
                    :disabled="!canEdit"
                    :aria-label="`${module.title} in der Vorschau aktivieren`"
                    @update:model-value="setModuleEnabled(module.key, $event)"
                  />
                </div>
              </template>
            </div>
          </section>
        </CardContent>
      </Card>
    </div>
  </PageHeader>
</template>
