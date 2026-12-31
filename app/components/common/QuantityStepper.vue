<script setup lang="ts">
import { ChevronDown, ChevronUp, Minus, Plus } from '@lucide/vue'
import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
} from '@/components/ui/number-field'
import { cn } from '@/lib/utils'

const modelValue = defineModel<number>({ required: true })

withDefaults(defineProps<{
  id?: string
  min?: number
  max?: number
  ariaLabel?: string
  decrementLabel?: string
  incrementLabel?: string
  fullWidth?: boolean
}>(), {
  id: undefined,
  min: 1,
  max: undefined,
  ariaLabel: 'Menge',
  decrementLabel: 'Verringern',
  incrementLabel: 'Erhöhen',
  fullWidth: false,
})
</script>

<template>
  <NumberField
    :id="id"
    v-model="modelValue"
    :min="min"
    :max="max"
    :focus-on-change="false"
    :aria-label="ariaLabel"
    :class="fullWidth ? 'w-full' : 'w-[142px] md:w-[78px]'"
  >
    <NumberFieldContent
      :class="cn(
        'flex overflow-hidden border border-input bg-background shadow-xs has-[input:focus-visible]:field-focus',
        fullWidth
          ? 'h-9 rounded-md'
          : 'h-12 rounded-xl md:h-8 md:rounded-md',
      )"
    >
      <NumberFieldDecrement
        :aria-label="decrementLabel"
        :class="cn(
          'static flex shrink-0 translate-y-0 cursor-pointer items-center justify-center border-r p-0 hover:bg-muted',
          fullWidth ? 'hidden' : 'w-12 md:hidden',
        )"
      >
        <Minus class="size-4" />
      </NumberFieldDecrement>

      <NumberFieldInput
        :class="cn(
          'h-full rounded-none border-0 p-0 text-sm tabular-nums shadow-none [--field-focus-width:0px]',
          fullWidth ? 'min-w-0 flex-1 px-3 text-left' : 'w-[46px]',
        )"
      />

      <NumberFieldIncrement
        :aria-label="incrementLabel"
        :class="cn(
          'static flex shrink-0 translate-y-0 cursor-pointer items-center justify-center border-l p-0 hover:bg-muted',
          fullWidth ? 'hidden' : 'w-12 md:hidden',
        )"
      >
        <Plus class="size-4" />
      </NumberFieldIncrement>

      <div
        :class="cn(
          'w-8 shrink-0 flex-col border-l',
          fullWidth ? 'flex' : 'hidden md:flex',
        )"
      >
        <NumberFieldIncrement
          :aria-label="incrementLabel"
          class="static flex flex-1 translate-y-0 cursor-pointer items-center justify-center p-0 hover:bg-muted"
        >
          <ChevronUp class="size-3" />
        </NumberFieldIncrement>

        <NumberFieldDecrement
          :aria-label="decrementLabel"
          class="static flex flex-1 translate-y-0 cursor-pointer items-center justify-center p-0 hover:bg-muted"
        >
          <ChevronDown class="size-3" />
        </NumberFieldDecrement>
      </div>
    </NumberFieldContent>
  </NumberField>
</template>
