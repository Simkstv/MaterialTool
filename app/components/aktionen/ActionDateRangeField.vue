<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { parseDate, type DateValue } from '@internationalized/date'
import type { DateRange } from 'reka-ui'
import { useMediaQuery } from '@vueuse/core'
import { CalendarRange } from '@lucide/vue'
import MobileModal from '@/components/common/MobileModal.vue'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { RangeCalendar } from '@/components/ui/range-calendar'
import { formatDateRange } from '@/lib/actionsData'

/** Zeitraum-Feld: Kalender am Desktop als Popover, mobil als Sheet mit „Übernehmen“ */
const props = defineProps<{
  id: string
}>()

const startDate = defineModel<string>('startDate', { required: true })
const endDate = defineModel<string>('endDate', { required: true })

const isMobile = useMediaQuery('(max-width: 767px)')
const open = ref(false)

function toDateValue(iso: string): DateValue | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined
  try {
    return parseDate(iso)
  }
  catch {
    return undefined
  }
}

const range = shallowRef<DateRange>({ start: undefined, end: undefined })

// Jedes Öffnen beginnt mit dem gespeicherten Zeitraum, Abbrechen verwirft die Auswahl
watch(open, (isOpen) => {
  if (isOpen) range.value = { start: toDateValue(startDate.value), end: toDateValue(endDate.value) }
})

function countDays(start: string, end: string): number {
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1
  return days > 0 ? days : 0
}

function dayLabel(days: number): string {
  return days === 1 ? '1 Tag' : `${days} Tage`
}

const savedDays = computed(() => startDate.value && endDate.value ? countDays(startDate.value, endDate.value) : 0)
const rangeLabel = computed(() =>
  startDate.value ? formatDateRange({ startDate: startDate.value, endDate: endDate.value || startDate.value }) : 'Zeitraum wählen',
)

const isComplete = computed(() => Boolean(range.value.start && range.value.end))
const applyLabel = computed(() => {
  const { start, end } = range.value
  if (!start) return 'Startdatum wählen'
  if (!end) return 'Enddatum wählen'
  return `${dayLabel(countDays(start.toString(), end.toString()))} übernehmen`
})

function apply() {
  const { start, end } = range.value
  if (!start || !end) return
  startDate.value = start.toString()
  endDate.value = end.toString()
  open.value = false
}

function handleRangeChange(value: DateRange) {
  range.value = value
  if (!isMobile.value) apply()
}
</script>

<template>
  <Popover :open="open && !isMobile" @update:open="open = $event">
    <PopoverTrigger as-child>
      <button
        :id="props.id"
        type="button"
        class="flex h-12 w-full items-center gap-2 rounded-xl border border-input bg-background px-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-10 md:rounded-lg"
      >
        <CalendarRange class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="flex-1 truncate tabular-nums">{{ rangeLabel }}</span>
        <span
          v-if="savedDays > 0"
          class="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
        >
          {{ dayLabel(savedDays) }}
        </span>
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" class="w-auto p-0">
      <RangeCalendar
        :model-value="range"
        :number-of-months="1"
        prevent-deselect
        initial-focus
        @update:model-value="handleRangeChange"
      />
    </PopoverContent>
  </Popover>

  <MobileModal
    v-if="isMobile"
    v-model:open="open"
    title="Zeitraum wählen"
  >
    <RangeCalendar
      :model-value="range"
      :number-of-months="1"
      prevent-deselect
      size="touch"
      @update:model-value="handleRangeChange"
    />
    <template #footer>
      <Button type="button" variant="outline" @click="open = false">
        Abbrechen
      </Button>
      <Button
        type="button"
        class="flex-1 tabular-nums"
        :disabled="!isComplete"
        @click="apply"
      >
        {{ applyLabel }}
      </Button>
    </template>
  </MobileModal>
</template>
