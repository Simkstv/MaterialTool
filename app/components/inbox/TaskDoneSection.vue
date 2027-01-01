<script setup lang="ts">
import { ref } from 'vue'
import { ChevronDown } from '@lucide/vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

/** Erledigtes, zunächst eingeklappt */
const props = withDefaults(defineProps<{
  variant: InboxVariant
  count: number
  titleSize?: 'sm' | 'md'
}>(), {
  titleSize: 'sm',
})

const isOpen = ref(false)
</script>

<template>
  <Collapsible v-model:open="isOpen" class="flex flex-col gap-2">
    <CollapsibleTrigger as-child>
      <button
        type="button"
        :class="cn(
          'relative flex w-full items-center justify-between gap-2 rounded-sm text-left font-medium text-muted-foreground transition-colors before:absolute before:inset-x-0 before:-inset-y-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          props.titleSize === 'md' ? 'text-sm leading-5' : 'text-[13px] leading-[18px]',
        )"
      >
        Erledigt · {{ props.count }}
        <ChevronDown
          :class="cn('size-4 shrink-0 text-foreground transition-transform duration-150', isOpen && 'rotate-180')"
          aria-hidden="true"
        />
      </button>
    </CollapsibleTrigger>
    <CollapsibleContent>
      <InboxGroup :variant="props.variant">
        <slot />
      </InboxGroup>
    </CollapsibleContent>
  </Collapsible>
</template>
