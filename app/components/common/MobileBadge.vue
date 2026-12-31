<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  variant?: 'neutral' | 'primary' | 'surface'
  class?: HTMLAttributes['class']
}>(), {
  variant: 'neutral',
  class: undefined,
})
</script>

<template>
  <span
    :class="cn(
      'inline-flex h-6 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium leading-4 whitespace-nowrap',
      props.variant === 'neutral' && 'bg-secondary text-foreground',
      props.variant === 'primary' && 'bg-primary text-primary-foreground',
      props.variant === 'surface' && 'bg-background/95 text-foreground',
      props.class,
    )"
  >
    <slot />
  </span>
</template>
