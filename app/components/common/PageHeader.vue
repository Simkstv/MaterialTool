
<script setup lang="ts">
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
  icon?: Component
  tabs?: PageTab[]
  class?: HTMLAttributes['class']
}>(), {
  tabs: () => [],
})

const activeTab = defineModel<string>()

const selectedTab = computed({
  get: () => activeTab.value ?? props.tabs[0]?.value ?? '',
  set: (value: string) => {
    activeTab.value = value
  },
})
</script>

<template>
  <Tabs v-model="selectedTab" class="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-0">

    <header
      :class="cn(
        'flex w-full shrink-0 flex-col gap-4 bg-background',
        props.class
      )"
    >

      <!-- Title and primary actions -->
      <div class="flex flex-wrap items-center justify-between gap-3">

        <!-- Title -->
        <div class="flex min-w-0 items-center gap-3">

          <!-- Optional heading icon -->
          <div
            v-if="icon"
            class="flex size-8 shrink-0 items-center
                   justify-center rounded-lg
                   bg-[#2b9a66] text-white"
          >
            <component :is="icon" class="size-5" />
          </div>

          <h1 class="truncate text-2xl font-semibold leading-8 text-foreground">
            {{ title }}
          </h1>

        </div>

        <!-- Primary actions -->
        <div
          v-if="$slots.actions"
          class="flex flex-wrap items-center gap-2"
        >
          <slot name="actions" />
        </div>

      </div>

      <!-- Tabs and secondary actions -->
      <div
        v-if="tabs.length || $slots['tab-actions']"
        class="flex flex-wrap items-end justify-between gap-4"
      >

        <!-- Dynamic tab navigation -->
        <div
          v-if="tabs.length"
          :class="cn(
            'relative min-w-0 overflow-x-auto',
            !$slots['tab-actions'] && 'flex-1'
          )"
        >

          <TabsList
            class="relative z-10 flex h-[29px] w-max justify-start
                   gap-0 rounded-none bg-transparent p-0"
          >

            <TabsTrigger
              v-for="tab in tabs"
              :key="tab.value"
              :value="tab.value"
              :disabled="tab.disabled"
              class="h-[29px] flex-none gap-1.5
                     rounded-none border-0 border-b
                     border-transparent bg-transparent
                     px-2.5 pt-1 pb-[5px] text-sm font-medium
                     leading-5 text-muted-foreground shadow-none
                     transition-colors hover:text-foreground

                     data-[state=active]:border-foreground
                     data-[state=active]:bg-transparent
                     data-[state=active]:text-foreground
                     data-[state=active]:shadow-none

                     dark:data-[state=active]:bg-transparent"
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

          <div
            class="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-border"
            aria-hidden="true"
          />

        </div>

        <!-- Secondary actions -->
        <div
          v-if="$slots['tab-actions']"
          class="ml-auto flex shrink-0 items-center gap-2"
        >
          <slot name="tab-actions" />
        </div>

      </div>

    </header>

    <!-- Page content -->
    <slot />

  </Tabs>
</template>
