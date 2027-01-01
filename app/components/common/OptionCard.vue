<script setup lang="ts">
import type { Component } from 'vue'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'

/** Auswahlkarte mit Checkbox links und Icon rechts */
const props = defineProps<{
  label: string
  description?: string
  icon: Component
}>()

const selected = defineModel<boolean>('selected', { required: true })
</script>

<template>
  <button
    type="button"
    role="checkbox"
    :aria-checked="selected"
    :class="cn(
      'flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-11',
      selected
        ? 'border-foreground bg-muted text-foreground'
        : 'border-border bg-background text-foreground hover:bg-muted/50',
    )"
    @click="selected = !selected"
  >
    <Checkbox
      :model-value="selected"
      class="pointer-events-none"
      tabindex="-1"
      aria-hidden="true"
    />
    <span class="flex min-w-0 flex-1 flex-col">
      <span :class="cn('text-sm leading-5 text-foreground', props.description ? 'font-semibold' : 'font-medium')">
        {{ props.label }}
      </span>
      <span v-if="props.description" class="truncate text-xs leading-4 text-muted-foreground">
        {{ props.description }}
      </span>
    </span>
    <component
      :is="props.icon"
      :class="cn('size-4 shrink-0', selected ? 'text-foreground' : 'text-muted-foreground')"
      aria-hidden="true"
    />
  </button>
</template>
