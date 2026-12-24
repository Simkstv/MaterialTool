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
  useForwardPropsEmits,
} from "reka-ui"
import SheetOverlay from "./SheetOverlay.vue"
import { useBackGestureClose } from "@/composables/useBackGestureClose"

interface SheetContentProps extends DialogContentProps {
  class?: HTMLAttributes["class"]
  side?: "top" | "right" | "bottom" | "left"
  variant?: "default" | "floating"
  showCloseButton?: boolean
}

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(defineProps<SheetContentProps>(), {
  side: "right",
  variant: "floating",
  showCloseButton: true,
})
const emits = defineEmits<DialogContentEmits>()

const delegatedProps = reactiveOmit(props, "class", "side", "variant", "showCloseButton")

const forwarded = useForwardPropsEmits(delegatedProps, emits)

useBackGestureClose()
</script>

<template>
  <DialogPortal>
    <SheetOverlay />
    <DialogContent
      data-slot="sheet-content"
      :class="cn(
        'bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fill-mode-forwards fixed z-50 flex flex-col gap-4 shadow-lg will-change-transform backface-hidden [contain:layout_style] data-[state=closed]:duration-200 data-[state=open]:duration-300 data-[state=open]:ease-[cubic-bezier(0.32,0.72,0,1)] data-[state=closed]:ease-in',
        side === 'right' && (
          variant === 'floating'
            ? 'data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right md:data-[state=closed]:slide-out-to-right-[calc(100%+1.5rem)] md:data-[state=open]:slide-in-from-right-[calc(100%+1.5rem)] inset-0 h-dvh w-screen rounded-none border-0 md:inset-y-3 md:right-3 md:left-auto md:h-[calc(100dvh-1.5rem)] md:w-[calc(100vw-1.5rem)] md:max-w-sm md:rounded-xl md:border md:border-border'
            : 'data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right inset-0 h-dvh w-screen border-0 md:inset-y-0 md:right-0 md:left-auto md:h-full md:w-3/4 md:max-w-sm md:border-l'
        ),
        side === 'left' && (
          variant === 'floating'
            ? 'data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left md:data-[state=closed]:slide-out-to-left-[calc(100%+1.5rem)] md:data-[state=open]:slide-in-from-left-[calc(100%+1.5rem)] inset-0 h-dvh w-screen rounded-none border-0 md:inset-y-3 md:left-3 md:right-auto md:h-[calc(100dvh-1.5rem)] md:w-[calc(100vw-1.5rem)] md:max-w-sm md:rounded-xl md:border md:border-border'
            : 'data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left inset-0 h-dvh w-screen border-0 md:inset-y-0 md:left-0 md:right-auto md:h-full md:w-3/4 md:max-w-sm md:border-r'
        ),
        side === 'top'
          && 'data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top inset-x-0 top-0 h-auto border-b',
        side === 'bottom'
          && 'data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom inset-x-0 bottom-0 h-auto border-t',
        props.class)"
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
