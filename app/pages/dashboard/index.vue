<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ShoppingQuickAccessButton from '@/components/navigation/ShoppingQuickAccessButton.vue'
</script>
<template>
  <PageHeader
    title="Übersicht"
    meta="Alles auf einen Blick"
  >
    <EmptyState
      title="Keine Übersicht..."
      description="Nix zum Übersehen."
      :image-size="100"
    />
  </PageHeader>

  <ShoppingQuickAccessButton />
</template>