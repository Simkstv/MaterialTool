<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { PLANER_BLOCK_TYPES } from './planerConfig'

export type PlanerBlockType = 'Programm' | 'Essen' | 'Neutral'
export type PlanerBlockSize = 'Default' | 'Small' | 'Tiny'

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
    class?: string
  }>(),
  {
    title: 'Programmpunkt',
    time: '10:00 – 11:30',
    type: 'Programm',
    size: 'Default',
    compact: false,
    people: () => ['Jacob'],
    canRollTop: false,
    canRollBottom: false,
    seamTop: false,
    seamBottom: false,
    shiftPressed: false,
    isSelected: false,
    isPlaceholder: false,
    isFloating: false,
    interactive: false,
  },
)

const emit = defineEmits<{
  startMove: [event: PointerEvent]
  startResize: [edge: 'top' | 'bottom', event: PointerEvent]
  activate: [event: KeyboardEvent]
}>()

const isInteractive = computed(() => props.interactive && !props.isPlaceholder && !props.isFloating)

const accessibleLabel = computed(() => {
  const titleWithRecipe = props.recipeName ? `${props.title} · ${props.recipeName}` : props.title
  const parts = [titleWithRecipe]
  if (props.dayLabel) {
    parts.push(props.dayLabel)
  }
  if (props.time) {
    parts.push(props.time)
  }
  if (props.people.length) {
    parts.push(`Verantwortlich: ${props.people.join(', ')}`)
  }
  return parts.join(', ')
})

function handleCardKeydown(event: KeyboardEvent) {
  if (!isInteractive.value) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    emit('activate', event)
  }
}

const typeMeta = computed(() => PLANER_BLOCK_TYPES[props.type])

const badgesContainerRef = ref<HTMLElement | null>(null)
const measureBadgeRefs = ref<HTMLElement[]>([])
const measureMoreRef = ref<HTMLElement | null>(null)
const visibleCount = ref(props.people.length)

function recomputeVisibleBadges() {
  const container = badgesContainerRef.value
  const total = props.people.length
  if (!container || total === 0 || props.size !== 'Default') {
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

onMounted(async () => {
  await nextTick()
  recomputeVisibleBadges()
  if (typeof ResizeObserver !== 'undefined') {
    badgesResizeObserver = new ResizeObserver(() => {
      recomputeVisibleBadges()
    })
    if (badgesContainerRef.value) {
      badgesResizeObserver.observe(badgesContainerRef.value)
    }
  }
})

onBeforeUnmount(() => {
  badgesResizeObserver?.disconnect()
})

watch(
  badgesContainerRef,
  async (el) => {
    badgesResizeObserver?.disconnect()
    if (!el) return
    await nextTick()
    badgesResizeObserver?.observe(el)
    recomputeVisibleBadges()
  },
  { flush: 'post' },
)

watch(
  () => [props.people, props.size] as const,
  async () => {
    await nextTick()
    recomputeVisibleBadges()
  },
  { deep: true },
)

const visiblePeople = computed(() => {
  if (props.people.length === 0) return []
  const count = Math.min(visibleCount.value, props.people.length)
  if (count >= props.people.length) {
    return props.people
  }
  const hiddenCount = props.people.length - count
  return [...props.people.slice(0, count), `+${hiddenCount}`]
})
</script>

<template>
  <div
    :class="cn('relative flex w-full flex-col items-start py-1 select-none', props.class)"
    :style="props.heightPx ? { height: `${props.heightPx}px` } : undefined"
  >
    <!-- Top DragHandleWrapper (inside card by default; centered on seam when Shift + seamTop) -->
    <div
      v-if="!props.shiftPressed || !props.canRollTop || props.seamTop"
      :class="cn(
        'group/handle absolute inset-x-0 z-20 flex cursor-ns-resize justify-center',
        props.shiftPressed && props.seamTop
          ? '-top-1.5 h-3 items-center'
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

    <!-- Card body -->
    <div
      v-else
      :role="isInteractive ? 'button' : undefined"
      :tabindex="isInteractive ? 0 : undefined"
      :aria-label="isInteractive ? accessibleLabel : undefined"
      :class="cn(
        'flex w-full min-h-0 flex-1 flex-col gap-1.5 overflow-hidden rounded-lg px-2 py-1.5 transition-colors',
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
          props.size === 'Tiny' ? 'flex-row items-baseline gap-2' : 'flex-col items-start',
        )"
      >
        <p
          class="min-w-0 truncate text-sm leading-5"
          :class="props.size !== 'Tiny' && 'w-full'"
          :title="props.recipeName ? `${props.title} · ${props.recipeName}` : props.title"
        >
          <span>{{ props.title }}</span>
          <span
            v-if="props.recipeName"
            class="font-normal opacity-75"
          >
            · {{ props.recipeName }}
          </span>
        </p>
        <p class="shrink-0 text-xs leading-4 opacity-60">
          {{ props.time }}
        </p>
      </div>

      <div
        v-if="props.size === 'Default' && props.people.length"
        ref="badgesContainerRef"
        class="relative flex w-full flex-nowrap items-center gap-1 overflow-hidden"
      >
        <Badge
          v-for="person in visiblePeople"
          :key="person"
          class="h-5 shrink-0 whitespace-nowrap border-transparent bg-background px-1.5 py-0 text-xs font-medium leading-4 text-foreground"
        >
          {{ person }}
        </Badge>

        <!-- Hidden measurement row for dynamic 1-line badge overflow -->
        <div
          aria-hidden="true"
          class="pointer-events-none invisible absolute left-0 top-0 flex w-max items-center gap-1 whitespace-nowrap"
        >
          <span
            v-for="(person, idx) in props.people"
            :key="`measure-${idx}-${person}`"
            :ref="el => { if (el) measureBadgeRefs[idx] = el as HTMLElement }"
            class="inline-flex shrink-0"
          >
            <Badge class="h-5 border-transparent bg-background px-1.5 py-0 text-xs font-medium leading-4 text-foreground">
              {{ person }}
            </Badge>
          </span>
          <span
            ref="measureMoreRef"
            class="inline-flex shrink-0"
          >
            <Badge class="h-5 border-transparent bg-background px-1.5 py-0 text-xs font-medium leading-4 text-foreground">
              +{{ Math.max(1, props.people.length - 1) }}
            </Badge>
          </span>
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
