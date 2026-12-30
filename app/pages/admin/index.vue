<script setup lang="ts">
import { computed } from 'vue'
import AccountRequestsView from '@/components/administration/AccountRequestsView.vue'
import AuditLogView from '@/components/administration/AuditLogView.vue'
import MasterDataPanel from '@/components/administration/MasterDataPanel.vue'
import OrganizationOverviewPanel from '@/components/administration/OrganizationOverviewPanel.vue'
import OrganizationRolesPanel from '@/components/administration/OrganizationRolesPanel.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import UserManagementView from '@/components/user-management/UserManagementView.vue'
import { organizationAdminTabs } from '@/lib/organizationAdminTabs'

const organizationsPath = '/toolverwaltung/StammAdministration'

const route = useRoute()
const router = useRouter()
const { activeOrganization } = useCurrentUser()
const { canAccessRoute } = usePermissions()

const pendingRequests = usePendingAccountRequestCount()
const tabs = computed(() => organizationAdminTabs
  .filter(tab => canAccessRoute(tab.accessPath))
  .map(tab => ({
    ...tab,
    badge: tab.value === 'anfragen' ? pendingRequests.value || undefined : undefined,
  })))

// The URL is the single source of truth. Tabs without access are never
// rendered, even when they are requested directly through the query.
const activeTab = computed<string>({
  get: () => (tabs.value.find(tab => tab.value === route.query.tab) ?? tabs.value[0])?.value ?? '',
  set: (tab) => {
    // organizationId belongs to the member list only; the other tabs always
    // show the active organization.
    if (tab !== activeTab.value) void router.replace({ query: { tab } })
  },
})

// Platform admins arrive here from the organization list of the
// Tool-Verwaltung when they manage the members of any organization.
const cameFromOrganizations = computed(() =>
  typeof route.query.organizationId === 'string' && canAccessRoute(organizationsPath),
)
</script>

<template>
  <PageHeader
    v-model="activeTab"
    title="Stammesverwaltung"
    :meta="cameFromOrganizations ? undefined : activeOrganization?.name ?? 'Keine Organisation ausgewählt'"
    :tabs="tabs"
    :show-back="cameFromOrganizations"
    parent-label="Organisationsverwaltung"
    :parent-to="organizationsPath"
    @back="navigateTo(organizationsPath)"
  >
    <OrganizationOverviewPanel v-if="activeTab === 'uebersicht'" />
    <UserManagementView v-else-if="activeTab === 'mitglieder'" scope="organization" />
    <AccountRequestsView v-else-if="activeTab === 'anfragen'" :platform="false" />
    <OrganizationRolesPanel v-else-if="activeTab === 'rollen'" />
    <MasterDataPanel v-else-if="activeTab === 'stammdaten'" />
    <AuditLogView v-else-if="activeTab === 'protokoll'" :platform="false" />
  </PageHeader>
</template>
