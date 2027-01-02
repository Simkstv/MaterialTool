<script setup lang="ts">
import type { SelectContentEmits, SelectContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { useAccessibleStyle } from "@/composables/useOrganizationAccessGate"
import {
  SelectContent,
  SelectPortal,
  SelectViewport,
  useForwardPropsEmits,
} from "reka-ui"
import MenuScrollContainer from "@/components/common/MenuScrollContainer.vue"

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(
  defineProps<SelectContentProps & { class?: HTMLAttributes["class"] }>(),
  {
    position: "popper",
  },
)
const emits = defineEmits<SelectContentEmits>()

const delegatedProps = reactiveOmit(props, "class")

const forwarded = useForwardPropsEmits(delegatedProps, emits)
const accessibleStyle = useAccessibleStyle()
</script>

<template>
  <SelectPortal>
    <SelectContent
      data-slot="select-content"
      :style="accessibleStyle"
      v-bind="{ ...$attrs, ...forwarded }"
      :class="cn(
        'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 relative z-50 max-h-[min(60dvh,var(--reka-select-content-available-height))] min-w-[10rem] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-xl border shadow-md md:max-h-[min(266px,var(--reka-select-content-available-height))] md:min-w-[8rem] md:max-w-none md:rounded-md',
        position === 'popper'
          && 'data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1',
        props.class,
      )
      "
    >
      <MenuScrollContainer
        available-height-var="--reka-select-content-available-height"
        :class="cn(position === 'popper' && 'w-full min-w-(--reka-select-trigger-width)')"
      >
        <SelectViewport class="p-0">
          <slot />
        </SelectViewport>
      </MenuScrollContainer>
    </SelectContent>
  </SelectPortal>
</template>
