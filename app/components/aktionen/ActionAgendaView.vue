<script setup lang="ts">
import { berlinCalendarDate } from '@/lib/format'
import { computed, nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { Lock, Plus } from '@lucide/vue'

import { useActionJoin } from '@/composables/useActionJoin'
import { useActionTransition } from '@/composables/useActionTransition'
import ActionYearHeading from '@/components/aktionen/ActionYearHeading.vue'

import {
  formatAgendaDayRange,
  formatAgendaWeekdayRange,
  formatDurationLabel,
  GERMAN_MONTHS,
  getActionMonthIndex,
  getActionYear,
  getAgendaBarClass,
  isActionInPlanning,
  type ActionItem,
} from '@/lib/actionsData'
import { getActionIconComponent } from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

type MonthEntry =
  | { kind: 'today', key: string }
  | { kind: 'action', key: string, action: ActionItem, showDate: boolean }

interface MonthBlock {
  key: string
  year: number
  monthIndex: number
  label: string
  entries: MonthEntry[]
}

interface YearGroup {
  year: number
  months: MonthBlock[]
}

const props = defineProps<{
  actions: ActionItem[]
  years: number[]
  initialYear?: number
  skipInitialScroll?: boolean
}>()

const emit = defineEmits<{
  'active-year-change': [year: number]
  'add-in-month': [payload: { year: number, monthIndex: number }]
}>()

const {
  setTransitionActionId,
  getCardContainerTransitionStyle,
  getCardIconTransitionStyle,
  getCardTitleTransitionStyle,
} = useActionTransition()
const { interceptLockedAction } = useActionJoin()

const today = berlinCalendarDate()
const todayYear = today.getUTCFullYear()
const todayMonthIndex = today.getUTCMonth()
const todayIso = `${todayYear}-${String(todayMonthIndex + 1).padStart(2, '0')}-${String(today.getUTCDate()).padStart(2, '0')}`
const todayWeekday = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][today.getUTCDay()] ?? ''
const todayDayLabel = `${todayWeekday}, ${today.getUTCDate()}.`
const todayAriaLabel = `Heute, ${today.getUTCDate()}. ${GERMAN_MONTHS[todayMonthIndex]} ${todayYear}`

const yearGroups = computed<YearGroup[]>(() => {
  const byKey = new Map<string, ActionItem[]>()
  for (const action of props.actions) {
    const key = `${getActionYear(action)}-${getActionMonthIndex(action)}`
    const list = byKey.get(key) ?? []
    list.push(action)
    byKey.set(key, list)
  }

  return props.years.map((year) => {
    const months: MonthBlock[] = []
    for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
      const key = `${year}-${monthIndex}`
      const items = (byKey.get(key) ?? []).slice().sort((a, b) => a.startDate.localeCompare(b.startDate))
      let todayInsertIndex: number | null = null
      if (year === todayYear && monthIndex === todayMonthIndex) {
        const nextIndex = items.findIndex(item => item.startDate >= todayIso)
        todayInsertIndex = nextIndex === -1 ? items.length : nextIndex
      }
      const entries: MonthEntry[] = []
      for (const [idx, action] of items.entries()) {
        if (todayInsertIndex === idx) {
          entries.push({ kind: 'today', key: `${key}-today` })
        }
        const prev = items[idx - 1]
        const showDate = idx === 0 || prev?.startDate !== action.startDate || prev?.endDate !== action.endDate
        entries.push({ kind: 'action', key: action.id, action, showDate })
      }
      if (todayInsertIndex === items.length) {
        entries.push({ kind: 'today', key: `${key}-today` })
      }
      months.push({
        key,
        year,
        monthIndex,
        label: GERMAN_MONTHS[monthIndex]!.toUpperCase(),
        entries,
      })
    }
    return { year, months }
  })
})

const yearRefs = new Map<number, HTMLElement>()
const monthRefs = new Map<string, HTMLElement>()
const actionRefs = new Map<string, HTMLElement>()
let todayMarkerEl: HTMLElement | null = null
let observer: IntersectionObserver | null = null
let lastEmittedYear: number | null = null

function setTodayRef(el: unknown) {
  todayMarkerEl = el instanceof HTMLElement ? el : null
}

function setYearRef(year: number, el: unknown) {
  if (el instanceof HTMLElement) {
    if (yearRefs.get(year) !== el) {
      yearRefs.set(year, el)
    }
  }
  else {
    yearRefs.delete(year)
  }
}

function setMonthRef(key: string, el: unknown) {
  if (el instanceof HTMLElement) {
    if (monthRefs.get(key) !== el) {
      monthRefs.set(key, el)
    }
  }
  else {
    monthRefs.delete(key)
  }
}

function setActionRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) {
    if (actionRefs.get(id) !== el) {
      actionRefs.set(id, el)
    }
  }
  else {
    actionRefs.delete(id)
  }
}

function setupObserver() {
  observer?.disconnect()
  if (typeof IntersectionObserver === 'undefined') return

  const visibleYears = new Map<string, { year: number, top: number }>()
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement
        const key = el.dataset.monthKey
        const year = Number(el.dataset.year)
        if (!key || Number.isNaN(year)) continue
        if (entry.isIntersecting) {
          visibleYears.set(key, { year, top: entry.boundingClientRect.top })
        }
        else {
          visibleYears.delete(key)
        }
      }
      if (visibleYears.size === 0) return
      const topmost = [...visibleYears.values()].sort((a, b) => a.top - b.top)[0]
      if (topmost && topmost.year !== lastEmittedYear) {
        lastEmittedYear = topmost.year
        emit('active-year-change', topmost.year)
      }
    },
    {
      rootMargin: '-12% 0px -65% 0px',
      threshold: 0,
    },
  )

  for (const el of monthRefs.values()) {
    observer.observe(el)
  }
}

function scrollToYear(year: number, behavior: ScrollBehavior = 'smooth') {
  const target = yearRefs.get(year) ?? monthRefs.get(`${year}-0`)
  if (target) {
    lastEmittedYear = year
    target.scrollIntoView({ behavior, block: 'start' })
  }
}

function scrollToCurrentMonth(behavior: ScrollBehavior = 'instant') {
  if (todayMonthIndex === 0 && today.getUTCDate() <= 3) {
    scrollToYear(todayYear, behavior)
    return
  }
  const target = todayMarkerEl ?? monthRefs.get(`${todayYear}-${todayMonthIndex}`) ?? yearRefs.get(todayYear)
  if (target) {
    lastEmittedYear = todayYear
    target.scrollIntoView({ behavior, block: 'start' })
  }
}

function scrollToInitialPosition(year: number, behavior: ScrollBehavior = 'instant') {
  if (year === todayYear) {
    scrollToCurrentMonth(behavior)
  }
  else {
    scrollToYear(year, behavior)
  }
}

function scrollToAction(actionId: string, behavior: ScrollBehavior = 'smooth') {
  const target = actionRefs.get(actionId)
  if (target) {
    target.scrollIntoView({ behavior, block: 'center' })
  }
}

defineExpose({ scrollToYear, scrollToCurrentMonth, scrollToInitialPosition, scrollToAction })

onMounted(() => {
  nextTick(() => {
    requestAnimationFrame(() => {
      if (props.initialYear !== undefined && !props.skipInitialScroll) {
        scrollToInitialPosition(props.initialYear, 'instant')
      }
      setupObserver()
    })
  })
})

watch(() => props.years, () => {
  nextTick(setupObserver)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div class="-mx-1 flex flex-col gap-6 pb-36 md:mx-0 md:w-full md:pb-12">
    <div
      v-for="group in yearGroups"
      :key="group.year"
      :ref="(el) => setYearRef(group.year, el)"
      :data-year-group="group.year"
      class="flex scroll-mt-[calc(var(--page-header-content-offset,3.0625rem)+1.25rem)] flex-col gap-2 md:scroll-mt-0"
    >
      <!-- Sticky Year Divider that stays pinned while scrolling through its months -->
      <ActionYearHeading :year="group.year" />

      <section
        v-for="block in group.months"
        :key="block.key"
        :ref="(el) => setMonthRef(block.key, el)"
        :data-month-key="block.key"
        :data-year="block.year"
        :class="cn(
          'group/month flex scroll-mt-[calc(var(--page-header-content-offset,3.0625rem)+5rem)] flex-col gap-2.5 md:scroll-mt-14',
          block.monthIndex === 0 ? 'pt-1' : 'pt-2.5',
        )"
      >

        <!-- Uniform uppercase month row with centered inline hairline; + Termin appears only on hover -->
        <div class="flex min-h-6 items-center gap-3">
          <span class="shrink-0 text-[11px] font-semibold leading-4 tracking-[0.06em] text-muted-foreground/75">
            {{ block.label }}
          </span>
          <div class="h-px flex-1 bg-border/80" aria-hidden="true" />
          <button
            type="button"
            class="hidden shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/month:inline-flex"
            :aria-label="`Termin in ${block.label} ${block.year} vormerken`"
            @click="emit('add-in-month', { year: block.year, monthIndex: block.monthIndex })"
          >
            <Plus class="size-3" />
            Termin
          </button>
        </div>

        <!-- Event rows & optional "Heute" marker -->
        <template
          v-for="entry in block.entries"
          :key="entry.key"
        >
          <div
            v-if="entry.kind === 'today'"
            :ref="setTodayRef"
            class="flex scroll-mt-[calc(var(--page-header-content-offset,3.0625rem)+6rem)] items-center gap-3 py-1 md:scroll-mt-24 md:gap-4"
            role="separator"
            :aria-label="todayAriaLabel"
          >
            <div class="flex w-[68px] shrink-0 flex-col justify-center">
              <span class="text-[10px] font-semibold uppercase leading-[13px] tracking-[0.04em] text-primary">
                Heute
              </span>
              <span class="text-[13px] font-semibold leading-[17px] text-primary tabular-nums">
                {{ todayDayLabel }}
              </span>
            </div>
            <div class="flex flex-1 items-center" aria-hidden="true">
              <span class="size-2 shrink-0 rounded-full bg-primary" />
              <div class="h-[1.5px] flex-1 bg-primary" />
            </div>
          </div>

          <div
            v-else
            :ref="(el) => setActionRef(entry.action.id, el)"
            class="flex scroll-mt-[calc(var(--page-header-content-offset,3.0625rem)+6rem)] items-center gap-3 md:scroll-mt-16 md:gap-4"
          >
            <!-- Slim range-aware date anchor (hides duplicate start date like Google Calendar) -->
            <div class="flex w-[68px] shrink-0 flex-col justify-center">
              <template v-if="entry.showDate">
                <span class="text-[10px] font-medium leading-[13px] text-muted-foreground/75">
                  {{ formatAgendaWeekdayRange(entry.action) }}
                </span>
                <span class="text-[13px] font-semibold leading-[17px] text-foreground/80">
                  {{ formatAgendaDayRange(entry.action) }}
                </span>
              </template>
            </div>

            <!-- Borderless pastel event bar -->
            <NuxtLink
              :to="`/actions/${entry.action.id}`"
              :class="cn(
                'group/bar flex min-w-0 flex-1 items-center justify-between gap-4 rounded-xl px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                getAgendaBarClass(entry.action.color),
              )"
              :style="getCardContainerTransitionStyle(entry.action.id)"
              @click.capture="interceptLockedAction($event, entry.action)"
              @click="entry.action.canAccess !== false && setTransitionActionId(entry.action.id, entry.action.color)"
            >
              <div class="flex min-w-0 items-center gap-3">
                <span
                  class="flex shrink-0 items-center justify-center"
                  :style="getCardIconTransitionStyle(entry.action.id)"
                  aria-hidden="true"
                >
                  <component
                    :is="getActionIconComponent(entry.action.icon)"
                    class="size-5 shrink-0"
                  />
                </span>
                <div class="min-w-0">
                  <div
                    class="truncate text-[15px] font-semibold leading-5 tracking-tight"
                    :style="getCardTitleTransitionStyle(entry.action.id)"
                  >
                    {{ entry.action.title }}
                  </div>
                  <div class="flex min-w-0 items-center gap-1 text-xs font-medium leading-4 opacity-75">
                    <template v-if="entry.action.canAccess === false">
                      <Lock class="size-3 shrink-0" aria-hidden="true" />
                      <span class="sr-only">Zugang nur mit Code</span>
                    </template>
                    <span class="truncate">{{ entry.action.location }} · {{ formatDurationLabel(entry.action) }}</span>
                  </div>
                </div>
              </div>

              <!-- Status chip sits LEFT of scope/TN so the right edge never jumps -->
              <div class="hidden shrink-0 items-center gap-3 sm:flex">
                <span
                  v-if="isActionInPlanning(entry.action)"
                  class="inline-flex items-center gap-1.5 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium leading-4 text-foreground"
                >
                  <span class="size-1.5 rounded-full bg-status-out-dot" aria-hidden="true" />
                  In Planung
                </span>
                <span class="text-xs font-semibold opacity-80 tabular-nums">
                  {{ entry.action.scope }} · {{ entry.action.participantsLabel }}
                </span>
              </div>
            </NuxtLink>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
