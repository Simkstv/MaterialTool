<script setup lang="ts">
import QuantityStepper from '@/components/common/QuantityStepper.vue'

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
  <QuantityStepper
    :id="id"
    v-model="modelValue"
    :min="min"
    :max="max"
    :aria-label="ariaLabel"
    decrement-label="Portion entfernen"
    increment-label="Portion hinzufügen"
  />
</template>
