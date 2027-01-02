<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { Check, ChevronRight } from '@lucide/vue'
import { NuxtLink } from '#components'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  label: string
  /** Zweite, kleinere Zeile unter dem Label */
  description?: string
  /** Maße und Schrift einer Zeile mit Beschreibung, auch wenn sie fehlt */
  detailed?: boolean
  /** Macht die ganze Zeile zum Link */
  to?: RouteLocationRaw
  value?: string
  type?: 'default' | 'chevron' | 'check' | 'checkbox'
  selected?: boolean
  /** Erledigter Eintrag: Label und Wert durchgestrichen und gedämpft */
  completed?: boolean
  /** Label zurücknehmen, ohne es durchzustreichen */
  muted?: boolean
  interactive?: boolean
  /** Langes Label umbrechen statt abschneiden */
  wrapLabel?: boolean
  class?: HTMLAttributes['class']
}>(), {
  description: undefined,
  detailed: false,
  to: undefined,
  value: undefined,
  type: 'default',
  selected: false,
  completed: false,
  muted: false,
  interactive: false,
  wrapLabel: false,
  class: undefined,
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

const isDetailed = computed(() => props.detailed || Boolean(props.description))
const isOption = computed(() => props.type === 'check' || props.type === 'checkbox')
const isButton = computed(() => !props.to && (props.interactive || props.type === 'chevron' || isOption.value))
const isClickable = computed(() => Boolean(props.to) || isButton.value)
</script>

<template>
  <component
    :is="props.to ? NuxtLink : isButton ? 'button' : 'div'"
    :to="props.to"
    :type="isButton ? 'button' : undefined"
    :aria-pressed="isOption ? props.selected : undefined"
    :class="cn(
      'flex min-h-12 w-full items-center justify-between gap-3 rounded-[4px] bg-secondary text-left transition-colors duration-150',
      isDetailed ? 'p-3' : 'px-4 py-3.5',
      isClickable && 'hover:bg-secondary/80 active:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
      props.class,
    )"
    @click="isClickable ? emit('click', $event) : undefined"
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

      <span class="flex min-w-0 flex-col">
        <span
          :class="cn(
            'leading-5',
            props.wrapLabel ? 'whitespace-pre-line wrap-break-word' : 'truncate',
            props.completed || props.muted ? 'text-muted-foreground' : 'text-foreground',
            props.completed && 'line-through',
            isOption ? 'text-[15px]' : 'text-sm',
            (props.type === 'chevron' || isDetailed) && 'font-medium',
            isOption && props.selected && !props.completed && 'font-semibold',
          )"
        >
          {{ props.label }}
        </span>
        <span
          v-if="props.description"
          class="truncate text-xs leading-4 text-muted-foreground"
        >
          {{ props.description }}
        </span>
      </span>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <slot name="trailing">
        <span
          v-if="props.value"
          :class="cn(
            'truncate tabular-nums text-muted-foreground',
            isDetailed ? 'text-xs leading-4' : 'text-sm leading-5',
            props.type === 'default' && !isDetailed && 'font-medium',
            props.completed && 'line-through',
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
