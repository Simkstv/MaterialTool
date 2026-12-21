<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Check,
  Link2,
  Pencil,
  UtensilsCrossed,
  X,
} from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import RecipeIngredientsList from '@/components/cookbook/RecipeIngredientsList.vue'
import RecipePortionsStepper from '@/components/cookbook/RecipePortionsStepper.vue'
import RecipeStepsList from '@/components/cookbook/RecipeStepsList.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { scaleIngredientAmount } from '@/lib/recipeFormatting'
import type { RecipeOption } from '@/composables/useRecipes'

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  recipe: RecipeOption | null
  showOverlay?: boolean
}>(), {
  showOverlay: true,
})

const emit = defineEmits<{
  edit: [recipe: RecipeOption]
}>()

const portions = ref(10)
const copiedLink = ref(false)

watch(
  () => props.recipe,
  (recipe) => {
    if (recipe) {
      portions.value = recipe.portions > 0 ? recipe.portions : 10
      copiedLink.value = false
    }
  },
  { immediate: true },
)

const scaleFactor = computed(() => {
  const base = props.recipe?.portions
  if (!base || base <= 0) return 1
  return portions.value / base
})

const isScaled = computed(() =>
  Boolean(props.recipe && portions.value !== props.recipe.portions),
)

const scaledIngredients = computed(() => {
  const list = props.recipe?.ingredients ?? []
  if (!isScaled.value) return list
  return list.map(item => ({
    ...item,
    amount: scaleIngredientAmount(item.amount, scaleFactor.value),
  }))
})

const portionsUnitLabel = computed(() =>
  portions.value === 1 ? 'Person' : 'Personen',
)

const stepsCountLabel = computed(() => {
  const count = props.recipe?.steps.length ?? 0
  return `${count} ${count === 1 ? 'Schritt' : 'Schritte'}`
})

function copyRecipeLink() {
  if (!import.meta.client) return
  navigator.clipboard?.writeText(window.location.href).catch(() => {})
  copiedLink.value = true
  window.setTimeout(() => {
    copiedLink.value = false
  }, 1600)
}
</script>

<template>
  <AppModal
    v-model:open="open"
    :title="recipe?.name ?? 'Rezeptdetails'"
    :description="recipe ? `${recipe.category} · ${recipe.portions} Personen` : 'Rezeptansicht'"
    size="2xl"
    :show-header="false"
    :show-footer="false"
    :show-overlay="props.showOverlay"
    dialog-class="h-[92dvh] sm:h-[90dvh] w-[calc(100%_-_1rem)] sm:w-[calc(100%_-_3rem)]"
    content-class="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
  >
    <div
      v-if="recipe"
      class="relative flex min-h-0 flex-1 flex-col bg-background"
    >
      <!-- Fixed top-right actions (stay pinned while scrolling) -->
      <div class="absolute top-4 right-4 z-20 flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Rezept bearbeiten"
          @click="emit('edit', recipe)"
        >
          <Pencil class="size-4" />
          <span class="hidden sm:inline">Bearbeiten</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Rezept-Link kopieren"
          @click="copyRecipeLink"
        >
          <Check
            v-if="copiedLink"
            class="size-4 text-brand-mint-solid"
          />
          <Link2
            v-else
            class="size-4"
          />
          <span class="hidden sm:inline">
            {{ copiedLink ? 'Link kopiert' : 'Teilen' }}
          </span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label="Schließen"
          @click="open = false"
        >
          <X class="size-4" />
        </Button>
      </div>

      <ScrollArea class="min-h-0 flex-1 overflow-hidden">
        <div class="flex min-h-full flex-col bg-background">
          <!-- Hero Image (clear & unwashed) -->
          <div class="relative h-60 w-full shrink-0 overflow-hidden bg-secondary sm:h-72 lg:h-80">
            <img
              v-if="recipe.imageUrl"
              :src="recipe.imageUrl"
              :alt="recipe.name"
              class="size-full object-cover"
            >
            <div
              v-else
              class="flex size-full items-center justify-center text-muted-foreground"
              aria-hidden="true"
            >
              <UtensilsCrossed class="size-12" />
            </div>
          </div>

          <!-- Title, tags & metadata directly below the photo for full clarity -->
          <div class="flex flex-col gap-2.5 px-6 pb-1 pt-6 sm:px-8">
            <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 class="text-2xl font-semibold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
                {{ recipe.name }}
              </h2>

              <p class="shrink-0 text-sm text-muted-foreground">
                {{ recipe.portions }} {{ recipe.portions === 1 ? 'Person' : 'Personen' }}
                · {{ recipe.ingredients.length }} Zutaten
                · {{ stepsCountLabel }}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {{ recipe.category }}
              </Badge>
              <Badge
                v-for="tag in recipe.tags"
                :key="tag"
                variant="secondary"
              >
                {{ tag }}
              </Badge>
            </div>
          </div>

          <!-- Content body: 2-column desktop layout with generous gap & comfortable reading width -->
          <div class="grid flex-1 grid-cols-1 gap-10 px-6 py-7 sm:px-8 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-16 xl:gap-20">
            <!-- Left column: Zutaten & Portionen-Skalierung (sticky on desktop) -->
            <section class="flex flex-col gap-4 lg:sticky lg:top-7">
              <div class="flex items-center justify-between gap-3">
                <div class="flex flex-col">
                  <h3 class="text-lg font-semibold leading-7 text-foreground">
                    Zutaten
                  </h3>
                  <span
                    v-if="isScaled"
                    class="text-xs text-muted-foreground"
                  >
                    Original: {{ recipe.portions }} {{ recipe.portions === 1 ? 'Person' : 'Personen' }}
                  </span>
                </div>

                <div class="flex items-center gap-2">
                  <RecipePortionsStepper
                    id="recipe-detail-portions"
                    v-model="portions"
                    :min="1"
                    :max="500"
                  />
                  <span class="shrink-0 text-xs text-muted-foreground">
                    {{ portionsUnitLabel }}
                  </span>
                </div>
              </div>

              <RecipeIngredientsList
                v-if="scaledIngredients.length"
                :ingredients="scaledIngredients"
              />
              <p
                v-else
                class="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground"
              >
                Für dieses Rezept sind noch keine Zutaten hinterlegt.
              </p>
            </section>

            <!-- Right column: Zubereitung (constrained for comfortable reading length) -->
            <section class="flex max-w-[580px] flex-col gap-4">
              <div class="flex items-baseline justify-between gap-3">
                <h3 class="text-lg font-semibold leading-7 text-foreground">
                  Zubereitung
                </h3>
                <span class="text-xs text-muted-foreground">
                  {{ stepsCountLabel }}
                </span>
              </div>

              <RecipeStepsList
                v-if="recipe.steps.length"
                :steps="recipe.steps"
              />
              <p
                v-else
                class="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground"
              >
                Für dieses Rezept sind noch keine Zubereitungsschritte hinterlegt.
              </p>
            </section>
          </div>
        </div>
      </ScrollArea>
    </div>
  </AppModal>
</template>
