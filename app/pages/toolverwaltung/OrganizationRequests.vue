<script setup lang="ts">
import AccountRequestsView from '@/components/administration/AccountRequestsView.vue'
import PageHeader from '@/components/common/PageHeader.vue'
</script>

<template>
  <PageHeader
    title="Organisationsanfragen"
    meta="Neue Organisationen"
    show-back
    parent-label="Administration"
    parent-to="/toolverwaltung"
    @back="navigateTo('/toolverwaltung')"
  >
    <AccountRequestsView :platform="true" new-organizations />
  </PageHeader>
</template>
