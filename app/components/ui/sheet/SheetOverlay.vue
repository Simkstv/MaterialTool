<script setup lang="ts">
import type { DialogOverlayProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { useAccessibleStyle } from "@/composables/useOrganizationAccessGate"
import { DialogOverlay } from "reka-ui"

const props = defineProps<DialogOverlayProps & { class?: HTMLAttributes["class"] }>()

const delegatedProps = reactiveOmit(props, "class")
const accessibleStyle = useAccessibleStyle()
</script>

<template>
  <DialogOverlay
    data-slot="sheet-overlay"
    :style="accessibleStyle"
    :class="cn('fixed inset-0 z-50 bg-black/32 transition-none will-change-[opacity] backface-hidden data-[state=closed]:pointer-events-none', props.class)"
    v-bind="delegatedProps"
  >
    <slot />
  </DialogOverlay>
</template>
