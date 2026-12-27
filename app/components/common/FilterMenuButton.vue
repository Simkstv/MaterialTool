<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { ChevronDown, ListFilter } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  label?: string
  count?: number
  variant?: 'default' | 'icon'
  outlined?: boolean
  dashed?: boolean
  class?: HTMLAttributes['class']
}>(), {
  label: 'Filter',
  count: 0,
  variant: 'default',
  outlined: false,
  dashed: false,
  class: undefined,
})
</script>

<template>
  <Button
    v-if="props.variant === 'icon'"
    :variant="props.outlined ? 'outline' : 'ghost'"
    size="icon-sm"
    :class="cn(
      'relative shrink-0 transition-[border-color,background-color,color] duration-150',
      props.outlined && 'size-8 rounded-lg',
      props.dashed && props.count > 0 && 'border-dashed',
      props.class,
    )"
    :aria-label="props.count > 0 ? `${props.label} (${props.count} aktiv)` : props.label"
  >
    <ListFilter class="size-4" />
    <Transition name="filter-badge-pop">
      <span
        v-if="props.count > 0"
        :class="cn(
          'absolute flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold leading-none text-primary-foreground tabular-nums',
          props.outlined ? '-top-1.5 -right-1.5' : 'top-1.5 right-1.5',
        )"
        aria-hidden="true"
      >
        {{ props.count }}
      </span>
    </Transition>
  </Button>

  <Button
    v-else
    variant="outline"
    size="sm"
    :class="cn(
      'shrink-0 px-2.5 transition-[border-color,background-color,color] duration-150',
      props.dashed && props.count > 0 && 'border-dashed',
      props.class,
    )"
  >
    <ListFilter class="size-4" />
    <span>{{ props.label }}</span>

    <slot name="badges">
      <Transition name="filter-badge-pop">
        <Badge
          v-if="props.count > 0"
          variant="secondary"
          size="sm"
          class="tabular-nums"
        >
          {{ props.count }}
        </Badge>
      </Transition>
    </slot>

    <ChevronDown class="size-4 text-muted-foreground" />
  </Button>
</template>
