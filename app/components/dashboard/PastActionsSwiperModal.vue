<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Users,
  X,
} from '@lucide/vue'
import ActionCard from '@/components/aktionen/ActionCard.vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  formatDateRange,
  formatDurationLabel,
  getActionYear,
  type ActionItem,
} from '@/lib/actionsData'

const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  actions: ActionItem[]
}>()

const emit = defineEmits<{
  openAction: [actionId: string]
}>()

const selectedYear = ref<string>('all')
const activeIndex = ref(0)

// Drag / swipe state
const isDragging = ref(false)
const pointerStartX = ref(0)
const pointerStartY = ref(0)
const dragOffsetX = ref(0)
const dragOffsetY = ref(0)
const dragStartTime = ref(0)
const flyingDirection = ref<-1 | 1 | 0>(0)
const didDragMove = ref(false)

let activePointerId: number | null = null
let flyTimer: ReturnType<typeof setTimeout> | null = null

const availableYears = computed<number[]>(() => {
  const years = new Set(props.actions.map(item => getActionYear(item)))
  return Array.from(years).sort((a, b) => b - a)
})

const filteredActions = computed<ActionItem[]>(() => {
  const base = selectedYear.value === 'all'
    ? props.actions
    : props.actions.filter(item => String(getActionYear(item)) === selectedYear.value)
  return [...base].sort((a, b) => b.startDate.localeCompare(a.startDate))
})

const totalCount = computed(() => filteredActions.value.length)

const currentAction = computed<ActionItem | null>(() => {
  if (totalCount.value === 0) return null
  return filteredActions.value[activeIndex.value % totalCount.value] ?? null
})

// Cards visible in the fanned deck (0 = front card, 1..3 = tucked behind)
const visibleStack = computed(() => {
  const list = filteredActions.value
  const len = list.length
  if (len === 0) return []
  const count = Math.min(len, 4)
  const items: { action: ActionItem, depth: number, key: string }[] = []
  for (let depth = count - 1; depth >= 0; depth--) {
    const idx = (activeIndex.value + depth) % len
    const action = list[idx]
    if (action) {
      items.push({ action, depth, key: `${action.id}-${idx}` })
    }
  }
  return items
})

// Up to 4 real data chips strictly derived from ActionItem fields
const currentChips = computed(() => {
  const a = currentAction.value
  if (!a) return []
  const chips: { key: string, icon: typeof Users, label: string }[] = []
  if (a.participantsLabel) {
    chips.push({ key: 'participants', icon: Users, label: a.participantsLabel })
  }
  chips.push({ key: 'duration', icon: Calendar, label: formatDurationLabel(a) })
  if (a.location) {
    chips.push({ key: 'location', icon: MapPin, label: a.location })
  }
  return chips.slice(0, 4)
})

const currentSummaryLine = computed(() => {
  const a = currentAction.value
  if (!a) return ''
  return `${a.scope} · ${formatDateRange(a)} ${getActionYear(a)}`
})

watch(selectedYear, () => {
  activeIndex.value = 0
  resetDrag()
})

watch(open, (isOpen) => {
  if (isOpen) {
    activeIndex.value = 0
    selectedYear.value = 'all'
    resetDrag()
  }
  else {
    clearFlyTimer()
  }
})

function clearFlyTimer() {
  if (flyTimer) {
    clearTimeout(flyTimer)
    flyTimer = null
  }
}

function resetDrag() {
  isDragging.value = false
  dragOffsetX.value = 0
  dragOffsetY.value = 0
  flyingDirection.value = 0
  activePointerId = null
}

function cycle(step: 1 | -1) {
  if (totalCount.value <= 1 || flyingDirection.value !== 0) return
  flyingDirection.value = step
  clearFlyTimer()
  flyTimer = setTimeout(() => {
    activeIndex.value = (activeIndex.value + step + totalCount.value) % totalCount.value
    dragOffsetX.value = 0
    dragOffsetY.value = 0
    flyingDirection.value = 0
    flyTimer = null
  }, 240)
}

function onPointerDown(e: PointerEvent) {
  if (totalCount.value <= 1 || flyingDirection.value !== 0) return
  if (e.button !== 0 && e.pointerType === 'mouse') return
  activePointerId = e.pointerId
  isDragging.value = true
  didDragMove.value = false
  pointerStartX.value = e.clientX
  pointerStartY.value = e.clientY
  dragStartTime.value = performance.now()
  ;(e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId)
}

function onPointerMove(e: PointerEvent) {
  if (!isDragging.value || e.pointerId !== activePointerId) return
  const dx = e.clientX - pointerStartX.value
  const dy = e.clientY - pointerStartY.value
  if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
    didDragMove.value = true
  }
  dragOffsetX.value = dx
  dragOffsetY.value = dy * 0.25
}

function onPointerUp(e: PointerEvent) {
  if (!isDragging.value || e.pointerId !== activePointerId) return
  const dx = e.clientX - pointerStartX.value
  const elapsed = Math.max(1, performance.now() - dragStartTime.value)
  const velocity = Math.abs(dx) / elapsed
  isDragging.value = false
  activePointerId = null

  // Commit swipe if pulled far enough OR flicked quickly
  if (Math.abs(dx) >= 90 || (Math.abs(dx) >= 42 && velocity >= 0.38)) {
    const dir: 1 | -1 = dx < 0 ? 1 : -1
    cycle(dir)
  }
  else {
    // Playful spring snap-back
    dragOffsetX.value = 0
    dragOffsetY.value = 0
  }
}

function onFrontCardClick() {
  if (didDragMove.value || flyingDirection.value !== 0) return
  if (currentAction.value) {
    emit('openAction', currentAction.value.id)
  }
}

// Compute playful fan transform + drag parallax for each card in stack
function getCardStyle(depth: number) {
  const dragProgress = Math.min(1, Math.abs(dragOffsetX.value) / 220)
  const effectiveProgress = flyingDirection.value !== 0 ? 1 : dragProgress

  if (depth === 0) {
    if (flyingDirection.value !== 0) {
      const tx = flyingDirection.value === 1 ? -460 : 460
      const rot = flyingDirection.value === 1 ? -22 : 22
      return {
        transform: `translate3d(${tx}px, 28px, 0) rotate(${rot}deg) scale(0.92)`,
        opacity: '0',
        zIndex: 40,
        transition: 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms ease-out',
      }
    }
    const rot = dragOffsetX.value * 0.048
    const scale = isDragging.value ? 1.02 : 1
    return {
      transform: `translate3d(${dragOffsetX.value}px, ${dragOffsetY.value}px, 0) rotate(${rot}deg) scale(${scale})`,
      opacity: '1',
      zIndex: 40,
      transition: isDragging.value
        ? 'none'
        : 'transform 420ms cubic-bezier(0.34, 1.56, 0.64, 1)',
    }
  }

  // Playful fanned resting angles for tucked cards (matches Figma 1182:24259!)
  const restConfigs = [
    { x: 0, y: 0, rot: 0, scale: 1 },
    { x: -108, y: 8, rot: -7, scale: 0.8 },
    { x: 108, y: 8, rot: 8, scale: 0.8 },
    { x: -146, y: 18, rot: -14, scale: 0.74 },
  ]
  const from = restConfigs[Math.min(depth, restConfigs.length - 1)]!
  const to = restConfigs[Math.max(0, depth - 1)]!

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const x = lerp(from.x, to.x, effectiveProgress)
  const y = lerp(from.y, to.y, effectiveProgress)
  const rot = lerp(from.rot, to.rot, effectiveProgress)
  const scale = lerp(from.scale, to.scale, effectiveProgress)

  return {
    transform: `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) scale(${scale})`,
    opacity: depth === 3 ? String(lerp(0.85, 0.96, effectiveProgress)) : '1',
    zIndex: 40 - depth * 5,
    transition: isDragging.value
      ? 'none'
      : 'transform 380ms cubic-bezier(0.34, 1.38, 0.64, 1), opacity 260ms ease-out',
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'ArrowRight') {
    e.preventDefault()
    cycle(1)
  }
  else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    cycle(-1)
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  clearFlyTimer()
})
</script>

<template>
  <AppModal
    v-model:open="open"
    title="Vergangene Aktionen"
    size="xl"
    :show-header="false"
    :show-footer="false"
    content-class="p-0 overflow-hidden"
    dialog-class="md:max-w-[920px]"
  >
    <!-- Custom clean header matching Figma (NO visible subline!) -->
    <div class="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
      <div class="flex min-w-0 items-center gap-2">
        <h2 class="truncate text-base font-semibold leading-6 text-foreground">
          Vergangene Aktionen
        </h2>
        <span class="inline-flex h-5 shrink-0 items-center rounded-full bg-secondary px-2 text-xs font-medium text-secondary-foreground tabular-nums">
          {{ filteredActions.length }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <Tabs
          v-if="availableYears.length > 1"
          v-model="selectedYear"
          class="hidden sm:block"
        >
          <TabsList variant="nav" class="gap-1">
            <TabsTrigger variant="nav" value="all" class="h-7 px-2.5 text-xs">
              Alle
            </TabsTrigger>
            <TabsTrigger
              v-for="year in availableYears"
              :key="year"
              variant="nav"
              :value="String(year)"
              class="h-7 px-2.5 text-xs tabular-nums"
            >
              {{ year }}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Schließen"
          @click="open = false"
        >
          <X class="size-4" />
        </Button>
      </div>
    </div>

    <!-- Deck stage -->
    <div class="flex flex-col items-center justify-center gap-6 px-5 py-7 sm:px-8 sm:py-8">
      <div
        v-if="visibleStack.length > 0"
        class="flex w-full items-center justify-between gap-4 sm:gap-6"
      >
        <Button
          type="button"
          variant="outline"
          size="icon"
          class="relative z-50 hidden size-9 shrink-0 rounded-lg sm:inline-flex"
          :disabled="totalCount <= 1"
          aria-label="Vorherige Aktion"
          @click="cycle(-1)"
        >
          <ChevronLeft class="size-4" />
        </Button>

        <!-- Playful Fanned Card Stack (wide enough so fanned back cards never touch nav buttons) -->
        <div
          class="relative flex h-[240px] min-w-0 flex-1 touch-none select-none items-center justify-center sm:h-[310px]"
          aria-live="polite"
        >
          <div
            v-for="item in visibleStack"
            :key="item.key"
            class="absolute w-[280px] origin-center sm:w-[440px] motion-reduce:!transition-none"
            :class="[
              item.depth === 0
                ? (isDragging ? 'cursor-grabbing' : 'cursor-grab')
                : 'pointer-events-none',
            ]"
            :style="getCardStyle(item.depth)"
            @pointerdown="item.depth === 0 ? onPointerDown($event) : undefined"
            @pointermove="item.depth === 0 ? onPointerMove($event) : undefined"
            @pointerup="item.depth === 0 ? onPointerUp($event) : undefined"
            @pointercancel="item.depth === 0 ? onPointerUp($event) : undefined"
            @click="item.depth === 0 ? onFrontCardClick() : undefined"
          >
            <div class="rounded-xl shadow-xl">
              <ActionCard
                :action="item.action"
                :interactive="false"
                :enable-tilt="item.depth === 0 && !isDragging"
                disable-transition
                elevated
              />
            </div>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="icon"
          class="relative z-50 hidden size-9 shrink-0 rounded-lg sm:inline-flex"
          :disabled="totalCount <= 1"
          aria-label="Nächste Aktion"
          @click="cycle(1)"
        >
          <ChevronRight class="size-4" />
        </Button>
      </div>

      <!-- Mobile prev/next buttons for accessibility -->
      <div
        v-if="totalCount > 1"
        class="flex items-center gap-2 sm:hidden"
      >
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label="Vorherige Aktion"
          @click="cycle(-1)"
        >
          <ChevronLeft class="size-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label="Nächste Aktion"
          @click="cycle(1)"
        >
          <ChevronRight class="size-4" />
        </Button>
      </div>

      <!-- Real data chips (max 4, zero fake facts, zero click hint!) -->
      <div
        v-if="currentAction"
        class="flex flex-col items-center gap-3 text-center"
      >
        <div class="flex flex-wrap items-center justify-center gap-2">
          <span
            v-for="chip in currentChips"
            :key="chip.key"
            class="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-medium leading-4 text-foreground"
          >
            <component :is="chip.icon" class="size-3.5 text-muted-foreground" />
            <span>{{ chip.label }}</span>
          </span>
        </div>
        <p class="text-xs text-muted-foreground tabular-nums">
          {{ currentSummaryLine }}
        </p>
      </div>

      <p
        v-else
        class="py-12 text-sm text-muted-foreground"
      >
        Für dieses Jahr gibt es keine vergangenen Aktionen.
      </p>
    </div>
  </AppModal>
</template>
