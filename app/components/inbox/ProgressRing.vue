<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  current?: number
  total?: number
  /** `sm` = 24 px ohne Inhalt, `md` = 36 px mit Icon */
  size?: 'sm' | 'md'
}>(), {
  current: 0,
  total: 0,
  size: 'md',
})

const STROKE = 3
const diameter = computed(() => props.size === 'sm' ? 24 : 36)
const center = computed(() => diameter.value / 2)
const radius = computed(() => center.value - STROKE / 2)
const percent = computed(() =>
  props.total > 0 ? Math.min(100, Math.max(0, (props.current / props.total) * 100)) : 0,
)
</script>

<template>
  <!-- Nur Darstellung: Der Text daneben nennt den Stand -->
  <span
    :class="cn(
      'relative flex shrink-0 items-center justify-center rounded-full bg-background text-foreground',
      props.size === 'sm' ? 'size-6' : 'size-9',
    )"
    aria-hidden="true"
  >
    <svg :viewBox="`0 0 ${diameter} ${diameter}`" fill="none" class="absolute inset-0 size-full -rotate-90">
      <circle :cx="center" :cy="center" :r="radius" :stroke-width="STROKE" class="stroke-border" />
      <circle
        v-if="percent > 0"
        :cx="center"
        :cy="center"
        :r="radius"
        :stroke-width="STROKE"
        pathLength="100"
        :stroke-dasharray="`${percent} 100`"
        class="stroke-brand-mint-solid transition-[stroke-dasharray] duration-300 motion-reduce:transition-none"
      />
    </svg>
    <slot />
  </span>
</template>
