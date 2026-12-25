<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import type { PersonOption } from './planerConfig'

const props = withDefaults(defineProps<{
  people: PersonOption[]
  selected: string[]
  highlightedIndex?: number
  maxHeight?: string
  emptyText?: string
  variant?: 'default' | 'sheet'
}>(), {
  highlightedIndex: -1,
  maxHeight: '220px',
  emptyText: 'Keine Personen gefunden',
  variant: 'default',
})

const emit = defineEmits<{
  toggle: [person: PersonOption]
  highlight: [index: number]
}>()

const itemRefs = ref<Array<HTMLElement | null>>([])

function setItemRef(index: number, el: unknown) {
  itemRefs.value[index] = el instanceof HTMLElement ? el : null
}

watch(
  () => props.highlightedIndex,
  (index) => {
    if (index < 0) return
    nextTick(() => {
      itemRefs.value[index]?.scrollIntoView({ block: 'nearest' })
    })
  },
)

function isSelected(person: PersonOption): boolean {
  return props.selected.includes(person.shortName) || props.selected.includes(person.name)
}
</script>

<template>
  <div
    v-if="props.variant === 'sheet'"
    class="flex flex-col gap-0.5"
  >
    <button
      v-for="(person, index) in props.people"
      :key="person.id"
      :ref="(el) => setItemRef(index, el)"
      type="button"
      :aria-pressed="isSelected(person)"
      :class="cn(
        'flex min-h-13 w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-accent active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
        props.highlightedIndex === index && 'bg-accent',
      )"
      @pointermove="emit('highlight', index)"
      @click="emit('toggle', person)"
    >
      <Avatar class="size-9 shrink-0 border-0">
        <AvatarImage
          :src="person.avatar"
          :alt="person.name"
        />
        <AvatarFallback :class="person.avatarClass">
          {{ person.initials }}
        </AvatarFallback>
      </Avatar>
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-sm font-medium leading-5 text-foreground">
          {{ person.name }}
        </span>
        <span class="truncate text-xs leading-4 text-muted-foreground">
          {{ person.role }}
        </span>
      </div>
      <Checkbox
        :model-value="isSelected(person)"
        class="pointer-events-none shrink-0"
      />
    </button>
    <p
      v-if="props.people.length === 0"
      class="px-4 py-10 text-center text-sm text-muted-foreground"
    >
      {{ props.emptyText }}
    </p>
  </div>

  <MenuScrollContainer
    v-else
    :max-height="props.maxHeight"
  >
    <button
      v-for="(person, index) in props.people"
      :key="person.id"
      :ref="(el) => setItemRef(index, el)"
      type="button"
      :class="cn(
        'flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left transition-colors hover:bg-accent',
        props.highlightedIndex === index && 'bg-accent',
      )"
      @pointermove="emit('highlight', index)"
      @click="emit('toggle', person)"
    >
      <Avatar class="size-7 shrink-0 border-0">
        <AvatarImage
          :src="person.avatar"
          :alt="person.name"
        />
        <AvatarFallback :class="person.avatarClass">
          {{ person.initials }}
        </AvatarFallback>
      </Avatar>
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-sm font-medium text-foreground">
          {{ person.name }}
        </span>
        <span class="truncate text-xs text-muted-foreground">
          {{ person.role }}
        </span>
      </div>
      <Checkbox
        :model-value="isSelected(person)"
        class="pointer-events-none"
      />
    </button>
    <p
      v-if="props.people.length === 0"
      class="px-2 py-3 text-center text-xs text-muted-foreground"
    >
      {{ props.emptyText }}
    </p>
  </MenuScrollContainer>
</template>
