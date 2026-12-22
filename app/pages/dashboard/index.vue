<script setup lang="ts">
import { LayoutGrid } from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import EmptyState from '@/components/common/EmptyState.vue'
</script>
<template>
  <PageHeader
    title="Übersicht"
    meta="Alles auf einen Blick"
    :icon="LayoutGrid"
    icon-tone="neutral"
  >
    <EmptyState
      title="Keine Übersicht..."
      description="Nix zum Übersehen."
      :image-size="100"
    />
  </PageHeader>
</template>