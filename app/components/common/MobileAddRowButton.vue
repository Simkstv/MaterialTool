<script setup lang="ts">
import { Plus } from '@lucide/vue'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  label: string
  disabled?: boolean
  class?: HTMLAttributes['class']
}>(), {
  disabled: false,
  class: undefined,
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()
</script>

<template>
  <button
    type="button"
    :disabled="props.disabled"
    :class="cn(
      'flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-secondary px-4 text-sm font-medium leading-5 text-foreground transition-colors duration-150 hover:bg-secondary/80 active:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
      props.class,
    )"
    @click="emit('click', $event)"
  >
    <Plus
      class="size-[18px] shrink-0"
      aria-hidden="true"
    />
    <span>{{ props.label }}</span>
  </button>
</template>
