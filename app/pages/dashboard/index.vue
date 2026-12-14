<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
</script>
<template>
  <div class="flex flex-col gap-4">

    <h1 class="text-2xl font-bold">
      Übersicht
    </h1>
    <EmptyState
      title="Keine Übersicht..."
      description="Nix zum Übersehen."
      :image-size="100"
    />
  </div>
</template>