<script setup lang="ts">
import { computed } from 'vue'
import RecipeDietBadge from '@/components/cookbook/RecipeDietBadge.vue'
import { Badge } from '@/components/ui/badge'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import {
  needsSpaceBeforeSegment,
  scaleIngredientAmount,
  splitStepTextMetrics,
} from '@/lib/recipeFormatting'
import { cn } from '@/lib/utils'
import type { RecipeOption } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  recipe: RecipeOption
  portions: number
  showImage?: boolean
}>(), {
  showImage: true,
})

const scaleFactor = computed(() => {
  if (!props.recipe.portions || props.recipe.portions <= 0) return 1
  return props.portions / props.recipe.portions
})

const isScaled = computed(() => props.portions !== props.recipe.portions)

const scaledIngredients = computed(() => {
  if (!isScaled.value) return props.recipe.ingredients
  return props.recipe.ingredients.map(item => ({
    ...item,
    amount: scaleIngredientAmount(item.amount, scaleFactor.value),
  }))
})

const portionsLabel = computed(() =>
  `${props.portions} ${props.portions === 1 ? 'Portion' : 'Portionen'}`,
)

const ingredientsCountLabel = computed(() => {
  const count = props.recipe.ingredients.length
  return `${count} ${count === 1 ? 'Zutat' : 'Zutaten'}`
})

const stepsCountLabel = computed(() => {
  const count = props.recipe.steps.length
  return `${count} ${count === 1 ? 'Schritt' : 'Schritte'}`
})

const formattedDate = computed(() => {
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date())
})

function formatChipLabel(chip: string): string {
  return scaleIngredientAmount(chip, scaleFactor.value)
}
</script>

<template>
  <article
    class="recipe-print-sheet mx-auto flex w-full max-w-[210mm] flex-col gap-7 rounded-xl border border-border bg-card p-6 text-foreground shadow-sm sm:p-10 md:min-h-[297mm] md:p-[14mm] print:max-w-none print:min-h-0 print:gap-7 print:rounded-none print:border-0 print:bg-white print:p-0 print:text-black print:shadow-none"
  >
    <!-- Header -->
    <header class="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-start sm:justify-between print:flex-row print:items-start print:justify-between print:border-border">
      <div class="flex min-w-0 flex-1 flex-col gap-2">
        <p class="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground print:text-[7pt]">
          Kochbuch · Rezept
        </p>

        <h1 class="text-xl font-bold leading-tight tracking-tight text-foreground sm:text-2xl print:text-[18pt]">
          {{ recipe.name }}
        </h1>

        <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
          <Badge variant="secondary">
            {{ recipe.category }}
          </Badge>
          <RecipeDietBadge :diet-form="recipe.dietForm" />
          <Badge
            v-for="tag in recipe.tags"
            :key="tag"
            variant="outline"
          >
            {{ tag }}
          </Badge>
        </div>

        <p class="pt-1 text-xs text-muted-foreground tabular-nums print:text-[8pt]">
          {{ portionsLabel }} · {{ ingredientsCountLabel }} · {{ stepsCountLabel }}
          <span
            v-if="isScaled"
            class="text-muted-foreground/80"
          >
            (Basis: {{ recipe.portions }} {{ recipe.portions === 1 ? 'Portion' : 'Portionen' }})
          </span>
        </p>
      </div>

      <div
        v-if="props.showImage && recipe.imageUrl"
        class="h-24 w-full shrink-0 overflow-hidden rounded-lg border border-border bg-secondary sm:h-24 sm:w-32 print:h-[24mm] print:w-[32mm]"
      >
        <img
          :src="recipe.imageUrl"
          :alt="recipe.name"
          class="size-full object-cover"
        >
      </div>
    </header>

    <!-- Main 2-column print layout -->
    <div class="grid flex-1 grid-cols-1 gap-10 md:grid-cols-[minmax(0,33%)_minmax(0,1fr)] md:gap-12 print:grid-cols-[minmax(0,33%)_minmax(0,1fr)] print:gap-[13mm]">
      <!-- Left: Ingredients -->
      <section class="flex flex-col gap-3">
        <div class="flex items-baseline justify-between gap-2 border-b border-border pb-1.5">
          <h2 class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground print:text-[7.5pt]">
            Zutaten
          </h2>
          <span class="text-[11px] font-medium text-muted-foreground tabular-nums print:text-[7.5pt]">
            {{ portionsLabel }}
          </span>
        </div>

        <ul
          v-if="scaledIngredients.length"
          class="flex flex-col"
        >
          <li
            v-for="(ing, idx) in scaledIngredients"
            :key="`${ing.name}-${idx}`"
            :class="cn(
              'grid break-inside-avoid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2.5 py-2 text-[13px] print:py-1.5 print:text-[8.25pt]',
              idx < scaledIngredients.length - 1 && 'border-b border-border/70',
            )"
          >
            <span class="flex min-w-0 items-center gap-2">
              <component
                :is="resolveIngredientCategoryIcon(ing.category)"
                class="size-3.5 shrink-0 text-muted-foreground print:size-3"
                aria-hidden="true"
              />
              <span class="font-medium leading-snug text-foreground">
                {{ ing.name }}
              </span>
            </span>
            <span class="shrink-0 text-right font-semibold tabular-nums text-foreground/85">
              {{ ing.amount }}
            </span>
          </li>
        </ul>

        <p
          v-else
          class="text-xs text-muted-foreground"
        >
          Keine Zutaten hinterlegt.
        </p>
      </section>

      <!-- Right: Preparation steps -->
      <section class="flex min-w-0 flex-col gap-3">
        <div class="flex items-baseline justify-between gap-2 border-b border-border pb-1.5">
          <h2 class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground print:text-[7.5pt]">
            Zubereitung
          </h2>
          <span class="text-[11px] font-medium text-muted-foreground tabular-nums print:text-[7.5pt]">
            {{ stepsCountLabel }}
          </span>
        </div>

        <ol
          v-if="recipe.steps.length"
          class="flex flex-col gap-5 print:gap-4"
        >
          <li
            v-for="(step, stepIdx) in recipe.steps"
            :key="`${step.title}-${stepIdx}`"
            class="grid break-inside-avoid grid-cols-[1.375rem_minmax(0,1fr)] gap-x-3"
          >
            <span class="mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-semibold tabular-nums text-foreground print:size-5 print:text-[7.5pt]">
              {{ stepIdx + 1 }}
            </span>

            <div class="min-w-0">
              <h3 class="text-sm font-semibold leading-6 text-foreground print:text-[9.25pt] print:leading-5">
                {{ step.title }}
              </h3>

              <div class="mt-1.5 flex flex-col gap-2">
                <p
                  v-for="(line, lIdx) in step.lines"
                  :key="lIdx"
                  class="text-[13px] leading-[1.65] text-foreground/90 print:text-[8.25pt] print:leading-[1.65]"
                >
                  <template
                    v-for="(seg, sIdx) in line"
                    :key="sIdx"
                  >
                    <template v-if="needsSpaceBeforeSegment(line, sIdx)">{{ ' ' }}</template>
                    <span
                      v-if="seg.chip"
                      class="recipe-print-chip inline rounded bg-brand-mint px-1.5 py-0.5 text-[0.92em] font-medium leading-snug text-brand-mint-foreground [box-decoration-break:clone]"
                    >
                      {{ formatChipLabel(seg.chip) }}
                    </span>
                    <template v-else-if="seg.text">
                      <template
                        v-for="(part, pIdx) in splitStepTextMetrics(seg.text)"
                        :key="pIdx"
                      >
                        <strong
                          v-if="part.metric"
                          class="font-semibold text-foreground"
                        >{{ part.text }}</strong>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </template>
                  </template>
                </p>
              </div>
            </div>
          </li>
        </ol>

        <p
          v-else
          class="text-xs text-muted-foreground"
        >
          Keine Zubereitungsschritte hinterlegt.
        </p>
      </section>
    </div>

    <!-- Footer -->
    <footer class="mt-auto flex items-center justify-between gap-4 border-t border-border pt-3 text-[10.5px] text-muted-foreground print:text-[7pt]">
      <span>VatiPlani · Kochbuch</span>
      <span class="tabular-nums">Stand: {{ formattedDate }} · {{ portionsLabel }}</span>
    </footer>
  </article>
</template>

<style scoped>
@media print {
  .recipe-print-sheet,
  .recipe-print-sheet * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}
</style>
