<script setup lang="ts">
import { computed } from 'vue'
import AccountRequestsView from '@/components/administration/AccountRequestsView.vue'
import AdministrationPage from '@/components/administration/AdministrationPage.vue'
import AuditLogView from '@/components/administration/AuditLogView.vue'
import IngredientCatalogPanel from '@/components/administration/IngredientCatalogPanel.vue'
import MasterLocationPanel from '@/components/administration/MasterLocationPanel.vue'
import MaterialCategoryPanel from '@/components/administration/MaterialCategoryPanel.vue'
import MaterialPresetCatalogPanel from '@/components/administration/MaterialPresetCatalogPanel.vue'
import OrganizationIdentity from '@/components/administration/OrganizationIdentity.vue'
import OrganizationOverviewPanel from '@/components/administration/OrganizationOverviewPanel.vue'
import OrganizationRolesPanel from '@/components/administration/OrganizationRolesPanel.vue'
import UserManagementView from '@/components/user-management/UserManagementView.vue'
import { organizationAdministration } from '@/lib/administrationTabs'

const organizationsPath = '/toolverwaltung?tab=organisationen'

const route = useRoute()
const { activeOrganization } = useCurrentUser()
const { canAccessRoute } = usePermissions()

const pendingRequests = usePendingAccountRequestCount()
const badges = computed(() => {
  const count = pendingRequests.value || undefined
  return { 'mitglieder': count, 'mitglieder.anfragen': count }
})

// Platform admins arrive here from the organization list of the
// Tool-Verwaltung when they manage the members of any organization.
const cameFromOrganizations = computed(() =>
  typeof route.query.organizationId === 'string' && canAccessRoute('/toolverwaltung/StammAdministration'),
)
</script>

<template>
  <AdministrationPage
    title="Stammesverwaltung"
    :area="organizationAdministration"
    :badges="badges"
    :show-back="cameFromOrganizations"
    parent-label="Organisationen"
    :parent-to="organizationsPath"
  >
    <template v-if="!cameFromOrganizations" #meta>
      <OrganizationIdentity :name="activeOrganization?.name" :logo-key="activeOrganization?.logoKey" />
    </template>
    <!-- Der Seitenkopf blendet Zusatzangaben auf dem Handy aus. -->
    <template v-if="!cameFromOrganizations" #context>
      <OrganizationIdentity class="pt-3 md:hidden" :name="activeOrganization?.name" :logo-key="activeOrganization?.logoKey" />
    </template>

    <template #default="{ tab, section }">
      <OrganizationOverviewPanel v-if="tab === 'organisation'" />
      <template v-else-if="tab === 'mitglieder'">
        <AccountRequestsView v-if="section === 'anfragen'" :platform="false" />
        <UserManagementView v-else scope="organization" />
      </template>
      <OrganizationRolesPanel v-else-if="tab === 'rollen'" />
      <div v-else-if="tab === 'stammdaten'" :key="activeOrganization?.id" class="flex min-h-0 flex-1 flex-col py-4">
        <MaterialPresetCatalogPanel v-if="section === 'materialvorlagen'" />
        <IngredientCatalogPanel v-else-if="section === 'zutaten'" />
        <MaterialCategoryPanel v-else-if="section === 'kategorien'" />
        <MasterLocationPanel v-else />
      </div>
      <AuditLogView v-else-if="tab === 'protokoll'" :platform="false" />
    </template>
  </AdministrationPage>
</template>
