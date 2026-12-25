<script setup lang="ts">
import { computed } from 'vue'
import { Check, ChevronDown, ListFilter } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
      <Button
        v-if="props.variant === 'icon'"
        variant="ghost"
        size="icon-sm"
        class="relative shrink-0"
        :aria-label="hasFilters ? `Filter (${activeFilterCount} aktiv)` : 'Filter'"
      >
        <ListFilter class="size-4" />
        <span
          v-if="hasFilters"
          class="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold leading-none text-primary-foreground tabular-nums"
          aria-hidden="true"
        >
          {{ activeFilterCount }}
        </span>
      </Button>

      <Button
        v-else
        variant="outline"
        size="sm"
        class="shrink-0"
      >
        <ListFilter class="size-4" />
        <span>Filter</span>
        <Badge
          v-if="hasFilters"
          variant="secondary"
          size="sm"
        >
          {{ activeFilterCount }}
        </Badge>
        <ChevronDown class="size-4 text-muted-foreground" />
      </Button>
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
