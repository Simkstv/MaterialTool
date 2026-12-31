<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  state?: 'default' | 'selected' | 'destructive'
  disabled?: boolean
  class?: HTMLAttributes['class']
}>(), {
  state: 'default',
  disabled: false,
  class: undefined,
})

const emit = defineEmits<{
  select: [event: Event]
}>()
</script>

<template>
  <DropdownMenuItem
    :disabled="props.disabled"
    :class="cn(
      'flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-3.5 py-3 text-sm font-medium leading-5 [&_svg]:size-[18px] [&_svg]:shrink-0',
      props.state === 'default' && 'text-foreground focus:bg-secondary focus:text-foreground [&_svg]:text-muted-foreground',
      props.state === 'selected' && 'bg-secondary text-foreground [&_svg]:text-foreground',
      props.state === 'destructive' && 'text-destructive focus:bg-destructive/10 focus:text-destructive [&_svg:not([class*=\'text-\'])]:text-destructive',
      props.class,
    )"
    @select="emit('select', $event)"
  >
    <slot />
  </DropdownMenuItem>
</template>
