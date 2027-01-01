<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import {
  CopyCheck,
  Maximize2,
  Minus,
  Plus,
  Printer,
  SlidersHorizontal,
  X,
} from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecipePrintOptions from '@/components/cookbook/RecipePrintOptions.vue'
import RecipePrintSheet from '@/components/cookbook/RecipePrintSheet.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useActionPlaner } from '@/composables/useActionPlaner'
import { useRecipes, type RecipeOption } from '@/composables/useRecipes'
import { formatMinutes } from '@/lib/format'
import { applyAnchoredZoom, printSheetsInIframe } from '@/lib/recipePrint'
import { cn } from '@/lib/utils'

interface PrintableOccurrence {
  key: string
  dayNumber: number
  dayLabel: string
  mealTitle: string
  timeLabel: string
  recipe: RecipeOption
}

interface PrintableSheet {
  key: string
  recipe: RecipeOption
  contextLabel: string
  summaryLabel: string
  occurrenceCount: number
}

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  actionTitle: string
}>(), {
  actionTitle: '',
})

const emit = defineEmits<{
  openPlaner: []
  /** Der Druck aller Rezepte wurde ausgelöst */
  printed: []
}>()

// A4 dimensions at 96 dpi (~210mm x 297mm)
const A4_WIDTH_PX = 794
const STAGE_PADDING_PX = 48
const MIN_ZOOM = 0.4
const MAX_ZOOM = 1.5
const ZOOM_STEP = 0.15

const { days, events, defaultPortions, getEventRecipeIds } = useActionPlaner()
const { findRecipe } = useRecipes()

const isMobile = useMediaQuery('(max-width: 767px)')
const portions = ref(defaultPortions.value)
const showImage = ref(true)
const showCheckboxes = ref(false)
const compact = ref(false)
const inkSaver = ref(false)
const deduplicate = ref(true)
const mobileOptionsOpen = ref(false)

const stageRef = ref<HTMLElement | null>(null)
const stackRef = ref<HTMLElement | null>(null)
const fitScale = ref(0.65)
const manualZoom = ref<number | null>(null)
const stackHeight = ref(1123)
const isPrinting = ref(false)
const activeSheetKey = ref<string | null>(null)

let resizeObserver: ResizeObserver | null = null
let activePrintCleanup: (() => void) | null = null

const occurrences = computed<PrintableOccurrence[]>(() => {
  const result: PrintableOccurrence[] = []

  for (const day of days.value) {
    const dayEvents = events.value
      .filter(ev => ev.dayId === day.id)
      .sort((a, b) => a.startMinutes - b.startMinutes)

    for (const ev of dayEvents) {
      const recipeIds = getEventRecipeIds(ev)
      for (const recipeId of recipeIds) {
        const recipe = findRecipe(recipeId)
        if (!recipe) continue
        result.push({
          key: `${ev.id}-${recipe.id}`,
          dayNumber: day.dayNumber,
          dayLabel: day.label,
          mealTitle: ev.title,
          timeLabel: `${formatMinutes(ev.startMinutes)}–${formatMinutes(ev.endMinutes)}`,
          recipe,
        })
      }
    }
  }

  return result
})

const printableSheets = computed<PrintableSheet[]>(() => {
  const prefix = props.actionTitle ? `${props.actionTitle} · ` : ''

  if (!deduplicate.value) {
    return occurrences.value.map(occ => ({
      key: occ.key,
      recipe: occ.recipe,
      contextLabel: `${prefix}Tag ${occ.dayNumber} · ${occ.dayLabel} · ${occ.mealTitle}`,
      summaryLabel: `Tag ${occ.dayNumber} · ${occ.mealTitle}`,
      occurrenceCount: 1,
    }))
  }

  const grouped = new Map<string, { recipe: RecipeOption; items: PrintableOccurrence[] }>()
  for (const occ of occurrences.value) {
    const existing = grouped.get(occ.recipe.id)
    if (existing) {
      existing.items.push(occ)
    }
    else {
      grouped.set(occ.recipe.id, { recipe: occ.recipe, items: [occ] })
    }
  }

  return Array.from(grouped.entries()).map(([recipeId, group]) => {
    const slots = group.items.map(item => `Tag ${item.dayNumber} (${item.mealTitle})`)
    const daysSummary = group.items.map(item => `Tag ${item.dayNumber}`).join(', ')
    return {
      key: recipeId,
      recipe: group.recipe,
      contextLabel: `${prefix}${slots.join(', ')}`,
      summaryLabel: daysSummary,
      occurrenceCount: group.items.length,
    }
  })
})

const hasAnyImage = computed(() => printableSheets.value.some(sheet => Boolean(sheet.recipe.imageUrl)))
const uniqueRecipeCount = computed(() => new Set(occurrences.value.map(o => o.recipe.id)).size)
const hasDuplicates = computed(() => occurrences.value.length > uniqueRecipeCount.value)

const countLabel = computed(() => {
  const count = printableSheets.value.length
  return count === 1 ? '1 Rezept' : `${count} Rezepte`
})

const footerLabel = computed(() =>
  props.actionTitle ? `VatiPlani · ${props.actionTitle}` : 'VatiPlani · Kochbuch',
)

const effectiveScale = computed(() => manualZoom.value ?? fitScale.value)
const zoomPercent = computed(() => Math.round(effectiveScale.value * 100))

const scaledFrameStyle = computed(() => {
  const scale = effectiveScale.value
  return {
    width: `${Math.round(A4_WIDTH_PX * scale)}px`,
    height: `${Math.round(stackHeight.value * scale)}px`,
  }
})

function updateStageMetrics() {
  if (!import.meta.client) return
  if (stageRef.value) {
    const availW = Math.max(240, stageRef.value.clientWidth - STAGE_PADDING_PX)
    fitScale.value = Math.max(MIN_ZOOM, Math.min(1, availW / A4_WIDTH_PX))
  }
  if (stackRef.value) {
    stackHeight.value = Math.max(1123, stackRef.value.offsetHeight)
  }
}

function attachObserver() {
  if (!import.meta.client) return
  detachObserver()
  if (typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(() => {
    updateStageMetrics()
  })
  if (stageRef.value) resizeObserver.observe(stageRef.value)
  if (stackRef.value) resizeObserver.observe(stackRef.value)
  updateStageMetrics()
}

function detachObserver() {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
}

function cleanupPrintIframe() {
  if (activePrintCleanup) {
    activePrintCleanup()
    activePrintCleanup = null
  }
  isPrinting.value = false
}

watch(
  open,
  async (isOpen) => {
    if (isOpen) {
      portions.value = defaultPortions.value > 0 ? defaultPortions.value : 10
      manualZoom.value = null
      mobileOptionsOpen.value = false
      await nextTick()
      attachObserver()
    }
    else {
      detachObserver()
      cleanupPrintIframe()
      mobileOptionsOpen.value = false
    }
  },
  { immediate: true },
)

function updateActiveSheetFromScroll() {
  const stage = stageRef.value
  if (!stage || printableSheets.value.length === 0) return

  const firstSheet = printableSheets.value[0]
  if (!firstSheet) return

  // If scrolled to the very bottom, highlight the last sheet
  if (stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 24) {
    const lastSheet = printableSheets.value[printableSheets.value.length - 1]
    if (lastSheet) {
      activeSheetKey.value = lastSheet.key
      return
    }
  }

  const stageRect = stage.getBoundingClientRect()
  const anchorY = stageRect.top + Math.min(stage.clientHeight * 0.3, 180)
  let bestKey = firstSheet.key
  let bestDistance = Number.POSITIVE_INFINITY

  const sheetNodes = stage.querySelectorAll('[data-sheet-key]')
  for (const node of sheetNodes) {
    if (!(node instanceof HTMLElement)) continue
    const key = node.dataset.sheetKey
    if (!key) continue
    const rect = node.getBoundingClientRect()
    // Prefer the sheet currently spanning the anchor line
    if (rect.top <= anchorY && rect.bottom >= anchorY) {
      bestKey = key
      break
    }
    const distance = Math.abs(rect.top - anchorY)
    if (distance < bestDistance) {
      bestDistance = distance
      bestKey = key
    }
  }

  activeSheetKey.value = bestKey
}

watch(
  printableSheets,
  (sheets) => {
    if (sheets.length === 0) {
      activeSheetKey.value = null
      return
    }
    if (!activeSheetKey.value || !sheets.some(s => s.key === activeSheetKey.value)) {
      activeSheetKey.value = sheets[0]!.key
    }
  },
  { immediate: true },
)

watch([compact, showImage, showCheckboxes, portions, deduplicate], async () => {
  if (!open.value) return
  await nextTick()
  updateStageMetrics()
  updateActiveSheetFromScroll()
})

watch([stageRef, stackRef], async () => {
  if (!open.value) return
  await nextTick()
  attachObserver()
})

onBeforeUnmount(() => {
  detachObserver()
  cleanupPrintIframe()
})

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 100) / 100))
}

function setZoom(nextScale: number, clientX?: number, clientY?: number) {
  const clamped = clampZoom(nextScale)
  void applyAnchoredZoom({
    stage: stageRef.value,
    content: stackRef.value,
    oldScale: effectiveScale.value,
    newScale: clamped,
    clientX,
    clientY,
    applyScale: (scale) => {
      manualZoom.value = scale
    },
    afterTick: nextTick,
  })
}

function zoomOut() {
  setZoom(effectiveScale.value - ZOOM_STEP)
}

function zoomIn() {
  setZoom(effectiveScale.value + ZOOM_STEP)
}

function fitToViewport() {
  manualZoom.value = null
}

function handleStageWheel(event: WheelEvent) {
  if (!event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  const next = effectiveScale.value * Math.exp(-event.deltaY * 0.008)
  setZoom(next, event.clientX, event.clientY)
}

function scrollToSheet(key: string) {
  activeSheetKey.value = key
  const target = stageRef.value?.querySelector(`[data-sheet-key="${key}"]`)
  if (target instanceof HTMLElement) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    mobileOptionsOpen.value = false
  }
}

function handleGoToPlaner() {
  open.value = false
  emit('openPlaner')
}

async function handlePrint() {
  if (!import.meta.client || printableSheets.value.length === 0 || isPrinting.value) return
  const sheetEls = Array.from(stageRef.value?.querySelectorAll('.recipe-print-sheet') ?? [])
    .filter((el): el is HTMLElement => el instanceof HTMLElement)

  if (sheetEls.length === 0) {
    window.print()
    return
  }

  cleanupPrintIframe()
  isPrinting.value = true

  const documentTitle = props.actionTitle
    ? `${props.actionTitle} – Rezepte`
    : 'Aktions-Rezepte'

  const printed = await printSheetsInIframe(
    {
      sheetElements: sheetEls,
      title: documentTitle,
    },
    (cleanup) => {
      activePrintCleanup = () => {
        cleanup()
        isPrinting.value = false
      }
    },
  )

  if (!printed) {
    cleanupPrintIframe()
    window.print()
  }
  // Beim Schließen während der Vorbereitung wird nichts gedruckt
  if (open.value) emit('printed')
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      :show-close-button="false"
      :show-overlay="false"
      class="fixed inset-0 top-0 left-0 z-[60] flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 shadow-none sm:max-w-none"
      @open-auto-focus.prevent
    >
      <DialogTitle class="sr-only">
        Alle Rezepte drucken: {{ actionTitle || 'Aktion' }}
      </DialogTitle>
      <DialogDescription class="sr-only">
        Druckvorschau und Einstellungen für alle eingeplanten Rezepte im A4-Hochformat.
      </DialogDescription>

      <!-- Top Bar -->
      <header class="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 pt-[env(safe-area-inset-top)] md:px-5">
        <div class="flex min-w-0 items-center gap-2.5">
          <Printer class="size-4 shrink-0 text-muted-foreground" />
          <span class="shrink-0 text-sm font-semibold text-foreground">
            Alle Rezepte drucken
          </span>
          <template v-if="actionTitle">
            <Separator
              orientation="vertical"
              class="hidden data-[orientation=vertical]:h-4 sm:block"
            />
            <span class="hidden truncate text-sm text-muted-foreground sm:inline">
              {{ actionTitle }}
            </span>
          </template>
          <Badge
            v-if="printableSheets.length > 0"
            variant="secondary"
            class="hidden shrink-0 tabular-nums md:inline-flex"
          >
            A4 · {{ countLabel }}
          </Badge>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <!-- Desktop zoom controls -->
          <div
            v-if="printableSheets.length > 0"
            class="hidden items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5 md:flex"
          >
            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="size-7"
                  :disabled="effectiveScale <= MIN_ZOOM"
                  aria-label="Verkleinern"
                  @click="zoomOut"
                >
                  <Minus class="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Verkleinern
              </TooltipContent>
            </Tooltip>

            <button
              type="button"
              class="min-w-12 rounded px-1.5 py-1 text-center text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-muted"
              title="An Breite anpassen"
              @click="fitToViewport"
            >
              {{ zoomPercent }}%
            </button>

            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="size-7"
                  :disabled="effectiveScale >= MAX_ZOOM"
                  aria-label="Vergrößern"
                  @click="zoomIn"
                >
                  <Plus class="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Vergrößern
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="size-7"
                  :disabled="manualZoom === null"
                  aria-label="An Breite anpassen"
                  @click="fitToViewport"
                >
                  <Maximize2 class="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                An Breite anpassen
              </TooltipContent>
            </Tooltip>
          </div>

          <!-- Mobile options trigger -->
          <Button
            v-if="isMobile && printableSheets.length > 0"
            type="button"
            variant="outline"
            size="sm"
            aria-label="Druckoptionen öffnen"
            @click="mobileOptionsOpen = true"
          >
            <SlidersHorizontal class="size-4" />
            <span>Optionen</span>
          </Button>

          <Separator
            v-if="printableSheets.length > 0"
            orientation="vertical"
            class="mx-1 hidden data-[orientation=vertical]:h-4 md:block"
          />

          <Tooltip>
            <TooltipTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Druckvorschau schließen"
                @click="open = false"
              >
                <X class="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              Schließen (Esc)
            </TooltipContent>
          </Tooltip>
        </div>
      </header>

      <!-- Empty State -->
      <div
        v-if="printableSheets.length === 0"
        class="flex flex-1 items-center justify-center bg-muted/40 p-6"
      >
        <EmptyState
          title="Noch keine Rezepte eingeplant"
          description="Verknüpfe im Planer Essensblöcke mit Rezepten aus dem Kochbuch, um sie gesammelt für das Lager auszudrucken."
          action-label="Zum Planer"
          @action="handleGoToPlaner"
        />
      </div>

      <!-- Main 3-column View -->
      <div
        v-else
        class="flex min-h-0 flex-1 overflow-hidden"
      >
        <!-- Left: Recipe / Page Navigation Sidebar -->
        <aside class="hidden w-[240px] shrink-0 flex-col border-r border-border bg-background lg:flex">
          <div class="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
            <p class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Rezepte
            </p>
            <Badge
              variant="secondary"
              size="sm"
              class="tabular-nums"
            >
              {{ printableSheets.length }}
            </Badge>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto p-2.5">
            <ul class="flex flex-col gap-1">
              <li
                v-for="(sheet, idx) in printableSheets"
                :key="sheet.key"
              >
                <button
                  type="button"
                  :aria-current="activeSheetKey === sheet.key ? 'true' : undefined"
                  :class="cn(
                    'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    activeSheetKey === sheet.key
                      ? 'bg-accent text-accent-foreground'
                      : 'hover:bg-muted',
                  )"
                  @click="scrollToSheet(sheet.key)"
                >
                  <span
                    :class="cn(
                      'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded text-[11px] font-semibold tabular-nums transition-colors',
                      activeSheetKey === sheet.key
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground',
                    )"
                  >
                    {{ idx + 1 }}
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-xs font-medium text-foreground">
                      {{ sheet.recipe.name }}
                    </span>
                    <span
                      :class="cn(
                        'block truncate text-[11px]',
                        activeSheetKey === sheet.key
                          ? 'text-accent-foreground/75'
                          : 'text-muted-foreground',
                      )"
                    >
                      {{ sheet.summaryLabel }}
                    </span>
                  </span>
                  <Badge
                    v-if="deduplicate && sheet.occurrenceCount > 1"
                    variant="secondary"
                    size="sm"
                    class="mt-0.5 shrink-0 tabular-nums"
                  >
                    {{ sheet.occurrenceCount }}×
                  </Badge>
                </button>
              </li>
            </ul>
          </div>
        </aside>

        <!-- Center: Preview Stage -->
        <div
          ref="stageRef"
          class="flex min-h-0 flex-1 overflow-auto bg-muted p-4 md:p-6"
          @scroll.passive="updateActiveSheetFromScroll"
          @wheel="handleStageWheel"
        >
          <!-- Mobile: full-width responsive stack -->
          <div
            v-if="isMobile"
            class="mx-auto flex w-full max-w-[210mm] flex-col gap-5"
          >
            <div
              v-for="sheet in printableSheets"
              :key="sheet.key"
              :data-sheet-key="sheet.key"
            >
              <RecipePrintSheet
                :recipe="sheet.recipe"
                :portions="portions"
                :show-image="showImage"
                :show-checkboxes="showCheckboxes"
                :compact="compact"
                :ink-saver="inkSaver"
                :context-label="sheet.contextLabel"
                :footer-label="footerLabel"
              />
            </div>
          </div>

          <!-- Desktop: true A4 stack scaled cleanly to viewport -->
          <div
            v-else
            class="mx-auto shrink-0"
            :style="scaledFrameStyle"
          >
            <div
              ref="stackRef"
              class="flex origin-top-left flex-col gap-6"
              :style="{
                width: `${A4_WIDTH_PX}px`,
                transform: `scale(${effectiveScale})`,
              }"
            >
              <div
                v-for="sheet in printableSheets"
                :key="sheet.key"
                :data-sheet-key="sheet.key"
                class="shadow-lg"
              >
                <RecipePrintSheet
                  :recipe="sheet.recipe"
                  :portions="portions"
                  :show-image="showImage"
                  :show-checkboxes="showCheckboxes"
                  :compact="compact"
                  :ink-saver="inkSaver"
                  show-page-guides
                  :context-label="sheet.contextLabel"
                  :footer-label="footerLabel"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- Right: Desktop Options Sidebar -->
        <aside class="hidden w-[296px] shrink-0 flex-col border-l border-border bg-background md:flex">
          <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
            <RecipePrintOptions
              v-model:portions="portions"
              v-model:show-image="showImage"
              v-model:show-checkboxes="showCheckboxes"
              v-model:compact="compact"
              v-model:ink-saver="inkSaver"
              :has-image="hasAnyImage"
              :base-portions="defaultPortions"
              id-prefix="action-print-desktop"
            />

            <template v-if="hasDuplicates">
              <Separator />
              <div class="flex items-center justify-between gap-3 rounded-lg py-1">
                <Label
                  for="action-print-desktop-dedupe"
                  class="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 font-normal"
                >
                  <CopyCheck class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span class="flex min-w-0 flex-col gap-0.5">
                    <span class="text-sm font-medium leading-tight text-foreground">
                      Doppelte zusammenfassen
                    </span>
                    <span class="text-xs leading-snug text-muted-foreground">
                      Jedes Rezept nur einmal drucken
                    </span>
                  </span>
                </Label>
                <Switch
                  id="action-print-desktop-dedupe"
                  v-model="deduplicate"
                />
              </div>
            </template>
          </div>

          <div class="flex shrink-0 flex-col gap-2 border-t border-border bg-muted/30 p-4">
            <div class="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
              <span>Format</span>
              <span>A4 · Hochformat · {{ countLabel }}</span>
            </div>
            <Button
              type="button"
              class="w-full"
              @click="handlePrint"
            >
              <Printer class="size-4" />
              <span>Alle drucken / PDF</span>
            </Button>
          </div>
        </aside>
      </div>

      <!-- Mobile Sticky Footer -->
      <footer
        v-if="isMobile && printableSheets.length > 0"
        class="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <span class="text-xs text-muted-foreground tabular-nums">
          {{ countLabel }} · {{ portions }} {{ portions === 1 ? 'Portion' : 'Portionen' }}
        </span>
        <Button
          type="button"
          size="sm"
          @click="handlePrint"
        >
          <Printer class="size-4" />
          <span>Drucken / PDF</span>
        </Button>
      </footer>
    </DialogContent>
  </Dialog>

  <!-- Mobile Options Drawer -->
  <Drawer
    v-if="isMobile && printableSheets.length > 0"
    v-model:open="mobileOptionsOpen"
    swipe-direction="down"
  >
    <DrawerContent class="p-0">
      <div class="flex flex-col gap-1 border-b border-border px-5 pt-3 pb-3">
        <DrawerTitle class="text-base font-semibold text-foreground">
          Druckoptionen
        </DrawerTitle>
        <DrawerDescription class="text-xs text-muted-foreground">
          Ansicht für den gesammelten Ausdruck anpassen
        </DrawerDescription>
      </div>

      <div class="flex max-h-[65dvh] flex-col gap-5 overflow-y-auto px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <RecipePrintOptions
          v-model:portions="portions"
          v-model:show-image="showImage"
          v-model:show-checkboxes="showCheckboxes"
          v-model:compact="compact"
          v-model:ink-saver="inkSaver"
          :has-image="hasAnyImage"
          :base-portions="defaultPortions"
          id-prefix="action-print-mobile"
        />

        <template v-if="hasDuplicates">
          <Separator />
          <div class="flex items-center justify-between gap-3 rounded-lg py-1">
            <Label
              for="action-print-mobile-dedupe"
              class="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 font-normal"
            >
              <CopyCheck class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span class="flex min-w-0 flex-col gap-0.5">
                <span class="text-sm font-medium leading-tight text-foreground">
                  Doppelte zusammenfassen
                </span>
                <span class="text-xs leading-snug text-muted-foreground">
                  Jedes Rezept nur einmal drucken
                </span>
              </span>
            </Label>
            <Switch
              id="action-print-mobile-dedupe"
              v-model="deduplicate"
            />
          </div>
        </template>
      </div>
    </DrawerContent>
  </Drawer>
</template>
