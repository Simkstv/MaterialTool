<script setup lang="ts">
import { berlinCalendarDate } from '@/lib/format'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { ExternalLink, KeyRound, Plus, Sticker, X } from '@lucide/vue'

import ActionCard from '@/components/aktionen/ActionCard.vue'
import ActionEmptyMonth from '@/components/aktionen/ActionEmptyMonth.vue'
import ActionStickerModal from '@/components/aktionen/ActionStickerModal.vue'
import ActionYearHeading from '@/components/aktionen/ActionYearHeading.vue'
import MobileActionCard from '@/components/aktionen/MobileActionCard.vue'
import { useActionJoin } from '@/composables/useActionJoin'
import { useLongPress } from '@/composables/useLongPress'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import type { ActionColorKey, ActionIconKey } from '@/lib/actionAppearance'
import {
  GERMAN_MONTHS,
  getActionMonthIndex,
  getActionYear,
  getFlatMonthIndexes,
  type ActionItem,
} from '@/lib/actionsData'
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
  actions: ActionItem[]
  stackPreview: ActionItem[]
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

// Mobile: Gedrückthalten öffnet direkt die Kartengestaltung statt eines Kontextmenüs
const isMobile = useMediaQuery('(max-width: 767px)')
const cardComponent = computed(() => isMobile.value ? MobileActionCard : ActionCard)
const { longPressHandlers } = useLongPress<ActionItem>({
  enabled: isMobile,
  onLongPress: (action, element) => {
    if (action.canAccess !== false) openStickerModal(action, element)
  },
})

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
  const currentYear = today.getUTCFullYear()
  const currentMonthIndex = today.getUTCMonth()

  return props.years.map((year) => {
    const flatMonths = getFlatMonthIndexes(
      GERMAN_MONTHS.map((_, monthIndex) => byKey.get(`${year}-${monthIndex}`)?.length ?? 0),
    )
    const months = GERMAN_MONTHS.map((fullName, monthIndex) => {
      const key = `${year}-${monthIndex}`
      const items = (byKey.get(key) ?? []).slice().sort((a, b) => a.startDate.localeCompare(b.startDate))
      const stackPreview = items.slice(0, 3)
      return {
        key,
        year,
        monthIndex,
        fullName,
        isCurrent: year === currentYear && monthIndex === currentMonthIndex,
        isFlat: flatMonths.has(monthIndex),
        actions: items,
        stackPreview,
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

const openMonthKey = useState<string | null>('action-calendar-open-month-key', () => null)
const accessible = useOrganizationAccessible()
const openMonth = computed<CalendarMonthCell | null>(() => {
  if (!openMonthKey.value) return null
  return monthLookup.value.get(openMonthKey.value) ?? null
})
// Mobil: je 16 px Rand außen und in der Karte
const MOBILE_OVERLAY_INSET = 64
const MOBILE_OVERLAY_GAP = 12
const isFlying = ref(false)
const isClosing = ref(false)
const isReadyToShow = ref(openMonthKey.value !== null)
const isHeaderVisible = ref(openMonthKey.value !== null)
const openCardWidth = useState<number | null>('action-calendar-open-card-width', () => null)
const panelAnchorStyle = useState<Record<string, string>>('action-calendar-panel-anchor-style', () => ({}))

const yearGroupRefs = new Map<number, HTMLElement>()
const yearGridRefs = new Map<number, HTMLElement>()
const monthRefs = new Map<string, HTMLElement>()
const stackRefs = new Map<string, HTMLElement>()
const stackLayerRefs = new Map<string, HTMLElement>()
const overlayShellRef = ref<HTMLElement | null>(null)
const overlayHeaderRef = ref<HTMLElement | null>(null)
const dialogCardRefs = new Map<string, HTMLElement>()
let flightTimer: ReturnType<typeof setTimeout> | null = null
let headerTimer: ReturnType<typeof setTimeout> | null = null

function setYearGroupRef(year: number, el: unknown) {
  if (el instanceof HTMLElement) yearGroupRefs.set(year, el)
  else yearGroupRefs.delete(year)
}

function setYearGridRef(year: number, el: unknown) {
  if (el instanceof HTMLElement) yearGridRefs.set(year, el)
  else yearGridRefs.delete(year)
}

function setMonthRef(monthKey: string, el: unknown) {
  if (el instanceof HTMLElement) monthRefs.set(monthKey, el)
  else monthRefs.delete(monthKey)
}

function setStackRef(monthKey: string, el: unknown) {
  if (el instanceof HTMLElement) stackRefs.set(monthKey, el)
  else stackRefs.delete(monthKey)
}

function setStackLayerRef(monthKey: string, layerIdx: number, el: unknown) {
  const key = `${monthKey}-${layerIdx}`
  if (el instanceof HTMLElement) stackLayerRefs.set(key, el)
  else stackLayerRefs.delete(key)
}

function setDialogCardRef(actionId: string, el: unknown) {
  if (el instanceof HTMLElement) dialogCardRefs.set(actionId, el)
  else dialogCardRefs.delete(actionId)
}

function getStackLayerTransform(idx: number, total: number): { dx: number, dy: number, rot: number } {
  if (idx === 0) return { dx: 0, dy: 0, rot: 0 }
  if (idx === 1) return total >= 3 ? { dx: -2, dy: 0, rot: -3 } : { dx: 2, dy: 0, rot: 3 }
  return { dx: 2, dy: 0, rot: 3 }
}

function getLayerOrigin(monthKey: string, idx: number, total: number, fallbackRect: DOMRect) {
  const clampedIdx = Math.min(idx, 2)
  const layerEl = stackLayerRefs.get(`${monthKey}-${clampedIdx}`)
  const rect = layerEl?.getBoundingClientRect() ?? fallbackRect
  const offset = getStackLayerTransform(clampedIdx, Math.min(total, 3))
  // offsetWidth, weil das Rechteck gedrehter Karten breiter ist als die Karte
  return { rect, rot: offset.rot, width: layerEl?.offsetWidth ?? fallbackRect.width }
}

function getShellFlipTransform(fromRect: DOMRect, toRect: DOMRect): string {
  const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2)
  const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2)
  const sx = toRect.width > 0 ? fromRect.width / toRect.width : 0.4
  const sy = toRect.height > 0 ? fromRect.height / toRect.height : 0.4
  return `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`
}

function clearFlightTimer() {
  if (flightTimer) {
    clearTimeout(flightTimer)
    flightTimer = null
  }
  if (headerTimer) {
    clearTimeout(headerTimer)
    headerTimer = null
  }
}

function finalizeClose() {
  clearFlightTimer()
  isFlying.value = false
  isClosing.value = false
  isReadyToShow.value = false
  isHeaderVisible.value = false
  openCardWidth.value = null
  panelAnchorStyle.value = {}
  openMonthKey.value = null
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Kartenbreite in der Monatsübersicht: am Desktop wie im Raster, mobil passen zwei nebeneinander. */
function measureOpenCardWidth(monthKey: string): number | null {
  if (isMobile.value) {
    return Math.floor((window.innerWidth - MOBILE_OVERLAY_INSET - MOBILE_OVERLAY_GAP) / 2)
  }
  const originEl = stackRefs.get(monthKey)
  // offsetWidth, damit die Drehung die gemessene Breite nicht vergrößert
  const width = (stackLayerRefs.get(`${monthKey}-0`) ?? originEl)?.offsetWidth ?? 0
  return width > 0 ? width : null
}

function computePanelAnchor(year: number): Record<string, string> {
  if (isMobile.value) return { width: 'calc(100vw - 2rem)' }
  const gridRect = yearGridRefs.get(year)?.getBoundingClientRect() ?? null
  const panelStyle: Record<string, string> = openCardWidth.value
    ? { width: `${openCardWidth.value * 2 + 16 + 48}px`, maxWidth: 'calc(100vw - 3rem)' }
    : {}
  if (!gridRect) return panelStyle
  return { ...panelStyle, left: `${Math.round(gridRect.left + gridRect.width / 2)}px` }
}

function applyRestoredOverlayLayout(monthKey: string) {
  const cell = monthLookup.value.get(monthKey)
  if (!cell) return
  openCardWidth.value = measureOpenCardWidth(monthKey)
  panelAnchorStyle.value = computePanelAnchor(cell.year)
}

function openMonthOverlay(monthKey: string) {
  const cell = monthLookup.value.get(monthKey)
  if (!cell) return
  activeYear.value = cell.year
  isClosing.value = false

  const originRect = stackRefs.get(monthKey)?.getBoundingClientRect() ?? null
  openCardWidth.value = measureOpenCardWidth(monthKey)
  panelAnchorStyle.value = computePanelAnchor(cell.year)

  openMonthKey.value = monthKey

  if (!originRect || prefersReducedMotion()) {
    isReadyToShow.value = true
    isHeaderVisible.value = true
    return
  }

  clearFlightTimer()
  isFlying.value = true
  isReadyToShow.value = false
  isHeaderVisible.value = false

  nextTick(() => {
    const targets = cell.actions
      .map((action, idx) => ({ el: dialogCardRefs.get(action.id), idx }))
      .filter((entry): entry is { el: HTMLElement, idx: number } => Boolean(entry.el))

    const shell = overlayShellRef.value
    const header = overlayHeaderRef.value
    const monthOriginRect = monthRefs.get(monthKey)?.getBoundingClientRect() ?? originRect
    if (shell) {
      const shellTargetRect = shell.getBoundingClientRect()
      shell.style.transition = 'none'
      shell.style.transformOrigin = 'center center'
      shell.style.willChange = 'transform, box-shadow'
      shell.style.opacity = '1'
      shell.style.boxShadow = '0 0 0 0 rgba(0, 0, 0, 0)'
      shell.style.transform = getShellFlipTransform(monthOriginRect, shellTargetRect)
    }
    if (header) {
      const headerTargetRect = header.getBoundingClientRect()
      const hdx = monthOriginRect.left - headerTargetRect.left + 14
      const hdy = monthOriginRect.top - headerTargetRect.top + 14
      header.style.transition = 'none'
      header.style.transformOrigin = 'left top'
      header.style.willChange = 'transform, opacity'
      header.style.opacity = '0'
      header.style.transform = `translate3d(${hdx}px, ${hdy}px, 0) scale(0.92)`
    }

    if (targets.length === 0) {
      isReadyToShow.value = true
      isHeaderVisible.value = true
      isFlying.value = false
      return
    }

    // Invert: start each card at the size & rotation of its stack layer
    for (const { el, idx } of targets) {
      const rect = el.getBoundingClientRect()
      const { rect: targetRect, rot, width } = getLayerOrigin(monthKey, idx, cell.actions.length, originRect)
      const dx = (targetRect.left + targetRect.width / 2) - (rect.left + rect.width / 2)
      const dy = (targetRect.top + targetRect.height / 2) - (rect.top + rect.height / 2)

      el.style.transition = 'none'
      el.style.position = 'relative'
      el.style.zIndex = String(targets.length - idx)
      el.style.transformOrigin = 'center center'
      el.style.willChange = 'transform'
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg) scale(${width / el.offsetWidth})`
    }

    // Play: reveal inverted elements first with zero flash, then animate together on one curve
    isReadyToShow.value = true

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (shell) {
          shell.style.transition = 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 380ms ease-out'
          shell.style.opacity = '1'
          shell.style.boxShadow = ''
          shell.style.transform = 'translate3d(0px, 0px, 0) scale(1, 1)'
        }
        if (header) {
          header.style.transition = 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out 100ms'
          header.style.opacity = '1'
          header.style.transform = 'translate3d(0px, 0px, 0) scale(1)'
        }

        isHeaderVisible.value = true

        for (const { el, idx } of targets) {
          const delay = Math.min(idx * 25, 100)
          el.style.transition = `transform 380ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`
          el.style.transform = 'translate3d(0px, 0px, 0) rotate(0deg) scale(1)'
        }

        const totalMs = 380 + Math.min((targets.length - 1) * 25, 100) + 30
        flightTimer = setTimeout(() => {
          if (shell) {
            shell.style.transition = ''
            shell.style.willChange = ''
            shell.style.transform = ''
            shell.style.opacity = ''
            shell.style.boxShadow = ''
          }
          if (header) {
            header.style.transition = ''
            header.style.willChange = ''
            header.style.transform = ''
            header.style.opacity = ''
          }
          for (const { el } of targets) {
            el.style.transition = ''
            el.style.willChange = ''
            el.style.transform = ''
          }
          isFlying.value = false
          flightTimer = null
        }, totalMs)
      })
    })
  })
}

function closeMonthOverlay(immediate = false) {
  const key = openMonthKey.value
  if (!key) return

  if (immediate || prefersReducedMotion()) {
    finalizeClose()
    return
  }

  if (isClosing.value) return

  const originRect = stackRefs.get(key)?.getBoundingClientRect() ?? null
  const cell = monthLookup.value.get(key)
  if (!originRect || !cell) {
    finalizeClose()
    return
  }

  const targets = cell.actions
    .map((action, idx) => ({ el: dialogCardRefs.get(action.id), idx }))
    .filter((entry): entry is { el: HTMLElement, idx: number } => Boolean(entry.el))

  if (targets.length === 0) {
    finalizeClose()
    return
  }

  clearFlightTimer()
  isClosing.value = true
  isHeaderVisible.value = false
  isFlying.value = true

  const shell = overlayShellRef.value
  const header = overlayHeaderRef.value
  const monthOriginRect = monthRefs.get(key)?.getBoundingClientRect() ?? originRect
  if (shell) {
    const shellCurrentRect = shell.getBoundingClientRect()
    shell.style.willChange = 'transform, box-shadow'
    shell.style.transformOrigin = 'center center'
    shell.style.transition = 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1), box-shadow 260ms ease-in'
    shell.style.opacity = '1'
    shell.style.boxShadow = '0 0 0 0 rgba(0, 0, 0, 0)'
    shell.style.transform = getShellFlipTransform(monthOriginRect, shellCurrentRect)
  }
  if (header) {
    const headerCurrentRect = header.getBoundingClientRect()
    const hdx = monthOriginRect.left - headerCurrentRect.left + 14
    const hdy = monthOriginRect.top - headerCurrentRect.top + 14
    header.style.transformOrigin = 'left top'
    header.style.willChange = 'transform, opacity'
    header.style.transition = 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 180ms ease-in'
    header.style.opacity = '0'
    header.style.transform = `translate3d(${hdx}px, ${hdy}px, 0) scale(0.92)`
  }

  // Slide each card back onto its stack layer on the same curve
  for (const { el, idx } of targets) {
    const rect = el.getBoundingClientRect()
    const { rect: targetRect, rot, width } = getLayerOrigin(key, idx, cell.actions.length, originRect)
    const dx = (targetRect.left + targetRect.width / 2) - (rect.left + rect.width / 2)
    const dy = (targetRect.top + targetRect.height / 2) - (rect.top + rect.height / 2)
    const delay = Math.min((targets.length - 1 - idx) * 20, 80)

    el.style.position = 'relative'
    el.style.zIndex = String(targets.length - idx)
    el.style.willChange = 'transform'
    el.style.transformOrigin = 'center center'
    el.style.transition = `transform 300ms cubic-bezier(0.4, 0, 0.2, 1) ${delay}ms`
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg) scale(${width / el.offsetWidth})`
  }

  const totalMs = 300 + Math.min((targets.length - 1) * 20, 80) + 20
  flightTimer = setTimeout(() => {
    finalizeClose()
  }, totalMs)
}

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

defineExpose({ scrollToYear, scrollToMonth, scrollToInitialPosition })

let stickerModalWasOpen = false
watch(stickerModalOpen, (isOpen) => {
  stickerModalWasOpen = isOpen
}, { flush: 'post' })

function handleKeydown(event: KeyboardEvent) {
  // Die Zurück-Geste löst Escape aus und soll mobil nur die Kartengestaltung schließen
  if (isMobile.value && stickerModalWasOpen) return
  if (event.key !== 'Escape') return
  selectedEmptyMonthKey.value = null
  if (openMonthKey.value !== null) closeMonthOverlay()
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('pointerdown', handlePointerDown)

  nextTick(() => {
    requestAnimationFrame(() => {
      if (openMonthKey.value !== null) {
        const cell = monthLookup.value.get(openMonthKey.value)
        if (!cell || cell.actions.length <= 1) {
          finalizeClose()
          if (!props.skipInitialScroll) {
            scrollToInitialPosition(activeYear.value, 'instant')
          }
        }
        else {
          if (!props.skipInitialScroll) {
            scrollToMonth(cell.year, cell.monthIndex, 'instant')
          }
          if (!openCardWidth.value || Object.keys(panelAnchorStyle.value).length === 0) {
            applyRestoredOverlayLayout(openMonthKey.value)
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
  clearFlightTimer()
})

function getStackLayerClass(index: number, total: number): string {
  // Ordered front (index 0) to back (index 2)
  if (index === 0) return 'z-30'
  if (index === 1) return total >= 3 ? 'z-20 -translate-x-0.5 -rotate-3' : 'z-20 translate-x-0.5 rotate-3'
  return 'z-10 translate-x-0.5 rotate-3'
}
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
            <div
              class="aspect-[1.68/1] w-full select-none"
              v-on="longPressHandlers(action)"
            >
              <MobileActionCard :action="action" />
            </div>
          </section>
        </template>
      </div>

      <!-- Monatsraster: mobil 2 Spalten, am Desktop 4 -->
      <div
        v-else
        :ref="(el) => setYearGridRef(group.year, el)"
        class="isolate grid grid-cols-2 gap-x-3 gap-y-3.5 md:gap-x-4 md:gap-y-5 lg:grid-cols-4"
      >
        <section
          v-for="cell in group.months"
          :key="cell.key"
          :ref="(el) => setMonthRef(cell.key, el)"
          :aria-current="cell.isCurrent ? 'date' : undefined"
          :class="cn(
            'group/month flex min-w-0 scroll-mt-[calc(var(--page-header-content-offset,3.0625rem)+3.25rem)] flex-col gap-2 md:scroll-mt-16',
            openMonthKey === cell.key && 'invisible',
          )"
        >
          <div
            :class="cn(
              'flex items-center justify-between gap-2 text-[13px] leading-[18px] transition-opacity duration-200 md:text-sm md:leading-5',
              openMonthKey === cell.key ? 'opacity-0' : 'opacity-100',
            )"
          >
            <div class="flex min-w-0 items-center gap-1.5 md:gap-2">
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

            <button
              v-if="cell.actions.length > 1"
              type="button"
              class="shrink-0 rounded-sm text-muted-foreground tabular-nums transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="openMonthOverlay(cell.key)"
            >
              {{ cell.actions.length }} Aktionen
            </button>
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

          <!-- Single Action: flat straight compact B1 card with right-click context menu -->
          <div
            v-else-if="cell.actions.length === 1"
            class="flex items-start"
          >
            <ContextMenu>
              <ContextMenuTrigger as-child :disabled="isMobile">
                <div
                  class="aspect-[1.68/1] w-full max-md:select-none"
                  v-on="longPressHandlers(cell.actions[0]!)"
                >
                  <component
                    :is="cardComponent"
                    :action="cell.actions[0]!"
                    size="compact"
                  />
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent class="w-48">
                <ContextMenuItem @select="openActionDetail(cell.actions[0]!)">
                  <component :is="cell.actions[0]!.canAccess === false ? KeyRound : ExternalLink" class="size-4" />
                  {{ cell.actions[0]!.canAccess === false ? 'Mit Code beitreten' : 'Aktion öffnen' }}
                </ContextMenuItem>
                <ContextMenuItem v-if="cell.actions[0]!.canAccess !== false" @select="openStickerModal(cell.actions[0]!)">
                  <Sticker class="size-4" />
                  Card gestalten
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          </div>

          <!-- Multiple Actions: clean capped 3-card stack -->
          <button
            v-else
            :ref="(el) => setStackRef(cell.key, el)"
            type="button"
            class="group/stack relative flex cursor-pointer items-start rounded-md text-left md:rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="`${cell.fullName} ${cell.year}: ${cell.actions.length} Aktionen anzeigen`"
            @click="openMonthOverlay(cell.key)"
          >
            <div class="relative aspect-[1.68/1] w-full" inert>
              <div
                v-for="(item, idx) in cell.stackPreview"
                :key="item.id"
                :ref="(el) => setStackLayerRef(cell.key, idx, el)"
                :class="cn(
                  'pointer-events-none absolute inset-0 rounded-md bg-background transition-[transform,box-shadow] duration-250 ease-out md:rounded-xl md:ring-1 md:ring-background',
                  getStackLayerClass(idx, cell.stackPreview.length),
                  !isClosing && openMonthKey === null && idx === 0 && 'md:group-hover/stack:shadow-[0_10px_22px_-10px_rgb(0_0_0/18%)]',
                  !isClosing && openMonthKey === null && idx === 1 && 'md:group-hover/stack:-translate-x-4 md:group-hover/stack:-translate-y-2.5 md:group-hover/stack:-rotate-[7deg] md:group-hover/stack:shadow-[0_10px_20px_-10px_rgb(0_0_0/16%)]',
                  !isClosing && openMonthKey === null && idx === 2 && 'md:group-hover/stack:translate-x-4 md:group-hover/stack:-translate-y-2 md:group-hover/stack:rotate-[8deg] md:group-hover/stack:shadow-[0_10px_20px_-10px_rgb(0_0_0/16%)]',
                )"
              >
                <component
                  :is="cardComponent"
                  :action="item"
                  size="compact"
                  disable-transition
                  :enable-tilt="false"
                />
              </div>
            </div>
          </button>
        </section>
      </div>
    </div>

    <!-- Open Overlay with Expanding Modal Shell + Flying Cards -->
    <Teleport to="body">
      <div
        v-if="openMonth"
        v-show="accessible"
        :class="cn(
          'fixed inset-0 z-50 flex items-center justify-center p-4 transition-colors duration-300 md:p-6',
          isClosing ? 'bg-black/0' : 'bg-black/60',
        )"
        role="dialog"
        aria-modal="true"
        :aria-label="`Aktionen im ${openMonth.fullName} ${openMonth.year}`"
        @click.self="closeMonthOverlay()"
      >
        <div
          :style="panelAnchorStyle"
          :class="cn(
            'relative flex max-h-[85vh] w-[calc(100%-3rem)] flex-col gap-5 p-4 md:fixed md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:p-6',
            !isReadyToShow && 'invisible',
          )"
        >
          <!-- Expanding white modal shell behind the flying cards -->
          <div
            ref="overlayShellRef"
            class="pointer-events-none absolute inset-0 rounded-3xl border border-border bg-background shadow-2xl ring-1 ring-black/5 dark:ring-white/10"
            aria-hidden="true"
          />

          <!-- Modal header (moves smoothly with the expanding shell without stretching) -->
          <div
            ref="overlayHeaderRef"
            class="relative z-10 flex flex-wrap items-center justify-between gap-4"
          >
            <div class="flex min-w-0 items-center gap-2.5">
              <h2 class="truncate text-xl font-semibold tracking-tight text-foreground">
                {{ openMonth.fullName }} {{ openMonth.year }}
              </h2>
              <span class="inline-flex shrink-0 items-center rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {{ openMonth.actions.length }} {{ openMonth.actions.length === 1 ? 'Aktion' : 'Aktionen' }}
              </span>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                @click="emit('add-in-month', { year: openMonth.year, monthIndex: openMonth.monthIndex })"
              >
                <Plus class="size-4" />
                Aktion im {{ openMonth.fullName }}
              </Button>
              <button
                type="button"
                class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Monatsübersicht schließen"
                @click="closeMonthOverlay()"
              >
                <X class="size-4" />
              </button>
            </div>
          </div>

          <!-- Cards glide out of the month stack -->
          <div
            :class="cn(
              'relative z-10 -m-2 flex min-h-0 flex-wrap justify-center gap-3 p-2 md:gap-4',
              isFlying || openMonth.actions.length <= 4
                ? 'overflow-visible'
                : 'overflow-y-auto scrollbar-subtle',
            )"
          >
            <div
              v-for="(action, idx) in openMonth.actions"
              :key="action.id"
              :ref="(el) => setDialogCardRef(action.id, el)"
              :style="{
                zIndex: openMonth.actions.length - idx,
                width: openCardWidth ? `${openCardWidth}px` : undefined,
              }"
              class="relative flex aspect-[1.68/1] w-full max-w-full flex-col rounded-md bg-background md:rounded-xl"
            >
              <ContextMenu>
                <ContextMenuTrigger as-child :disabled="isMobile">
                  <div
                    class="h-full w-full max-md:select-none"
                    v-on="longPressHandlers(action)"
                  >
                    <component
                      :is="cardComponent"
                      :action="action"
                      size="compact"
                    />
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent class="w-48">
                  <ContextMenuItem @select="openActionDetail(action)">
                    <component :is="action.canAccess === false ? KeyRound : ExternalLink" class="size-4" />
                    {{ action.canAccess === false ? 'Mit Code beitreten' : 'Aktion öffnen' }}
                  </ContextMenuItem>
                  <ContextMenuItem v-if="action.canAccess !== false" @select="openStickerModal(action)">
                    <Sticker class="size-4" />
                    Card gestalten
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <ActionStickerModal
      v-model:open="stickerModalOpen"
      :action="stickerModalAction"
      :origin="stickerModalOrigin"
      :save-stickers="props.saveStickers"
    />
  </div>
</template>
