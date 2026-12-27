<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Download, X, ZoomIn, ZoomOut } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'

const props = withDefaults(defineProps<{
  src: string | null
  alt?: string
  title?: string
  meta?: string
  description?: string
}>(), {
  alt: 'Angehängtes Foto',
  title: 'Angehängtes Foto',
  meta: undefined,
  description: undefined,
})

const open = defineModel<boolean>('open', { default: false })

const MIN_SCALE = 1
const MAX_SCALE = 4
const SCALE_STEP = 0.5

const scale = ref(1)
const translate = ref({ x: 0, y: 0 })
const isDragging = ref(false)
let dragStart = { x: 0, y: 0, tx: 0, ty: 0 }
let didDrag = false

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

watch([open, () => props.src], () => {
  if (!open.value) resetZoom()
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      :show-close-button="false"
      :show-overlay="false"
      class="inset-0 top-0 left-0 block h-dvh w-screen max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none border-0 bg-black/90 p-0 shadow-none backdrop-blur-xs sm:max-w-none"
    >
      <!-- Vollbild-Bildbühne (zoomt randlos hinter den schwebenden Leisten) -->
      <div
        class="absolute inset-0 flex items-center justify-center overflow-hidden px-4 py-16 sm:px-8 sm:py-20"
        @click.self="open = false"
        @wheel.prevent="handleWheel"
      >
        <img
          v-if="props.src"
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
      </div>

      <!-- Obere schwebende Leiste -->
      <div
        class="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 bg-gradient-to-b from-black/70 via-black/35 to-transparent px-5 py-4 text-white"
      >
        <div class="pointer-events-auto flex min-w-0 flex-col">
          <DialogTitle class="truncate text-sm font-medium leading-5 text-white">
            {{ props.title }}
          </DialogTitle>
          <DialogDescription class="truncate text-xs leading-4 text-white/70">
            {{ props.meta || props.description || 'Vergrößerte Vorschau des angehängten Fotos.' }}
          </DialogDescription>
        </div>

        <div class="pointer-events-auto flex shrink-0 items-center gap-1">
          <!-- Zoom-Steuerung -->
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

          <Button
            v-if="props.src"
            as-child
            variant="ghost"
            size="icon-sm"
            class="text-white/80 hover:bg-white/15 hover:text-white"
          >
            <a
              :href="props.src"
              :download="props.title"
              aria-label="Foto herunterladen"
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
