<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { NuxtLink } from '#components'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const fabVariants = cva(
  'relative inline-flex h-14 shrink-0 cursor-pointer items-center justify-center rounded-xl text-sm font-semibold leading-5 whitespace-nowrap shadow-[0_4px_10px_rgb(0_0_0/0.14),0_1px_3px_rgb(0_0_0/0.08)] outline-none transition-[background-color,scale] duration-150 ease-out focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:active:scale-[0.97] [&_svg]:size-5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
        tonal: 'bg-secondary text-foreground dark:shadow-none dark:inset-ring dark:inset-ring-border',
      },
      size: {
        default: 'w-14',
        extended: 'gap-2.5 pr-5.5 pl-4.5',
      },
    },
    defaultVariants: { variant: 'primary', size: 'default' },
  },
)

type FabVariants = VariantProps<typeof fabVariants>

const props = withDefaults(defineProps<{
  /** Sichtbar bei `extended`, sonst nur für Screenreader */
  label: string
  variant?: FabVariants['variant']
  size?: FabVariants['size']
  /** Zähler an der Ecke, ab 1 sichtbar */
  count?: number
  /** Ziel: rendert einen Link statt eines Buttons */
  to?: string
  class?: HTMLAttributes['class']
}>(), {
  variant: 'primary',
  size: 'default',
  count: 0,
  to: undefined,
  class: undefined,
})

const ariaLabel = computed(() => {
  if (props.count > 0) return `${props.label} (${props.count} aktiv)`
  return props.size === 'extended' ? undefined : props.label
})
</script>

<template>
  <component
    :is="props.to ? NuxtLink : 'button'"
    :to="props.to"
    :type="props.to ? undefined : 'button'"
    :aria-label="ariaLabel"
    :class="cn(fabVariants({ variant: props.variant, size: props.size }), props.class)"
  >
    <slot />
    <span v-if="props.size === 'extended'">{{ props.label }}</span>
    <span
      v-if="props.count > 0"
      :class="cn(
        'absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold leading-5 tabular-nums',
        props.variant === 'tonal'
          ? 'bg-primary text-primary-foreground'
          : 'bg-background text-foreground shadow-sm ring-1 ring-border',
      )"
      aria-hidden="true"
    >
      {{ props.count }}
    </span>
  </component>
</template>
