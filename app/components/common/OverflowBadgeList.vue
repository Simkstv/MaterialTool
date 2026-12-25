<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Badge, type BadgeVariants } from '@/components/ui/badge'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface Props {
  items: string[]
  variant?: BadgeVariants['variant']
  size?: BadgeVariants['size']
  gap?: number
  tooltipDelay?: number
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left'
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'secondary',
  size: 'default',
  gap: 6,
  tooltipDelay: 200,
  tooltipSide: 'top',
  class: undefined,
})

const containerRef = ref<HTMLElement | null>(null)
const measureBadgeRefs = ref<HTMLElement[]>([])
const measureMoreRef = ref<HTMLElement | null>(null)
const visibleCount = ref(props.items.length)

const needsOverflowMeasure = computed(() => props.items.length > 1)

const visibleItems = computed(() => {
  if (props.items.length === 0) return []
  const count = Math.min(visibleCount.value, props.items.length)
  return props.items.slice(0, count)
})

const hiddenItems = computed(() => {
  if (props.items.length === 0) return []
  const count = Math.min(visibleCount.value, props.items.length)
  if (count >= props.items.length) return []
  return props.items.slice(count)
})

function recomputeVisibleBadges() {
  const container = containerRef.value
  const total = props.items.length
  if (!container || !needsOverflowMeasure.value) {
    visibleCount.value = total
    return
  }

  const containerWidth = container.clientWidth
  if (containerWidth <= 0) {
    visibleCount.value = total
    return
  }

  const badgeWidths = props.items.map((_, idx) => measureBadgeRefs.value[idx]?.offsetWidth ?? 0)
  if (badgeWidths.some(w => w <= 0)) {
    nextTick(recomputeVisibleBadges)
    return
  }

  const gap = props.gap
  const fullWidth = badgeWidths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, total - 1)
  if (fullWidth <= containerWidth) {
    visibleCount.value = total
    return
  }

  const moreWidth = measureMoreRef.value?.offsetWidth ?? 32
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

let resizeObserver: ResizeObserver | null = null

function syncObserver() {
  resizeObserver?.disconnect()
  if (!needsOverflowMeasure.value || !containerRef.value || typeof ResizeObserver === 'undefined') {
    visibleCount.value = props.items.length
    return
  }
  if (!resizeObserver) {
    resizeObserver = new ResizeObserver(() => {
      recomputeVisibleBadges()
    })
  }
  resizeObserver.observe(containerRef.value)
  recomputeVisibleBadges()
}

onMounted(async () => {
  await nextTick()
  syncObserver()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})

watch(
  [containerRef, () => props.items.join('\0'), () => props.gap, () => props.variant, () => props.size],
  async () => {
    measureBadgeRefs.value = []
    await nextTick()
    syncObserver()
  },
  { flush: 'post' },
)
</script>

<template>
  <div
    v-if="props.items.length > 0"
    ref="containerRef"
    :class="cn('relative flex w-full min-w-0 flex-nowrap items-center overflow-hidden', props.class)"
    :style="{ gap: `${props.gap}px` }"
  >
    <Badge
      v-for="item in visibleItems"
      :key="item"
      :variant="props.variant"
      :size="props.size"
    >
      {{ item }}
    </Badge>

    <TooltipProvider
      v-if="hiddenItems.length > 0"
      :delay-duration="props.tooltipDelay"
    >
      <Tooltip>
        <TooltipTrigger as-child>
          <Badge
            :variant="props.variant"
            :size="props.size"
            class="cursor-default"
          >
            +{{ hiddenItems.length }}
          </Badge>
        </TooltipTrigger>
        <TooltipContent :side="props.tooltipSide">
          {{ hiddenItems.join(', ') }}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>

    <!-- Hidden measurement row for dynamic single-line badge overflow -->
    <div
      v-if="needsOverflowMeasure"
      aria-hidden="true"
      class="pointer-events-none invisible absolute left-0 top-0 flex w-max items-center whitespace-nowrap"
      :style="{ gap: `${props.gap}px` }"
    >
      <span
        v-for="(item, idx) in props.items"
        :key="`measure-${idx}-${item}`"
        :ref="el => { if (el) measureBadgeRefs[idx] = el as HTMLElement }"
        class="inline-flex shrink-0"
      >
        <Badge
          :variant="props.variant"
          :size="props.size"
        >
          {{ item }}
        </Badge>
      </span>
      <span
        ref="measureMoreRef"
        class="inline-flex shrink-0"
      >
        <Badge
          :variant="props.variant"
          :size="props.size"
        >
          +{{ Math.max(1, props.items.length - 1) }}
        </Badge>
      </span>
    </div>
  </div>
</template>
