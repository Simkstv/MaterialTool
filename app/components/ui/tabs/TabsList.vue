<script setup lang="ts">
import type { TabsListProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { TabsList } from "reka-ui"

const props = withDefaults(
  defineProps<TabsListProps & {
    class?: HTMLAttributes["class"]
    variant?: "default" | "nav"
  }>(),
  {
    variant: "default",
  },
)

const delegatedProps = reactiveOmit(props, "class", "variant")
</script>

<template>
  <TabsList
    data-slot="tabs-list"
    v-bind="delegatedProps"
    :class="cn(
      props.variant === 'nav'
        ? 'inline-flex h-auto w-max items-center justify-start gap-0 rounded-none bg-transparent p-0 pb-2'
        : 'bg-muted text-muted-foreground inline-flex h-9 w-fit items-center justify-center rounded-lg p-0.75',
      props.class,
    )"
  >
    <slot />
  </TabsList>
</template>
