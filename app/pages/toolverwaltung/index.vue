<script setup lang="ts">
import { computed, ref } from 'vue'
import AccountRequestsView from '@/components/administration/AccountRequestsView.vue'
import AdministrationPage from '@/components/administration/AdministrationPage.vue'
import AuditLogView from '@/components/administration/AuditLogView.vue'
import PlatformContentPanel from '@/components/administration/PlatformContentPanel.vue'
import PlatformOrganizationsPanel from '@/components/administration/PlatformOrganizationsPanel.vue'
import PlatformSystemPanel from '@/components/administration/PlatformSystemPanel.vue'
import UserManagementView from '@/components/user-management/UserManagementView.vue'
import { platformAdministration } from '@/lib/administrationTabs'

const { total, accounts, organizations, refresh } = usePendingPlatformRequestCount()
const unsavedSections = ref<string[]>([])
const badges = computed(() => ({
  'anfragen': total.value || undefined,
  'anfragen.accounts': accounts.value || undefined,
  'anfragen.organisationen': organizations.value || undefined,
  ...Object.fromEntries(unsavedSections.value.map(section => [`inhalte.${section}`, 'Ungespeichert'])),
}))
</script>

<template>
  <AdministrationPage title="Tool-Verwaltung" :area="platformAdministration" :badges="badges">
    <template #default="{ tab, section }">
      <PlatformOrganizationsPanel v-if="tab === 'organisationen'" />
      <UserManagementView v-else-if="tab === 'benutzer'" scope="platform" />
      <AccountRequestsView
        v-else-if="tab === 'anfragen'"
        :key="section"
        :platform="true"
        :new-organizations="section === 'organisationen'"
        @changed="refresh"
      />
      <PlatformContentPanel v-else-if="tab === 'inhalte'" :section="section" @unsaved="unsavedSections = $event" />
      <PlatformSystemPanel v-else-if="tab === 'system'" />
      <AuditLogView v-else-if="tab === 'protokoll'" :platform="true" />
    </template>
  </AdministrationPage>
</template>
