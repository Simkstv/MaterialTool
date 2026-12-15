<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

export type PlanerBlockType = 'Programm' | 'Essen' | 'Neutral'
export type PlanerBlockSize = 'Default' | 'Small' | 'Tiny'

const props = withDefaults(
  defineProps<{
    title?: string
    time?: string
    type?: PlanerBlockType
    size?: PlanerBlockSize
    compact?: boolean
    people?: string[]
    heightPx?: number
    canRollTop?: boolean
    canRollBottom?: boolean
    shiftPressed?: boolean
    isSelected?: boolean
    isPlaceholder?: boolean
    isFloating?: boolean
    class?: string
  }>(),
  {
    title: 'Programmpunkt',
    time: '10:00 – 11:30',
    type: 'Programm',
    size: 'Default',
    compact: false,
    people: () => ['Jacob'],
    canRollTop: false,
    canRollBottom: false,
    shiftPressed: false,
    isSelected: false,
    isPlaceholder: false,
    isFloating: false,
  },
)

const emit = defineEmits<{
  startMove: [event: PointerEvent]
  startResize: [edge: 'top' | 'bottom', event: PointerEvent]
}>()

const typeClasses: Record<PlanerBlockType, string> = {
  Programm: 'bg-[#e6e7ff] text-[#272962] hover:bg-[#dadcff] dark:bg-[#5b5bd6]/20 dark:text-[#c4c8ff] dark:hover:bg-[#5b5bd6]/30',
  Essen: 'bg-[#d6f1df] text-[#193b2d] hover:bg-[#c4e8d1] dark:bg-[#29a383]/20 dark:text-[#a7f3d0] dark:hover:bg-[#29a383]/30',
  Neutral: 'bg-[#ffdfb5] text-[#582d1d] hover:bg-[#ffd19a] dark:bg-[#f97316]/20 dark:text-[#fed7aa] dark:hover:bg-[#f97316]/30',
}

const selectedTypeClasses: Record<PlanerBlockType, string> = {
  Programm: 'bg-[#dadcff] ring-[1.5px] ring-inset ring-[#272962]/35 dark:bg-[#5b5bd6]/30 dark:ring-[#c4c8ff]/40',
  Essen: 'bg-[#c4e8d1] ring-[1.5px] ring-inset ring-[#193b2d]/35 dark:bg-[#29a383]/30 dark:ring-[#a7f3d0]/40',
  Neutral: 'bg-[#ffd19a] ring-[1.5px] ring-inset ring-[#582d1d]/35 dark:bg-[#f97316]/30 dark:ring-[#fed7aa]/40',
}

const visiblePeople = computed(() => {
  if (props.compact && props.people.length > 1) {
    return [props.people[0]!, `+${props.people.length - 1}`]
  }
  return props.people
})
</script>

<template>
  <div
    :class="cn('relative flex w-full flex-col items-start py-1 select-none', props.class)"
    :style="props.heightPx ? { height: `${props.heightPx}px` } : undefined"
  >
    <!-- Top DragHandleWrapper (inside card by default; hidden when Shift rolling is owned by upper block) -->
    <div
      v-if="!(props.shiftPressed && props.canRollTop)"
      :class="cn(
        'group/handle absolute inset-x-0 top-0 z-20 flex cursor-ns-resize items-start justify-center pt-[6px]',
        props.size === 'Tiny' ? 'h-2' : 'h-3',
        (isPlaceholder || isFloating) && 'pointer-events-none',
      )"
      aria-hidden="true"
      @pointerdown.stop="emit('startResize', 'top', $event)"
    >
      <div class="h-0.5 w-4 rounded-full bg-foreground/30 opacity-0 transition-opacity group-hover/handle:opacity-100" />
    </div>

    <!-- Placeholder state -->
    <div
      v-if="isPlaceholder"
      class="w-full flex-1 rounded-[10px] border-2 border-dashed border-primary/40 bg-primary/5"
    />

    <!-- Card body -->
    <div
      v-else
      :class="cn(
        'flex w-full min-h-0 flex-1 flex-col gap-1.5 overflow-hidden rounded-[10px] px-2 py-1.5 transition-colors',
        isFloating ? 'cursor-grabbing shadow-lg ring-1 ring-black/5' : 'cursor-pointer',
        typeClasses[props.type],
        isSelected && !isFloating && selectedTypeClasses[props.type],
      )"
      @pointerdown.stop="emit('startMove', $event)"
    >
      <div
        :class="cn(
          'flex w-full min-w-0 font-medium',
          props.size === 'Tiny' ? 'flex-row items-baseline gap-2' : 'flex-col items-start',
        )"
      >
        <p
          class="min-w-0 truncate text-sm leading-5"
          :class="props.size !== 'Tiny' && 'w-full'"
          :title="props.title"
        >
          {{ props.title }}
        </p>
        <p class="shrink-0 text-xs leading-4 opacity-60">
          {{ props.time }}
        </p>
      </div>

      <div
        v-if="props.size === 'Default' && visiblePeople.length"
        class="flex w-full flex-wrap items-center gap-1 overflow-hidden"
      >
        <Badge
          v-for="person in visiblePeople"
          :key="person"
          class="h-5 border-transparent bg-background px-1.5 py-0 text-xs font-medium leading-4 text-foreground"
        >
          {{ person }}
        </Badge>
      </div>
    </div>

    <!-- Bottom DragHandleWrapper (inside card by default; centered on seam when Shift + adjacent) -->
    <div
      :class="cn(
        'group/handle absolute inset-x-0 z-20 flex cursor-ns-resize justify-center',
        props.shiftPressed && props.canRollBottom
          ? '-bottom-1.5 h-3 items-center'
          : ['bottom-0 items-end pb-[6px]', props.size === 'Tiny' ? 'h-2' : 'h-3'],
        (isPlaceholder || isFloating) && 'pointer-events-none',
      )"
      aria-hidden="true"
      @pointerdown.stop="emit('startResize', 'bottom', $event)"
    >
      <div
        :class="cn(
          'h-0.5 w-4 rounded-full opacity-0 transition-opacity group-hover/handle:opacity-100',
          props.shiftPressed && props.canRollBottom ? 'bg-foreground/45' : 'bg-foreground/30',
        )"
      />
    </div>
  </div>
</template>
