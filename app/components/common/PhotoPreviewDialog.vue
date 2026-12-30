<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  File as FileIcon,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'

export type PreviewKind = 'image' | 'pdf' | 'file'

const props = withDefaults(defineProps<{
  src: string | null
  kind?: PreviewKind
  alt?: string
  title?: string
  meta?: string
  description?: string
  downloadable?: boolean
  externalUrl?: string | null
  counter?: string
  hasPrev?: boolean
  hasNext?: boolean
}>(), {
  kind: 'image',
  alt: 'Angehängtes Foto',
  title: 'Angehängtes Foto',
  meta: undefined,
  description: undefined,
  downloadable: true,
  externalUrl: null,
  counter: undefined,
  hasPrev: false,
  hasNext: false,
})

const emit = defineEmits<{
  prev: []
  next: []
}>()

const open = defineModel<boolean>('open', { default: false })

const isImage = computed(() => props.kind === 'image')
const isPdf = computed(() => props.kind === 'pdf')
const showNavigation = computed(() => props.hasPrev || props.hasNext)
const effectiveDownloadUrl = computed(() => (props.downloadable && props.src ? props.src : null))

const MIN_SCALE = 1
const MAX_SCALE = 4
const SCALE_STEP = 0.5

const scale = ref(1)
const translate = ref({ x: 0, y: 0 })
const isDragging = ref(false)
let dragStart = { x: 0, y: 0, tx: 0, ty: 0 }
let didDrag = false

const shouldMountPdf = ref(false)
const pdfLoaded = ref(false)
const pdfLoadSlow = ref(false)
const pdfLoadError = ref(false)
const resolvedPdfSrc = ref<string | null>(null)
let pdfObjectUrl: string | null = null
let pdfAbortController: AbortController | null = null
let pdfMountTimer: ReturnType<typeof setTimeout> | null = null
let pdfSlowTimer: ReturnType<typeof setTimeout> | null = null

const pdfViewerSrc = computed(() => {
  if (!isPdf.value || !resolvedPdfSrc.value) return null
  return resolvedPdfSrc.value.includes('#')
    ? resolvedPdfSrc.value
    : `${resolvedPdfSrc.value}#view=FitH`
})

function isSameOriginHttpUrl(src: string): boolean {
  if (typeof window === 'undefined') return false
  if (src.startsWith('blob:') || src.startsWith('data:')) return false
  try {
    const parsed = new URL(src, window.location.origin)
    return parsed.origin === window.location.origin && (parsed.protocol === 'http:' || parsed.protocol === 'https:')
  } catch {
    return false
  }
}

function revokePdfObjectUrl() {
  if (pdfObjectUrl) {
    URL.revokeObjectURL(pdfObjectUrl)
    pdfObjectUrl = null
  }
}

function abortPdfFetch() {
  if (pdfAbortController) {
    pdfAbortController.abort()
    pdfAbortController = null
  }
}

function clearPdfTimers() {
  if (pdfMountTimer) {
    clearTimeout(pdfMountTimer)
    pdfMountTimer = null
  }
  if (pdfSlowTimer) {
    clearTimeout(pdfSlowTimer)
    pdfSlowTimer = null
  }
}

function resetPdfState() {
  clearPdfTimers()
  abortPdfFetch()
  revokePdfObjectUrl()
  shouldMountPdf.value = false
  pdfLoaded.value = false
  pdfLoadSlow.value = false
  pdfLoadError.value = false
  resolvedPdfSrc.value = null
}

function handlePdfIframeLoad() {
  pdfLoaded.value = true
  pdfLoadSlow.value = false
  if (pdfSlowTimer) {
    clearTimeout(pdfSlowTimer)
    pdfSlowTimer = null
  }
}

async function loadPdfSource(src: string) {
  abortPdfFetch()
  revokePdfObjectUrl()
  pdfLoadError.value = false

  if (!isSameOriginHttpUrl(src)) {
    resolvedPdfSrc.value = src
    return
  }

  const controller = new AbortController()
  pdfAbortController = controller
  try {
    const response = await fetch(src, {
      credentials: 'include',
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const rawBlob = await response.blob()
    if (controller.signal.aborted) return
    const pdfBlob = rawBlob.type === 'application/pdf'
      ? rawBlob
      : new Blob([rawBlob], { type: 'application/pdf' })
    pdfObjectUrl = URL.createObjectURL(pdfBlob)
    resolvedPdfSrc.value = pdfObjectUrl
  } catch {
    if (controller.signal.aborted) return
    pdfLoadError.value = true
    pdfLoadSlow.value = false
    if (pdfSlowTimer) {
      clearTimeout(pdfSlowTimer)
      pdfSlowTimer = null
    }
  } finally {
    if (pdfAbortController === controller) {
      pdfAbortController = null
    }
  }
}

function schedulePdfMount(delayMs = 180) {
  resetPdfState()
  if (!open.value || !isPdf.value || !props.src) return
  const src = props.src
  const mount = () => {
    if (!open.value || !isPdf.value || props.src !== src) return
    shouldMountPdf.value = true
    pdfSlowTimer = setTimeout(() => {
      pdfSlowTimer = null
      if (!pdfLoaded.value && !pdfLoadError.value && open.value && isPdf.value) {
        pdfLoadSlow.value = true
      }
    }, 5000)
    void loadPdfSource(src)
  }
  if (delayMs <= 0) {
    mount()
    return
  }
  pdfMountTimer = setTimeout(() => {
    pdfMountTimer = null
    mount()
  }, delayMs)
}

const zoomLabel = computed(() => `${Math.round(scale.value * 100)} %`)

const imageStyle = computed(() => ({
  transform: `translate(${translate.value.x}px, ${translate.value.y}px) scale(${scale.value})`,
}))

function resetZoom() {
  scale.value = 1
  translate.value = { x: 0, y: 0 }
  isDragging.value = false
  didDrag = false
}

function setScale(next: number) {
  const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(next.toFixed(2))))
  scale.value = clamped
  if (clamped === 1) {
    translate.value = { x: 0, y: 0 }
  }
}

function zoomIn() {
  setScale(scale.value + SCALE_STEP)
}

function zoomOut() {
  setScale(scale.value - SCALE_STEP)
}

function handleWheel(event: WheelEvent) {
  if (!isImage.value) return
  const delta = event.deltaY < 0 ? 0.25 : -0.25
  setScale(scale.value + delta)
}

function handleImageClick() {
  if (didDrag) {
    didDrag = false
    return
  }
  if (scale.value > 1) {
    resetZoom()
  } else {
    setScale(2)
  }
}

function handlePointerDown(event: PointerEvent) {
  if (scale.value <= 1) return
  isDragging.value = true
  didDrag = false
  dragStart = {
    x: event.clientX,
    y: event.clientY,
    tx: translate.value.x,
    ty: translate.value.y,
  }
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture(event.pointerId)
}

function handlePointerMove(event: PointerEvent) {
  if (!isDragging.value) return
  const dx = event.clientX - dragStart.x
  const dy = event.clientY - dragStart.y
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
    didDrag = true
  }
  translate.value = {
    x: dragStart.tx + dx,
    y: dragStart.ty + dy,
  }
}

function handlePointerUp(event: PointerEvent) {
  if (!isDragging.value) return
  isDragging.value = false
  ;(event.currentTarget as HTMLElement | null)?.releasePointerCapture(event.pointerId)
}

function handleKeydown(event: KeyboardEvent) {
  if (!open.value) return
  if (event.key === 'ArrowLeft' && props.hasPrev) {
    event.preventDefault()
    emit('prev')
  } else if (event.key === 'ArrowRight' && props.hasNext) {
    event.preventDefault()
    emit('next')
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener('keydown', handleKeydown)
    if (isPdf.value) schedulePdfMount(180)
  } else {
    window.removeEventListener('keydown', handleKeydown)
    resetPdfState()
    resetZoom()
  }
})

watch(() => props.src, () => {
  resetZoom()
  if (open.value && isPdf.value) {
    schedulePdfMount(0)
  }
})

watch(isPdf, (nowPdf) => {
  if (!open.value) return
  if (nowPdf) {
    schedulePdfMount(0)
  } else {
    resetPdfState()
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  resetPdfState()
})
</script>

<template>
  <Dialog v-model:open="open">
    <!-- Dokument-Viewer-Modal (Notion/Linear/GitHub-Stil) für PDFs -->
    <DialogContent
      v-if="isPdf"
      :show-close-button="false"
      class="flex h-[96dvh] w-[96vw] max-w-6xl flex-col gap-0 overflow-hidden rounded-xl border border-border bg-card p-0 shadow-2xl duration-150 sm:h-[92dvh] sm:w-[94vw] sm:max-w-6xl"
    >
      <!-- Fester Header über dem Dokument (keine Überlappung mit PDF-Toolbar) -->
      <div class="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-5">
        <div class="flex min-w-0 flex-col">
          <div class="flex min-w-0 items-center gap-2">
            <DialogTitle class="truncate text-sm font-medium leading-5 text-foreground">
              {{ props.title }}
            </DialogTitle>
            <span
              v-if="props.counter"
              class="shrink-0 text-xs tabular-nums text-muted-foreground"
            >
              {{ props.counter }}
            </span>
          </div>
          <DialogDescription class="truncate text-xs leading-4 text-muted-foreground">
            {{ props.meta || props.description || 'Vorschau des angehängten Dokuments.' }}
          </DialogDescription>
        </div>

        <div class="flex shrink-0 items-center gap-1">
          <template v-if="showNavigation">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              :disabled="!props.hasPrev"
              aria-label="Vorheriger Anhang"
              @click="emit('prev')"
            >
              <ChevronLeft class="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              :disabled="!props.hasNext"
              aria-label="Nächster Anhang"
              @click="emit('next')"
            >
              <ChevronRight class="size-4" />
            </Button>
            <span
              class="mx-1 h-4 w-px bg-border"
              aria-hidden="true"
            />
          </template>

          <Button
            v-if="props.externalUrl"
            as-child
            variant="ghost"
            size="icon-sm"
          >
            <a
              :href="props.externalUrl"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="In neuem Tab öffnen"
            >
              <ExternalLink class="size-4" />
            </a>
          </Button>
          <Button
            v-if="effectiveDownloadUrl"
            as-child
            variant="ghost"
            size="icon-sm"
          >
            <a
              :href="effectiveDownloadUrl"
              :download="props.title"
              aria-label="Datei herunterladen"
            >
              <Download class="size-4" />
            </a>
          </Button>
          <DialogClose as-child>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Vorschau schließen"
            >
              <X class="size-4" />
            </Button>
          </DialogClose>
        </div>
      </div>

      <!-- Maximale Dokumentfläche (unverbaut, ohne Scrollbar-Überlappung) -->
      <div class="relative min-h-0 flex-1 bg-muted/40">
        <div
          v-if="!pdfLoaded"
          class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-sm text-muted-foreground"
        >
          <template v-if="pdfLoadError">
            <span>Die PDF-Vorschau konnte nicht geladen werden.</span>
            <div class="flex items-center gap-2">
              <Button
                v-if="props.externalUrl"
                as-child
                variant="outline"
                size="sm"
              >
                <a
                  :href="props.externalUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink class="size-3.5" />
                  In neuem Tab öffnen
                </a>
              </Button>
              <Button
                v-if="effectiveDownloadUrl"
                as-child
                variant="outline"
                size="sm"
              >
                <a
                  :href="effectiveDownloadUrl"
                  :download="props.title"
                >
                  <Download class="size-3.5" />
                  Herunterladen
                </a>
              </Button>
            </div>
          </template>
          <template v-else>
            <div class="flex items-center gap-2">
              <Loader2 class="size-4 animate-spin" />
              <span>Dokument wird geladen …</span>
            </div>
            <Button
              v-if="pdfLoadSlow && props.externalUrl"
              as-child
              variant="outline"
              size="sm"
            >
              <a
                :href="props.externalUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink class="size-3.5" />
                In neuem Tab öffnen
              </a>
            </Button>
          </template>
        </div>
        <iframe
          v-if="shouldMountPdf && pdfViewerSrc"
          :key="pdfViewerSrc"
          :src="pdfViewerSrc"
          :title="props.title"
          class="relative size-full border-0 bg-background transition-opacity duration-150"
          :class="pdfLoaded ? 'opacity-100' : 'opacity-0'"
          @load="handlePdfIframeLoad"
        />
      </div>
    </DialogContent>

    <!-- Randlose Vollbild-Lightbox für Bilder & Datei-Fallback -->
    <DialogContent
      v-else
      :show-close-button="false"
      :show-overlay="false"
      class="inset-0 top-0 left-0 block h-dvh w-screen max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none border-0 bg-black/90 p-0 shadow-none backdrop-blur-xs sm:max-w-none"
    >
      <!-- Vollbild-Bühne -->
      <div
        class="absolute inset-0 flex items-center justify-center overflow-hidden px-4 py-16 sm:px-16 sm:py-20"
        @click.self="open = false"
        @wheel.prevent="handleWheel"
      >
        <img
          v-if="isImage && props.src"
          :src="props.src"
          :alt="props.alt"
          :style="imageStyle"
          draggable="false"
          class="max-h-full max-w-full rounded-lg object-contain shadow-2xl select-none"
          :class="[
            isDragging ? 'cursor-grabbing' : scale > 1 ? 'cursor-grab transition-transform duration-150 ease-out' : 'cursor-zoom-in transition-transform duration-150 ease-out',
          ]"
          @click="handleImageClick"
          @pointerdown="handlePointerDown"
          @pointermove="handlePointerMove"
          @pointerup="handlePointerUp"
          @pointercancel="handlePointerUp"
        >

        <div
          v-else
          class="flex max-w-sm flex-col items-center gap-4 rounded-xl bg-white/10 px-8 py-7 text-center text-white backdrop-blur-md"
        >
          <div class="flex size-14 items-center justify-center rounded-full bg-white/10">
            <FileIcon class="size-7 text-white/85" />
          </div>
          <div class="flex flex-col gap-1">
            <p class="break-words text-sm font-medium text-white">
              {{ props.title }}
            </p>
            <p class="text-xs text-white/70">
              Für diesen Dateityp ist keine Direktvorschau verfügbar.
            </p>
          </div>
          <div class="flex items-center gap-2">
            <Button
              v-if="effectiveDownloadUrl"
              as-child
              variant="secondary"
              size="sm"
            >
              <a
                :href="effectiveDownloadUrl"
                :download="props.title"
              >
                <Download class="size-3.5" />
                Herunterladen
              </a>
            </Button>
            <Button
              v-if="props.externalUrl"
              as-child
              variant="secondary"
              size="sm"
            >
              <a
                :href="props.externalUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink class="size-3.5" />
                Öffnen
              </a>
            </Button>
          </div>
        </div>
      </div>

      <!-- Vor-/Zurück-Navigation -->
      <Button
        v-if="showNavigation"
        type="button"
        variant="ghost"
        size="icon"
        class="absolute top-1/2 left-3 z-10 size-10 -translate-y-1/2 rounded-full bg-black/50 text-white/85 hover:bg-black/75 hover:text-white disabled:opacity-25 sm:left-5"
        :disabled="!props.hasPrev"
        aria-label="Vorheriger Anhang"
        @click="emit('prev')"
      >
        <ChevronLeft class="size-5" />
      </Button>
      <Button
        v-if="showNavigation"
        type="button"
        variant="ghost"
        size="icon"
        class="absolute top-1/2 right-3 z-10 size-10 -translate-y-1/2 rounded-full bg-black/50 text-white/85 hover:bg-black/75 hover:text-white disabled:opacity-25 sm:right-5"
        :disabled="!props.hasNext"
        aria-label="Nächster Anhang"
        @click="emit('next')"
      >
        <ChevronRight class="size-5" />
      </Button>

      <!-- Obere schwebende Leiste -->
      <div
        class="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 bg-gradient-to-b from-black/70 via-black/35 to-transparent px-5 py-4 text-white"
      >
        <div class="pointer-events-auto flex min-w-0 flex-col">
          <div class="flex min-w-0 items-center gap-2">
            <DialogTitle class="truncate text-sm font-medium leading-5 text-white">
              {{ props.title }}
            </DialogTitle>
            <span
              v-if="props.counter"
              class="shrink-0 text-xs tabular-nums text-white/65"
            >
              {{ props.counter }}
            </span>
          </div>
          <DialogDescription class="truncate text-xs leading-4 text-white/70">
            {{ props.meta || props.description || 'Vergrößerte Vorschau des angehängten Fotos.' }}
          </DialogDescription>
        </div>

        <div class="pointer-events-auto flex shrink-0 items-center gap-1">
          <!-- Zoom-Steuerung (nur bei Bildern) -->
          <template v-if="isImage">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="text-white/80 hover:bg-white/15 hover:text-white disabled:opacity-40"
              :disabled="scale <= MIN_SCALE"
              aria-label="Herauszoomen"
              @click="zoomOut"
            >
              <ZoomOut class="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="min-w-14 text-xs tabular-nums text-white/80 hover:bg-white/15 hover:text-white"
              aria-label="Zoom zurücksetzen"
              @click="resetZoom"
            >
              {{ zoomLabel }}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="text-white/80 hover:bg-white/15 hover:text-white disabled:opacity-40"
              :disabled="scale >= MAX_SCALE"
              aria-label="Hineinzoomen"
              @click="zoomIn"
            >
              <ZoomIn class="size-4" />
            </Button>

            <span
              class="mx-1 h-4 w-px bg-white/20"
              aria-hidden="true"
            />
          </template>

          <Button
            v-if="props.externalUrl"
            as-child
            variant="ghost"
            size="icon-sm"
            class="text-white/80 hover:bg-white/15 hover:text-white"
          >
            <a
              :href="props.externalUrl"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="In neuem Tab öffnen"
            >
              <ExternalLink class="size-4" />
            </a>
          </Button>
          <Button
            v-if="effectiveDownloadUrl"
            as-child
            variant="ghost"
            size="icon-sm"
            class="text-white/80 hover:bg-white/15 hover:text-white"
          >
            <a
              :href="effectiveDownloadUrl"
              :download="props.title"
              aria-label="Datei herunterladen"
            >
              <Download class="size-4" />
            </a>
          </Button>
          <DialogClose as-child>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="text-white/80 hover:bg-white/15 hover:text-white"
              aria-label="Vorschau schließen"
            >
              <X class="size-4" />
            </Button>
          </DialogClose>
        </div>
      </div>

      <!-- Optionale Notiz/Beschreibung unten -->
      <p
        v-if="props.meta && props.description"
        class="pointer-events-none absolute inset-x-0 bottom-0 z-10 whitespace-pre-line bg-gradient-to-t from-black/70 via-black/35 to-transparent px-6 pt-8 pb-5 text-center text-sm leading-5 text-white/85"
      >
        {{ props.description }}
      </p>
    </DialogContent>
  </Dialog>
</template>
