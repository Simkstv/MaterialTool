<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Trash2 } from '@lucide/vue'
import { useHorizontalSwipe } from '@/composables/useHorizontalSwipe'
import { cn } from '@/lib/utils'

/** Breite der freigelegten Aktion (Figma A2: 108 px). */
const ACTION_WIDTH = 108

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

const { swipeOffset, handlers, consumeClick } = useHorizontalSwipe({
  disabled: () => props.disabled,
  getOffset: () => offset.value,
  clamp: value => Math.max(-ACTION_WIDTH, Math.min(0, value)),
  // Ein Drittel des Wegs genügt, um die Zeile zu öffnen bzw. zu schließen
  onRelease(value, startOffset) {
    open.value = startOffset !== 0
      ? value < -ACTION_WIDTH * 2 / 3
      : value < -ACTION_WIDTH / 3
  },
})
const offset = computed<number>(() => swipeOffset.value ?? (open.value ? -ACTION_WIDTH : 0))
const revealed = ref(false)

let hideTimer: ReturnType<typeof setTimeout> | undefined

// Aktion erst nach der Schließ-Animation ausblenden, damit im Ruhezustand kein Rot durchscheint
watch(offset, (value) => {
  clearTimeout(hideTimer)
  if (value !== 0) revealed.value = true
  else hideTimer = setTimeout(() => { revealed.value = false }, 200)
}, { immediate: true })

function onClickCapture(event: MouseEvent) {
  const isSwipe = consumeClick()
  if (!isSwipe && !open.value) return
  event.preventDefault()
  event.stopPropagation()
  // Antippen einer offenen Zeile schließt sie nur
  if (!isSwipe) open.value = false
}

onBeforeUnmount(() => {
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
      v-on="handlers"
      @click.capture="onClickCapture"
    >
      <slot />
    </div>
  </div>
</template>
