<script setup lang="ts">
import { computed } from 'vue'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import { cn } from '@/lib/utils'
import type { RecipeIngredientSummary } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  ingredients: RecipeIngredientSummary[]
  highlightedNames?: string[]
  bordered?: boolean
}>(), {
  highlightedNames: () => [],
  bordered: true,
})

const highlightedSet = computed(() =>
  new Set(props.highlightedNames.map(name => name.trim().toLowerCase())),
)

function isHighlighted(name: string): boolean {
  return highlightedSet.value.has(name.trim().toLowerCase())
}
</script>

<template>
  <div
    :class="cn(
      props.bordered && 'overflow-hidden rounded-lg border border-border bg-card',
    )"
  >
    <div
      v-for="(ing, idx) in ingredients"
      :key="`${ing.name}-${idx}`"
      :class="cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2.5 text-sm transition-shadow duration-150 ease-out',
        idx < ingredients.length - 1 && 'border-b border-border',
        isHighlighted(ing.name) && 'shadow-[inset_2px_0_0_0_var(--brand-mint-solid)]',
      )"
    >
      <span class="flex min-w-0 items-center gap-2.5">
        <span
          class="flex shrink-0 items-center text-muted-foreground"
          :title="ing.category"
        >
          <component
            :is="resolveIngredientCategoryIcon(ing.category)"
            class="size-4 shrink-0"
          />
          <span class="sr-only">{{ ing.category }}</span>
        </span>
        <span class="truncate font-medium text-foreground">{{ ing.name }}</span>
      </span>
      <span class="text-right font-medium tabular-nums text-muted-foreground">{{ ing.amount }}</span>
    </div>
  </div>
</template>
