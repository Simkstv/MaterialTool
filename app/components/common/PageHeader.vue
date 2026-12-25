
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Component, HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'

interface PageTab {
  label: string
  value: string
  icon?: Component
  badge?: string | number
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  title: string
  meta?: string
  tabs?: PageTab[]
  showBorder?: boolean
  showTabNav?: boolean
  hideTabActionsOnMobile?: boolean
  class?: HTMLAttributes['class']
}>(), {
  meta: undefined,
  tabs: () => [],
  showBorder: true,
  showTabNav: true,
  hideTabActionsOnMobile: false,
})

const emit = defineEmits<{
  'sticky-change': [visible: boolean]
}>()

const activeTab = defineModel<string>()

const selectedTab = computed({
  get: () => activeTab.value ?? props.tabs[0]?.value ?? '',
  set: (value: string) => {
    activeTab.value = value
  },
})

const titleRowRef = ref<HTMLElement | null>(null)
const tabScrollRef = ref<HTMLElement | null>(null)
const isStickyVisible = ref(false)
const canScrollTabsLeft = ref(false)
const canScrollTabsRight = ref(false)
let scrollContainer: HTMLElement | null = null
let tabResizeObserver: ResizeObserver | null = null

function updateScrollState() {
  if (!scrollContainer) return
  isStickyVisible.value = scrollContainer.scrollTop > 4
}

function updateTabScrollFades() {
  const el = tabScrollRef.value
  if (!el) {
    canScrollTabsLeft.value = false
    canScrollTabsRight.value = false
    return
  }
  canScrollTabsLeft.value = el.scrollLeft > 2
  canScrollTabsRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
}

watch(isStickyVisible, (visible) => {
  emit('sticky-change', visible)
})

watch(() => props.tabs, () => {
  nextTick(updateTabScrollFades)
}, { deep: true })

onMounted(() => {
  let el: HTMLElement | null = titleRowRef.value?.parentElement ?? null
  while (el) {
    const overflowY = getComputedStyle(el).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll') {
      scrollContainer = el
      break
    }
    el = el.parentElement
  }
  if (scrollContainer) {
    updateScrollState()
    scrollContainer.addEventListener('scroll', updateScrollState, { passive: true })
  }

  updateTabScrollFades()
  if (tabScrollRef.value && typeof ResizeObserver !== 'undefined') {
    tabResizeObserver = new ResizeObserver(() => {
      updateTabScrollFades()
    })
    tabResizeObserver.observe(tabScrollRef.value)
  }
})

onBeforeUnmount(() => {
  scrollContainer?.removeEventListener('scroll', updateScrollState)
  scrollContainer = null
  tabResizeObserver?.disconnect()
  tabResizeObserver = null
})
</script>

<template>
  <Tabs v-model="selectedTab" class="flex min-h-full w-full min-w-0 flex-col gap-0 md:min-h-0 md:flex-1">

    <!-- Title and primary actions: single sticky row on mobile (zero duplicate slots, zero scroll drift) -->
    <div
      ref="titleRowRef"
      :class="cn(
        'sticky -top-5 z-30 -mx-5 -mt-5 flex min-h-12 shrink-0 items-center justify-between gap-3 border-b bg-background px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3 transition-[border-color,box-shadow] duration-150 ease-out md:static md:mx-0 md:mt-0 md:min-h-8 md:border-b-0 md:bg-transparent md:p-0 md:pb-0 md:shadow-none dark:bg-card md:dark:bg-transparent',
        isStickyVisible
          ? 'border-border shadow-xs'
          : 'border-transparent shadow-none',
      )"
    >

      <!-- Title -->
      <div class="flex min-w-0 flex-1 items-baseline gap-x-2.5">
        <h1 class="truncate text-xl font-semibold leading-7 text-foreground md:text-2xl md:leading-8">
          {{ title }}
        </h1>

        <span
          v-if="meta || $slots.meta"
          class="hidden items-center gap-1.5 text-sm leading-5 text-muted-foreground md:flex"
        >
          <slot name="meta">
            {{ meta }}
          </slot>
        </span>
      </div>

      <!-- Primary actions -->
      <div
        v-if="$slots.actions"
        class="flex shrink-0 items-center gap-2 max-md:[&_[data-variant=outline]]:border-transparent max-md:[&_[data-variant=outline]]:bg-transparent max-md:[&_[data-variant=outline]]:shadow-none max-md:[&_[data-variant=outline]]:hover:bg-accent max-md:[&_[data-variant=outline]]:hover:text-accent-foreground max-md:[&_[data-variant=outline]]:active:bg-accent max-md:[&_[data-variant=outline]]:active:text-accent-foreground max-md:dark:[&_[data-variant=outline]]:border-transparent max-md:dark:[&_[data-variant=outline]]:bg-transparent max-md:dark:[&_[data-variant=outline]]:hover:bg-accent/50 max-md:dark:[&_[data-variant=outline]]:active:bg-accent/60"
      >
        <slot name="actions" />
      </div>

    </div>

    <header
      :class="cn(
        'flex shrink-0 flex-col gap-5 bg-background pt-2 md:gap-4 md:pt-4',
        props.showBorder
          ? '-mx-5 w-[calc(100%+2.5rem)] border-b border-border px-5 pb-4 md:mx-0 md:w-full md:px-0 md:pb-3'
          : !props.showTabNav
            ? 'w-full pb-5 md:pb-4'
            : 'w-full',
        props.class
      )"
    >

      <!-- Tabs and secondary actions -->
      <div
        v-if="props.showTabNav && (tabs.length || $slots['tab-actions'])"
        class="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4"
      >

        <!-- Dynamic tab navigation -->
        <div
          v-if="tabs.length"
          :class="cn(
            'relative -mx-5 min-w-0 md:mx-0',
            !$slots['tab-actions'] && 'md:flex-1'
          )"
        >
          <div
            ref="tabScrollRef"
            class="min-w-0 overflow-x-auto px-5 py-1 scrollbar-hidden md:px-0 md:py-0"
            @scroll="updateTabScrollFades"
          >
            <TabsList
              variant="nav"
              class="relative z-10 gap-1 md:gap-0"
            >
              <TabsTrigger
                v-for="tab in tabs"
                :key="tab.value"
                :value="tab.value"
                :disabled="tab.disabled"
                variant="nav"
              >
                <!-- Tab icon -->
                <component
                  :is="tab.icon"
                  v-if="tab.icon"
                  class="size-4 shrink-0"
                />

                {{ tab.label }}

                <!-- Optional badge -->
                <span
                  v-if="tab.badge !== undefined"
                  class="flex h-[22px] items-center
                         rounded-full bg-primary px-2
                         text-xs font-medium leading-4
                         text-primary-foreground"
                >
                  {{ tab.badge }}
                </span>
              </TabsTrigger>
            </TabsList>
          </div>

          <!-- Edge fade masks for horizontal scroll affordance -->
          <div
            v-show="canScrollTabsLeft"
            class="pointer-events-none absolute inset-y-0 left-0 z-20 w-8 bg-gradient-to-r from-background to-transparent"
            aria-hidden="true"
          />
          <div
            v-show="canScrollTabsRight"
            class="pointer-events-none absolute inset-y-0 right-0 z-20 w-10 bg-gradient-to-l from-background to-transparent"
            aria-hidden="true"
          />
        </div>

        <!-- Secondary actions -->
        <div
          v-if="$slots['tab-actions']"
          :class="cn(
            'w-full min-w-0 items-center gap-2.5 md:ml-auto md:w-auto md:shrink-0 md:gap-2',
            props.hideTabActionsOnMobile ? 'hidden md:flex' : 'flex',
          )"
        >
          <slot name="tab-actions" />
        </div>

      </div>

    </header>

    <!-- Page content -->
    <slot />

  </Tabs>
</template>
