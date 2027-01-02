<script setup lang="ts">
import { berlinCalendarDate } from '@/lib/format'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { Plus } from '@lucide/vue'

import ActionCalendarCard from '@/components/aktionen/ActionCalendarCard.vue'
import ActionEmptyMonth from '@/components/aktionen/ActionEmptyMonth.vue'
import ActionMonthWindow from '@/components/aktionen/ActionMonthWindow.vue'
import ActionStack from '@/components/aktionen/ActionStack.vue'
import ActionStickerModal from '@/components/aktionen/ActionStickerModal.vue'
import ActionYearHeading from '@/components/aktionen/ActionYearHeading.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import { useActionJoin } from '@/composables/useActionJoin'
import { useOpenActionMonth } from '@/composables/useOpenActionMonth'
import { Button } from '@/components/ui/button'
import type { ActionColorKey, ActionIconKey } from '@/lib/actionAppearance'
import {
  GERMAN_MONTHS,
  getActionMonthIndex,
  getActionYear,
  getFlatMonthIndexes,
  type ActionItem,
} from '@/lib/actionsData'
import { orderStackActions } from '@/lib/actionStack'
import type { ActionSticker } from '@/lib/actionStickers'
import { cn } from '@/lib/utils'

interface CalendarMonthCell {
  key: string
  year: number
  monthIndex: number
  fullName: string
  isCurrent: boolean
  /** Mobil: niedrige Fläche, weil die ganze Reihe leer ist */
  isFlat: boolean
  /** Nächste Aktion zuerst, vergangene zuletzt */
  actions: ActionItem[]
}

interface CalendarYearGroup {
  year: number
  months: CalendarMonthCell[]
}

const props = defineProps<{
  actions: ActionItem[]
  years: number[]
  skipInitialScroll?: boolean
  /** Suche oder Filter aktiv: mobil erscheinen dann nur die Treffer */
  filtered?: boolean
  saveStickers?: (
    actionId: string,
    stickers: ActionSticker[],
    appearance?: { icon?: ActionIconKey, color?: ActionColorKey },
  ) => Promise<{ status: 'success' | 'error' | 'stale', error?: string }>
}>()

const emit = defineEmits<{
  'add-in-month': [payload: { year: number, monthIndex: number }]
}>()

const activeYear = defineModel<number>('year', { required: true })

// Sticker editor modal state (opened via right-click context menu on ActionCard)
const stickerModalOpen = ref(false)
const stickerModalActionId = ref<string | null>(null)
const stickerModalAction = computed(() =>
  stickerModalActionId.value
    ? props.actions.find(action => action.id === stickerModalActionId.value) ?? null
    : null,
)

watch(stickerModalAction, (action) => {
  if (stickerModalOpen.value && !action) {
    stickerModalOpen.value = false
    stickerModalActionId.value = null
  }
})

const stickerModalOrigin = shallowRef<HTMLElement | null>(null)

function openStickerModal(action: ActionItem, origin: HTMLElement | null = null) {
  stickerModalOrigin.value = origin
  stickerModalActionId.value = action.id
  stickerModalOpen.value = true
}

const isMobile = useMediaQuery('(max-width: 767px)')

/** Mobil stehen Treffer einzeln nebeneinander statt im Monatsraster */
const showHitsOnly = computed(() => isMobile.value && props.filtered === true)

// Mobil: leerer Monat, der nach dem ersten Tippen „Planen“ zeigt
const selectedEmptyMonthKey = ref<string | null>(null)

function planMonth(year: number, monthIndex: number) {
  selectedEmptyMonthKey.value = null
  emit('add-in-month', { year, monthIndex })
}

function handlePointerDown(event: PointerEvent) {
  if (selectedEmptyMonthKey.value === null) return
  if (event.target instanceof Element && event.target.closest('[data-empty-month]')) return
  selectedEmptyMonthKey.value = null
}

const { joinTarget, requestJoin } = useActionJoin()

// Die Codeeingabe liegt sonst hinter der Monatsübersicht
watch(joinTarget, (target) => {
  if (target) closeMonthOverlay()
})

function openActionDetail(action: ActionItem) {
  if (action.canAccess === false) {
    requestJoin(action)
    return
  }
  navigateTo(`/actions/${action.id}`)
}

const yearGroups = computed<CalendarYearGroup[]>(() => {
  const byKey = new Map<string, ActionItem[]>()
  for (const action of props.actions) {
    const key = `${getActionYear(action)}-${getActionMonthIndex(action)}`
    const list = byKey.get(key) ?? []
    list.push(action)
    byKey.set(key, list)
  }

  const today = berlinCalendarDate()
  const todayIso = today.toISOString().slice(0, 10)
  const currentYear = today.getUTCFullYear()
  const currentMonthIndex = today.getUTCMonth()

  return props.years.map((year) => {
    const flatMonths = getFlatMonthIndexes(
      GERMAN_MONTHS.map((_, monthIndex) => byKey.get(`${year}-${monthIndex}`)?.length ?? 0),
    )
    const months = GERMAN_MONTHS.map((fullName, monthIndex) => {
      const key = `${year}-${monthIndex}`
      const items = orderStackActions(byKey.get(key) ?? [], todayIso)
      return {
        key,
        year,
        monthIndex,
        fullName,
        isCurrent: year === currentYear && monthIndex === currentMonthIndex,
        isFlat: flatMonths.has(monthIndex),
        actions: items,
      }
    })
    return { year, months }
  })
})

/** Mobil entfallen bei Suche und Filter Jahre ohne Treffer */
const visibleYearGroups = computed(() =>
  showHitsOnly.value
    ? yearGroups.value.filter(group => group.months.some(month => month.actions.length > 0))
    : yearGroups.value,
)

const monthLookup = computed(() => {
  const map = new Map<string, CalendarMonthCell>()
  for (const group of yearGroups.value) {
    for (const cell of group.months) {
      map.set(cell.key, cell)
    }
  }
  return map
})

const openMonthKey = useOpenActionMonth()
const accessible = useOrganizationAccessible()
const openMonth = computed<CalendarMonthCell | null>(() => {
  if (!openMonthKey.value) return null
  return monthLookup.value.get(openMonthKey.value) ?? null
})
/** Schon beim Aufbau offen: Man kommt gerade aus einer Aktion zurück */
const isRestored = ref(openMonthKey.value !== null)

const yearGroupRefs = new Map<number, HTMLElement>()
const monthRefs = new Map<string, HTMLElement>()
const stackRefs = new Map<string, InstanceType<typeof ActionStack>>()
const monthWindowRef = ref<InstanceType<typeof ActionMonthWindow> | null>(null)

function setYearGroupRef(year: number, el: unknown) {
  if (el instanceof HTMLElement) yearGroupRefs.set(year, el)
  else yearGroupRefs.delete(year)
}

function setMonthRef(monthKey: string, el: unknown) {
  if (el instanceof HTMLElement) monthRefs.set(monthKey, el)
  else monthRefs.delete(monthKey)
}

function setStackRef(monthKey: string, el: unknown) {
  if (el) stackRefs.set(monthKey, el as InstanceType<typeof ActionStack>)
  else stackRefs.delete(monthKey)
}

function openMonthOverlay(cell: CalendarMonthCell) {
  activeYear.value = cell.year
  isRestored.value = false
  openMonthKey.value = cell.key
}

function finishClose() {
  const key = openMonthKey.value
  openMonthKey.value = null
  if (key) nextTick(() => stackRefs.get(key)?.focus())
}

/** Am Desktop klappt das Fenster erst in den Stapel zurück, mobil gleitet das Sheet von selbst hinaus */
function closeMonthOverlay() {
  if (monthWindowRef.value) monthWindowRef.value.close()
  else openMonthKey.value = null
}

const monthSheetOpen = computed({
  get: () => isMobile.value && accessible.value && openMonth.value !== null,
  set: (isOpen) => {
    if (!isOpen) openMonthKey.value = null
  },
})
// Der Inhalt bleibt stehen, während das Sheet hinausgleitet
const sheetMonth = shallowRef<CalendarMonthCell | null>(null)
watch(openMonth, (month) => {
  if (month) sheetMonth.value = month
}, { immediate: true })

function scrollToYear(year: number, behavior: ScrollBehavior = 'instant') {
  const target = yearGroupRefs.get(year)
  if (target) {
    target.scrollIntoView({ behavior, block: 'start' })
  }
}

function scrollToMonth(year: number, monthIndex: number, behavior: ScrollBehavior = 'instant') {
  if (monthIndex === 0) {
    scrollToYear(year, behavior)
    return
  }
  const target = monthRefs.get(`${year}-${monthIndex}`) ?? yearGroupRefs.get(year)
  if (target) {
    target.scrollIntoView({ behavior, block: 'start' })
  }
}

function scrollToInitialPosition(year: number, behavior: ScrollBehavior = 'instant') {
  if (showHitsOnly.value) {
    scrollToHits(behavior)
    return
  }
  const now = berlinCalendarDate()
  if (year === now.getUTCFullYear()) {
    scrollToMonth(year, now.getUTCMonth(), behavior)
  }
  else {
    scrollToYear(year, behavior)
  }
}

/** Erste Treffer ab dem laufenden Jahr, sonst die jüngsten davor */
function scrollToHits(behavior: ScrollBehavior = 'instant') {
  const currentYear = berlinCalendarDate().getUTCFullYear()
  const hitYears = visibleYearGroups.value.map(group => group.year)
  const year = hitYears.find(hitYear => hitYear >= currentYear) ?? hitYears.at(-1)
  if (year === undefined) return
  scrollToYear(year, behavior)

  // Ist die Liste zu kurz, um das Jahr nach oben zu holen, stünde der erste Treffer halb unter dem Kopf
  const target = yearGroupRefs.get(year)
  const firstYear = hitYears[0]
  if (!target || firstYear === undefined || behavior !== 'instant') return
  const reachedTop = target.getBoundingClientRect().top - Number.parseFloat(getComputedStyle(target).scrollMarginTop) <= 1
  if (isMobile.value && !reachedTop) scrollToYear(firstYear, behavior)
}

// Trefferliste und Monatsraster sind unterschiedlich lang, die alte Scrollposition passt danach nicht mehr.
// Erst nach dem Einstieg, damit eine gemerkte Position erhalten bleibt.
let hasEntered = false
watch(showHitsOnly, () => {
  if (!hasEntered) return
  selectedEmptyMonthKey.value = null
  scrollToInitialPosition(activeYear.value, 'instant')
}, { flush: 'post' })

// Kommen die Aktionen erst nach dem Einstieg an, verschieben sie mobil die Monate darüber
watch(() => props.actions.length, (count, previous) => {
  if (previous !== 0 || count === 0 || props.skipInitialScroll || openMonthKey.value !== null) return
  nextTick(() => scrollToInitialPosition(activeYear.value, 'instant'))
})

/** Öffnet „Card gestalten“ für eine Aktion, z. B. direkt nach dem Anlegen */
function editCard(actionId: string) {
  const action = props.actions.find(item => item.id === actionId)
  if (action && action.canAccess !== false) openStickerModal(action)
}

defineExpose({ editCard, scrollToYear, scrollToMonth, scrollToInitialPosition })

let stickerModalWasOpen = false
watch(stickerModalOpen, (isOpen) => {
  stickerModalWasOpen = isOpen
}, { flush: 'post' })

function handleKeydown(event: KeyboardEvent) {
  // Escape (mobil auch die Zurück-Geste) schließt zuerst nur die Kartengestaltung
  if (stickerModalWasOpen) return
  if (event.key !== 'Escape') return
  selectedEmptyMonthKey.value = null
  if (monthWindowRef.value) closeMonthOverlay()
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('pointerdown', handlePointerDown)

  nextTick(() => {
    requestAnimationFrame(() => {
      if (openMonthKey.value !== null) {
        const cell = monthLookup.value.get(openMonthKey.value)
        if (!cell || cell.actions.length <= 1) {
          openMonthKey.value = null
          if (!props.skipInitialScroll) {
            scrollToInitialPosition(activeYear.value, 'instant')
          }
        }
        else {
          if (!props.skipInitialScroll) {
            scrollToMonth(cell.year, cell.monthIndex, 'instant')
          }
        }
      }
      else if (!props.skipInitialScroll) {
        scrollToInitialPosition(activeYear.value, 'instant')
      }
      hasEntered = true
    })
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('pointerdown', handlePointerDown)
})
</script>

<template>
  <div class="-mx-1 flex flex-col gap-6 pb-36 md:mx-0 md:gap-10 md:pb-12">
    <div
      v-for="group in visibleYearGroups"
      :key="group.year"
      :ref="(el) => setYearGroupRef(group.year, el)"
      :data-calendar-year-group="group.year"
      class="flex scroll-mt-[calc(var(--page-header-content-offset,3.0625rem)+1.25rem)] flex-col gap-2 md:scroll-mt-0"
    >
      <!-- Shared sticky year heading with fade gradient (same as Terminübersicht) -->
      <ActionYearHeading :year="group.year" />

      <!-- Mobil bei Suche oder Filter: jeder Treffer einzeln mit seinem Monat -->
      <div
        v-if="showHitsOnly"
        class="grid grid-cols-2 gap-x-3 gap-y-3.5"
      >
        <template
          v-for="cell in group.months"
          :key="cell.key"
        >
          <section
            v-for="action in cell.actions"
            :key="action.id"
            class="flex min-w-0 flex-col gap-2"
          >
            <h3 class="text-[13px] font-medium leading-[18px] text-muted-foreground">
              {{ cell.fullName }}
            </h3>
            <ActionCalendarCard
              :action="action"
              @open="openActionDetail"
              @design="openStickerModal"
            />
          </section>
        </template>
      </div>

      <!-- Monatsraster: mobil 2 Spalten, am Desktop 4 -->
      <div
        v-else
        class="isolate grid grid-cols-2 gap-x-3 gap-y-3.5 md:gap-x-4 md:gap-y-5 lg:grid-cols-4"
      >
        <section
          v-for="cell in group.months"
          :key="cell.key"
          :ref="(el) => setMonthRef(cell.key, el)"
          :aria-current="cell.isCurrent ? 'date' : undefined"
          class="group/month flex min-w-0 scroll-mt-[calc(var(--page-header-content-offset,3.0625rem)+3.25rem)] flex-col gap-2 md:scroll-mt-16"
        >
          <div class="flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px] md:gap-2 md:text-sm md:leading-5">
            <span
              v-if="cell.isCurrent"
              aria-hidden="true"
              class="size-1.5 shrink-0 rounded-full bg-primary"
            />
            <h3
              :class="cn(
                'truncate font-medium',
                cell.isCurrent ? 'text-foreground' : 'text-muted-foreground',
              )"
            >
              {{ cell.fullName }}
            </h3>
          </div>

          <ActionEmptyMonth
            v-if="cell.actions.length === 0"
            :month-index="cell.monthIndex"
            :label="`${cell.fullName} ${cell.year}`"
            :flat="cell.isFlat"
            :selected="selectedEmptyMonthKey === cell.key"
            @select="selectedEmptyMonthKey = cell.key"
            @plan="planMonth(cell.year, cell.monthIndex)"
          />

          <ActionCalendarCard
            v-else-if="cell.actions.length === 1"
            :action="cell.actions[0]!"
            @open="openActionDetail"
            @design="openStickerModal"
          />

          <ActionStack
            v-else
            :ref="(el) => setStackRef(cell.key, el)"
            :actions="cell.actions"
            :label="`${cell.fullName} ${cell.year}`"
            :hidden="openMonthKey === cell.key && !isMobile"
            @open-stack="openMonthOverlay(cell)"
            @open-action="openActionDetail"
          />
        </section>
      </div>
    </div>

    <!-- Aufgeklappter Monat: am Desktop wächst das Fenster aus dem Stapel, mobil ein Sheet von unten -->
    <Teleport to="body">
      <ActionMonthWindow
        v-if="openMonth && !isMobile"
        v-show="accessible"
        :key="openMonth.key"
        ref="monthWindowRef"
        :month-name="openMonth.fullName"
        :year="openMonth.year"
        :actions="openMonth.actions"
        :get-origin="() => stackRefs.get(openMonth!.key)?.getOrigin() ?? null"
        :skip-open-animation="isRestored"
        @add="emit('add-in-month', { year: openMonth.year, monthIndex: openMonth.monthIndex })"
        @closed="finishClose"
      >
        <template #default="{ action }">
          <ActionCalendarCard
            :action="action"
            @open="openActionDetail"
            @design="openStickerModal"
          />
        </template>
      </ActionMonthWindow>
    </Teleport>

    <MobileModal
      v-if="sheetMonth"
      v-model:open="monthSheetOpen"
      :title="`${sheetMonth.fullName} ${sheetMonth.year}`"
      :description="`Aktionen im ${sheetMonth.fullName} ${sheetMonth.year}`"
    >
      <template #header-action>
        <Button
          variant="secondary"
          size="icon"
          roundness="rounded"
          class="-my-2.5 shrink-0"
          :aria-label="`Aktion im ${sheetMonth.fullName} anlegen`"
          @click="emit('add-in-month', { year: sheetMonth.year, monthIndex: sheetMonth.monthIndex })"
        >
          <Plus class="size-5" />
        </Button>
      </template>
      <div class="grid grid-cols-2 gap-3">
        <ActionCalendarCard
          v-for="action in sheetMonth.actions"
          :key="action.id"
          :action="action"
          @open="openActionDetail"
          @design="openStickerModal"
        />
      </div>
    </MobileModal>

    <ActionStickerModal
      v-model:open="stickerModalOpen"
      :action="stickerModalAction"
      :origin="stickerModalOrigin"
      :save-stickers="props.saveStickers"
    />
  </div>
</template>
