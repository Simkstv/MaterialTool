<script setup lang="ts">
import type { DialogContentEmits, DialogContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { ArrowRightToLine, ChevronLeft } from "@lucide/vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import {
  DialogClose,
  DialogContent,
  DialogPortal,
  injectDialogRootContext,
  useForwardPropsEmits,
} from "reka-ui"
import SheetOverlay from "./SheetOverlay.vue"
import { computed, ref } from "vue"
import { useBackGestureClose } from "@/composables/useBackGestureClose"
import { useAccessibleClass, useKeepHiddenDialog } from "@/composables/useOrganizationAccessGate"
import { useSheetSwipeToDismiss } from "@/composables/useSheetSwipeToDismiss"

interface SheetContentProps extends DialogContentProps {
  class?: HTMLAttributes["class"]
  side?: "top" | "right" | "bottom" | "left"
  variant?: "default" | "floating"
  showCloseButton?: boolean
  swipeToDismiss?: boolean
  backGestureClose?: boolean
}

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(defineProps<SheetContentProps>(), {
  side: "right",
  variant: "floating",
  showCloseButton: true,
  swipeToDismiss: true,
  backGestureClose: true,
})
const emits = defineEmits<DialogContentEmits>()

const delegatedProps = reactiveOmit(props, "class", "side", "variant", "showCloseButton", "swipeToDismiss", "backGestureClose")

const forwarded = useForwardPropsEmits(delegatedProps, emits)
const accessibleClass = useAccessibleClass()
const keepHidden = useKeepHiddenDialog()

const contentRef = ref<{ $el?: HTMLElement | null } | HTMLElement | null>(null)
const { open } = injectDialogRootContext()
const backGestureActive = computed(() => props.backGestureClose && open.value)

useBackGestureClose(undefined, backGestureActive)
useSheetSwipeToDismiss({
  target: contentRef,
  side: () => props.side,
  enabled: () => props.swipeToDismiss,
})
</script>

<template>
  <DialogPortal>
    <SheetOverlay />
    <DialogContent
      ref="contentRef"
      data-slot="sheet-content"
      @interact-outside="keepHidden"
      @escape-key-down="keepHidden"
      :data-side="side"
      :class="cn(
        'bg-background fixed z-50 flex flex-col gap-4 shadow-lg transition-none will-change-transform backface-hidden [contain:layout_style] data-[state=closed]:pointer-events-none',
        side === 'right' && (
          variant === 'floating'
            ? '[--sheet-offset-x:100%] md:[--sheet-offset-x:calc(100%+1.5rem)] inset-0 h-dvh w-screen rounded-none border-0 md:inset-y-3 md:right-3 md:left-auto md:h-[calc(100dvh-1.5rem)] md:w-[calc(100vw-1.5rem)] md:max-w-sm md:rounded-xl md:border md:border-border'
            : '[--sheet-offset-x:100%] inset-0 h-dvh w-screen border-0 md:inset-y-0 md:right-0 md:left-auto md:h-full md:w-3/4 md:max-w-sm md:border-l'
        ),
        side === 'left' && (
          variant === 'floating'
            ? '[--sheet-offset-x:-100%] md:[--sheet-offset-x:calc(-100%-1.5rem)] inset-0 h-dvh w-screen rounded-none border-0 md:inset-y-3 md:left-3 md:right-auto md:h-[calc(100dvh-1.5rem)] md:w-[calc(100vw-1.5rem)] md:max-w-sm md:rounded-xl md:border md:border-border'
            : '[--sheet-offset-x:-100%] inset-0 h-dvh w-screen border-0 md:inset-y-0 md:left-0 md:right-auto md:h-full md:w-3/4 md:max-w-sm md:border-r'
        ),
        side === 'top'
          && '[--sheet-offset-y:-100%] inset-x-0 top-0 h-auto border-b',
        side === 'bottom'
          && '[--sheet-offset-y:100%] inset-x-0 bottom-0 h-auto border-t',
        props.class, accessibleClass)"
      v-bind="{ ...$attrs, ...forwarded }"
    >
      <slot />

      <template v-if="showCloseButton">
        <DialogClose
          class="ring-offset-background focus:ring-ring data-[state=open]:bg-secondary absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 inline-flex size-9 items-center justify-center rounded-md opacity-80 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none md:hidden"
        >
          <ChevronLeft class="size-5" />
          <span class="sr-only">Zurück</span>
        </DialogClose>

        <DialogClose
          class="ring-offset-background focus:ring-ring data-[state=open]:bg-secondary absolute top-4 right-4 hidden items-center justify-center rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none md:inline-flex"
        >
          <ArrowRightToLine class="size-4" />
          <span class="sr-only">Schließen</span>
        </DialogClose>
      </template>
    </DialogContent>
  </DialogPortal>
</template>
