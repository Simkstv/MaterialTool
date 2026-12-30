<script setup lang="ts">
import AccountRequestsView from '@/components/administration/AccountRequestsView.vue'
import PageHeader from '@/components/common/PageHeader.vue'
</script>

<template>
  <PageHeader
    title="Account-Anfragen"
    meta="Alle Organisationen"
    show-back
    parent-label="Administration"
    parent-to="/toolverwaltung"
    @back="navigateTo('/toolverwaltung')"
  >
    <AccountRequestsView :platform="true" />
  </PageHeader>
</template>
