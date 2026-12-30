<script setup lang="ts">
import { NuxtLink } from '#components'
import {
  CheckCircle2,
  CookingPot,
  Package,
  Tent,
  UserPlus,
} from '@lucide/vue'
import { Separator } from '@/components/ui/separator'
import ScrollFadeArea from '@/components/common/ScrollFadeArea.vue'
import { cn } from '@/lib/utils'

export type DashboardNewsKind = 'recipe' | 'material' | 'action' | 'signup' | 'todo'

export interface DashboardNewsItem {
  id: string
  kind: DashboardNewsKind
  actor: string
  verb: string
  subject: string
  areaLabel: string
  timeLabel: string
  to?: string
}

defineProps<{
  items: DashboardNewsItem[]
}>()

const kindMeta: Record<DashboardNewsKind, { icon: typeof Tent, boxClass: string }> = {
  recipe: {
    icon: CookingPot,
    boxClass: 'bg-brand-mint text-brand-mint-foreground',
  },
  material: {
    icon: Package,
    boxClass: 'bg-secondary text-secondary-foreground',
  },
  action: {
    icon: Tent,
    boxClass: 'bg-brand-indigo text-brand-indigo-foreground',
  },
  signup: {
    icon: UserPlus,
    boxClass: 'bg-brand-amber text-brand-amber-foreground',
  },
  todo: {
    icon: CheckCircle2,
    boxClass: 'bg-brand-mint text-brand-mint-foreground',
  },
}
</script>

<template>
  <section class="flex h-full min-h-[280px] flex-col overflow-hidden rounded-xl border border-border bg-background pt-5">
    <div class="flex shrink-0 items-center justify-between gap-3 px-5 pb-2">
      <h2 class="text-base font-semibold leading-6 text-foreground">
        Neuigkeiten
      </h2>
    </div>

    <ScrollFadeArea
      v-if="items.length > 0"
      content-class="px-5 pb-2"
    >
      <template
        v-for="(item, idx) in items"
        :key="item.id"
      >
        <Separator v-if="idx > 0" class="shrink-0" />

        <component
          :is="item.to ? NuxtLink : 'div'"
          :to="item.to"
          :class="cn(
            'flex items-start gap-3.5 py-4 transition-colors',
            item.to && 'hover:opacity-80',
          )"
        >
          <span
            :class="cn(
              'flex size-8 shrink-0 items-center justify-center rounded-lg',
              kindMeta[item.kind].boxClass,
            )"
            aria-hidden="true"
          >
            <component :is="kindMeta[item.kind].icon" class="size-4" />
          </span>

          <div class="flex min-w-0 flex-1 flex-col gap-1.5">
            <p class="text-sm leading-5 text-foreground">
              <span class="font-semibold">{{ item.actor }}</span>
              {{ ' ' }}{{ item.verb }}<template v-if="item.subject">{{ ' ' }}<span class="font-medium">{{ item.subject }}</span></template>
            </p>

            <div class="flex items-center gap-2">
              <span class="inline-flex items-center rounded-[5px] bg-secondary px-2 py-0.5 text-[11px] font-medium leading-3.5 text-muted-foreground">
                {{ item.areaLabel }}
              </span>
              <span class="text-xs leading-4 text-muted-foreground">
                {{ item.timeLabel }}
              </span>
            </div>
          </div>
        </component>
      </template>
    </ScrollFadeArea>

    <div
      v-else
      class="flex flex-1 flex-col items-center justify-center gap-1 py-8 text-center"
    >
      <p class="text-[13px] font-medium text-foreground">
        Noch ruhig hier
      </p>
      <p class="text-xs text-muted-foreground">
        Neue Aktivitäten im Stamm erscheinen hier.
      </p>
    </div>
  </section>
</template>
