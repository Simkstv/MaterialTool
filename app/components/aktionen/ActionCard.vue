<script setup lang="ts">
import { computed } from 'vue'

import { useActionTransition } from '@/composables/useActionTransition'
import {
  formatDateRange,
  formatDurationLabel,
  getAgendaBarClass,
  isActionInPlanning,
  type ActionItem,
} from '@/lib/actionsData'
import { getActionIconComponent } from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  action: ActionItem
  size?: 'default' | 'compact'
  disableTransition?: boolean
}>(), {
  size: 'default',
  disableTransition: false,
})

const {
  setTransitionActionId,
  getCardContainerTransitionStyle,
  getCardIconTransitionStyle,
  getCardTitleTransitionStyle,
} = useActionTransition()

const isCompact = computed(() => props.size === 'compact')
const iconComponent = computed(() => getActionIconComponent(props.action.icon))
const bannerClass = computed(() => getAgendaBarClass(props.action.color))
const inPlanning = computed(() => isActionInPlanning(props.action))
const dateRange = computed(() => formatDateRange(props.action))
</script>

<template>
  <NuxtLink
    :to="`/actions/${props.action.id}`"
    :class="cn(
      'group flex flex-col justify-between overflow-hidden rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      isCompact
        ? 'h-full w-full gap-2.5 p-3.5'
        : 'min-h-[168px] gap-4 p-5 sm:aspect-[1.68/1]',
      bannerClass,
    )"
    :style="props.disableTransition ? undefined : getCardContainerTransitionStyle(props.action.id)"
    @click="!props.disableTransition && setTransitionActionId(props.action.id, props.action.color)"
  >
    <!-- Top: Icon + optional status pill, then large title & location -->
    <div :class="isCompact ? 'space-y-1.5' : 'space-y-2.5'">
      <div class="flex items-start justify-between gap-2">
        <span
          class="flex shrink-0 items-center justify-center"
          :style="props.disableTransition ? undefined : getCardIconTransitionStyle(props.action.id)"
          aria-hidden="true"
        >
          <component
            :is="iconComponent"
            :class="cn('shrink-0 opacity-80', isCompact ? 'size-4' : 'size-5')"
          />
        </span>

        <span
          v-if="inPlanning"
          :class="cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full bg-background/90 px-2 py-0.5 font-medium leading-4 text-foreground',
            isCompact ? 'text-[10px]' : 'text-[11px]',
          )"
        >
          <span class="size-1.5 rounded-full bg-status-out-dot" aria-hidden="true" />
          {{ isCompact ? 'Planung' : 'In Planung' }}
        </span>
      </div>

      <div class="space-y-0.5">
        <h3
          :class="cn(
            'line-clamp-2 font-semibold tracking-tight',
            isCompact ? 'text-[15px] leading-5' : 'text-[22px] leading-7',
          )"
          :style="props.disableTransition ? undefined : getCardTitleTransitionStyle(props.action.id)"
        >
          {{ props.action.title }}
        </h3>
        <p :class="cn('truncate font-medium opacity-70', isCompact ? 'text-[11px] leading-4' : 'text-xs leading-4')">
          {{ props.action.location }} · {{ formatDurationLabel(props.action) }}
        </p>
      </div>
    </div>

    <!-- Footer: Date left, scope & participants right -->
    <div
      :class="cn(
        'flex items-center justify-between gap-2 font-semibold leading-4 opacity-80 tabular-nums',
        isCompact ? 'text-[11px]' : 'text-xs',
      )"
    >
      <span class="truncate">{{ dateRange }}</span>
      <span class="shrink-0">{{ props.action.scope }} · {{ props.action.participantsLabel }}</span>
    </div>
  </NuxtLink>
</template>
