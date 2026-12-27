<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import {
  Maximize2,
  Minus,
  Plus,
  Printer,
  SlidersHorizontal,
  X,
} from '@lucide/vue'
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
import { Separator } from '@/components/ui/separator'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import type { RecipeOption } from '@/composables/useRecipes'

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  recipe: RecipeOption | null
  initialPortions?: number
}>(), {
  initialPortions: undefined,
})

// A4 dimensions at 96 dpi (~210mm x 297mm)
const A4_WIDTH_PX = 794
const A4_HEIGHT_PX = 1123
const STAGE_PADDING_PX = 48
const MIN_ZOOM = 0.4
const MAX_ZOOM = 1.5
const ZOOM_STEP = 0.15

const isMobile = useMediaQuery('(max-width: 767px)')
const portions = ref(10)
const showImage = ref(true)
const showCheckboxes = ref(false)
const compact = ref(false)
const inkSaver = ref(false)
const mobileOptionsOpen = ref(false)

const stageRef = ref<HTMLElement | null>(null)
const paperRef = ref<HTMLElement | null>(null)
const fitScale = ref(0.75)
const manualZoom = ref<number | null>(null)
const estimatedPages = ref(1)
const isPrinting = ref(false)

let resizeObserver: ResizeObserver | null = null
let activePrintIframe: HTMLIFrameElement | null = null

const effectiveScale = computed(() => manualZoom.value ?? fitScale.value)
const zoomPercent = computed(() => Math.round(effectiveScale.value * 100))

const scaledFrameStyle = computed(() => {
  const scale = effectiveScale.value
  const height = paperRef.value ? Math.max(A4_HEIGHT_PX, paperRef.value.offsetHeight) : A4_HEIGHT_PX
  return {
    width: `${Math.round(A4_WIDTH_PX * scale)}px`,
    height: `${Math.round(height * scale)}px`,
  }
})

const pageCountLabel = computed(() =>
  estimatedPages.value <= 1 ? '1 Seite' : `ca. ${estimatedPages.value} Seiten`,
)

function updateStageMetrics() {
  if (!import.meta.client) return
  if (stageRef.value) {
    const availW = Math.max(240, stageRef.value.clientWidth - STAGE_PADDING_PX)
    const availH = Math.max(240, stageRef.value.clientHeight - STAGE_PADDING_PX)
    const scaleW = availW / A4_WIDTH_PX
    const scaleH = availH / A4_HEIGHT_PX
    fitScale.value = Math.max(MIN_ZOOM, Math.min(1, Math.min(scaleW, scaleH)))
  }
  if (paperRef.value) {
    const height = paperRef.value.offsetHeight
    // Account for small rounding tolerance so an exact 1-page A4 sheet shows "1 Seite"
    estimatedPages.value = Math.max(1, Math.ceil((height - 24) / A4_HEIGHT_PX))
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
  if (paperRef.value) resizeObserver.observe(paperRef.value)
  updateStageMetrics()
}

function detachObserver() {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
}

function cleanupPrintIframe() {
  if (activePrintIframe) {
    activePrintIframe.remove()
    activePrintIframe = null
  }
  isPrinting.value = false
}

watch(
  [open, () => props.recipe?.id] as const,
  async ([isOpen]) => {
    if (isOpen && props.recipe) {
      portions.value = props.initialPortions && props.initialPortions > 0
        ? props.initialPortions
        : (props.recipe.portions > 0 ? props.recipe.portions : 10)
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

watch([compact, showImage, showCheckboxes, portions], async () => {
  if (!open.value) return
  await nextTick()
  updateStageMetrics()
})

watch([stageRef, paperRef], async () => {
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

function zoomOut() {
  manualZoom.value = clampZoom(effectiveScale.value - ZOOM_STEP)
}

function zoomIn() {
  manualZoom.value = clampZoom(effectiveScale.value + ZOOM_STEP)
}

function fitToViewport() {
  manualZoom.value = null
}

function handleStageWheel(event: WheelEvent) {
  // Trackpad pinch-to-zoom arrives as a wheel event with ctrlKey (or metaKey) set
  if (!event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  const next = effectiveScale.value * Math.exp(-event.deltaY * 0.008)
  manualZoom.value = clampZoom(next)
}

async function handlePrint() {
  if (!import.meta.client || !props.recipe || isPrinting.value) return
  const sheetEl = stageRef.value?.querySelector('.recipe-print-sheet')
  if (!(sheetEl instanceof HTMLElement)) {
    window.print()
    return
  }

  cleanupPrintIframe()
  isPrinting.value = true

  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.style.pointerEvents = 'none'
  document.body.appendChild(iframe)
  activePrintIframe = iframe

  const iframeDoc = iframe.contentDocument
  const iframeWin = iframe.contentWindow
  if (!iframeDoc || !iframeWin) {
    cleanupPrintIframe()
    window.print()
    return
  }

  // Copy stylesheets and inline styles from the current document so the print output matches 1:1
  const headStyles = Array.from(document.head.querySelectorAll('link[rel="stylesheet"], style'))
    .map(node => node.outerHTML)
    .join('\n')

  const safeTitle = props.recipe.name.replace(/[<>&"]/g, '')

  iframeDoc.open()
  iframeDoc.write(`<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <base href="${window.location.origin}/">
  <title>${safeTitle}</title>
  ${headStyles}
  <style>
    @page {
      size: A4;
      margin: 0;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #171717 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .recipe-print-sheet {
      max-width: none !important;
      min-height: 297mm !important;
      border: 0 !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      padding: 12mm !important;
      margin: 0 !important;
      background: #ffffff !important;
      box-sizing: border-box !important;
    }
  </style>
</head>
<body>
  ${sheetEl.outerHTML}
</body>
</html>`)
  iframeDoc.close()

  // Wait for stylesheets and images in the isolated iframe before opening the print dialog
  const waitForImages = Array.from(iframeDoc.images).map((img) => {
    if (img.complete) return Promise.resolve()
    return new Promise<void>((resolve) => {
      img.addEventListener('load', () => resolve(), { once: true })
      img.addEventListener('error', () => resolve(), { once: true })
    })
  })

  await new Promise<void>((resolve) => {
    if (iframeDoc.readyState === 'complete') {
      resolve()
      return
    }
    iframe.addEventListener('load', () => resolve(), { once: true })
    window.setTimeout(resolve, 400)
  })
  await Promise.all(waitForImages)

  // Print purely inside the iframe so the parent modals, focus scope and z-index stay untouched.
  // Temporarily set the parent document title so "Save as PDF" uses the recipe name.
  const previousTitle = document.title
  document.title = props.recipe.name

  const restoreTitle = () => {
    if (document.title === props.recipe?.name) {
      document.title = previousTitle
    }
  }

  const handleAfterPrint = () => {
    restoreTitle()
    window.setTimeout(cleanupPrintIframe, 150)
  }
  iframeWin.addEventListener('afterprint', handleAfterPrint, { once: true })

  try {
    iframeWin.focus()
    iframeWin.print()
  }
  finally {
    // Fallback cleanup in case afterprint does not fire in a given browser
    window.setTimeout(() => {
      restoreTitle()
      if (activePrintIframe === iframe) {
        cleanupPrintIframe()
      }
    }, 60_000)
  }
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
        Druckvorschau: {{ recipe?.name ?? 'Rezept' }}
      </DialogTitle>
      <DialogDescription class="sr-only">
        Vorschau und Druckeinstellungen für {{ recipe?.name ?? 'dieses Rezept' }} im A4-Hochformat.
      </DialogDescription>

      <!-- Top Bar -->
      <header class="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 pt-[env(safe-area-inset-top)] md:px-5">
        <div class="flex min-w-0 items-center gap-2.5">
          <Printer class="size-4 shrink-0 text-muted-foreground" />
          <span class="shrink-0 text-sm font-semibold text-foreground">
            Druckvorschau
          </span>
          <template v-if="recipe">
            <Separator
              orientation="vertical"
              class="hidden data-[orientation=vertical]:h-4 sm:block"
            />
            <span class="hidden truncate text-sm text-muted-foreground sm:inline">
              {{ recipe.name }}
            </span>
          </template>
          <Badge
            variant="secondary"
            class="hidden shrink-0 tabular-nums md:inline-flex"
          >
            A4 · {{ pageCountLabel }}
          </Badge>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <!-- Desktop zoom controls -->
          <div class="hidden items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5 md:flex">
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
              title="An Fenster anpassen"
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
                  aria-label="An Seite anpassen"
                  @click="fitToViewport"
                >
                  <Maximize2 class="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                An Seite anpassen
              </TooltipContent>
            </Tooltip>
          </div>

          <!-- Mobile options trigger -->
          <Button
            v-if="isMobile && recipe"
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

      <!-- Main Split View -->
      <div
        v-if="recipe"
        class="flex min-h-0 flex-1 overflow-hidden"
      >
        <!-- Left / Center: Preview Stage -->
        <div
          ref="stageRef"
          class="flex min-h-0 flex-1 overflow-auto bg-muted p-4 md:p-6"
          @wheel="handleStageWheel"
        >
          <!-- Mobile: full-width responsive sheet -->
          <div
            v-if="isMobile"
            class="mx-auto w-full max-w-[210mm]"
          >
            <RecipePrintSheet
              :recipe="recipe"
              :portions="portions"
              :show-image="showImage"
              :show-checkboxes="showCheckboxes"
              :compact="compact"
              :ink-saver="inkSaver"
            />
          </div>

          <!-- Desktop: true A4 paper scaled cleanly to viewport -->
          <div
            v-else
            class="m-auto shrink-0"
            :style="scaledFrameStyle"
          >
            <div
              ref="paperRef"
              class="origin-top-left shadow-lg"
              :style="{
                width: `${A4_WIDTH_PX}px`,
                transform: `scale(${effectiveScale})`,
              }"
            >
              <RecipePrintSheet
                :recipe="recipe"
                :portions="portions"
                :show-image="showImage"
                :show-checkboxes="showCheckboxes"
                :compact="compact"
                :ink-saver="inkSaver"
              />
            </div>
          </div>
        </div>

        <!-- Right: Desktop Options Sidebar -->
        <aside class="hidden w-[296px] shrink-0 flex-col border-l border-border bg-background md:flex">
          <div class="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
            <RecipePrintOptions
              v-model:portions="portions"
              v-model:show-image="showImage"
              v-model:show-checkboxes="showCheckboxes"
              v-model:compact="compact"
              v-model:ink-saver="inkSaver"
              :has-image="Boolean(recipe.imageUrl)"
              :base-portions="recipe.portions"
              id-prefix="print-lightbox"
            />
          </div>

          <div class="flex shrink-0 flex-col gap-2 border-t border-border bg-muted/30 p-4">
            <div class="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
              <span>Format</span>
              <span>A4 · Hochformat · {{ pageCountLabel }}</span>
            </div>
            <Button
              type="button"
              class="w-full"
              @click="handlePrint"
            >
              <Printer class="size-4" />
              <span>Drucken / PDF</span>
            </Button>
          </div>
        </aside>
      </div>

      <!-- Mobile Sticky Footer -->
      <footer
        v-if="isMobile && recipe"
        class="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <span class="text-xs text-muted-foreground tabular-nums">
          {{ portions }} {{ portions === 1 ? 'Portion' : 'Portionen' }} · A4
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
    v-if="isMobile && recipe"
    v-model:open="mobileOptionsOpen"
    swipe-direction="down"
  >
    <DrawerContent class="p-0">
      <div class="flex flex-col gap-1 border-b border-border px-5 pt-3 pb-3">
        <DrawerTitle class="text-base font-semibold text-foreground">
          Druckoptionen
        </DrawerTitle>
        <DrawerDescription class="text-xs text-muted-foreground">
          Ansicht für den Ausdruck anpassen
        </DrawerDescription>
      </div>

      <div class="max-h-[65dvh] overflow-y-auto px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <RecipePrintOptions
          v-model:portions="portions"
          v-model:show-image="showImage"
          v-model:show-checkboxes="showCheckboxes"
          v-model:compact="compact"
          v-model:ink-saver="inkSaver"
          :has-image="Boolean(recipe.imageUrl)"
          :base-portions="recipe.portions"
          id-prefix="print-mobile"
        />
      </div>
    </DrawerContent>
  </Drawer>
</template>
