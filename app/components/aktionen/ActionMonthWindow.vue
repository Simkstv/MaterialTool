<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FocusScope } from 'reka-ui'
import { Plus, X } from '@lucide/vue'

import { Button } from '@/components/ui/button'
import type { ActionItem } from '@/lib/actionsData'
import { cn } from '@/lib/utils'

export interface ActionStackOrigin {
  /** Fläche des Stapels im Kalender */
  box: DOMRect
  /** Karten des Stapels, vorderste zuerst */
  cards: DOMRect[]
}

const props = defineProps<{
  monthName: string
  year: number
  /** Vorderste Karte des Stapels zuerst */
  actions: ActionItem[]
  getOrigin: () => ActionStackOrigin | null
  /** Beim Zurückkommen aus einer Aktion steht das Fenster sofort wieder da */
  skipOpenAnimation?: boolean
}>()

const emit = defineEmits<{
  /** Erst nach dem Zuklappen */
  closed: []
  add: []
}>()

const OPEN_MS = 440
const CLOSE_MS = 280
const PADDING = 16
const GAP = 16
const HEADER_HEIGHT = 64
const VIEWPORT_MARGIN = 16

const panelRef = ref<HTMLElement | null>(null)
const shellRef = ref<HTMLElement | null>(null)
const headerRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)

// Bleibt beim Seitenwechsel erhalten, weil der Stapel beim Zurückkommen noch nicht an seinem Platz liegt
const savedStyle = useState<Record<string, string>>('action-calendar-window-style', () => ({}))
const panelStyle = ref<Record<string, string>>(props.skipOpenAnimation ? savedStyle.value : {})
const isReady = ref(props.skipOpenAnimation === true)
const isFlying = ref(false)
const isClosing = ref(false)
let animations: Animation[] = []

function place() {
  const origin = props.getOrigin()
  if (!origin || origin.box.width === 0) return
  const viewportWidth = document.documentElement.clientWidth
  const maxWidth = viewportWidth - 2 * VIEWPORT_MARGIN
  const width = Math.min(origin.box.width * 2 + GAP + 2 * PADDING, maxWidth)
  const cardHeight = (width - GAP - 2 * PADDING) / 2 / 1.68
  const rows = Math.ceil(props.actions.length / 2)
  const height = Math.min(
    HEADER_HEIGHT + rows * cardHeight + (rows - 1) * GAP + PADDING,
    window.innerHeight - 2 * VIEWPORT_MARGIN,
  )
  // Linke Karte liegt genau über dem Stapel, am rechten Rand die rechte
  let left = origin.box.left - PADDING
  if (left + width > viewportWidth - VIEWPORT_MARGIN) left = origin.box.right + PADDING - width
  left = Math.max(VIEWPORT_MARGIN, Math.min(left, viewportWidth - VIEWPORT_MARGIN - width))
  const top = Math.max(
    VIEWPORT_MARGIN,
    Math.min(origin.box.top - HEADER_HEIGHT, window.innerHeight - VIEWPORT_MARGIN - height),
  )
  panelStyle.value = { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }
  savedStyle.value = panelStyle.value
}

/** Hülle wächst aus der vorderen Karte, die Karten gleiten zwischen Stapel und Raster */
async function fly(origin: ActionStackOrigin, closing: boolean) {
  const panel = panelRef.value
  const shell = shellRef.value
  const scroll = scrollRef.value
  const front = origin.cards[0]
  if (!panel || !shell || !scroll || !front) return

  const panelRect = panel.getBoundingClientRect()
  const scrollRect = scroll.getBoundingClientRect()
  const cards = [...scroll.querySelectorAll<HTMLElement>('[data-month-card]')]
  const rects = cards.map(card => card.getBoundingClientRect())
  const scrollTop = scroll.scrollTop

  isFlying.value = true
  await nextTick()
  // Ohne Scrollbereich rutscht der Inhalt sonst an den Anfang zurück
  scroll.style.translate = scrollTop ? `0 ${-scrollTop}px` : ''

  const options: KeyframeAnimationOptions = {
    duration: closing ? CLOSE_MS : OPEN_MS,
    easing: closing ? 'cubic-bezier(.7,0,.78,.1)' : 'cubic-bezier(.22,.9,.3,1)',
    fill: 'both',
    direction: closing ? 'reverse' : 'normal',
  }
  animations = [
    shell.animate([
      {
        inset: `${front.top - panelRect.top}px ${panelRect.right - front.right}px ${panelRect.bottom - front.bottom}px ${front.left - panelRect.left}px`,
        borderRadius: '16px',
        boxShadow: '0 0 0 rgb(0 0 0 / 0)',
      },
      { inset: '0px', borderRadius: '32px', boxShadow: '0 12px 40px rgb(0 0 0 / .18)' },
    ], options),
  ]
  if (headerRef.value) {
    animations.push(headerRef.value.animate([
      { opacity: 0, transform: 'translateY(8px)' },
      { opacity: 0, offset: 0.55 },
      { opacity: 1, transform: 'none' },
    ], options))
  }
  cards.forEach((card, index) => {
    const rect = rects[index]!
    const from = origin.cards[index] ?? front
    const isOutOfView = rect.bottom > scrollRect.bottom + rect.height * 0.9 || rect.top < scrollRect.top - rect.height * 0.9
    animations.push(card.animate(
      isOutOfView
        ? [{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }]
        : [
            { transform: `translate(${from.left - rect.left}px, ${from.top - rect.top}px) scale(${from.width / rect.width})` },
            { transform: 'none' },
          ],
      { ...options, delay: closing ? 0 : Math.min(index, 5) * 18 },
    ))
  })

  isReady.value = true
  await Promise.all(animations.map(animation => animation.finished)).catch(() => {})
  if (closing) return
  for (const animation of animations) animation.cancel()
  animations = []
  scroll.style.translate = ''
  isFlying.value = false
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

async function close() {
  if (isClosing.value) return
  isClosing.value = true
  for (const animation of animations) animation.cancel()
  const origin = props.getOrigin()
  if (origin && !prefersReducedMotion()) await fly(origin, true)
  emit('closed')
}

onMounted(async () => {
  window.addEventListener('resize', place)
  if (props.skipOpenAnimation && Object.keys(savedStyle.value).length > 0) return
  const origin = props.getOrigin()
  place()
  await nextTick()
  if (origin && !prefersReducedMotion() && !props.skipOpenAnimation) await fly(origin, false)
  isReady.value = true
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', place)
  for (const animation of animations) animation.cancel()
})

function focusPanel() {
  panelRef.value?.focus({ preventScroll: true })
}

// Solange das Fenster unsichtbar ist, nimmt es keinen Fokus an
watch(isReady, focusPanel, { flush: 'post' })

defineExpose({ close })
</script>

<template>
  <div
    :class="cn(
      'fixed inset-0 z-50 transition-colors duration-300 starting:bg-black/0',
      isClosing ? 'bg-black/0' : 'bg-black/32',
    )"
    @click.self="close()"
  >
    <FocusScope
      as-child
      trapped
      loop
      @mount-auto-focus.prevent="focusPanel"
      @unmount-auto-focus.prevent
    >
      <div
        ref="panelRef"
        role="dialog"
        aria-modal="true"
        :aria-label="`Aktionen im ${props.monthName} ${props.year}`"
        tabindex="-1"
        :class="cn('fixed outline-none', !isReady && 'invisible')"
        :style="panelStyle"
      >
        <div
          ref="shellRef"
          class="absolute inset-0 rounded-[32px] bg-background shadow-[0_12px_40px_rgb(0_0_0/.18)] dark:bg-card"
          aria-hidden="true"
        />

        <div
          ref="headerRef"
          class="relative flex h-16 items-center justify-between gap-4 pr-4 pl-6"
        >
          <h2 class="truncate text-xl font-semibold tracking-tight text-foreground">
            {{ props.monthName }} {{ props.year }}
          </h2>
          <div class="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              @click="emit('add')"
            >
              <Plus class="size-4" />
              Aktion im {{ props.monthName }}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Monat schließen"
              @click="close()"
            >
              <X class="size-4" />
            </Button>
          </div>
        </div>

        <div
          ref="scrollRef"
          :class="cn(
            'relative grid h-[calc(100%-4rem)] grid-cols-2 content-start gap-4 rounded-b-[32px] px-4 pb-4',
            isFlying ? 'overflow-visible' : 'overflow-y-auto overscroll-contain scrollbar-hidden',
          )"
        >
          <div
            v-for="(action, index) in props.actions"
            :key="action.id"
            data-month-card
            class="relative origin-top-left rounded-xl bg-background"
            :style="{ zIndex: props.actions.length - index }"
          >
            <slot :action="action" />
          </div>
        </div>
      </div>
    </FocusScope>
  </div>
</template>
