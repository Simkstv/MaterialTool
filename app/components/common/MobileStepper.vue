<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { Minus, Plus } from '@lucide/vue'
import { cn } from '@/lib/utils'

const modelValue = defineModel<number>({ required: true })

const props = withDefaults(defineProps<{
  min?: number
  max?: number
  suffix?: string
  ariaLabel?: string
  decrementLabel?: string
  incrementLabel?: string
  disabled?: boolean
  class?: HTMLAttributes['class']
}>(), {
  min: 1,
  max: undefined,
  suffix: undefined,
  ariaLabel: 'Menge',
  decrementLabel: 'Verringern',
  incrementLabel: 'Erhöhen',
  disabled: false,
  class: undefined,
})

function decrement() {
  if (props.disabled || modelValue.value <= props.min) return
  modelValue.value -= 1
}

function increment() {
  if (props.disabled || (props.max !== undefined && modelValue.value >= props.max)) return
  modelValue.value += 1
}
</script>

<template>
  <div
    role="group"
    :aria-label="props.ariaLabel"
    :class="cn(
      'inline-flex h-11 shrink-0 items-center gap-1 rounded-lg bg-secondary px-0.5',
      props.class,
    )"
  >
    <button
      type="button"
      :aria-label="props.decrementLabel"
      :disabled="props.disabled || modelValue <= props.min"
      class="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors hover:bg-background/50 active:bg-background/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
      @click="decrement"
    >
      <Minus
        class="size-[18px]"
        aria-hidden="true"
      />
    </button>

    <span class="min-w-8 px-2 text-center text-sm font-semibold leading-5 tabular-nums text-foreground">
      {{ modelValue }}{{ props.suffix ? ` ${props.suffix}` : '' }}
    </span>

    <button
      type="button"
      :aria-label="props.incrementLabel"
      :disabled="props.disabled || (props.max !== undefined && modelValue >= props.max)"
      class="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors hover:bg-background/50 active:bg-background/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
      @click="increment"
    >
      <Plus
        class="size-[18px]"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
