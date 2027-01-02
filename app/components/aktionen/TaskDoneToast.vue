<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Check } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { getStickerBitmapUrl } from '@/lib/actionStickers'
import { burst, centerOf, flyToTaskRing, play, prefersReducedMotion, stickerFountain } from '@/lib/celebrationEffects'
import { TASK_TOAST_STICKERS, WORKGROUP_STICKERS } from '@/lib/taskCelebration'
import { cn } from '@/lib/utils'

/** Inhalt des Hinweises, wenn eine Aufgabe erledigt oder ein AK startklar ist */
const props = defineProps<{
  level: 'task' | 'workgroup'
  title: string
  detail: string
  undo?: () => void
  /** Der Sticker ist im Aufgaben-Ring angekommen. */
  onLanded?: () => void
}>()

const emit = defineEmits<{
  closeToast: []
}>()

const ENTER_MS = 380
const STICKER_REST_MS = 1500

const toastEl = ref<HTMLElement | null>(null)
const stickerEl = ref<HTMLImageElement | null>(null)
const sticker = TASK_TOAST_STICKERS[Math.floor(Math.random() * TASK_TOAST_STICKERS.length)]!
const angle = Math.round(Math.random() * 28 - 18)

let isActive = true
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Der Hinweis federt nach, als hätte ihn etwas getroffen. */
function knock() {
  if (!toastEl.value) return
  void play(toastEl.value, [
    { transform: 'none' },
    { transform: 'translateY(7px) rotate(-2.5deg) scale(0.97)' },
    { transform: 'translateY(-3px) rotate(1.2deg)' },
    { transform: 'none' },
  ], { duration: 380 })
}

async function playSticker() {
  const element = stickerEl.value
  if (!element) return
  await play(element, [
    { transform: `translate(40px, -150px) rotate(${angle + 50}deg) scale(2.3)`, opacity: 0 },
    { opacity: 1, offset: 0.3 },
    { transform: `rotate(${angle}deg) scale(0.88)`, opacity: 1, offset: 0.85 },
    { transform: `rotate(${angle}deg)`, opacity: 1 },
  ], { duration: 330, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' })
  if (!isActive) return
  const { x, y } = centerOf(element)
  knock()
  burst(x, y, 10, 44)
  await wait(STICKER_REST_MS)
  if (isActive) await flyToTaskRing(element, () => props.onLanded?.())
  props.onLanded?.()
}

function playFountain() {
  const rect = toastEl.value?.getBoundingClientRect()
  if (!rect) return
  const x = rect.left + rect.width / 2
  knock()
  stickerFountain(x, rect.top + 24, WORKGROUP_STICKERS.map(id => getStickerBitmapUrl(id)).filter(Boolean))
  burst(x, rect.top, 14, 70)
}

onMounted(async () => {
  // Bilder der Sticker vorab laden, damit sie beim Start da sind
  if (props.level === 'workgroup') WORKGROUP_STICKERS.forEach(id => getStickerBitmapUrl(id))
  if (prefersReducedMotion()) return props.onLanded?.()
  await wait(ENTER_MS)
  if (!isActive) return
  if (props.level === 'workgroup') playFountain()
  else await playSticker()
})

onBeforeUnmount(() => {
  isActive = false
  props.onLanded?.()
})

function handleUndo() {
  props.undo?.()
  emit('closeToast')
}
</script>

<template>
  <div
    ref="toastEl"
    :class="cn(
      'relative flex min-h-15 w-full items-center gap-3 rounded-lg p-3 shadow-lg md:w-(--width)',
      props.level === 'workgroup'
        ? 'bg-background text-brand-mint-foreground'
        : 'border border-border bg-popover text-popover-foreground',
    )"
  >
    <!-- Im Dark Mode ist Mint durchscheinend, deshalb liegt es auf einer deckenden Fläche -->
    <span v-if="props.level === 'workgroup'" class="absolute inset-0 rounded-lg bg-brand-mint" aria-hidden="true" />
    <span
      class="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background"
      aria-hidden="true"
    >
      <Check class="size-4" />
    </span>
    <div class="relative min-w-0 flex-1">
      <p class="line-clamp-2 text-sm font-semibold leading-5">
        {{ props.title }}
      </p>
      <p :class="cn('text-xs leading-4', props.level === 'task' && 'text-muted-foreground')">
        {{ props.detail }}
      </p>
    </div>
    <!-- Ohne .stop gilt der Klick für eine offene Aufgabenliste als „daneben“ und schließt sie -->
    <Button
      v-if="props.undo"
      type="button"
      variant="secondary"
      size="sm"
      class="relative shrink-0"
      @pointerdown.stop
      @click="handleUndo"
    >
      Rückgängig
    </Button>
    <img
      v-if="props.level === 'task'"
      ref="stickerEl"
      :src="getStickerBitmapUrl(sticker)"
      alt=""
      class="pointer-events-none absolute -top-7 -left-4 size-18 max-w-none opacity-0 motion-reduce:hidden"
      draggable="false"
    >
  </div>
</template>
