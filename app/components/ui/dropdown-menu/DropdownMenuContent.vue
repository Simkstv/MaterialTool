<script setup lang="ts">
import type { DropdownMenuContentEmits, DropdownMenuContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { useAccessibleStyle } from "@/composables/useOrganizationAccessGate"
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  useForwardPropsEmits,
} from "reka-ui"
import MenuScrollContainer from "@/components/common/MenuScrollContainer.vue"

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(
  defineProps<DropdownMenuContentProps & { class?: HTMLAttributes["class"] }>(),
  {
    sideOffset: 4,
    collisionPadding: 20,
  },
)
const emits = defineEmits<DropdownMenuContentEmits>()

const delegatedProps = reactiveOmit(props, "class")

const forwarded = useForwardPropsEmits(delegatedProps, emits)
const accessibleStyle = useAccessibleStyle()
</script>

<template>
  <DropdownMenuPortal>
    <DropdownMenuContent
      data-slot="dropdown-menu-content"
      :style="accessibleStyle"
      v-bind="{ ...$attrs, ...forwarded }"
      :class="cn('bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 max-h-[min(60dvh,var(--reka-dropdown-menu-content-available-height))] min-w-[10rem] max-w-[calc(100vw-2.5rem)] origin-(--reka-dropdown-menu-content-transform-origin) overflow-hidden rounded-xl border p-0 shadow-md md:max-h-[min(266px,var(--reka-dropdown-menu-content-available-height))] md:min-w-[8rem] md:max-w-none md:rounded-md', props.class)"
    >
      <MenuScrollContainer available-height-var="--reka-dropdown-menu-content-available-height">
        <slot />
      </MenuScrollContainer>
    </DropdownMenuContent>
  </DropdownMenuPortal>
</template>
