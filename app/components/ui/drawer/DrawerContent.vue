<script lang="ts" setup>
import type { DrawerContentEmits, DrawerContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import {
  DrawerContent,
  DrawerHandle,
  DrawerPortal,
  injectDrawerRootContext,
  useForwardPropsEmits,
} from "reka-ui"
import DrawerOverlay from "./DrawerOverlay.vue"
import { useBackGestureClose } from "@/composables/useBackGestureClose"
import { useAccessibleClass, useKeepHiddenDialog } from "@/composables/useOrganizationAccessGate"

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
const accessibleClass = useAccessibleClass()
const keepHidden = useKeepHiddenDialog()

const { open } = injectDrawerRootContext()
useBackGestureClose(undefined, open)
</script>

<template>
  <DrawerPortal>
    <DrawerOverlay v-if="showOverlay" />
    <DrawerContent
      data-slot="drawer-content"
      @interact-outside="keepHidden"
      @escape-key-down="keepHidden"
      v-bind="{ ...$attrs, ...forwarded }"
      :class="cn(
        'group/drawer-content bg-popover text-popover-foreground fixed z-50 flex h-auto flex-col',
        'will-change-transform backface-hidden [contain:layout_style] transform-[translate3d(var(--drawer-swipe-movement-x,0px),var(--drawer-swipe-movement-y,0px),0)]',
        // Bottom-Sheets folgen dem Finger nur nach unten, nie über die Ruheposition hinaus
        'data-[swipe-direction=down]:transform-[translate3d(0,max(0px,var(--drawer-swipe-movement-y,0px)),0)]',
        'transition-none data-swiping:select-none data-[state=closed]:pointer-events-none',
        'data-[swipe-direction=up]:[--sheet-offset-y:-100%] data-[swipe-direction=up]:inset-x-0 data-[swipe-direction=up]:top-0 data-[swipe-direction=up]:mx-auto data-[swipe-direction=up]:mb-24 data-[swipe-direction=up]:max-h-[calc(100dvh-72px)] data-[swipe-direction=up]:w-full data-[swipe-direction=up]:max-w-[640px] data-[swipe-direction=up]:rounded-b-[28px]',
        'data-[swipe-direction=down]:[--sheet-offset-y:100%] data-[swipe-direction=down]:inset-x-0 data-[swipe-direction=down]:bottom-0 data-[swipe-direction=down]:mx-auto data-[swipe-direction=down]:mt-0 data-[swipe-direction=down]:max-h-[calc(100dvh-72px)] data-[swipe-direction=down]:w-full data-[swipe-direction=down]:max-w-[640px] data-[swipe-direction=down]:rounded-t-[28px] data-[swipe-direction=down]:shadow-[0_-4px_24px_rgb(0_0_0/0.12)] data-[swipe-direction=down]:dark:border-t data-[swipe-direction=down]:dark:border-border data-[swipe-direction=down]:dark:shadow-[0_-4px_24px_rgb(0_0_0/0.4)]',
        'data-[swipe-direction=right]:[--sheet-offset-x:100%] data-[swipe-direction=right]:inset-y-0 data-[swipe-direction=right]:right-0 data-[swipe-direction=right]:w-3/4 data-[swipe-direction=right]:sm:max-w-sm',
        'data-[swipe-direction=left]:[--sheet-offset-x:-100%] data-[swipe-direction=left]:inset-y-0 data-[swipe-direction=left]:left-0 data-[swipe-direction=left]:w-3/4 data-[swipe-direction=left]:sm:max-w-sm',
        props.class, accessibleClass,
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
