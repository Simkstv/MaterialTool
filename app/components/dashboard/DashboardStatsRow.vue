<script setup lang="ts">
import { computed } from 'vue'
import { getActionMonthIndex, getDurationDays, type ActionItem } from '@/lib/actionsData'

const props = defineProps<{
  pastActions: ActionItem[]
  upcomingActions: ActionItem[]
  totalPastDays: number
  nextActionValue: string
  nextActionSub: string
  daysUntilNext: number | null
}>()

// 1. Sleek 12×4 GitHub-style contribution heatmap (real action months mapped onto columns 0..11)
const heatmapCells = computed(() => {
  const cols = 12
  const rows = 4
  const cells: { key: string, level: 'past' | 'upcoming' | 'soft' | 'empty' }[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hasPast = props.pastActions.some(a => getActionMonthIndex(a) === c)
      const hasUpcoming = props.upcomingActions.some(a => getActionMonthIndex(a) === c)
      let level: 'past' | 'upcoming' | 'soft' | 'empty' = 'empty'
      if (hasPast) {
        level = r >= 1 && r <= 2 ? 'past' : 'soft'
      }
      else if (hasUpcoming) {
        level = r >= 2 ? 'upcoming' : 'soft'
      }
      cells.push({ key: `${c}-${r}`, level })
    }
  }
  return cells
})

const totalActions = computed(() => props.pastActions.length + props.upcomingActions.length)

// 2. Slim segmented ratio bar: past days (mint) · planned days (soft indigo) · subtle remainder
const totalUpcomingDays = computed(() =>
  props.upcomingActions.reduce((sum, a) => sum + getDurationDays(a), 0),
)
const totalCombinedDays = computed(() => props.totalPastDays + totalUpcomingDays.value)
const barScale = computed(() => Math.max(totalCombinedDays.value, 1))
const pastWidth = computed(() => `${Math.round((props.totalPastDays / barScale.value) * 84)}%`)
const upcomingWidth = computed(() => `${Math.round((totalUpcomingDays.value / barScale.value) * 84)}%`)

// 3. 10-segment sleek pill countdown (180-day horizon -> closer = more lit segments)
const filledSegments = computed(() => {
  if (props.daysUntilNext === null) return 0
  const ratio = Math.max(0.1, Math.min(1, 1 - props.daysUntilNext / 180))
  return Math.max(1, Math.round(ratio * 10))
})
</script>

<template>
  <div class="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-3">
    <!-- KPI 1: Aktionen besucht + sleek GitHub contribution heatmap -->
    <div class="flex h-[98px] items-center justify-between gap-4 rounded-xl border border-border bg-background px-5 py-3.5">
      <div class="flex min-w-0 flex-col gap-0.5">
        <span class="text-xs font-medium leading-4 text-muted-foreground">
          Aktionen besucht
        </span>
        <span class="text-2xl font-semibold leading-8 tracking-tight text-foreground tabular-nums">
          {{ props.pastActions.length }}
        </span>
        <span class="text-[11px] leading-4 text-muted-foreground tabular-nums">
          {{ totalActions }} im Aktionsjahr
        </span>
      </div>

      <div
        class="grid shrink-0 grid-cols-12 gap-[3px]"
        aria-hidden="true"
      >
        <span
          v-for="cell in heatmapCells"
          :key="cell.key"
          class="size-[6px] rounded-[1.5px]"
          :class="{
            'bg-brand-mint-solid': cell.level === 'past',
            'bg-brand-indigo-foreground/80': cell.level === 'upcoming',
            'bg-brand-indigo': cell.level === 'soft',
            'bg-secondary': cell.level === 'empty',
          }"
        />
      </div>
    </div>

    <!-- KPI 2: Tage unterwegs + sleek segmented pill bar -->
    <div class="flex h-[98px] flex-col justify-between rounded-xl border border-border bg-background px-5 py-3.5">
      <div class="flex items-center justify-between gap-3">
        <span class="text-xs font-medium leading-4 text-muted-foreground">
          Tage unterwegs
        </span>
        <span class="shrink-0 text-[11px] font-medium text-muted-foreground tabular-nums">
          {{ props.totalPastDays }} vorbei · {{ totalUpcomingDays }} geplant
        </span>
      </div>

      <span class="text-[22px] font-semibold leading-7 tracking-tight text-foreground tabular-nums">
        {{ totalCombinedDays }} Tg.
      </span>

      <div
        class="flex h-[7px] w-full items-center gap-[3px]"
        aria-hidden="true"
      >
        <span
          v-if="props.totalPastDays > 0"
          class="h-full rounded-full bg-brand-mint-solid transition-all duration-500"
          :style="{ width: pastWidth }"
        />
        <span
          v-if="totalUpcomingDays > 0"
          class="h-full rounded-full bg-brand-indigo transition-all duration-500"
          :style="{ width: upcomingWidth }"
        />
        <span class="h-full flex-1 rounded-full bg-secondary" />
      </div>
    </div>

    <!-- KPI 3: Nächste Aktion + sleek 10-pill countdown -->
    <div class="flex h-[98px] flex-col justify-between rounded-xl border border-border bg-background px-5 py-3.5">
      <div class="flex items-center justify-between gap-3">
        <span class="text-xs font-medium leading-4 text-muted-foreground">
          Nächste Aktion
        </span>
        <span class="truncate text-[11px] font-medium text-muted-foreground">
          {{ props.nextActionSub }}
        </span>
      </div>

      <span class="text-[22px] font-semibold leading-7 tracking-tight text-foreground tabular-nums">
        {{ props.nextActionValue }}
      </span>

      <div
        class="grid grid-cols-10 gap-1.5"
        aria-hidden="true"
      >
        <span
          v-for="idx in 10"
          :key="idx"
          class="h-[5px] rounded-full transition-colors"
          :class="idx <= filledSegments ? 'bg-foreground' : 'bg-secondary'"
        />
      </div>
    </div>
  </div>
</template>
