<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FileText, Package, Paperclip } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { PLANER_BLOCK_TYPES } from './planerConfig'

export type PlanerBlockType = 'Programm' | 'Essen' | 'Neutral'
export type PlanerBlockSize = 'Default' | 'Small' | 'Tiny'
export type PlanerBlockIndicatorTab = 'overview' | 'material'

const props = withDefaults(
  defineProps<{
    title?: string
    recipeName?: string
    time?: string
    dayLabel?: string
    type?: PlanerBlockType
    size?: PlanerBlockSize
    compact?: boolean
    people?: string[]
    heightPx?: number
    canRollTop?: boolean
    canRollBottom?: boolean
    seamTop?: boolean
    seamBottom?: boolean
    shiftPressed?: boolean
    isSelected?: boolean
    isPlaceholder?: boolean
    isFloating?: boolean
    interactive?: boolean
    hasNotes?: boolean
    attachmentsCount?: number
    materialsCount?: number
    class?: string
  }>(),
  {
    title: 'Programmpunkt',
    time: '10:00 – 11:30',
    type: 'Programm',
    size: 'Default',
    compact: false,
    people: () => [],
    canRollTop: false,
    canRollBottom: false,
    seamTop: false,
    seamBottom: false,
    shiftPressed: false,
    isSelected: false,
    isPlaceholder: false,
    isFloating: false,
    interactive: false,
    hasNotes: false,
    attachmentsCount: 0,
    materialsCount: 0,
  },
)

const emit = defineEmits<{
  startMove: [event: PointerEvent]
  startResize: [edge: 'top' | 'bottom', event: PointerEvent]
  activate: [event: KeyboardEvent]
  openTab: [tab: PlanerBlockIndicatorTab]
}>()

const isInteractive = computed(() => props.interactive && !props.isPlaceholder && !props.isFloating)

function handleCardKeydown(event: KeyboardEvent) {
  if (!isInteractive.value) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    emit('activate', event)
  }
}

const typeMeta = computed(() => PLANER_BLOCK_TYPES[props.type])
const isUltraShort = computed(() =>
  props.size === 'Tiny' && props.heightPx !== undefined && props.heightPx < 36,
)

const cardRef = ref<HTMLElement | null>(null)
const cardHeightPx = ref<number | null>(null)
const badgesContainerRef = ref<HTMLElement | null>(null)
const measureBadgeRefs = ref<HTMLElement[]>([])
const measureMoreRef = ref<HTMLElement | null>(null)
const visibleCount = ref(props.people.length)
const needsOverflowMeasure = computed(() =>
  props.size === 'Default' && (props.people.length > 1 || inlineIndicators.value),
)

function recomputeVisibleBadges() {
  const container = badgesContainerRef.value
  const total = props.people.length
  if (!container || !needsOverflowMeasure.value) {
    visibleCount.value = total
    return
  }

  const containerWidth = container.clientWidth
  if (containerWidth <= 0) {
    visibleCount.value = total
    return
  }

  const gap = 4
  const badgeWidths = props.people.map((_, idx) => measureBadgeRefs.value[idx]?.offsetWidth ?? 0)
  if (badgeWidths.some(w => w <= 0)) {
    nextTick(recomputeVisibleBadges)
    return
  }
  const fullWidth = badgeWidths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, total - 1)
  if (fullWidth <= containerWidth) {
    visibleCount.value = total
    return
  }

  const moreWidth = measureMoreRef.value?.offsetWidth ?? 28
  let nextVisible = 0
  let accWidth = 0

  for (let i = 0; i < total; i++) {
    const nextW = badgeWidths[i] ?? 0
    const widthWithBadgeAndMore = accWidth + (i > 0 ? gap : 0) + nextW + gap + moreWidth
    if (widthWithBadgeAndMore <= containerWidth) {
      accWidth += (i > 0 ? gap : 0) + nextW
      nextVisible = i + 1
    }
    else {
      break
    }
  }

  visibleCount.value = nextVisible
}

let badgesResizeObserver: ResizeObserver | null = null
let cardResizeObserver: ResizeObserver | null = null

function syncCardObserver() {
  cardResizeObserver?.disconnect()
  if (props.isFloating || props.isPlaceholder || !cardRef.value || typeof ResizeObserver === 'undefined') {
    cardHeightPx.value = null
    return
  }
  if (!cardResizeObserver) {
    cardResizeObserver = new ResizeObserver(() => {
      cardHeightPx.value = cardRef.value?.offsetHeight ?? null
    })
  }
  cardResizeObserver.observe(cardRef.value)
  cardHeightPx.value = cardRef.value.offsetHeight
}

function syncBadgeObserver() {
  badgesResizeObserver?.disconnect()
  if (!needsOverflowMeasure.value || !badgesContainerRef.value || typeof ResizeObserver === 'undefined') {
    visibleCount.value = props.people.length
    return
  }
  if (!badgesResizeObserver) {
    badgesResizeObserver = new ResizeObserver(() => {
      recomputeVisibleBadges()
    })
  }
  badgesResizeObserver.observe(badgesContainerRef.value)
  recomputeVisibleBadges()
}

onMounted(async () => {
  await nextTick()
  syncCardObserver()
  syncBadgeObserver()
})

onBeforeUnmount(() => {
  badgesResizeObserver?.disconnect()
  badgesResizeObserver = null
  cardResizeObserver?.disconnect()
  cardResizeObserver = null
})

const visiblePersonNames = computed(() => {
  if (props.people.length === 0) return []
  const count = Math.min(visibleCount.value, props.people.length)
  return props.people.slice(0, count)
})

const hiddenPeople = computed(() => {
  if (props.people.length === 0) return []
  const count = Math.min(visibleCount.value, props.people.length)
  if (count >= props.people.length) return []
  return props.people.slice(count)
})

const contentIndicators = computed(() => {
  const items: Array<{ key: string; icon: typeof FileText; label: string; tab: PlanerBlockIndicatorTab }> = []
  if (props.hasNotes) {
    items.push({ key: 'notes', icon: FileText, label: 'Notizen', tab: 'overview' })
  }
  if (props.attachmentsCount > 0) {
    items.push({
      key: 'attachments',
      icon: Paperclip,
      label: `${props.attachmentsCount} ${props.attachmentsCount === 1 ? 'Anhang' : 'Anhänge'}`,
      tab: 'overview',
    })
  }
  if (props.materialsCount > 0) {
    items.push({
      key: 'materials',
      icon: Package,
      label: `${props.materialsCount} Material`,
      tab: 'material',
    })
  }
  return items
})

const showContentIndicators = computed(() =>
  !props.isPlaceholder
  && !props.isFloating
  && props.size === 'Default'
  && contentIndicators.value.length > 0,
)

const hasFullHeightClass = computed(() =>
  props.class?.split(/\s+/).includes('h-full') ?? false,
)

const inlineIndicators = computed(() =>
  showContentIndicators.value
  && props.people.length > 0
  && (props.heightPx !== undefined ? props.heightPx < 108 : (cardHeightPx.value ?? 0) < 100),
)

watch(
  [badgesContainerRef, () => props.size, () => props.people.join('\0'), inlineIndicators, () => contentIndicators.value.length],
  async () => {
    await nextTick()
    syncBadgeObserver()
  },
  { flush: 'post' },
)
</script>

<template>
  <div
    :class="cn(
      'relative flex w-full flex-col items-start select-none',
      isUltraShort ? 'py-px' : 'py-1',
      props.class,
    )"
    :style="props.heightPx && !hasFullHeightClass ? { height: `${props.heightPx}px` } : undefined"
  >
    <!-- Top DragHandleWrapper (inside card by default; centered on seam when Shift + seamTop) -->
    <div
      v-if="!props.shiftPressed || !props.canRollTop || props.seamTop"
      :class="cn(
        'group/handle absolute inset-x-0 z-20 flex cursor-ns-resize justify-center',
        props.shiftPressed && props.seamTop
          ? '-top-1.5 h-3 items-center'
          : isUltraShort
            ? 'top-0 h-1.5 items-start pt-0.5'
            : ['top-0 items-start pt-[6px]', props.size === 'Tiny' ? 'h-2' : 'h-3'],
        (isPlaceholder || isFloating) && 'pointer-events-none',
      )"
      aria-hidden="true"
      @pointerdown.stop="emit('startResize', 'top', $event)"
    >
      <div
        :class="cn(
          'h-0.5 w-4 rounded-full transition-opacity group-hover/handle:opacity-100',
          props.shiftPressed && props.seamTop ? 'bg-foreground/45 opacity-100' : 'bg-foreground/30 opacity-0',
        )"
      />
    </div>

    <!-- Placeholder state -->
    <div
      v-if="isPlaceholder"
      class="w-full flex-1 rounded-lg bg-muted/65"
    />

    <!-- Card body (opaque backing prevents timeline grid lines from showing through translucent dark-mode tints) -->
    <div
      v-else
      class="flex w-full min-h-0 flex-1 flex-col rounded-lg bg-background"
    >
      <div
        ref="cardRef"
        :role="isInteractive ? 'button' : undefined"
        :tabindex="isInteractive ? 0 : undefined"
        :class="cn(
          'group/block relative flex w-full min-h-0 flex-1 flex-col overflow-hidden rounded-lg px-2 transition-colors',
          isUltraShort ? 'justify-center gap-0 py-0' : 'gap-1.5 py-1.5',
          isInteractive && 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          isFloating ? ['cursor-grabbing shadow-lg', typeMeta.floatingRingClass] : 'cursor-pointer',
          typeMeta.blockClass,
          isSelected && !isFloating && typeMeta.selectedClass,
        )"
        @pointerdown.stop="emit('startMove', $event)"
        @keydown="handleCardKeydown"
      >
      <div
        :class="cn(
          'flex w-full min-w-0 font-medium',
          isUltraShort
            ? 'flex-row items-center gap-1.5'
            : props.size === 'Tiny'
              ? 'flex-row items-baseline gap-2'
              : 'flex-col items-start',
        )"
      >
        <p
          :class="cn(
            'min-w-0 truncate',
            isUltraShort ? 'text-xs leading-4' : 'text-sm leading-5',
            props.size !== 'Tiny' && 'w-full',
          )"
          :title="props.recipeName ? `${props.title} · ${props.recipeName}` : props.title"
        >
          <span>{{ props.title }}</span>
          <span
            v-if="props.recipeName"
            class="font-normal opacity-80"
          >
            · {{ props.recipeName }}
          </span>
        </p>
        <p class="shrink-0 text-xs leading-4 opacity-80">
          {{ props.time }}
        </p>
      </div>
      <span
        v-if="isInteractive && props.dayLabel"
        class="sr-only"
      >
        {{ props.dayLabel }}
      </span>

      <div
        v-if="(props.size === 'Default' && props.people.length) || showContentIndicators"
        :class="cn(
          'flex w-full min-w-0',
          inlineIndicators
            ? 'items-center gap-1'
            : 'flex-1 flex-col justify-between gap-1.5',
        )"
      >
        <div
          v-if="props.size === 'Default' && props.people.length"
          ref="badgesContainerRef"
          :class="cn(
            'relative flex flex-nowrap items-center gap-1 overflow-hidden',
            inlineIndicators ? 'min-w-0 flex-1' : 'w-full',
          )"
        >
          <Badge
            v-for="(person, idx) in visiblePersonNames"
            :key="`${idx}-${person}`"
            size="sm"
            class="shrink-0 whitespace-nowrap border-transparent bg-background text-foreground"
          >
            {{ person }}
          </Badge>

          <TooltipProvider
            v-if="hiddenPeople.length > 0"
            :delay-duration="200"
          >
            <Tooltip>
              <TooltipTrigger as-child>
                <Badge
                  size="sm"
                  class="shrink-0 whitespace-nowrap border-transparent bg-background text-foreground"
                >
                  +{{ hiddenPeople.length }}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>
                {{ hiddenPeople.join(', ') }}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <!-- Hidden measurement row for dynamic 1-line badge overflow -->
          <div
            v-if="needsOverflowMeasure"
            aria-hidden="true"
            class="pointer-events-none invisible absolute left-0 top-0 flex w-max items-center gap-1 whitespace-nowrap"
          >
            <span
              v-for="(person, idx) in props.people"
              :key="`measure-${idx}-${person}`"
              :ref="el => { if (el) measureBadgeRefs[idx] = el as HTMLElement }"
              class="inline-flex shrink-0"
            >
              <Badge
                size="sm"
                class="border-transparent bg-background text-foreground"
              >
                {{ person }}
              </Badge>
            </span>
            <span
              ref="measureMoreRef"
              class="inline-flex shrink-0"
            >
              <Badge
                size="sm"
                class="border-transparent bg-background text-foreground"
              >
                +{{ Math.max(1, props.people.length - 1) }}
              </Badge>
            </span>
          </div>
        </div>

        <div
          v-if="showContentIndicators"
          :class="cn(
            'z-10 flex shrink-0 items-center gap-1',
            !inlineIndicators && 'mt-auto self-end',
          )"
        >
          <TooltipProvider :delay-duration="200">
            <Tooltip
              v-for="indicator in contentIndicators"
              :key="indicator.key"
            >
              <TooltipTrigger as-child>
                <button
                  v-if="isInteractive"
                  type="button"
                  :class="cn(
                    'inline-flex h-5 cursor-pointer items-center rounded-full bg-background/50 px-1.5 opacity-80 transition-[transform,opacity,background-color] duration-150 ease-out hover:scale-115 hover:bg-background/80 hover:opacity-100 focus-visible:scale-115 focus-visible:bg-background/80 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    typeMeta.iconClass,
                  )"
                  :aria-label="`${indicator.label} öffnen`"
                  @pointerdown.stop
                  @click.stop="emit('openTab', indicator.tab)"
                  @keydown.stop
                >
                  <component
                    :is="indicator.icon"
                    class="size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                </button>
                <span
                  v-else
                  :class="cn(
                    'inline-flex h-5 items-center rounded-full bg-background/50 px-1.5 opacity-80',
                    typeMeta.iconClass,
                  )"
                  :aria-label="indicator.label"
                >
                  <component
                    :is="indicator.icon"
                    class="size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {{ indicator.label }}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>
      </div>
    </div>

    <!-- Bottom DragHandleWrapper (inside card by default; centered on seam when Shift + seamBottom) -->
    <div
      v-if="!props.shiftPressed || !props.canRollBottom || props.seamBottom"
      :class="cn(
        'group/handle absolute inset-x-0 z-20 flex cursor-ns-resize justify-center',
        props.shiftPressed && props.seamBottom
          ? '-bottom-1.5 h-3 items-center'
          : isUltraShort
            ? 'bottom-0 h-1.5 items-end pb-0.5'
            : ['bottom-0 items-end pb-[6px]', props.size === 'Tiny' ? 'h-2' : 'h-3'],
        (isPlaceholder || isFloating) && 'pointer-events-none',
      )"
      aria-hidden="true"
      @pointerdown.stop="emit('startResize', 'bottom', $event)"
    >
      <div
        :class="cn(
          'h-0.5 w-4 rounded-full transition-opacity group-hover/handle:opacity-100',
          props.shiftPressed && props.seamBottom ? 'bg-foreground/45 opacity-100' : 'bg-foreground/30 opacity-0',
        )"
      />
    </div>
  </div>
</template>
