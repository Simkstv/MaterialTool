<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowLeft, Image as ImageIcon, Printer } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecipePortionsStepper from '@/components/cookbook/RecipePortionsStepper.vue'
import RecipePrintSheet from '@/components/cookbook/RecipePrintSheet.vue'
import { Button } from '@/components/ui/button'
import { useRecipes } from '@/composables/useRecipes'

definePageMeta({
  layout: false,
})

const route = useRoute()
const router = useRouter()
const { findRecipe } = useRecipes()

const recipeId = computed(() => {
  const raw = route.params.id
  return typeof raw === 'string' ? raw : undefined
})

const recipe = computed(() => findRecipe(recipeId.value))

const initialPortionsFromQuery = computed(() => {
  const raw = route.query.portions
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number.NaN
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
})

const portions = ref(10)
const showImage = ref(true)

watch(
  [recipe, initialPortionsFromQuery] as const,
  ([currentRecipe, queryPortions]) => {
    if (!currentRecipe) return
    portions.value = queryPortions ?? (currentRecipe.portions > 0 ? currentRecipe.portions : 10)
  },
  { immediate: true },
)

useHead(() => ({
  title: recipe.value ? `${recipe.value.name} – Druckansicht` : 'Rezept – Druckansicht',
}))

function handlePrint() {
  if (!import.meta.client) return
  window.print()
}

function goBackToCookbook() {
  if (recipe.value) {
    router.push({ path: '/cookbook', query: { recipe: recipe.value.id } })
    return
  }
  router.push('/cookbook')
}
</script>

<template>
  <div class="min-h-dvh bg-muted text-foreground print:min-h-0 print:bg-white print:text-black">
    <!-- Floating toolbar (hidden when printing) -->
    <div class="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-sm print:hidden">
      <div class="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-0">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          @click="goBackToCookbook"
        >
          <ArrowLeft class="size-4" />
          <span>Zurück zum Kochbuch</span>
        </Button>

        <div
          v-if="recipe"
          class="flex flex-wrap items-center gap-2"
        >
          <RecipePortionsStepper
            id="recipe-print-portions"
            v-model="portions"
            :min="1"
            :max="500"
          />

          <Button
            v-if="recipe.imageUrl"
            type="button"
            :variant="showImage ? 'secondary' : 'outline'"
            size="sm"
            :aria-pressed="showImage"
            @click="showImage = !showImage"
          >
            <ImageIcon class="size-4" />
            <span class="hidden sm:inline">{{ showImage ? 'Foto an' : 'Foto aus' }}</span>
          </Button>

          <Button
            type="button"
            size="sm"
            @click="handlePrint"
          >
            <Printer class="size-4" />
            <span>Als PDF drucken</span>
          </Button>
        </div>
      </div>
    </div>

    <!-- A4 preview canvas -->
    <main class="px-4 py-6 sm:px-6 sm:py-8 print:p-0">
      <RecipePrintSheet
        v-if="recipe"
        :recipe="recipe"
        :portions="portions"
        :show-image="showImage"
      />

      <div
        v-else
        class="mx-auto flex max-w-lg items-center justify-center py-20"
      >
        <EmptyState
          title="Rezept nicht gefunden"
          description="Das angeforderte Rezept konnte nicht geladen werden."
          action-label="Zum Kochbuch"
          @action="router.push('/cookbook')"
        />
      </div>
    </main>
  </div>
</template>

<style>
@page {
  size: A4;
  margin: 12mm;
}
</style>
