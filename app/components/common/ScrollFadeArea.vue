<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  contentClass?: string
  /** `lg` läuft unten weiter aus als oben (z. B. über den Buttons eines Sheets) */
  fadeSize?: 'sm' | 'md' | 'lg'
  /** Fläche, in die der Inhalt ausläuft */
  surface?: 'background' | 'popover'
}>(), {
  contentClass: '',
  fadeSize: 'md',
  surface: 'background',
})

const scrollerRef = ref<HTMLElement | null>(null)
const canScrollUp = ref(false)
const canScrollDown = ref(false)

let resizeObserver: ResizeObserver | null = null
let mutationObserver: MutationObserver | null = null

function updateScrollState() {
  const el = scrollerRef.value
  if (!el) return
  canScrollUp.value = el.scrollTop > 2
  canScrollDown.value = el.scrollTop + el.clientHeight < el.scrollHeight - 2
}

onMounted(async () => {
  await nextTick()
  updateScrollState()
  const el = scrollerRef.value
  if (!el) return

  resizeObserver = new ResizeObserver(updateScrollState)
  resizeObserver.observe(el)

  mutationObserver = new MutationObserver(updateScrollState)
  mutationObserver.observe(el, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  mutationObserver?.disconnect()
})

const fadeHeightClass = props.fadeSize === 'sm' ? 'h-8' : 'h-12'
const fadeColorClass = props.surface === 'popover' ? 'from-popover via-popover/75' : 'from-background via-background/75'
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col">
    <!-- Top fade when scrolled down -->
    <div
      aria-hidden="true"
      :class="cn(
        'pointer-events-none absolute inset-x-0 top-0 z-10 bg-linear-to-b to-transparent transition-opacity duration-200',
        fadeColorClass,
        fadeHeightClass,
        canScrollUp ? 'opacity-100' : 'opacity-0',
      )"
    />

    <!-- Scrollable content with custom scrollbar flush on the right edge -->
    <div
      ref="scrollerRef"
      :class="cn(
        'flex min-h-0 flex-1 flex-col overflow-y-auto scrollbar-subtle',
        props.contentClass,
      )"
      @scroll="updateScrollState"
    >
      <slot />
    </div>

    <!-- Bottom fade when more items are below -->
    <div
      aria-hidden="true"
      :class="cn(
        'pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-linear-to-t to-transparent transition-opacity duration-200',
        fadeColorClass,
        props.fadeSize === 'lg' ? 'h-16' : fadeHeightClass,
        canScrollDown ? 'opacity-100' : 'opacity-0',
      )"
    />
  </div>
</template>
