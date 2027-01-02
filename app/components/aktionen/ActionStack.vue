<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { ArrowRight } from '@lucide/vue'

import ActionCard from '@/components/aktionen/ActionCard.vue'
import MobileActionCard from '@/components/aktionen/MobileActionCard.vue'
import { useActionStickers } from '@/composables/useActionStickers'
import { useActionTransition } from '@/composables/useActionTransition'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  enterStack,
  moveInStack,
  restOffsets,
  STACK_HOVER_LIFT,
  STACK_TITLE_HEIGHT,
  stackScale,
  stripHeight,
} from '@/lib/actionStack'
import { getActionCardClass, getActionSurfaceColor, type ActionItem } from '@/lib/actionsData'
import { cn } from '@/lib/utils'

const props = defineProps<{
  /** Vorderste Karte zuerst */
  actions: ActionItem[]
  /** z. B. „Mai 2027“ */
  label: string
  /** Die Karten liegen gerade im aufgeklappten Monatsfenster */
  hidden?: boolean
}>()

const emit = defineEmits<{
  'open-stack': []
  'open-action': [action: ActionItem]
}>()

const MOBILE_LAYERS = 3
const MOBILE_EDGE = 8
/** Erweiterte Trefferfläche, solange der Stapel offen ist */
const HIT_TOP = 26
const HIT_SIDE = 8
const LEAVE_DELAY_MS = 140

const isMobile = useMediaQuery('(max-width: 767px)')
const { frontendOnly } = useCurrentUser()
const { getAppearance } = useActionStickers()
const { transitionActionId, setTransitionActionId, getCardContainerTransitionStyle, getCardTitleTransitionStyle } = useActionTransition()

const count = computed(() => props.actions.length)
const layers = computed(() => isMobile.value ? props.actions.slice(0, MOBILE_LAYERS) : props.actions)
const offsets = computed(() =>
  isMobile.value ? layers.value.map((_, depth) => depth * MOBILE_EDGE) : restOffsets(count.value),
)
const restHeight = computed(() => offsets.value.at(-1) ?? 0)

function getColor(action: ActionItem) {
  return (frontendOnly ? getAppearance(action.id)?.color : undefined) ?? action.color
}

// ---------------------------------------------------------------------------
// Rückweg aus einer Aktion: Die Karte landet über dem Stapel und schiebt sich dann hinein
// ---------------------------------------------------------------------------
const RETURN_LIFT = 56
const RETURN_MS = 380

/** Tiefe der zurückkehrenden Karte, sonst 0 */
const returningDepth = ref(0)
const isSlidingIn = ref(false)
let returnTimer: ReturnType<typeof setTimeout> | undefined

/** Karten vor der zurückkehrenden liegen auch während des Seitenwechsels vor ihr */
function getFrontTransitionStyle(name: string | number): Record<string, string> | undefined {
  if (returningDepth.value === 0 || isSlidingIn.value) return undefined
  return { viewTransitionName: `action-stack-front-${name}`, viewTransitionClass: 'action-stack-front' }
}

function finishReturn() {
  clearTimeout(returnTimer)
  returningDepth.value = 0
  isSlidingIn.value = false
}

/** Ruhelage; während der Bewegung überschreiben --stack-y und --stack-scale die Werte */
function getLayerStyle(depth: number) {
  const isReturning = depth > 0 && depth === returningDepth.value
  if (isReturning && !isSlidingIn.value) {
    return {
      height: `calc(100% - ${restHeight.value}px)`,
      zIndex: 50 - depth,
      transform: `translate3d(0, ${-RETURN_LIFT}px, 0) scale(${stackScale(depth, 1)})`,
      ...getCardContainerTransitionStyle(layers.value[depth]!.id),
    }
  }
  const scale = isMobile.value ? 1 - depth * 0.095 : stackScale(depth, 0)
  return {
    transition: isReturning ? `transform ${RETURN_MS}ms cubic-bezier(.3, .1, .2, 1)` : undefined,
    ...(depth < returningDepth.value ? getFrontTransitionStyle(depth) : undefined),
    height: `calc(100% - ${restHeight.value}px)`,
    zIndex: 50 - depth,
    transform: `translate3d(0, var(--stack-y, ${restHeight.value - offsets.value[depth]!}px), 0) scale(var(--stack-scale, ${scale}))`,
  }
}

// ---------------------------------------------------------------------------
// Lupe
// ---------------------------------------------------------------------------
const sceneRef = ref<HTMLElement | null>(null)
const buttonRef = ref<HTMLButtonElement | null>(null)
const badgeRef = ref<HTMLElement | null>(null)
const layerRefs = ref<HTMLElement[]>([])

const live = ref(false)
const active = ref(0)
/** Karte mit aufgeklapptem Titel; bleibt offen, wenn der Zeiger auf die vordere Karte wechselt */
const openDepth = ref(1)
const announcement = ref('')

/** Laufende Werte der Animation, bewusst nicht reaktiv */
const motion = { hover: 0, badge: 0, tilt: 0, tiltTarget: 0, gaps: [] as number[] }
const badgeWidths = reactive({ rest: 0, open: 0 })
let frame = 0
let leaveTimer: ReturnType<typeof setTimeout> | undefined

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function clearMotionStyles() {
  for (const layer of layerRefs.value) {
    layer.style.removeProperty('--stack-y')
    layer.style.removeProperty('--stack-scale')
  }
  for (const name of ['--badge-y', '--badge-width', '--badge-rest', '--badge-open']) badgeRef.value?.style.removeProperty(name)
  sceneRef.value?.style.removeProperty('transform')
  buttonRef.value?.style.removeProperty('inset')
}

function draw() {
  const { hover, badge, gaps, tilt } = motion
  const rest = restHeight.value
  const hoverHeights = [0]
  for (let depth = 1; depth < count.value; depth++) hoverHeights.push(hoverHeights[depth - 1]! + (gaps[depth] ?? 0))
  const hoverHeight = hoverHeights.at(-1)!
  const front = rest + (hoverHeight - rest) * hover - STACK_HOVER_LIFT * hover

  layerRefs.value.forEach((layer) => {
    const depth = Number(layer.dataset.depth)
    const offset = offsets.value[depth] ?? 0
    const up = offset + ((hoverHeights[depth] ?? 0) - offset) * hover
    layer.style.setProperty('--stack-y', `${front - up}px`)
    layer.style.setProperty('--stack-scale', String(stackScale(depth, hover)))
  })

  if (sceneRef.value) sceneRef.value.style.transform = `perspective(950px) rotateY(${tilt * 2 * hover}deg)`

  // Breite und Text des Badges wachsen stufenlos mit, statt beim Wechsel zu springen
  const badgeStyle = badgeRef.value?.style
  badgeStyle?.setProperty('--badge-y', `${front - 10 + 20 * badge}px`)
  badgeStyle?.setProperty('--badge-width', `${badgeWidths.rest + (badgeWidths.open - badgeWidths.rest) * badge}px`)
  badgeStyle?.setProperty('--badge-rest', String(Math.max(0, 1 - badge * 2)))
  badgeStyle?.setProperty('--badge-open', String(Math.min(1, Math.max(0, badge * 2 - 0.8))))

  if (buttonRef.value) {
    const extra = Math.max(0, hoverHeight - rest)
    buttonRef.value.style.inset = live.value ? `${-HIT_TOP}px ${-HIT_SIDE}px ${-extra}px` : ''
  }
}

function step() {
  frame = 0
  const target = live.value ? 1 : 0
  const jump = prefersReducedMotion()
  const approach = (value: number, goal: number, factor: number) =>
    jump || Math.abs(goal - value) < 0.002 ? goal : value + (goal - value) * factor

  motion.hover = approach(motion.hover, target, 0.16)
  motion.badge = approach(motion.badge, motion.hover, 0.14)
  motion.tilt = jump ? 0 : approach(motion.tilt, motion.tiltTarget, 0.16)
  let moving = motion.hover !== target || motion.badge !== target || (!jump && motion.tilt !== motion.tiltTarget)
  for (let depth = 1; depth < count.value; depth++) {
    const goal = stripHeight(depth, count.value, openDepth.value)
    motion.gaps[depth] = approach(motion.gaps[depth] ?? goal, goal, 0.24)
    if (motion.gaps[depth] !== goal) moving = true
  }

  if (!moving && !live.value) {
    openDepth.value = 1
    clearMotionStyles()
    return
  }
  draw()
  if (moving) requestStep()
}

function requestStep() {
  if (!frame) frame = requestAnimationFrame(step)
}

function start() {
  clearTimeout(leaveTimer)
  finishReturn()
  if (live.value) return
  const [rest, open] = badgeRef.value?.querySelectorAll<HTMLElement>('[data-badge-label]') ?? []
  badgeWidths.rest = rest?.offsetWidth ?? 0
  badgeWidths.open = open?.offsetWidth ?? 0
  live.value = true
}

function stop() {
  clearTimeout(leaveTimer)
  live.value = false
  active.value = 0
  motion.tiltTarget = 0
  requestStep()
}

/** Sofort zurück in die Ruhelage, z. B. wenn das Fenster die Karten übernimmt */
function reset() {
  finishReturn()
  clearTimeout(leaveTimer)
  cancelAnimationFrame(frame)
  frame = 0
  live.value = false
  active.value = 0
  Object.assign(motion, { hover: 0, badge: 0, tilt: 0, tiltTarget: 0, gaps: [] })
  openDepth.value = 1
  clearMotionStyles()
}

function handlePointerMove(event: PointerEvent) {
  const scene = sceneRef.value?.parentElement
  if (event.pointerType === 'touch' || isMobile.value || props.hidden || !scene) return
  const rect = scene.getBoundingClientRect()
  const y = event.clientY - rect.top
  motion.tiltTarget = Math.min(1, Math.max(-1, (event.clientX - rect.left) / rect.width * 2 - 1))

  if (!live.value) {
    start()
    active.value = enterStack(y, count.value, openDepth.value)
    if (active.value > 0) openDepth.value = active.value
  }
  else {
    clearTimeout(leaveTimer)
    const next = moveInStack(y, count.value, { active: active.value, open: openDepth.value })
    active.value = next.active
    openDepth.value = next.open
  }
  requestStep()
}

function handlePointerLeave() {
  clearTimeout(leaveTimer)
  leaveTimer = setTimeout(stop, LEAVE_DELAY_MS)
}

/** Gibt den Fokus nach dem Schließen zurück, ohne den Stapel gleich wieder aufzuklappen */
let isReturningFocus = false
function focus() {
  isReturningFocus = true
  buttonRef.value?.focus({ preventScroll: true })
  isReturningFocus = false
}

function handleFocus() {
  if (isReturningFocus || isMobile.value || props.hidden || !buttonRef.value?.matches(':focus-visible')) return
  start()
  requestStep()
}

function handleArrow(direction: 1 | -1) {
  if (isMobile.value) return
  start()
  active.value = Math.min(count.value - 1, Math.max(0, active.value + direction))
  if (active.value > 0) openDepth.value = active.value
  announcement.value = active.value > 0
    ? props.actions[active.value]!.title
    : `Alle ${count.value} Aktionen ansehen`
  requestStep()
}

function handleClick(event: MouseEvent) {
  const pointerType = (event as PointerEvent).pointerType
  const byKeyboard = event.detail === 0
  // Direkt öffnet nur ein Titel, der schon lesbar aufgeklappt ist
  const isReadable = byKeyboard || (motion.gaps[active.value] ?? 0) >= STACK_TITLE_HEIGHT * 0.75
  const action = props.actions[active.value]
  if (live.value && active.value > 0 && action && isReadable && pointerType !== 'touch') {
    if (action.canAccess !== false) setTransitionActionId(action.id, getColor(action))
    emit('open-action', action)
    return
  }
  emit('open-stack')
}

/** Lage der Karten für das Auf- und Zuklappen des Fensters */
function getOrigin(): { box: DOMRect, cards: DOMRect[] } | null {
  const box = sceneRef.value?.parentElement?.getBoundingClientRect()
  if (!box) return null
  const cards = [...layerRefs.value]
    .sort((a, b) => Number(a.dataset.depth) - Number(b.dataset.depth))
    .map(layer => layer.getBoundingClientRect())
  return { box, cards }
}

watch([() => props.hidden, isMobile, () => props.actions.map(action => action.id).join()], reset, { flush: 'post' })
// Schon beim Aufbau, damit der Seitenwechsel die Karte in der herausgezogenen Lage erfasst
if (import.meta.client && transitionActionId.value && !props.hidden && !isMobile.value && !prefersReducedMotion()) {
  const depth = props.actions.findIndex(action => action.id === transitionActionId.value)
  if (depth > 0) {
    returningDepth.value = depth
    openDepth.value = depth
  }
}

// Der Seitenwechsel ist fertig, sobald die Kennung gelöscht wird
watch(transitionActionId, (id) => {
  if (id || returningDepth.value === 0) return
  isSlidingIn.value = true
  returnTimer = setTimeout(() => {
    finishReturn()
    if (!live.value) openDepth.value = 1
  }, RETURN_MS)
})

onMounted(() => {
  if (props.hidden) reset()
})
onBeforeUnmount(() => {
  clearTimeout(returnTimer)
  clearTimeout(leaveTimer)
  cancelAnimationFrame(frame)
})

defineExpose({ getOrigin, focus })
</script>

<template>
  <div
    :class="cn('group/stack relative aspect-[1.68/1] w-full', (live || returningDepth > 0) && 'z-20', props.hidden && 'invisible')"
    :data-live="live"
  >
    <button
      ref="buttonRef"
      type="button"
      class="absolute inset-0 z-10 cursor-pointer rounded-md outline-none md:rounded-xl"
      :aria-label="`${props.label}: ${count} Aktionen anzeigen`"
      :aria-description="isMobile ? undefined : 'Mit den Pfeiltasten eine Aktion wählen, mit Enter öffnen'"
      aria-haspopup="dialog"
      @pointerenter="handlePointerMove"
      @pointermove="handlePointerMove"
      @pointerleave="handlePointerLeave"
      @focus="handleFocus"
      @blur="stop"
      @keydown.up.prevent="handleArrow(1)"
      @keydown.down.prevent="handleArrow(-1)"
      @click="handleClick"
    />

    <div
      ref="sceneRef"
      class="pointer-events-none absolute inset-0"
      inert
    >
      <div
        v-for="(action, depth) in layers"
        :key="action.id"
        ref="layerRefs"
        :data-depth="depth"
        :class="cn(
          'absolute inset-x-0 top-0 origin-top rounded-md bg-background ring-2 ring-background md:rounded-xl',
          depth === 0 && active === 0 && 'outline-offset-2 group-has-[:focus-visible]/stack:outline-2 group-has-[:focus-visible]/stack:outline-ring',
        )"
        :style="getLayerStyle(depth)"
      >
        <template v-if="depth === 0">
          <MobileActionCard
            v-if="isMobile"
            :action="action"
            :disable-transition="props.hidden"
            :enable-tilt="false"
          />
          <ActionCard
            v-else
            :action="action"
            size="compact"
            soft-shadow
            reserve-corner
            :disable-transition="props.hidden"
            :enable-tilt="false"
          />
        </template>

        <div
          v-else
          :class="cn('relative h-full overflow-hidden rounded-[inherit]', getActionCardClass(getColor(action)))"
        >
          <!-- Solange ein Titel gewählt ist, treten die übrigen Karten zurück -->
          <div
            :class="cn(
              'absolute inset-0 bg-background transition-opacity duration-200',
              active > 0 && active !== depth ? 'opacity-45' : 'opacity-0',
            )"
          />
          <div :class="cn('absolute inset-0 bg-current transition-opacity duration-200', active === depth ? 'opacity-10' : 'opacity-0')" />
          <div class="absolute inset-0 rounded-[inherit] border border-current opacity-10" />
          <!-- Sichtbarer Streifen der Karte, aus dem die Aktion herauswächst -->
          <div
            v-if="live && !props.hidden"
            class="absolute inset-x-0 top-0"
            :style="{ height: `${STACK_TITLE_HEIGHT}px`, ...getCardContainerTransitionStyle(action.id) }"
          />
          <div
            v-if="!isMobile"
            class="relative flex items-center justify-between gap-2 px-4 pt-[7px]"
          >
            <p
              :class="cn(
                'min-w-0 truncate text-[15px] leading-5 font-semibold tracking-tight transition-opacity duration-150',
                stripHeight(depth, count, openDepth) < STACK_TITLE_HEIGHT && 'opacity-0',
              )"
              :style="(live || depth === returningDepth) && !props.hidden ? getCardTitleTransitionStyle(action.id) : undefined"
            >
              {{ action.title }}
            </p>
            <ArrowRight
              :class="cn(
                'size-4.5 shrink-0 transition duration-200',
                active === depth ? 'translate-x-0 opacity-100' : '-translate-x-1.5 opacity-0',
              )"
            />
          </div>
        </div>
      </div>

      <!-- Anzahl: in Ruhe „+N“ auf der Kante, aufgeklappt „Alle N“ in der vorderen Karte -->
      <div
        ref="badgeRef"
        :class="cn(
          'absolute top-0 right-2 z-[60] h-[17px] rounded-full ring-2 ring-background md:right-3 md:h-[19px]',
          getActionCardClass(getColor(props.actions[0]!)),
        )"
        :style="{
          ...getFrontTransitionStyle('badge'),
          width: 'var(--badge-width, auto)',
          transform: `translate3d(0, var(--badge-y, ${restHeight - (isMobile ? 8 : 10)}px), 0)`,
        }"
      >
        <div class="absolute inset-0 rounded-full bg-current" />
        <div
          class="relative h-full overflow-hidden rounded-full text-[11px] leading-[17px] font-semibold whitespace-nowrap text-(--badge-text) tabular-nums md:text-xs md:leading-[19px] dark:text-background"
          :style="{ '--badge-text': getActionSurfaceColor(getColor(props.actions[0]!)) }"
        >
          <span
            data-badge-label
            class="float-right inline-block px-1.5 md:px-2"
            :style="{ opacity: 'var(--badge-rest, 1)' }"
          >+{{ count - 1 }}</span>
          <span
            data-badge-label
            class="absolute top-0 right-0 px-2"
            :style="{ opacity: 'var(--badge-open, 0)' }"
          >Alle {{ count }}</span>
        </div>
      </div>
    </div>

    <span class="sr-only" aria-live="polite">{{ announcement }}</span>
  </div>
</template>
