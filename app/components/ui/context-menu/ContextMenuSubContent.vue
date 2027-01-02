<script setup lang="ts">
import type { DropdownMenuSubContentEmits, DropdownMenuSubContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { useAccessibleClass } from "@/composables/useOrganizationAccessGate"
import {
  ContextMenuSubContent,
  useForwardPropsEmits,
} from "reka-ui"
import MenuScrollContainer from "@/components/common/MenuScrollContainer.vue"

const props = defineProps<DropdownMenuSubContentProps & { class?: HTMLAttributes["class"] }>()
const emits = defineEmits<DropdownMenuSubContentEmits>()

const delegatedProps = reactiveOmit(props, "class")

const forwarded = useForwardPropsEmits(delegatedProps, emits)
const accessibleClass = useAccessibleClass()
</script>

<template>
  <ContextMenuSubContent
    data-slot="context-menu-sub-content"
    v-bind="forwarded"
    :class="
      cn(
        'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 max-h-[min(60dvh,var(--reka-context-menu-content-available-height))] min-w-[10rem] max-w-[calc(100vw-2.5rem)] origin-(--reka-context-menu-content-transform-origin) overflow-hidden rounded-xl border p-0 shadow-lg md:max-h-[min(266px,var(--reka-context-menu-content-available-height))] md:min-w-[8rem] md:max-w-none md:rounded-md',
        props.class, accessibleClass,
      )
    "
  >
    <MenuScrollContainer available-height-var="--reka-context-menu-content-available-height">
      <slot />
    </MenuScrollContainer>
  </ContextMenuSubContent>
</template>
