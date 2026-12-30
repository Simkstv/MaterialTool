<script setup lang="ts">
import AuditLogView from '@/components/administration/AuditLogView.vue'
import PageHeader from '@/components/common/PageHeader.vue'
</script>

<template>
  <PageHeader
    title="Änderungsprotokoll"
    meta="Plattform"
    show-back
    parent-label="Administration"
    parent-to="/toolverwaltung"
    @back="navigateTo('/toolverwaltung')"
  >
    <AuditLogView :platform="true" />
  </PageHeader>
</template>
