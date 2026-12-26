<script setup lang="ts">
import { computed } from 'vue'
import { MapPin, Users } from '@lucide/vue'

import {
  formatTimeSummary,
  getAgendaBarClass,
  isActionInPlanning,
  type ActionItem,
} from '@/lib/actionsData'
import { getActionIconComponent } from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

const props = defineProps<{
  action: ActionItem
}>()

const iconComponent = computed(() => getActionIconComponent(props.action.icon))
const bannerClass = computed(() => getAgendaBarClass(props.action.color))
const inPlanning = computed(() => isActionInPlanning(props.action))
const timeSummary = computed(() => formatTimeSummary(props.action))
</script>

<template>
  <NuxtLink
    :to="`/actions/${props.action.id}`"
    class="group flex flex-col overflow-hidden rounded-xl border border-border/70 bg-card transition-all hover:border-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <!-- Zone 1: Soft-Banner Head (Was & Wann) -->
    <div
      :class="cn(
        'flex items-center justify-between gap-3 px-5 py-4 transition-colors',
        bannerClass,
      )"
    >
      <div class="flex min-w-0 items-center gap-3">
        <component
          :is="iconComponent"
          class="size-5 shrink-0 opacity-85"
        />
        <div class="min-w-0 space-y-0.5">
          <h3 class="truncate text-[15px] font-semibold leading-5">
            {{ props.action.title }}
          </h3>
          <p class="truncate text-xs font-medium leading-4 opacity-70">
            {{ timeSummary }}
          </p>
        </div>
      </div>

      <span
        v-if="inPlanning"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium leading-4 text-foreground"
      >
        <span class="size-1.5 rounded-full bg-status-out-dot" aria-hidden="true" />
        In Planung
      </span>
    </div>

    <!-- Zone 2: Body (Wo & Wer — semantisch gruppiert, muted, großzügiger Weißraum) -->
    <div class="flex flex-col gap-2.5 px-5 py-4 text-[13px] font-normal leading-[18px] text-muted-foreground">
      <div class="flex items-center gap-2.5">
        <MapPin class="size-3.5 shrink-0 text-muted-foreground/75" />
        <span class="truncate">{{ props.action.location }}</span>
      </div>
      <div class="flex items-center gap-2.5">
        <Users class="size-3.5 shrink-0 text-muted-foreground/75" />
        <span class="truncate">{{ props.action.scope }} · {{ props.action.participantsLabel }}</span>
      </div>
    </div>
  </NuxtLink>
</template>
