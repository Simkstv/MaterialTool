<script setup lang="ts">
import { cn } from '@/lib/utils'

export type GroupLinePosition = 'First' | 'Middle' | 'Last' | 'Single'
export type GroupLineVariant = 'Group' | 'Nested Group'

const props = withDefaults(
  defineProps<{
    position?: GroupLinePosition
    variant?: GroupLineVariant
    showBranch?: boolean
    class?: string
  }>(),
  {
    position: 'First',
    variant: 'Group',
    showBranch: true,
  },
)
</script>

<template>
  <div
    :class="cn(
      'flex h-14 shrink-0 items-center',
      props.variant === 'Nested Group' ? 'pr-2' : 'px-2',
      props.class,
    )"
    aria-hidden="true"
  >
    <div class="relative h-full w-8 shrink-0">
      <div
        class="absolute left-4 w-px bg-border dark:bg-neutral-800"
        :class="[
          props.position === 'First' || props.position === 'Single' ? 'top-3' : 'top-0',
          props.position === 'Last' || props.position === 'Single' ? 'bottom-1/2' : 'bottom-0',
        ]"
      />
      <div
        v-if="props.showBranch && (props.position === 'Last' || props.position === 'Single')"
        class="absolute left-[17px] right-0 top-1/2 h-px -translate-y-px bg-border dark:bg-neutral-800"
      />
    </div>
  </div>
</template>
