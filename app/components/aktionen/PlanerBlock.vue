<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

export type PlanerBlockType = 'Programm' | 'Essen' | 'Neutral'
export type PlanerBlockSize = 'Default' | 'Small' | 'Tiny'

const props = withDefaults(
  defineProps<{
    title?: string
    recipeName?: string
    time?: string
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
  },
)

const emit = defineEmits<{
  startMove: [event: PointerEvent]
  startResize: [edge: 'top' | 'bottom', event: PointerEvent]
}>()

const typeClasses: Record<PlanerBlockType, string> = {
  Programm: 'bg-[#e6e7ff] text-[#272962] hover:bg-[#dadcff] dark:bg-[#5b5bd6]/20 dark:text-[#c4c8ff] dark:hover:bg-[#5b5bd6]/30',
  Essen: 'bg-[#d6f1df] text-[#193b2d] hover:bg-[#c4e8d1] dark:bg-[#29a383]/20 dark:text-[#a7f3d0] dark:hover:bg-[#29a383]/30',
  Neutral: 'bg-[#ffdfb5] text-[#582d1d] hover:bg-[#ffd19a] dark:bg-[#f97316]/20 dark:text-[#fed7aa] dark:hover:bg-[#f97316]/30',
}

const selectedTypeClasses: Record<PlanerBlockType, string> = {
  Programm: 'bg-[#dadcff] ring-[1.5px] ring-inset ring-[#272962]/35 dark:bg-[#5b5bd6]/30 dark:ring-[#c4c8ff]/40',
  Essen: 'bg-[#c4e8d1] ring-[1.5px] ring-inset ring-[#193b2d]/35 dark:bg-[#29a383]/30 dark:ring-[#a7f3d0]/40',
  Neutral: 'bg-[#ffd19a] ring-[1.5px] ring-inset ring-[#582d1d]/35 dark:bg-[#f97316]/30 dark:ring-[#fed7aa]/40',
}

const floatingRingClasses: Record<PlanerBlockType, string> = {
  Programm: 'ring-[1.5px] ring-inset ring-[#272962]/30 dark:ring-[#c4c8ff]/35',
  Essen: 'ring-[1.5px] ring-inset ring-[#193b2d]/30 dark:ring-[#a7f3d0]/35',
  Neutral: 'ring-[1.5px] ring-inset ring-[#582d1d]/30 dark:ring-[#fed7aa]/35',
}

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
      class="w-full flex-1 rounded-[10px] bg-muted/65"
    />

    <!-- Card body -->
    <div
      v-else
      :class="cn(
        'flex w-full min-h-0 flex-1 flex-col gap-1.5 overflow-hidden rounded-[10px] px-2 py-1.5 transition-colors',
        isFloating ? ['cursor-grabbing shadow-lg', floatingRingClasses[props.type]] : 'cursor-pointer',
        typeClasses[props.type],
        isSelected && !isFloating && selectedTypeClasses[props.type],
      )"
      @pointerdown.stop="emit('startMove', $event)"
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
