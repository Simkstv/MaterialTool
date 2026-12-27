<script setup lang="ts">
import { Check, Monitor, Moon, Sun } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = defineProps<{
  value: 'light' | 'dark' | 'auto'
  label: string
  description: string
  selected: boolean
}>()

const emit = defineEmits<{
  select: [value: 'light' | 'dark' | 'auto']
}>()

const iconMap = {
  light: Sun,
  dark: Moon,
  auto: Monitor,
}
</script>

<template>
  <button
    type="button"
    role="radio"
    :aria-checked="selected"
    :class="cn(
      'group flex w-full cursor-pointer flex-col gap-2.5 rounded-xl p-2 text-left outline-none transition-all',
      'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      selected
        ? 'bg-muted/70 ring-2 ring-primary'
        : 'bg-muted/40 ring-1 ring-border/40 hover:bg-muted/70 hover:ring-border',
    )"
    @click="emit('select', props.value)"
  >
    <!-- Mini-UI Vorschau -->
    <div
      class="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-black/10 dark:border-white/10"
      aria-hidden="true"
    >
      <!-- Hell -->
      <div
        v-if="value === 'light'"
        class="flex h-full w-full bg-white p-1.5"
      >
        <div class="flex w-[28%] flex-col gap-1 rounded-sm bg-neutral-100 p-1">
          <div class="h-1.5 w-full rounded-full bg-neutral-300" />
          <div class="h-1.5 w-4/5 rounded-full bg-neutral-200" />
          <div class="h-1.5 w-3/5 rounded-full bg-neutral-200" />
        </div>
        <div class="flex flex-1 flex-col gap-1.5 pl-1.5 pt-0.5">
          <div class="h-2 w-1/2 rounded-full bg-neutral-800/80" />
          <div class="h-1.5 w-4/5 rounded-full bg-neutral-200" />
          <div class="mt-auto grid grid-cols-2 gap-1">
            <div class="h-4 rounded-sm bg-neutral-100" />
            <div class="h-4 rounded-sm bg-neutral-100" />
          </div>
        </div>
      </div>

      <!-- Dunkel -->
      <div
        v-else-if="value === 'dark'"
        class="flex h-full w-full bg-neutral-950 p-1.5"
      >
        <div class="flex w-[28%] flex-col gap-1 rounded-sm bg-neutral-900 p-1">
          <div class="h-1.5 w-full rounded-full bg-neutral-700" />
          <div class="h-1.5 w-4/5 rounded-full bg-neutral-800" />
          <div class="h-1.5 w-3/5 rounded-full bg-neutral-800" />
        </div>
        <div class="flex flex-1 flex-col gap-1.5 pl-1.5 pt-0.5">
          <div class="h-2 w-1/2 rounded-full bg-neutral-200/80" />
          <div class="h-1.5 w-4/5 rounded-full bg-neutral-800" />
          <div class="mt-auto grid grid-cols-2 gap-1">
            <div class="h-4 rounded-sm bg-neutral-900" />
            <div class="h-4 rounded-sm bg-neutral-900" />
          </div>
        </div>
      </div>

      <!-- System (geteilt) -->
      <div
        v-else
        class="grid h-full w-full grid-cols-2"
      >
        <div class="flex h-full flex-col gap-1.5 bg-white p-1.5">
          <div class="h-2 w-3/4 rounded-full bg-neutral-800/80" />
          <div class="h-1.5 w-full rounded-full bg-neutral-200" />
          <div class="mt-auto h-4 rounded-sm bg-neutral-100" />
        </div>
        <div class="flex h-full flex-col gap-1.5 bg-neutral-950 p-1.5">
          <div class="h-2 w-3/4 rounded-full bg-neutral-200/80" />
          <div class="h-1.5 w-full rounded-full bg-neutral-800" />
          <div class="mt-auto h-4 rounded-sm bg-neutral-900" />
        </div>
      </div>

      <!-- Auswahl-Badge -->
      <span
        v-if="selected"
        class="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
      >
        <Check class="size-3 stroke-[2.5]" />
      </span>
    </div>

    <!-- Label & Kurzbeschreibung -->
    <div class="flex flex-col gap-0.5 px-1 pb-0.5">
      <span class="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <component
          :is="iconMap[value]"
          class="size-3.5 text-muted-foreground"
          aria-hidden="true"
        />
        {{ label }}
      </span>
      <span class="text-xs leading-4 text-muted-foreground">
        {{ description }}
      </span>
    </div>
  </button>
</template>
