<script setup lang="ts">
import {
  CalendarDays,
  CalendarRange,
  ChevronRight,
  Plus,
} from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  getActionColorConfig,
  getActionIconComponent,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

interface ActionListItem {
  id: string
  title: string
  dateRange: string
  durationLabel: string
  statusLabel: string
  icon: ActionIconKey
  color: ActionColorKey
}

// TODO(backend): Echte Aktionsliste aus der API laden
const actions: ActionListItem[] = [
  {
    id: 'sommerlager-2027',
    title: 'Sommerlager',
    dateRange: '14.–27. Mai 2027',
    durationLabel: '14 Tage',
    statusLabel: 'In Planung',
    icon: 'tent',
    color: 'indigo',
  },
]
</script>

<template>
  <PageHeader title="Aktionen">
    <template #actions>
      <Button
        size="sm"
        class="hidden md:inline-flex"
        disabled
      >
        <Plus class="size-4" />
        Aktion anlegen
      </Button>
    </template>

    <div class="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-3">
      <NuxtLink
        v-for="action in actions"
        :key="action.id"
        :to="`/actions/${action.id}`"
        class="group flex flex-col gap-4 rounded-xl border border-border/10 bg-muted/60 p-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex min-w-0 items-center gap-3">
            <div
              :class="cn(
                'flex size-10 shrink-0 items-center justify-center rounded-lg',
                getActionColorConfig(action.color).badgeClass,
              )"
            >
              <component :is="getActionIconComponent(action.icon)" class="size-5 shrink-0" />
            </div>

            <div class="min-w-0">
              <h2 class="truncate text-base font-semibold leading-6 text-foreground">
                {{ action.title }}
              </h2>
              <p class="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <CalendarRange class="size-3.5 shrink-0" />
                <span>{{ action.dateRange }}</span>
              </p>
            </div>
          </div>

          <ChevronRight class="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
        </div>

        <div class="flex items-center justify-between gap-2 pt-1">
          <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarDays class="size-3.5 shrink-0" />
            <span>{{ action.durationLabel }}</span>
          </div>

          <Badge variant="secondary">
            {{ action.statusLabel }}
          </Badge>
        </div>
      </NuxtLink>
    </div>
  </PageHeader>
</template>
