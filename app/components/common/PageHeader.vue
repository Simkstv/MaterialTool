
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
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

type PageHeaderIconTone = 'indigo' | 'mint' | 'amber' | 'neutral'

const iconToneClasses: Record<PageHeaderIconTone, string> = {
  indigo: 'bg-brand-indigo text-brand-indigo-foreground',
  mint: 'bg-brand-mint text-brand-mint-foreground',
  amber: 'bg-brand-amber text-brand-amber-foreground',
  neutral: 'bg-secondary text-foreground',
}

const props = withDefaults(defineProps<{
  title: string
  meta?: string
  icon?: Component
  iconTone?: PageHeaderIconTone
  tabs?: PageTab[]
  showBorder?: boolean
  class?: HTMLAttributes['class']
}>(), {
  meta: undefined,
  iconTone: 'mint',
  tabs: () => [],
  showBorder: true,
})

const activeTab = defineModel<string>()

const selectedTab = computed({
  get: () => activeTab.value ?? props.tabs[0]?.value ?? '',
  set: (value: string) => {
    activeTab.value = value
  },
})

const titleRowRef = ref<HTMLElement | null>(null)
const isStickyVisible = ref(false)
let titleObserver: IntersectionObserver | null = null

onMounted(() => {
  if (!titleRowRef.value || typeof IntersectionObserver === 'undefined') return

  titleObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0]
      if (!entry) return
      isStickyVisible.value = !entry.isIntersecting && entry.boundingClientRect.top < 0
    },
    { threshold: 0 },
  )
  titleObserver.observe(titleRowRef.value)
})

onBeforeUnmount(() => {
  titleObserver?.disconnect()
  titleObserver = null
})
</script>

<template>
  <Tabs v-model="selectedTab" class="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-0">

    <!-- Mobile: Einschiebender Sticky-Abdecker beim Scrollen -->
    <div
      :aria-hidden="!isStickyVisible"
      :class="cn(
        'fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-background px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 transition-all duration-200 ease-out md:hidden dark:bg-card',
        isStickyVisible
          ? 'translate-y-0 opacity-100 shadow-xs'
          : 'pointer-events-none -translate-y-full opacity-0',
      )"
    >
      <div class="flex min-w-0 flex-1 items-center gap-2.5">
        <div
          v-if="icon"
          :class="cn(
            'flex size-7 shrink-0 items-center justify-center rounded-md',
            iconToneClasses[props.iconTone],
          )"
        >
          <component :is="icon" class="size-4" />
        </div>

        <span class="truncate text-base font-semibold leading-6 text-foreground">
          {{ title }}
        </span>
      </div>

      <div
        v-if="$slots.actions"
        class="flex shrink-0 items-center gap-2"
      >
        <slot name="actions" />
      </div>
    </div>

    <header
      :class="cn(
        'flex w-full shrink-0 flex-col gap-5 bg-background md:gap-4',
        props.showBorder && 'border-b border-border pb-4 md:pb-3',
        props.class
      )"
    >

      <!-- Title and primary actions -->
      <div
        ref="titleRowRef"
        class="flex min-h-8 items-center justify-between gap-3"
      >

        <!-- Title -->
        <div class="flex min-w-0 flex-1 items-center gap-3">

          <!-- Optional heading icon -->
          <div
            v-if="icon"
            :class="cn(
              'flex size-8 shrink-0 items-center justify-center rounded-lg',
              iconToneClasses[props.iconTone],
            )"
          >
            <component :is="icon" class="size-4.5" />
          </div>

          <div class="flex min-w-0 items-baseline gap-x-2.5">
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

        </div>

        <!-- Primary actions -->
        <div
          v-if="$slots.actions"
          class="flex shrink-0 items-center gap-2"
        >
          <slot name="actions" />
        </div>

      </div>

      <!-- Tabs and secondary actions -->
      <div
        v-if="tabs.length || $slots['tab-actions']"
        class="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4"
      >

        <!-- Dynamic tab navigation -->
        <div
          v-if="tabs.length"
          :class="cn(
            'relative -mx-5 min-w-0 overflow-x-auto px-5 scrollbar-hidden md:mx-0 md:px-0',
            !$slots['tab-actions'] && 'md:flex-1'
          )"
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

        <!-- Secondary actions -->
        <div
          v-if="$slots['tab-actions']"
          class="flex w-full min-w-0 items-center gap-2.5 md:ml-auto md:w-auto md:shrink-0 md:gap-2"
        >
          <slot name="tab-actions" />
        </div>

      </div>

    </header>

    <!-- Page content -->
    <slot />

  </Tabs>
</template>
