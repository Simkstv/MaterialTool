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
        ? 'inline-flex h-auto w-max items-center justify-start gap-0 rounded-none bg-transparent p-0'
        : 'bg-muted text-muted-foreground inline-flex h-12 w-fit items-center justify-center rounded-xl p-0.75 md:h-9 md:rounded-lg',
      props.class,
    )"
  >
    <slot />
  </TabsList>
</template>
