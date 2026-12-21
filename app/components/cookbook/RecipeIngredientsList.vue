<script setup lang="ts">
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import { cn } from '@/lib/utils'
import type { RecipeIngredientSummary } from '@/composables/useRecipes'

defineProps<{
  ingredients: RecipeIngredientSummary[]
}>()
</script>

<template>
  <div class="overflow-hidden rounded-lg border border-border bg-card">
    <div
      v-for="(ing, idx) in ingredients"
      :key="`${ing.name}-${idx}`"
      :class="cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2.5 text-sm',
        idx < ingredients.length - 1 && 'border-b border-border',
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
      <span class="text-right font-medium tabular-nums text-foreground">{{ ing.amount }}</span>
    </div>
  </div>
</template>
