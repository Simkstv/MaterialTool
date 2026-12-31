<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { ChevronLeft } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  title: string
  showBack?: boolean
  backLabel?: string
  class?: HTMLAttributes['class']
}>(), {
  showBack: true,
  backLabel: 'Zurück',
  class: undefined,
})

const emit = defineEmits<{
  back: []
}>()
</script>

<template>
  <header
    :class="cn(
      'flex min-h-16 w-full shrink-0 items-center justify-between gap-2 bg-background px-3 pt-[env(safe-area-inset-top)]',
      props.class,
    )"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <button
        v-if="props.showBack"
        type="button"
        :aria-label="props.backLabel"
        class="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-foreground transition-colors hover:bg-secondary active:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @click="emit('back')"
      >
        <ChevronLeft
          class="size-[22px]"
          aria-hidden="true"
        />
      </button>

      <span class="truncate text-lg font-semibold leading-6 text-foreground">
        {{ props.title }}
      </span>
    </div>

    <div
      v-if="$slots.actions"
      class="flex shrink-0 items-center gap-1.5"
    >
      <slot name="actions" />
    </div>
  </header>
</template>
