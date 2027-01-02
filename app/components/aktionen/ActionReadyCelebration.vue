<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import ActionCard from '@/components/aktionen/ActionCard.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { ActionItem } from '@/lib/actionsData'
import { getStickerBitmapUrl, type ActionSticker } from '@/lib/actionStickers'
import { burst, centerOf, confetti, play, prefersReducedMotion } from '@/lib/celebrationEffects'
import { FALLBACK_CARD_STICKERS } from '@/lib/taskCelebration'
import { cn } from '@/lib/utils'

/** Die ganze Aktion ist startklar: Die Sticker fliegen an ihren Platz auf der Karte. */
const props = defineProps<{
  action: ActionItem
  title: string
}>()

const open = defineModel<boolean>('open', { required: true })

const FLIGHT_MS = 620
const MAX_GAP_MS = 190
/** Viele Sticker starten dichter hintereinander, damit es nicht zu lange dauert. */
const ALL_STARTS_MS = 1500
const CARD_TILT = 'rotate(-2deg)'

const cardEl = ref<HTMLElement | null>(null)
const flying = ref<ActionSticker[]>([])
const landed = ref<ActionSticker[]>([])
const isComplete = ref(false)

const stickers = computed(() => {
  const own = props.action.stickers ?? []
  return [...(own.length > 0 ? own : FALLBACK_CARD_STICKERS)].sort((a, b) => a.z - b.z)
})

let run = 0
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const restingTransform = (sticker: ActionSticker) =>
  `translate(-50%, -50%) rotate(${sticker.rotate}deg) scale(${sticker.scale})`

/** Im Bogen von außerhalb der Karte an den gespeicherten Platz */
function flightKeyframes(sticker: ActionSticker, index: number): Keyframe[] {
  // Auf großen Bildschirmen kommen die Sticker von weiter her.
  const start = Math.max(460, Math.min(window.innerWidth, window.innerHeight) * 0.75)
  const startAngle = index * 2.4 + 0.6
  return Array.from({ length: 17 }, (_, step) => {
    const t = step / 16
    const remaining = (1 - t) ** 1.6
    const direction = startAngle + remaining * 0.9
    const distance = start * remaining
    const scale = sticker.scale * (1 + Math.sin(t * Math.PI) * 0.9 + remaining * 0.2)
    return {
      opacity: Math.min(1, t * 5),
      transform: `translate(-50%, -50%) translate(${Math.cos(direction) * distance}px, ${Math.sin(direction) * distance}px) rotate(${sticker.rotate + remaining * 300}deg) scale(${scale})`,
    }
  })
}

async function flySticker(card: HTMLElement, sticker: ActionSticker, index: number, ticket: number) {
  flying.value = [...flying.value, sticker]
  await nextTick()
  const element = card.querySelector(`[data-flying-sticker="${CSS.escape(sticker.id)}"]`)
  if (!element) return
  await play(element, flightKeyframes(sticker, index), { duration: FLIGHT_MS, easing: 'ease-in' })
  if (ticket !== run) return
  const { x, y } = centerOf(element)
  flying.value = flying.value.filter(entry => entry.id !== sticker.id)
  landed.value = [...landed.value, sticker]
  burst(x, y, 7, 34)
  void play(card, [
    { transform: CARD_TILT },
    { transform: `translateY(5px) rotate(${sticker.x > 50 ? 0 : -4}deg) scale(0.98)` },
    { transform: CARD_TILT },
  ], { duration: 180 })
}

async function start(card: HTMLElement) {
  const ticket = ++run
  const list = stickers.value
  flying.value = []
  landed.value = []
  isComplete.value = false
  if (prefersReducedMotion()) {
    landed.value = list
    isComplete.value = true
    return
  }

  // Bilder vorab laden, während die Karte hereinkommt
  list.forEach(sticker => getStickerBitmapUrl(sticker.emoji, { seed: sticker.id }))
  await play(card, [
    { transform: 'translateY(420px) rotate(14deg) scale(0.7)' },
    { transform: 'translateY(-14px) rotate(-3deg) scale(1.03)', offset: 0.7 },
    { transform: CARD_TILT },
  ], { duration: 560 })
  if (ticket !== run) return

  const gap = Math.min(MAX_GAP_MS, ALL_STARTS_MS / list.length)
  await Promise.all(list.map(async (sticker, index) => {
    await wait(index * gap)
    if (ticket === run) await flySticker(card, sticker, index, ticket)
  }))
  if (ticket !== run) return
  isComplete.value = true
  confetti()
}

watch(cardEl, (card) => {
  if (card) void start(card)
  else run++
})

onBeforeUnmount(() => { run++ })
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      :show-close-button="false"
      class="justify-items-center gap-7 border-0 bg-transparent p-0 text-center shadow-none sm:max-w-md"
    >
      <!-- Im Dark Mode ist die Karte durchscheinend, deshalb liegt sie auf einer deckenden Fläche -->
      <div ref="cardEl" class="w-full rounded-xl bg-background text-left">
        <ActionCard
          :action="props.action"
          :stickers="landed"
          :interactive="false"
          :enable-tilt="false"
          :show-planning="false"
          disable-transition
          elevated
          class="aspect-[1.68/1]"
        >
          <template #overlay>
            <div
              v-for="sticker in flying"
              :key="sticker.id"
              :data-flying-sticker="sticker.id"
              class="pointer-events-none absolute z-20 aspect-square w-[19%] opacity-0"
              :style="{ left: `${sticker.x}%`, top: `${sticker.y}%`, transform: restingTransform(sticker) }"
              aria-hidden="true"
            >
              <img
                :src="getStickerBitmapUrl(sticker.emoji, { seed: sticker.id })"
                alt=""
                class="block size-full object-contain"
                draggable="false"
              >
            </div>
          </template>
        </ActionCard>
      </div>

      <div
        :class="cn(
          'dark flex flex-col items-center gap-7 transition-[opacity,translate] duration-300 motion-reduce:transition-none',
          isComplete ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0',
        )"
      >
        <DialogTitle class="text-2xl font-semibold leading-8 text-foreground">
          {{ props.title }}
        </DialogTitle>
        <DialogDescription class="sr-only">
          Alle Aufgaben vor dem Beginn sind erledigt.
        </DialogDescription>
        <Button type="button" size="lg" @click="open = false">
          Weiter
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
