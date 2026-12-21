<script setup lang="ts">
import { ChevronDown, ChevronUp } from '@lucide/vue'
import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
} from '@/components/ui/number-field'

const modelValue = defineModel<number>({ required: true })

withDefaults(defineProps<{
  id?: string
  min?: number
  max?: number
  ariaLabel?: string
}>(), {
  id: undefined,
  min: 1,
  max: undefined,
  ariaLabel: 'Anzahl der Portionen',
})
</script>

<template>
  <NumberField
    :id="id"
    v-model="modelValue"
    :min="min"
    :max="max"
    :aria-label="ariaLabel"
    class="w-[78px]"
  >
    <NumberFieldContent
      class="flex h-8 overflow-hidden rounded-md border border-input bg-background shadow-xs"
    >
      <NumberFieldInput
        class="h-full w-[46px] rounded-none border-0 p-0 text-sm shadow-none focus-visible:ring-0"
      />

      <div class="flex w-8 shrink-0 flex-col border-l">
        <NumberFieldIncrement
          aria-label="Portion hinzufügen"
          class="static flex flex-1 translate-y-0 cursor-pointer items-center justify-center p-0 hover:bg-muted"
        >
          <ChevronUp class="size-3" />
        </NumberFieldIncrement>

        <NumberFieldDecrement
          aria-label="Portion entfernen"
          class="static flex flex-1 translate-y-0 cursor-pointer items-center justify-center p-0 hover:bg-muted"
        >
          <ChevronDown class="size-3" />
        </NumberFieldDecrement>
      </div>
    </NumberFieldContent>
  </NumberField>
</template>
