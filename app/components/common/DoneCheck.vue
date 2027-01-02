<script setup lang="ts">
import { Check } from '@lucide/vue'
import { cn } from '@/lib/utils'

/** Grüner Haken für Erledigtes; ohne `label` nur Darstellung */
const props = withDefaults(defineProps<{
  label?: string
  /** `sm` = 16 px neben Text, `lg` = 32 px über einer Überschrift */
  size?: 'sm' | 'lg'
}>(), {
  label: undefined,
  size: 'sm',
})
</script>

<template>
  <span
    :role="props.label ? 'img' : undefined"
    :aria-label="props.label"
    :aria-hidden="props.label ? undefined : true"
    :class="cn(
      'flex shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background',
      props.size === 'lg' ? 'size-8' : 'size-4',
    )"
  >
    <Check :class="props.size === 'lg' ? 'size-5' : 'size-3'" />
  </span>
</template>
