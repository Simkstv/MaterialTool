<script setup lang="ts">
import type { Component } from 'vue'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

withDefaults(defineProps<{
  ariaLabel?: string
  position?: 'absolute' | 'fixed'
  visibilityClass?: string
  pillClass?: string
  fabIcon?: Component
  fabLabel?: string
  fabDisabled?: boolean
}>(), {
  ariaLabel: 'Aktionen',
  position: 'absolute',
  visibilityClass: 'lg:hidden',
  pillClass: undefined,
  fabIcon: undefined,
  fabLabel: undefined,
  fabDisabled: false,
})

const emit = defineEmits<{
  'fab-click': []
}>()
</script>

<template>
  <nav
    :aria-label="ariaLabel"
    :class="cn(
      'pointer-events-none inset-x-0 bottom-0 z-30 flex items-center justify-center gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]',
      position === 'fixed' ? 'fixed' : 'absolute',
      visibilityClass,
    )"
  >
    <div
      :class="cn(
        'pointer-events-auto inline-flex h-[62px] max-w-full min-w-0 items-center gap-1 rounded-full border border-border bg-background/95 p-2 shadow-[0_10px_32px_-4px_rgb(0_0_0/0.14),0_2px_10px_-2px_rgb(0_0_0/0.07)] backdrop-blur-md dark:bg-card/95 dark:shadow-[0_12px_36px_-4px_rgb(0_0_0/0.45)]',
        pillClass,
      )"
    >
      <slot />
    </div>

    <Button
      v-if="fabIcon && fabLabel"
      type="button"
      size="icon"
      :disabled="fabDisabled"
      :aria-label="fabLabel"
      class="pointer-events-auto size-[60px] shrink-0 rounded-xl shadow-[0_10px_28px_-4px_rgb(0_0_0/0.22),0_2px_10px_-2px_rgb(0_0_0/0.1)] transition-all duration-200 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
      @click="emit('fab-click')"
    >
      <component
        :is="fabIcon"
        class="size-[22px] shrink-0"
      />
    </Button>
  </nav>
</template>
