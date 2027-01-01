<script setup lang="ts">
import { Bell } from '@lucide/vue'

defineProps<{
  hasUnseen: boolean
}>()
</script>

<template>
  <span class="relative" aria-hidden="true">
    <Bell class="size-5 md:size-[18px]" />
    <span
      v-if="hasUnseen"
      class="absolute top-px right-0 size-1.5 rounded-full bg-destructive ring-2 ring-background"
    />
  </span>
</template>
