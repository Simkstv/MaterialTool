<script setup lang="ts">
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  variant: InboxVariant
  /** Ohne Titel nur die Liste */
  title?: string
  highlighted?: boolean
  /** `md` = 14 px, innerhalb einer Aktion */
  titleSize?: 'sm' | 'md'
  /** Nur die Überschrift; die Listen liegen im Slot */
  bare?: boolean
}>(), {
  title: undefined,
  highlighted: false,
  titleSize: 'sm',
  bare: false,
})
</script>

<template>
  <section class="flex flex-col gap-2">
    <h2
      v-if="props.title"
      :class="cn(
        'font-medium',
        props.titleSize === 'md' ? 'text-sm leading-5' : 'text-[13px] leading-[18px]',
        props.highlighted ? 'text-foreground' : 'text-muted-foreground',
      )"
    >
      {{ props.title }}
    </h2>

    <slot v-if="props.bare" />
    <MobileListWrapper v-else-if="props.variant === 'mobile'">
      <slot />
    </MobileListWrapper>
    <div v-else class="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border">
      <slot />
    </div>
  </section>
</template>
