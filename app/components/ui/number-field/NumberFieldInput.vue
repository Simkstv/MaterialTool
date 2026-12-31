<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { cn } from "cn"
import { NumberFieldInput } from "reka-ui"

const props = defineProps<{
  class?: HTMLAttributes["class"]
}>()
</script>

<template>
  <NumberFieldInput
    data-slot="input"
    :class="cn('flex h-9 w-full rounded-md border border-input bg-transparent py-1 text-sm text-center shadow-sm transition-colors placeholder:text-muted-foreground outline-none focus-visible:field-focus disabled:cursor-not-allowed disabled:opacity-50', props.class)"
  />
</template>
