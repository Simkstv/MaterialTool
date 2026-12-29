<script setup lang="ts">
import type { ProgressRootProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import {
  ProgressIndicator,
  ProgressRoot,
} from "reka-ui"

const props = withDefaults(
  defineProps<ProgressRootProps & {
    variant?: "default" | "success"
    size?: "default" | "sm" | "xs"
    class?: HTMLAttributes["class"]
  }>(),
  {
    modelValue: 0,
    variant: "default",
    size: "default",
  },
)

const delegatedProps = reactiveOmit(props, "class", "variant", "size")
</script>

<template>
  <ProgressRoot
    data-slot="progress"
    v-bind="delegatedProps"
    :class="
      cn(
        'relative w-full overflow-hidden rounded-full',
        props.size === 'xs' ? 'h-1' : props.size === 'sm' ? 'h-1.5' : 'h-2',
        props.variant === 'success' ? 'bg-foreground/10' : 'bg-primary/20',
        props.class,
      )
    "
  >
    <ProgressIndicator
      data-slot="progress-indicator"
      :class="
        cn(
          'h-full w-full flex-1 rounded-full transition-all duration-300 ease-out',
          props.variant === 'success' ? 'bg-brand-mint-solid' : 'bg-primary',
        )
      "
      :style="`transform: translateX(-${100 - (props.modelValue ?? 0)}%);`"
    />
  </ProgressRoot>
</template>
