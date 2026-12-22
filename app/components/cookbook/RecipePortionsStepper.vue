<script setup lang="ts">
import { ChevronDown, ChevronUp, Minus, Plus } from '@lucide/vue'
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
    class="w-[134px] md:w-[78px]"
  >
    <NumberFieldContent
      class="flex h-11 overflow-hidden rounded-xl border border-input bg-background shadow-xs md:h-8 md:rounded-md"
    >
      <NumberFieldDecrement
        aria-label="Portion entfernen"
        class="static flex w-11 shrink-0 translate-y-0 cursor-pointer items-center justify-center border-r p-0 hover:bg-muted md:hidden"
      >
        <Minus class="size-4" />
      </NumberFieldDecrement>

      <NumberFieldInput
        class="h-full w-[46px] rounded-none border-0 p-0 text-sm shadow-none focus-visible:ring-0"
      />

      <NumberFieldIncrement
        aria-label="Portion hinzufügen"
        class="static flex w-11 shrink-0 translate-y-0 cursor-pointer items-center justify-center border-l p-0 hover:bg-muted md:hidden"
      >
        <Plus class="size-4" />
      </NumberFieldIncrement>

      <div class="hidden w-8 shrink-0 flex-col border-l md:flex">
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
