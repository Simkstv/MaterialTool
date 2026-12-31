<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { Check, ChevronRight } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  label: string
  value?: string
  type?: 'default' | 'chevron' | 'check' | 'checkbox'
  selected?: boolean
  interactive?: boolean
  class?: HTMLAttributes['class']
}>(), {
  value: undefined,
  type: 'default',
  selected: false,
  interactive: false,
  class: undefined,
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

const isOption = computed(() => props.type === 'check' || props.type === 'checkbox')
const isButton = computed(() => props.interactive || props.type === 'chevron' || isOption.value)
</script>

<template>
  <component
    :is="isButton ? 'button' : 'div'"
    :type="isButton ? 'button' : undefined"
    :aria-pressed="isOption ? props.selected : undefined"
    :class="cn(
      'flex min-h-12 w-full items-center justify-between gap-3 rounded-[4px] bg-secondary px-4 py-3.5 text-left transition-colors duration-150',
      isButton && 'hover:bg-secondary/80 active:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
      props.class,
    )"
    @click="isButton ? emit('click', $event) : undefined"
  >
    <div class="flex min-w-0 flex-1 items-center gap-3">
      <span
        v-if="props.type === 'checkbox'"
        :class="cn(
          'flex size-5 shrink-0 items-center justify-center rounded-md transition-colors',
          props.selected
            ? 'bg-primary text-primary-foreground'
            : 'border border-muted-foreground/40 bg-background',
        )"
        aria-hidden="true"
      >
        <Check
          v-if="props.selected"
          class="size-3.5"
        />
      </span>

      <slot name="leading" />

      <span
        :class="cn(
          'truncate leading-5 text-foreground',
          isOption ? 'text-[15px]' : 'text-sm',
          props.type === 'chevron' && 'font-medium',
          isOption && props.selected && 'font-semibold',
        )"
      >
        {{ props.label }}
      </span>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <slot name="trailing">
        <span
          v-if="props.value"
          :class="cn(
            'truncate text-sm leading-5 tabular-nums text-muted-foreground',
            props.type === 'default' && 'font-medium',
          )"
        >
          {{ props.value }}
        </span>
        <ChevronRight
          v-if="props.type === 'chevron'"
          class="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <Check
          v-else-if="props.type === 'check' && props.selected"
          class="size-[18px] shrink-0 text-foreground"
          aria-hidden="true"
        />
      </slot>
    </div>
  </component>
</template>
