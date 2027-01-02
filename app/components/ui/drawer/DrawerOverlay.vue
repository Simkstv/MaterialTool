<script lang="ts" setup>
import type { DrawerOverlayProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { useAccessibleClass } from "@/composables/useOrganizationAccessGate"
import { DrawerOverlay } from "reka-ui"

const props = defineProps<DrawerOverlayProps & { class?: HTMLAttributes["class"] }>()

const delegatedProps = reactiveOmit(props, "class")
const accessibleClass = useAccessibleClass()
</script>

<template>
  <DrawerOverlay
    data-slot="drawer-overlay"
    v-bind="delegatedProps"
    :class="cn('fixed inset-0 z-50 bg-black/32 transition-none will-change-[opacity] backface-hidden data-[state=closed]:pointer-events-none', props.class, accessibleClass)"
  />
</template>
