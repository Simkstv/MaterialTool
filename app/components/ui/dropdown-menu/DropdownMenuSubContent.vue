<script setup lang="ts">
import type { DropdownMenuSubContentEmits, DropdownMenuSubContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { useAccessibleStyle } from "@/composables/useOrganizationAccessGate"
import {
  DropdownMenuSubContent,
  useForwardPropsEmits,
} from "reka-ui"
import MenuScrollContainer from "@/components/common/MenuScrollContainer.vue"

const props = defineProps<DropdownMenuSubContentProps & { class?: HTMLAttributes["class"] }>()
const emits = defineEmits<DropdownMenuSubContentEmits>()

const delegatedProps = reactiveOmit(props, "class")

const forwarded = useForwardPropsEmits(delegatedProps, emits)
const accessibleStyle = useAccessibleStyle()
</script>

<template>
  <DropdownMenuSubContent
    data-slot="dropdown-menu-sub-content"
    :style="accessibleStyle"
    v-bind="forwarded"
    :class="cn('bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 max-h-[min(60dvh,var(--reka-dropdown-menu-content-available-height))] min-w-[10rem] max-w-[min(calc(100vw-2.5rem),var(--reka-dropdown-menu-content-available-width))] origin-(--reka-dropdown-menu-content-transform-origin) overflow-hidden rounded-xl border p-0 shadow-lg md:max-h-[min(266px,var(--reka-dropdown-menu-content-available-height))] md:min-w-[8rem] md:max-w-(--reka-dropdown-menu-content-available-width) md:rounded-md', props.class)"
  >
    <MenuScrollContainer available-height-var="--reka-dropdown-menu-content-available-height">
      <slot />
    </MenuScrollContainer>
  </DropdownMenuSubContent>
</template>
