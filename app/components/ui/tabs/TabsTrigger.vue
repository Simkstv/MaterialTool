<script setup lang="ts">
import type { TabsTriggerProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { TabsTrigger, useForwardProps } from "reka-ui"

const props = withDefaults(
  defineProps<TabsTriggerProps & {
    class?: HTMLAttributes["class"]
    variant?: "default" | "nav"
    tone?: "default" | "indigo" | "mint" | "amber"
  }>(),
  {
    variant: "default",
    tone: "default",
  },
)

const delegatedProps = reactiveOmit(props, "class", "variant", "tone")

const forwardedProps = useForwardProps(delegatedProps)

const navToneClasses: Record<NonNullable<typeof props.tone>, string> = {
  default: "data-[state=active]:bg-secondary data-[state=active]:text-foreground dark:data-[state=active]:bg-secondary",
  indigo: "data-[state=active]:bg-brand-indigo data-[state=active]:text-brand-indigo-foreground dark:data-[state=active]:bg-brand-indigo dark:data-[state=active]:text-brand-indigo-foreground",
  mint: "data-[state=active]:bg-brand-mint data-[state=active]:text-brand-mint-foreground dark:data-[state=active]:bg-brand-mint dark:data-[state=active]:text-brand-mint-foreground",
  amber: "data-[state=active]:bg-brand-amber data-[state=active]:text-brand-amber-foreground dark:data-[state=active]:bg-brand-amber dark:data-[state=active]:text-brand-amber-foreground",
}
</script>

<template>
  <TabsTrigger
    data-slot="tabs-trigger"
    :class="cn(
      props.variant === 'nav'
        ? cn(
          `relative inline-flex h-9 flex-none cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 bg-transparent px-3 py-1 text-sm leading-5 font-medium whitespace-nowrap text-muted-foreground shadow-none before:absolute before:inset-x-0 before:-inset-y-1.5 hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring focus-visible:ring-3 focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-none md:h-8 md:rounded-md md:px-2.5 md:before:hidden [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
          navToneClasses[props.tone],
        )
        : `data-[state=active]:bg-background dark:data-[state=active]:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 text-foreground dark:text-muted-foreground inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:ring-3 focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
      props.class,
    )"
    v-bind="forwardedProps"
  >
    <slot />
  </TabsTrigger>
</template>
