<script lang="ts" setup>
import type { DrawerContentEmits, DrawerContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import {
  DrawerContent,
  DrawerHandle,
  DrawerPortal,
  useForwardPropsEmits,
} from "reka-ui"
import DrawerOverlay from "./DrawerOverlay.vue"
import { useBackGestureClose } from "@/composables/useBackGestureClose"

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(defineProps<DrawerContentProps & { class?: HTMLAttributes["class"], showOverlay?: boolean, showHandle?: boolean }>(), {
  showOverlay: true,
  showHandle: true,
})
const emits = defineEmits<DrawerContentEmits>()

const delegatedProps = reactiveOmit(props, "class", "showOverlay", "showHandle")

const forwarded = useForwardPropsEmits(delegatedProps, emits)

useBackGestureClose()
</script>

<template>
  <DrawerPortal>
    <DrawerOverlay v-if="showOverlay" />
    <DrawerContent
      data-slot="drawer-content"
      v-bind="{ ...$attrs, ...forwarded }"
      :class="cn(
        'group/drawer-content bg-popover text-popover-foreground fixed z-50 flex h-auto flex-col',
        'will-change-transform transform-[translate3d(var(--drawer-swipe-movement-x,0px),var(--drawer-swipe-movement-y,0px),0)]',
        'transition-none data-swiping:select-none',
        'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:duration-300 data-[state=closed]:duration-150 data-[state=open]:ease-[cubic-bezier(0.32,0.72,0,1)] data-[state=closed]:ease-[cubic-bezier(0.32,0.72,0,1)] data-[state=closed]:fill-mode-forwards',
        'data-[swipe-direction=up]:inset-x-0 data-[swipe-direction=up]:top-0 data-[swipe-direction=up]:mx-auto data-[swipe-direction=up]:mb-24 data-[swipe-direction=up]:max-h-[calc(100dvh-72px)] data-[swipe-direction=up]:w-full data-[swipe-direction=up]:max-w-[640px] data-[swipe-direction=up]:rounded-b-[28px] data-[swipe-direction=up]:data-[state=open]:slide-in-from-top data-[swipe-direction=up]:data-[state=closed]:slide-out-to-top',
        'data-[swipe-direction=down]:inset-x-0 data-[swipe-direction=down]:bottom-0 data-[swipe-direction=down]:mx-auto data-[swipe-direction=down]:mt-0 data-[swipe-direction=down]:max-h-[calc(100dvh-72px)] data-[swipe-direction=down]:w-full data-[swipe-direction=down]:max-w-[640px] data-[swipe-direction=down]:rounded-t-[28px] data-[swipe-direction=down]:shadow-[0_-4px_24px_rgb(0_0_0/0.12)] data-[swipe-direction=down]:dark:border-t data-[swipe-direction=down]:dark:border-border data-[swipe-direction=down]:dark:shadow-[0_-4px_24px_rgb(0_0_0/0.4)] data-[swipe-direction=down]:data-[state=open]:slide-in-from-bottom data-[swipe-direction=down]:data-[state=closed]:slide-out-to-bottom',
        'data-[swipe-direction=right]:inset-y-0 data-[swipe-direction=right]:right-0 data-[swipe-direction=right]:w-3/4 data-[swipe-direction=right]:sm:max-w-sm data-[swipe-direction=right]:data-[state=open]:slide-in-from-right data-[swipe-direction=right]:data-[state=closed]:slide-out-to-right',
        'data-[swipe-direction=left]:inset-y-0 data-[swipe-direction=left]:left-0 data-[swipe-direction=left]:w-3/4 data-[swipe-direction=left]:sm:max-w-sm data-[swipe-direction=left]:data-[state=open]:slide-in-from-left data-[swipe-direction=left]:data-[state=closed]:slide-out-to-left',
        props.class,
      )"
    >
      <DrawerHandle
        v-if="showHandle"
        class="bg-muted-foreground/40 relative mx-auto mt-[22px] hidden h-1 w-8 shrink-0 rounded-full before:absolute before:-inset-x-8 before:-inset-y-[22px] before:content-[''] group-data-[swipe-direction=down]/drawer-content:block"
      />
      <slot />
    </DrawerContent>
  </DrawerPortal>
</template>
