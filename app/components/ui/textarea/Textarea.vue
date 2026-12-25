<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { useVModel } from "@vueuse/core"
import { cn } from "cn"

const props = defineProps<{
  class?: HTMLAttributes["class"]
  defaultValue?: string | number
  modelValue?: string | number
}>()

const emits = defineEmits<{
  (e: "update:modelValue", payload: string | number): void
}>()

const modelValue = useVModel(props, "modelValue", emits, {
  passive: true,
  defaultValue: props.defaultValue,
})
</script>

<template>
  <textarea
    v-model="modelValue"
    data-slot="textarea"
    :class="cn('border-input placeholder:text-muted-foreground focus-visible:border-foreground/40 md:focus-visible:border-ring md:focus-visible:ring-ring/50 md:focus-visible:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-16 w-full rounded-xl border-[1.5px] bg-transparent px-3.5 py-2.5 text-base shadow-xs transition-[color,border-color,box-shadow] duration-150 ease-out outline-none disabled:cursor-not-allowed disabled:opacity-50 md:rounded-md md:border md:px-3 md:py-2 md:text-sm', props.class)"
  />
</template>
