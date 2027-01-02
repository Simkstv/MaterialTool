<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  current?: number
  total?: number
  /** `xs` = 20 px und `sm` = 24 px ohne Inhalt, `compact` = 28 px und `md` = 36 px mit Icon */
  size?: 'xs' | 'sm' | 'compact' | 'md'
}>(), {
  current: 0,
  total: 0,
  size: 'md',
})

const STROKE = 3
const SIZES = {
  xs: { diameter: 20, class: 'size-5' },
  sm: { diameter: 24, class: 'size-6' },
  compact: { diameter: 28, class: 'size-7' },
  md: { diameter: 36, class: 'size-9' },
} as const
const diameter = computed(() => SIZES[props.size].diameter)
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
      SIZES[props.size].class,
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
