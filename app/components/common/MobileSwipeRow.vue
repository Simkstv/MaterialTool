<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Trash2 } from '@lucide/vue'
import { cn } from '@/lib/utils'

/** Breite der freigelegten Aktion (Figma A2: 108 px). */
const ACTION_WIDTH = 108
const LOCK_DISTANCE = 8

/** Listenzeile, die nach links gewischt eine Löschen-Aktion freilegt. */
const props = withDefaults(defineProps<{
  actionLabel?: string
  actionAriaLabel?: string
  disabled?: boolean
}>(), {
  actionLabel: 'Löschen',
  actionAriaLabel: undefined,
  disabled: false,
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  action: []
}>()

const swipeOffset = ref<number | null>(null)
const offset = computed(() => swipeOffset.value ?? (open.value ? -ACTION_WIDTH : 0))
const revealed = ref(false)

let start: { x: number; y: number; offset: number; pointerId: number } | null = null
let suppressClick = false
let suppressTimer: ReturnType<typeof setTimeout> | undefined
let hideTimer: ReturnType<typeof setTimeout> | undefined

// Aktion erst nach der Schließ-Animation ausblenden, damit im Ruhezustand kein Rot durchscheint
watch(offset, (value) => {
  clearTimeout(hideTimer)
  if (value !== 0) revealed.value = true
  else hideTimer = setTimeout(() => { revealed.value = false }, 200)
}, { immediate: true })

function onPointerDown(event: PointerEvent) {
  suppressClick = false
  if (props.disabled || event.button !== 0 || !event.isPrimary) return
  start = { x: event.clientX, y: event.clientY, offset: offset.value, pointerId: event.pointerId }
}

function onPointerMove(event: PointerEvent) {
  if (!start || event.pointerId !== start.pointerId) return
  const dx = event.clientX - start.x
  const dy = event.clientY - start.y
  if (swipeOffset.value === null) {
    if (Math.abs(dy) > LOCK_DISTANCE && Math.abs(dy) >= Math.abs(dx)) {
      start = null
      return
    }
    if (Math.abs(dx) <= LOCK_DISTANCE) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
  swipeOffset.value = Math.max(-ACTION_WIDTH, Math.min(0, start.offset + dx))
}

function onPointerEnd(event: PointerEvent) {
  if (!start) return
  const startedOpen = start.offset !== 0
  start = null
  if (swipeOffset.value === null) return
  if (event.type === 'pointerup') {
    suppressClick = true
    clearTimeout(suppressTimer)
    suppressTimer = setTimeout(() => { suppressClick = false }, 50)
    // Ein Drittel des Wegs genügt, um die Zeile zu öffnen bzw. zu schließen
    open.value = startedOpen
      ? swipeOffset.value < -ACTION_WIDTH * 2 / 3
      : swipeOffset.value < -ACTION_WIDTH / 3
  }
  swipeOffset.value = null
}

function onClickCapture(event: MouseEvent) {
  if (!suppressClick && !open.value) return
  event.preventDefault()
  event.stopPropagation()
  // Antippen einer offenen Zeile schließt sie nur
  if (!suppressClick) open.value = false
  suppressClick = false
}

onBeforeUnmount(() => {
  clearTimeout(suppressTimer)
  clearTimeout(hideTimer)
})
</script>

<template>
  <div class="relative overflow-hidden rounded-[4px]">
    <button
      v-if="revealed"
      type="button"
      :tabindex="open ? 0 : -1"
      :aria-label="props.actionAriaLabel ?? props.actionLabel"
      class="absolute inset-0 flex items-center justify-end bg-destructive text-sm font-medium leading-5 text-background outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      @click="emit('action')"
    >
      <span
        class="flex items-center justify-center gap-1.5"
        :style="{ width: `${ACTION_WIDTH}px` }"
      >
        <Trash2
          class="size-4 shrink-0"
          aria-hidden="true"
        />
        {{ props.actionLabel }}
      </span>
    </button>

    <div
      :class="cn(
        'relative touch-pan-y bg-background',
        swipeOffset === null && 'transition-transform duration-200 ease-out motion-reduce:transition-none',
      )"
      :style="offset !== 0 ? { transform: `translateX(${offset}px)` } : undefined"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
      @click.capture="onClickCapture"
    >
      <slot />
    </div>
  </div>
</template>
