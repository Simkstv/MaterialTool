<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  contentClass?: string
  /** Fläche, in die der Inhalt an den Rändern ausläuft */
  surface?: 'background' | 'popover'
}>(), {
  contentClass: '',
  surface: 'background',
})

const scrollerRef = ref<HTMLElement | null>(null)
const canScrollLeft = ref(false)
const canScrollRight = ref(false)
let resizeObserver: ResizeObserver | null = null

function updateScrollState() {
  const el = scrollerRef.value
  if (!el) return
  canScrollLeft.value = el.scrollLeft > 2
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
}

onMounted(() => {
  updateScrollState()
  if (!scrollerRef.value) return
  resizeObserver = new ResizeObserver(updateScrollState)
  resizeObserver.observe(scrollerRef.value)
})

onBeforeUnmount(() => resizeObserver?.disconnect())
</script>

<template>
  <div class="relative min-w-0">
    <div
      ref="scrollerRef"
      :class="cn('overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-hidden', props.contentClass)"
      @scroll="updateScrollState"
    >
      <slot />
    </div>
    <div
      aria-hidden="true"
      :class="cn(
        'pointer-events-none absolute inset-y-0 left-0 w-9 bg-linear-to-r to-transparent transition-opacity duration-200',
        props.surface === 'popover' ? 'from-popover' : 'from-background',
        canScrollLeft ? 'opacity-100' : 'opacity-0',
      )"
    />
    <div
      aria-hidden="true"
      :class="cn(
        'pointer-events-none absolute inset-y-0 right-0 w-9 bg-linear-to-l to-transparent transition-opacity duration-200',
        props.surface === 'popover' ? 'from-popover' : 'from-background',
        canScrollRight ? 'opacity-100' : 'opacity-0',
      )"
    />
  </div>
</template>
