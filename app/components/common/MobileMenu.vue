<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { DropdownMenuContent } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  class?: HTMLAttributes['class']
}>(), {
  align: 'end',
  sideOffset: 6,
  class: undefined,
})
</script>

<template>
  <DropdownMenuContent
    :align="props.align"
    :side-offset="props.sideOffset"
    :class="cn(
      'flex w-[228px] flex-col gap-0.5 rounded-[16px] border border-border bg-background p-1.5 shadow-[0_10px_32px_-4px_rgb(0_0_0/0.14),0_2px_10px_-2px_rgb(0_0_0/0.07)] dark:shadow-[0_12px_36px_-4px_rgb(0_0_0/0.45)]',
      props.class,
    )"
  >
    <slot />
  </DropdownMenuContent>
</template>
