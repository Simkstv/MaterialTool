<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <div
    :class="cn(
      'flex flex-col gap-0.5 overflow-hidden rounded-xl',
      props.class,
    )"
  >
    <slot />
  </div>
</template>
