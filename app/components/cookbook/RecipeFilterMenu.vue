<script setup lang="ts">
import { computed } from 'vue'
import { Check } from '@lucide/vue'
import FilterMenuButton from '@/components/common/FilterMenuButton.vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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

const activeFilterCount = computed(() =>
  selectedDietForms.value.length + selectedTags.value.length,
)
const hasFilters = computed(() => activeFilterCount.value > 0)

function toggleDietForm(dietForm: RecipeDietForm) {
  if (selectedDietForms.value.includes(dietForm)) {
    selectedDietForms.value = selectedDietForms.value.filter(item => item !== dietForm)
  }
  else {
    selectedDietForms.value = [...selectedDietForms.value, dietForm]
  }
}

function toggleTag(tag: string) {
  if (selectedTags.value.includes(tag)) {
    selectedTags.value = selectedTags.value.filter(item => item !== tag)
  }
  else {
    selectedTags.value = [...selectedTags.value, tag]
  }
}

function resetFilters() {
  selectedDietForms.value = []
  selectedTags.value = []
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <FilterMenuButton
        :variant="props.variant"
        :count="activeFilterCount"
      />
    </DropdownMenuTrigger>

    <DropdownMenuContent
      align="end"
      class="w-60"
    >
      <DropdownMenuLabel>Ernährungsform</DropdownMenuLabel>
      <DropdownMenuItem
        v-for="dietForm in RECIPE_DIET_FORMS"
        :key="dietForm"
        class="flex items-center justify-between gap-2"
        @select.prevent="toggleDietForm(dietForm)"
      >
        <span>{{ dietForm }}</span>
        <Check
          v-if="selectedDietForms.includes(dietForm)"
          class="size-4 text-foreground"
        />
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>Unverträglichkeiten &amp; Tags</DropdownMenuLabel>
      <DropdownMenuItem
        v-for="tag in props.availableTags"
        :key="tag"
        class="flex items-center justify-between gap-2"
        @select.prevent="toggleTag(tag)"
      >
        <span>{{ tag }}</span>
        <Check
          v-if="selectedTags.includes(tag)"
          class="size-4 text-foreground"
        />
      </DropdownMenuItem>
      <template v-if="hasFilters">
        <DropdownMenuSeparator />
        <DropdownMenuItem
          class="text-muted-foreground"
          @select="resetFilters"
        >
          Filter zurücksetzen
        </DropdownMenuItem>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
