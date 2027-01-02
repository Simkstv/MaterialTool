<script setup lang="ts">
import { computed, watch } from 'vue'
import type { PopoverAnchorProps } from 'reka-ui'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { usePlanerPeoplePicker } from '@/composables/usePlanerPeoplePicker'
import PlanerPeopleList from './PlanerPeopleList.vue'
import type { PersonOption } from './planerConfig'

/** Personenauswahl mit Suche: Dropdown auf Desktop, Bottom-Sheet auf dem Handy. Den Auslöser liefert der Slot `trigger`. */
const props = withDefaults(defineProps<{
  title: string
  description?: string
  people: PersonOption[]
  selectedIds: string[]
  align?: 'start' | 'center' | 'end'
  anchor?: PopoverAnchorProps['reference']
  blurOnEmptyEnter?: boolean
}>(), {
  description: 'Suche und wähle eine oder mehrere Personen aus.',
  align: 'start',
  anchor: undefined,
  blurOnEmptyEnter: false,
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  toggle: [person: PersonOption]
}>()

const {
  query,
  highlightedIndex,
  filteredPeople,
  completionSuffix,
  handleKeydown,
  reset,
} = usePlanerPeoplePicker({
  open,
  people: computed(() => props.people),
  isSelected: person => props.selectedIds.includes(person.id),
  onToggle: person => emit('toggle', person),
  blurOnEmptyEnter: props.blurOnEmptyEnter,
})

watch(open, reset)
</script>

<template>
  <ResponsivePopover
    v-model:open="open"
    :title="props.title"
    :description="props.description"
    :align="props.align"
    :anchor="props.anchor"
    :side-offset="6"
    content-class="w-76 overflow-hidden p-0"
    drawer-content-class="h-[75dvh]"
  >
    <template #trigger>
      <slot name="trigger" />
    </template>

    <template #drawer-subheader>
      <SearchInput
        v-model="query"
        type="search"
        enterkeyhint="search"
        clearable
        placeholder="Person suchen …"
        aria-label="Person suchen"
        @keydown="handleKeydown"
      />
    </template>

    <template #default="{ isMobile }">
      <PlanerPeopleList
        v-if="isMobile"
        variant="sheet"
        :people="filteredPeople"
        :selected-ids="props.selectedIds"
        @toggle="(person) => emit('toggle', person)"
      />
      <div
        v-else
        class="flex flex-col"
      >
        <div class="border-b border-border p-1.5">
          <SearchInput
            v-model="query"
            variant="subtle"
            :completion-suffix="completionSuffix"
            :show-enter-hint="Boolean(completionSuffix) || highlightedIndex >= 0"
            placeholder="Person suchen …"
            aria-label="Person suchen"
            @keydown="handleKeydown"
          />
        </div>
        <PlanerPeopleList
          :people="filteredPeople"
          :selected-ids="props.selectedIds"
          :highlighted-index="highlightedIndex"
          max-height="220px"
          @highlight="highlightedIndex = $event"
          @toggle="(person) => emit('toggle', person)"
        />
      </div>
    </template>
  </ResponsivePopover>
</template>
