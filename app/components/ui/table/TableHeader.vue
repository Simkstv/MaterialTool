<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { cn } from "cn"

const props = defineProps<{
  class?: HTMLAttributes["class"]
}>()
</script>

<template>
  <thead
    data-slot="table-header"
    :class="cn('sticky top-0 z-20 bg-background [&_tr]:border-b [&_tr]:border-border', props.class)"
  >
    <slot />
  </thead>
</template>
