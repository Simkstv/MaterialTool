<script setup lang="ts">
defineProps<{
  year: number
}>()
</script>

<template>
  <h2
    class="sticky top-[var(--page-header-content-offset,3.0625rem)] z-10 bg-background pt-2 pb-2 text-xl font-semibold tracking-tight text-foreground tabular-nums md:top-0 md:pt-4 md:text-2xl"
  >
    {{ year }}
    <span
      class="pointer-events-none absolute inset-x-0 top-full h-2 md:h-6 bg-gradient-to-b from-background to-transparent"
      aria-hidden="true"
    />
  </h2>
</template>
