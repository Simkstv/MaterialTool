<script setup lang="ts">
defineProps<{
  year: number
}>()
</script>

<template>
  <h2
    class="sticky top-[var(--page-header-sticky-offset,3.0625rem)] z-10 bg-background pt-4 pb-2 text-xl font-semibold tracking-tight text-foreground/85 tabular-nums md:top-0 md:text-2xl"
  >
    {{ year }}
    <span
      class="pointer-events-none absolute inset-x-0 top-full h-6 bg-gradient-to-b from-background to-transparent"
      aria-hidden="true"
    />
  </h2>
</template>
