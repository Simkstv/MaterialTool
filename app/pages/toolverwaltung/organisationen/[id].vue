<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AdministrationPage from '@/components/administration/AdministrationPage.vue'
import AuditLogView from '@/components/administration/AuditLogView.vue'
import PlatformOrganizationDetailsPanel from '@/components/administration/PlatformOrganizationDetailsPanel.vue'
import PlatformOrganizationModulesPanel from '@/components/administration/PlatformOrganizationModulesPanel.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import UserManagementView from '@/components/user-management/UserManagementView.vue'
import { organizationStatusLabels, platformOrganizationAdministration } from '@/lib/administrationTabs'
import { accountApiError } from '@/services/accountApi'
import { organizationApi } from '@/services/organizationApi'
import type { PlatformOrganization } from '@/types/dto/organizationCreation'

const organizationsPath = '/toolverwaltung?tab=organisationen'

const route = useRoute()
const { user, frontendOnly } = useCurrentUser()
const organizationId = computed(() => String(route.params.id))

const organization = ref<PlatformOrganization | null>(null)
const loading = ref(true)
const error = ref('')
let generation = 0

// The list also covers suspended and archived organizations.
async function load() {
  const ticket = ++generation
  organization.value = null
  error.value = ''
  loading.value = true
  try {
    if (frontendOnly) throw new Error('Backend erforderlich')
    const found = (await organizationApi.list()).find(item => item.id === organizationId.value)
    if (ticket !== generation) return
    organization.value = found ?? null
    if (!found) error.value = 'Diese Organisation gibt es nicht.'
  }
  catch (e) {
    if (ticket === generation) error.value = accountApiError(e, 'Die Organisation konnte nicht geladen werden.')
  }
  finally { if (ticket === generation) loading.value = false }
}
onMounted(load)
watch([organizationId, () => user.value.id], load)

const area = computed(() => platformOrganizationAdministration(organization.value?.status === 'active'))
</script>

<template>
  <AdministrationPage
    v-if="organization"
    :key="organization.id"
    :title="organization.name"
    :area="area"
    show-back
    parent-label="Organisationen"
    :parent-to="organizationsPath"
  >
    <template #meta>
      <Badge :variant="organization.status === 'suspended' ? 'destructive' : 'secondary'">
        {{ organizationStatusLabels[organization.status] }}
      </Badge>
    </template>
    <template #default="{ tab }">
      <PlatformOrganizationDetailsPanel v-if="tab === 'daten'" v-model="organization" />
      <PlatformOrganizationModulesPanel v-else-if="tab === 'module'" :organization-id="organization.id" />
      <UserManagementView v-else-if="tab === 'mitglieder'" scope="organization" :organization="organization" />
      <AuditLogView v-else-if="tab === 'protokoll'" :platform="true" :organization-id="organization.id" />
    </template>
  </AdministrationPage>

  <PageHeader
    v-else title="Organisation" show-back parent-label="Organisationen" :parent-to="organizationsPath"
    @back="navigateTo(organizationsPath)"
  >
    <p v-if="loading" role="status" class="py-4 text-sm text-muted-foreground">Organisation wird geladen …</p>
    <div v-else class="flex flex-wrap items-center gap-2 py-4">
      <p role="alert" class="text-sm text-destructive">{{ error }}</p>
      <Button variant="outline" size="sm" @click="load">Erneut versuchen</Button>
    </div>
  </PageHeader>
</template>
