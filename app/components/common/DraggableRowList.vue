<script setup lang="ts" generic="T extends { id: string }">
import { computed, onBeforeUnmount, ref } from 'vue'
import { GripVertical } from '@lucide/vue'
import { useDragWiggle } from '@/composables/useDragWiggle'
import { cn } from '@/lib/utils'
import { triggerHapticTap } from '@/lib/haptics'

const props = withDefaults(defineProps<{
  items: T[]
  gridClass?: string
  rowLabel?: string
  gapClass?: string
  disabled?: boolean
  /** `hover`: Griff links außerhalb, erscheint bei Hover (Desktop). `longpress`: ohne Griff, Zeile gedrückt halten und ziehen (Mobile). */
  handleMode?: 'hover' | 'longpress'
}>(), {
  gridClass: 'grid items-center gap-2',
  rowLabel: 'Zeile verschieben',
  gapClass: 'gap-2.5',
  disabled: false,
  handleMode: 'hover',
})

const emit = defineEmits<{
  move: [fromIndex: number, toIndex: number]
  dragStart: [index: number]
  dragEnd: []
}>()

const listRef = ref<{ $el?: HTMLElement } | HTMLElement | null>(null)
const draggingIndex = ref<number | null>(null)
const dragPosition = ref<{ x: number; y: number } | null>(null)
const dragOffset = ref({ x: 0, y: 0 })
const dragRowWidth = ref(0)
const dragRowHeight = ref(40)
const ghostPadding = computed(() => props.handleMode === 'longpress' ? 0 : 8)
const dragWiggle = useDragWiggle()
let lastSwapTime = 0

const draggedItem = computed<T | null>(() => (
  draggingIndex.value !== null ? props.items[draggingIndex.value] ?? null : null
))

function updateDragOver() {
  if (draggingIndex.value === null || !dragPosition.value) return
  const now = Date.now()
  if (now - lastSwapTime < 100) return

  const rawList = listRef.value
  const listEl = rawList instanceof HTMLElement ? rawList : rawList?.$el
  if (!listEl) return

  const rows = Array.from(listEl.querySelectorAll<HTMLElement>('[data-draggable-row]'))
  const current = draggingIndex.value
  if (rows.length <= 1) return

  const dragCenterY = dragPosition.value.y + dragRowHeight.value / 2
  let targetIndex = current

  for (let i = 0; i < rows.length; i++) {
    if (i === current) continue
    const rect = rows[i]!.getBoundingClientRect()
    const rowCenterY = rect.top + rect.height / 2
    if (i < current && dragCenterY < rowCenterY) {
      targetIndex = i
      break
    }
    if (i > current && dragCenterY > rowCenterY) {
      targetIndex = i
    }
  }

  if (targetIndex !== current) {
    lastSwapTime = now
    emit('move', current, targetIndex)
    draggingIndex.value = targetIndex
  }
}

function onPointerMove(event: PointerEvent) {
  if (draggingIndex.value === null) return
  dragClientY = event.clientY
  dragPosition.value = {
    x: event.clientX - dragOffset.value.x,
    y: event.clientY - dragOffset.value.y,
  }
  dragWiggle.update(event.clientX, event.clientY)
  updateDragOver()
}

function endDrag() {
  if (draggingIndex.value === null) return
  stopAutoScroll()
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
  draggingIndex.value = null
  dragPosition.value = null
  dragWiggle.reset()
  emit('dragEnd')
  // Der Klick zum Loslassen folgt direkt, spätere Klicks (z. B. per Tastatur) zählen wieder
  setTimeout(() => { suppressClick = false }, 50)
}

function startDrag(index: number, event: PointerEvent) {
  if (event.button !== 0 || props.disabled || props.items.length <= 1) return
  const rowEl = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-draggable-row]')
  if (rowEl) beginDrag(index, event, rowEl)
}

function beginDrag(index: number, event: PointerEvent, rowEl: HTMLElement) {
  const rect = rowEl.getBoundingClientRect()
  draggingIndex.value = index
  dragRowWidth.value = rect.width
  dragRowHeight.value = rect.height
  dragOffset.value = { x: event.clientX - rect.left, y: event.clientY - rect.top }
  dragPosition.value = { x: rect.left, y: rect.top }
  lastSwapTime = 0
  dragWiggle.start(event.clientX, event.clientY)
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'grabbing'
  emit('dragStart', index)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

const LONG_PRESS_MS = 400
const LONG_PRESS_TOLERANCE = 8
const AUTO_SCROLL_EDGE = 96
const AUTO_SCROLL_SPEED = 8

let longPressTimer: ReturnType<typeof setTimeout> | undefined
let longPressStart: { x: number; y: number } | null = null
let suppressClick = false
let dragClientY = 0
let autoScrollFrame: number | null = null

function cancelLongPress() {
  clearTimeout(longPressTimer)
  longPressStart = null
  window.removeEventListener('pointermove', onLongPressMove)
  window.removeEventListener('pointerup', cancelLongPress)
  window.removeEventListener('pointercancel', cancelLongPress)
}

function onLongPressMove(event: PointerEvent) {
  if (!longPressStart) return
  if (Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y) > LONG_PRESS_TOLERANCE) cancelLongPress()
}

function onRowPointerDown(index: number, event: PointerEvent) {
  if (props.handleMode !== 'longpress') return
  suppressClick = false
  cancelLongPress()
  if (event.button !== 0 || !event.isPrimary || props.disabled || props.items.length <= 1) return
  const rowEl = event.currentTarget as HTMLElement
  longPressStart = { x: event.clientX, y: event.clientY }
  window.addEventListener('pointermove', onLongPressMove)
  window.addEventListener('pointerup', cancelLongPress)
  window.addEventListener('pointercancel', cancelLongPress)
  longPressTimer = setTimeout(() => {
    cancelLongPress()
    suppressClick = true
    dragClientY = event.clientY
    beginDrag(index, event, rowEl)
    triggerHapticTap()
    autoScrollFrame = requestAnimationFrame(autoScroll)
  }, LONG_PRESS_MS)
}

// Während des Ziehens darf der Browser die Geste nicht als Scrollen übernehmen
function onRowTouchMove(event: TouchEvent) {
  if (draggingIndex.value !== null && event.cancelable) event.preventDefault()
}

function onRowContextMenu(event: Event) {
  if (props.handleMode === 'longpress') event.preventDefault()
}

// Loslassen nach dem Ziehen soll die Zeile nicht zusätzlich antippen
function onRowClickCapture(event: MouseEvent) {
  if (!suppressClick) return
  suppressClick = false
  event.preventDefault()
  event.stopPropagation()
}

function getScrollParent() {
  const rawList = listRef.value
  const listEl = rawList instanceof HTMLElement ? rawList : rawList?.$el
  return listEl?.closest<HTMLElement>('.overflow-y-auto, [data-scroll-container]') ?? null
}

function autoScroll() {
  const scrollParent = getScrollParent()
  if (scrollParent) {
    const rect = scrollParent.getBoundingClientRect()
    const before = scrollParent.scrollTop
    if (dragClientY < rect.top + AUTO_SCROLL_EDGE) scrollParent.scrollTop -= AUTO_SCROLL_SPEED
    else if (dragClientY > rect.bottom - AUTO_SCROLL_EDGE) scrollParent.scrollTop += AUTO_SCROLL_SPEED
    if (scrollParent.scrollTop !== before) updateDragOver()
  }
  autoScrollFrame = requestAnimationFrame(autoScroll)
}

function stopAutoScroll() {
  if (autoScrollFrame !== null) cancelAnimationFrame(autoScrollFrame)
  autoScrollFrame = null
}

function handleOverlayWheel(event: WheelEvent) {
  const scrollParent = getScrollParent()
  if (!scrollParent) return
  scrollParent.scrollTop += event.deltaY
  scrollParent.scrollLeft += event.deltaX
}

onBeforeUnmount(() => {
  cancelLongPress()
  endDrag()
})

defineExpose({
  isDragging: computed(() => draggingIndex.value !== null),
  draggingIndex,
  updateDragOver,
})
</script>

<template>
  <div class="flex flex-col">
    <TransitionGroup
      ref="listRef"
      name="draggable-row-list"
      tag="div"
      :class="cn('flex flex-col', props.gapClass, draggingIndex !== null && 'pointer-events-none')"
    >
      <div
        v-for="(item, index) in props.items"
        :key="item.id"
        data-draggable-row
        :class="cn(
          'group relative [contain:layout_style]',
          props.handleMode === 'longpress' && 'select-none [-webkit-touch-callout:none]',
        )"
        @pointerdown="onRowPointerDown(index, $event)"
        @touchmove="onRowTouchMove"
        @contextmenu="onRowContextMenu"
        @click.capture="onRowClickCapture"
      >
        <div
          v-if="draggingIndex === index"
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 rounded-md bg-muted/65"
        />

        <div
          :class="cn(
            props.gridClass,
            'rounded-md',
            draggingIndex === index && 'pointer-events-none opacity-0',
          )"
        >
          <button
            v-if="props.handleMode === 'hover' && !props.disabled && props.items.length > 1"
            type="button"
            :aria-label="props.rowLabel"
            class="absolute inset-y-0 -left-4 flex w-4 cursor-grab items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
            @pointerdown.prevent="startDrag(index, $event)"
          >
            <GripVertical class="size-4" />
          </button>

          <slot
            name="row"
            :item="item"
            :index="index"
            :is-dragging="draggingIndex === index"
          />
        </div>
      </div>
    </TransitionGroup>

    <div
      v-if="$slots.footer"
      :class="cn('mt-3', draggingIndex !== null && 'pointer-events-none')"
    >
      <slot name="footer" />
    </div>

    <Teleport to="body">
      <div
        v-if="draggingIndex !== null"
        aria-hidden="true"
        class="pointer-events-auto fixed inset-0 z-[99] cursor-grabbing select-none"
        @wheel.prevent="handleOverlayWheel"
      />
      <div
        v-if="draggedItem && dragPosition"
        aria-hidden="true"
        :class="cn(
          'pointer-events-none fixed z-[100] bg-background',
          props.handleMode === 'longpress'
            ? 'overflow-hidden rounded-lg shadow-lg'
            : 'rounded-2xl border border-border/80 p-2 shadow-md',
          props.gridClass,
          dragWiggle.transitionClass.value,
        )"
        :style="{
          top: `${dragPosition.y - ghostPadding}px`,
          left: `${dragPosition.x - ghostPadding}px`,
          width: `${dragRowWidth + ghostPadding * 2}px`,
          ...dragWiggle.getWiggleStyle(dragPosition.x - ghostPadding, dragPosition.y - ghostPadding, dragRowHeight + ghostPadding * 2, dragRowWidth + ghostPadding * 2),
        }"
      >
        <slot
          name="ghost"
          :item="draggedItem"
          :index="draggingIndex!"
        >
          <slot
            name="row"
            :item="draggedItem"
            :index="draggingIndex!"
            :is-dragging="true"
          />
        </slot>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.draggable-row-list-move {
  transition: transform 180ms cubic-bezier(0.2, 0, 0, 1);
}
</style>
