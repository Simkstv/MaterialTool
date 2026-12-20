<script setup lang="ts">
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
}>(), {
  highlightedIndex: -1,
  maxHeight: '220px',
  emptyText: 'Keine Personen gefunden',
})

const emit = defineEmits<{
  toggle: [person: PersonOption]
  highlight: [index: number]
}>()

function isSelected(person: PersonOption): boolean {
  return props.selected.includes(person.shortName) || props.selected.includes(person.name)
}
</script>

<template>
  <MenuScrollContainer :max-height="props.maxHeight">
    <button
      v-for="(person, index) in props.people"
      :key="person.id"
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
