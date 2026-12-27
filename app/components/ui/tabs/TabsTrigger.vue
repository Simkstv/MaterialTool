<script setup lang="ts">
import type { TabsTriggerProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { TabsTrigger, useForwardProps } from "reka-ui"
import { inject, ref } from "vue"
import { TABS_INDICATOR_READY_KEY } from "./context"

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

const isIndicatorReady = inject(TABS_INDICATOR_READY_KEY, ref(false))

const navToneClasses: Record<NonNullable<typeof props.tone>, string> = {
  default: "data-[state=active]:bg-secondary data-[state=active]:text-foreground dark:data-[state=active]:bg-secondary",
  indigo: "data-[state=active]:bg-brand-indigo data-[state=active]:text-brand-indigo-foreground dark:data-[state=active]:bg-brand-indigo dark:data-[state=active]:text-brand-indigo-foreground",
  mint: "data-[state=active]:bg-brand-mint data-[state=active]:text-brand-mint-foreground dark:data-[state=active]:bg-brand-mint dark:data-[state=active]:text-brand-mint-foreground",
  amber: "data-[state=active]:bg-brand-amber data-[state=active]:text-brand-amber-foreground dark:data-[state=active]:bg-brand-amber dark:data-[state=active]:text-brand-amber-foreground",
}

const navToneTextClasses: Record<NonNullable<typeof props.tone>, string> = {
  default: "data-[state=active]:text-foreground",
  indigo: "data-[state=active]:text-brand-indigo-foreground dark:data-[state=active]:text-brand-indigo-foreground",
  mint: "data-[state=active]:text-brand-mint-foreground dark:data-[state=active]:text-brand-mint-foreground",
  amber: "data-[state=active]:text-brand-amber-foreground dark:data-[state=active]:text-brand-amber-foreground",
}
</script>

<template>
  <TabsTrigger
    data-slot="tabs-trigger"
    :data-tone="props.tone"
    :class="cn(
      props.variant === 'nav'
        ? cn(
          `relative z-10 inline-flex h-9 flex-none cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 bg-transparent px-3 py-1 text-sm leading-5 font-medium whitespace-nowrap text-muted-foreground shadow-none transition-colors duration-150 before:absolute before:inset-x-0 before:-inset-y-1.5 hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring focus-visible:ring-3 focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-none md:h-8 md:rounded-md md:px-2.5 md:before:hidden [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
          isIndicatorReady ? navToneTextClasses[props.tone] : navToneClasses[props.tone],
        )
        : cn(
          `relative z-10 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring text-foreground dark:text-muted-foreground data-[state=active]:text-foreground dark:data-[state=active]:text-foreground inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] duration-150 focus-visible:ring-3 focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
          !isIndicatorReady && `data-[state=active]:bg-background data-[state=active]:shadow-sm dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30`,
        ),
      props.class,
    )"
    v-bind="forwardedProps"
  >
    <slot />
  </TabsTrigger>
</template>
