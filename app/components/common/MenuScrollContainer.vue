<script setup lang="ts">
import { ChevronDown, ChevronUp } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    availableHeightVar?: string
    maxHeight?: string
    class?: string
  }>(),
  {
    availableHeightVar: undefined,
    maxHeight: '264px',
  },
)

const computedMaxHeight = computed(() =>
  props.availableHeightVar
    ? `min(${props.maxHeight}, var(${props.availableHeightVar}))`
    : props.maxHeight,
)

const viewportRef = ref<HTMLElement | null>(null)
const canScrollUp = ref(false)
const canScrollDown = ref(false)

let scrollInterval: ReturnType<typeof setInterval> | null = null
let resizeObserver: ResizeObserver | null = null
let mutationObserver: MutationObserver | null = null

function updateScrollState() {
  const el = viewportRef.value
  if (!el) return

  canScrollUp.value = el.scrollTop > 2
  canScrollDown.value = el.scrollTop + el.clientHeight < el.scrollHeight - 2
}

function startAutoScroll(direction: -1 | 1) {
  stopAutoScroll()
  const el = viewportRef.value
  if (!el) return

  el.scrollBy({ top: direction * 8 })
  scrollInterval = setInterval(() => {
    el.scrollBy({ top: direction * 8 })
    updateScrollState()
  }, 30)
}

function stopAutoScroll() {
  if (scrollInterval) {
    clearInterval(scrollInterval)
    scrollInterval = null
  }
}

onMounted(async () => {
  await nextTick()
  updateScrollState()

  const el = viewportRef.value
  if (!el) return

  resizeObserver = new ResizeObserver(updateScrollState)
  resizeObserver.observe(el)

  mutationObserver = new MutationObserver(updateScrollState)
  mutationObserver.observe(el, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  stopAutoScroll()
  resizeObserver?.disconnect()
  mutationObserver?.disconnect()
})
</script>

<template>
  <div class="relative overflow-hidden">
    <div
      v-show="canScrollUp"
      class="absolute inset-x-0 top-0 z-10 flex h-8 cursor-default items-start justify-center bg-linear-to-b from-background via-background/85 to-transparent pt-1.5"
      aria-hidden="true"
      @mouseenter="startAutoScroll(-1)"
      @mouseleave="stopAutoScroll"
    >
      <ChevronUp class="size-4" />
    </div>

    <div
      ref="viewportRef"
      :class="cn('scroll-py-1 overflow-x-hidden overflow-y-auto p-1', props.class)"
      :style="{ maxHeight: computedMaxHeight }"
      @scroll="updateScrollState"
    >
      <slot />
    </div>

    <div
      v-show="canScrollDown"
      class="absolute inset-x-0 bottom-0 z-10 flex h-8 cursor-default items-end justify-center bg-linear-to-t from-background via-background/85 to-transparent pb-1.5"
      aria-hidden="true"
      @mouseenter="startAutoScroll(1)"
      @mouseleave="stopAutoScroll"
    >
      <ChevronDown class="size-4" />
    </div>
  </div>
</template>
