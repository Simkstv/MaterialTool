<script setup lang="ts">
import { computed } from 'vue'
import { Tag, Utensils } from '@lucide/vue'
import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import {
  RECIPE_DIET_FORMS,
  type RecipeDietForm,
} from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  availableTags: string[]
  variant?: 'default' | 'icon'
}>(), {
  variant: 'default',
})

const selectedDietForms = defineModel<RecipeDietForm[]>('selectedDietForms', {
  default: () => [],
})

const selectedTags = defineModel<string[]>('selectedTags', {
  default: () => [],
})

const filterGroups = computed<FilterMenuGroup[]>(() => [
  {
    key: 'diet',
    label: 'Ernährungsform',
    icon: Utensils,
    values: selectedDietForms.value,
    options: RECIPE_DIET_FORMS.map(dietForm => ({
      value: dietForm,
      label: dietForm,
    })),
  },
  {
    key: 'tags',
    label: 'Unverträglichkeiten & Tags',
    icon: Tag,
    values: selectedTags.value,
    options: props.availableTags.map(tag => ({
      value: tag,
      label: tag,
    })),
  },
])

function toggleFilter({ groupKey, value }: { groupKey: string, value: string }) {
  if (groupKey === 'diet') {
    const dietForm = value as RecipeDietForm
    selectedDietForms.value = selectedDietForms.value.includes(dietForm)
      ? selectedDietForms.value.filter(item => item !== dietForm)
      : [...selectedDietForms.value, dietForm]
  }
  else if (groupKey === 'tags') {
    selectedTags.value = selectedTags.value.includes(value)
      ? selectedTags.value.filter(item => item !== value)
      : [...selectedTags.value, value]
  }
}

function resetFilters() {
  selectedDietForms.value = []
  selectedTags.value = []
}
</script>

<template>
  <FilterMenu
    :groups="filterGroups"
    :variant="props.variant"
    :shortcut="props.variant === 'default' ? 'f' : undefined"
    @toggle="toggleFilter"
    @reset="resetFilters"
  />
</template>
