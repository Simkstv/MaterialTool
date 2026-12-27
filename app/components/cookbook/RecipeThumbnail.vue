<script setup lang="ts">
import { UtensilsCrossed } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  src?: string
  alt: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
}>(), {
  src: undefined,
  size: 'sm',
})
</script>

<template>
  <div
    :class="cn(
      'flex shrink-0 items-center justify-center overflow-hidden border border-border bg-secondary text-muted-foreground',
      props.size === 'lg' && 'size-12 rounded-lg',
      props.size === 'md' && 'size-10 rounded-lg',
      props.size === 'sm' && 'size-9 rounded-md',
      props.size === 'xs' && 'size-8 rounded-md',
    )"
  >
    <img
      v-if="props.src"
      :src="props.src"
      :alt="props.alt"
      loading="lazy"
      decoding="async"
      class="size-full object-cover"
    >
    <UtensilsCrossed
      v-else
      class="size-4"
      aria-hidden="true"
    />
  </div>
</template>
