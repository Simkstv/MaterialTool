<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import UserManagementView from '@/components/user-management/UserManagementView.vue'
</script>

<template>
  <PageHeader
    title="Globale Benutzerverwaltung"
    show-back
    parent-label="Administration"
    parent-to="/toolverwaltung"
    @back="navigateTo('/toolverwaltung')"
  >
    <UserManagementView scope="platform" />
  </PageHeader>
</template>
