<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useHorizontalSwipe } from '@/composables/useHorizontalSwipe'
import { cn } from '@/lib/utils'

/** Anteil der Breite, ab dem Loslassen löscht; darunter federt die Karte zurück. */
const DISMISS_RATIO = 0.35
/** Schneller Wisch in px/ms */
const DISMISS_VELOCITY = 0.5
const LEAVE_MS = 200
const COLLAPSE_MS = 150

/** Lässt sich wie eine Android-Benachrichtigung zu beiden Seiten aus dem Bildschirm wischen. */
const props = withDefaults(defineProps<{
  disabled?: boolean
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  dismiss: []
}>()

const root = ref<HTMLElement>()
const leaveOffset = ref<number | null>(null)
const height = ref<number | null>(null)
let timers: ReturnType<typeof setTimeout>[] = []

const { swipeOffset, handlers, consumeClick } = useHorizontalSwipe({
  disabled: () => props.disabled || leaveOffset.value !== null,
  getOffset: () => 0,
  onRelease(value, _start, velocity) {
    const width = root.value?.offsetWidth ?? 0
    const isFling = Math.abs(velocity) > DISMISS_VELOCITY && Math.sign(velocity) === Math.sign(value)
    if (width && (isFling || Math.abs(value) > width * DISMISS_RATIO)) leave(Math.sign(value))
  },
})

const offset = computed(() => leaveOffset.value ?? swipeOffset.value ?? 0)

function leave(direction: number) {
  const element = root.value
  if (!element) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    emit('dismiss')
    return
  }
  leaveOffset.value = direction * window.innerWidth
  height.value = element.offsetHeight
  // Erst wenn die Karte draußen ist, rücken die anderen auf
  timers = [
    setTimeout(() => { height.value = 0 }, LEAVE_MS),
    setTimeout(() => emit('dismiss'), LEAVE_MS + COLLAPSE_MS),
  ]
}

function onPointerDown(event: PointerEvent) {
  handlers.pointerdown(event)
  // Eine Zeile in einer aufgeklappten Karte bewegt nur sich selbst
  if (!props.disabled) event.stopPropagation()
}

function onClickCapture(event: MouseEvent) {
  if (!consumeClick()) return
  event.preventDefault()
  event.stopPropagation()
}

onBeforeUnmount(() => timers.forEach(clearTimeout))
</script>

<template>
  <div
    ref="root"
    :class="height !== null && 'transition-[height] duration-150 ease-out'"
    :style="height === null ? undefined : { height: `${height}px` }"
  >
    <div
      :class="cn(
        !props.disabled && 'touch-pan-y',
        swipeOffset === null && 'transition-transform duration-200 ease-out motion-reduce:transition-none',
      )"
      :style="offset !== 0 ? { transform: `translateX(${offset}px)` } : undefined"
      @dragstart.prevent
      @pointerdown="onPointerDown"
      @pointermove="handlers.pointermove"
      @pointerup="handlers.pointerup"
      @pointercancel="handlers.pointercancel"
      @click.capture="onClickCapture"
    >
      <slot :moving="offset !== 0" />
    </div>
  </div>
</template>
