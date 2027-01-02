<script setup lang="ts">
import type { Component } from 'vue'
import { Check } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  label: string
  /** Steht dauerhaft vor dem Text und ersetzt das Häkchen */
  icon?: Component
  selected?: boolean
  disabled?: boolean
}>(), {
  icon: undefined,
  selected: false,
  disabled: false,
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()
</script>

<template>
  <button
    type="button"
    :disabled="props.disabled"
    :aria-pressed="props.selected"
    :class="cn(
      'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm font-medium leading-5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
      props.selected
        ? 'bg-primary text-primary-foreground active:bg-primary/90'
        : 'bg-secondary text-foreground hover:bg-secondary/80 active:bg-secondary/70',
      props.selected || props.icon ? 'pl-3 pr-4' : 'px-4',
    )"
    @click="emit('click', $event)"
  >
    <component
      :is="props.icon ?? Check"
      v-if="props.icon || props.selected"
      class="size-4 shrink-0"
      aria-hidden="true"
    />
    <span class="whitespace-nowrap">{{ props.label }}</span>
  </button>
</template>
