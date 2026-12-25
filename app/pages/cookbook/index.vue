<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  LayoutGrid,
  Plus,
} from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ExpandableSearch from '@/components/common/ExpandableSearch.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecipeCard from '@/components/cookbook/RecipeCard.vue'
import RecipeFilterMenu from '@/components/cookbook/RecipeFilterMenu.vue'
import RecipeDetailModal from '@/components/cookbook/modals/RecipeDetailModal.vue'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
import { Button } from '@/components/ui/button'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import {
  RECIPE_CATEGORIES,
  createRecipeFromModalData,
  useRecipes,
  type RecipeDietForm,
  type RecipeModalSavePayload,
  type RecipeOption,
} from '@/composables/useRecipes'

const route = useRoute()
const router = useRouter()
const { recipes, availableTags, addRecipe, updateRecipe, deleteRecipe, findRecipe } = useRecipes()

const tabs = [
  { label: 'Alle', value: 'alle', icon: LayoutGrid },
  ...RECIPE_CATEGORIES.map(category => ({
    label: category,
    value: category,
  })),
]

const activeTab = ref<string>('alle')
const search = ref('')
const mobileSearchOpen = ref(false)
const showMobileFab = ref(true)
const selectedDietForms = ref<RecipeDietForm[]>([])
const selectedTags = ref<string[]>([])
const recipeModalOpen = ref(false)
const editingRecipe = ref<RecipeOption | null>(null)

let fabRevealTimer: ReturnType<typeof setTimeout> | null = null

onBeforeUnmount(() => {
  if (fabRevealTimer) {
    clearTimeout(fabRevealTimer)
    fabRevealTimer = null
  }
})

const activeFilterCount = computed(() => selectedDietForms.value.length + selectedTags.value.length)
const hasFilters = computed(() => activeFilterCount.value > 0)
const hasSearch = computed(() => search.value.trim().length > 0)
const hasActiveQuery = computed(() =>
  activeTab.value !== 'alle' || hasFilters.value || hasSearch.value,
)

watch(mobileSearchOpen, (isOpen) => {
  if (fabRevealTimer) {
    clearTimeout(fabRevealTimer)
    fabRevealTimer = null
  }
  if (isOpen) {
    showMobileFab.value = false
  }
  else {
    fabRevealTimer = setTimeout(() => {
      showMobileFab.value = true
      fabRevealTimer = null
    }, 260)
  }
})

const filteredRecipes = computed(() => {
  const q = search.value.trim().toLowerCase()
  return recipes.value.filter((recipe) => {
    if (activeTab.value !== 'alle' && recipe.category !== activeTab.value) {
      return false
    }
    if (selectedDietForms.value.length > 0 && !selectedDietForms.value.includes(recipe.dietForm)) {
      return false
    }
    if (selectedTags.value.length > 0) {
      const matchesAll = selectedTags.value.every(tag => recipe.tags.includes(tag))
      if (!matchesAll) return false
    }
    if (q) {
      const matchesMeta = matchesFuzzyQuery(q, [
        recipe.name,
        recipe.category,
        recipe.dietForm,
        ...recipe.tags,
      ])
      const matchesIngredient = q.length >= 3 && recipe.ingredients.some(ingredient =>
        ingredient.name.toLowerCase().includes(q),
      )
      if (!matchesMeta && !matchesIngredient) return false
    }
    return true
  })
})

function resetAllQueries() {
  activeTab.value = 'alle'
  search.value = ''
  mobileSearchOpen.value = false
  selectedDietForms.value = []
  selectedTags.value = []
}

// TODO(backend): Rezeptliste laden und gespeicherte Rezepte an die API senden
function handleSave(data: RecipeModalSavePayload) {
  if (editingRecipe.value) {
    const updated = createRecipeFromModalData(data, editingRecipe.value)
    updateRecipe(editingRecipe.value.id, updated)
  }
  else {
    const newRecipe = createRecipeFromModalData(data)
    addRecipe(newRecipe)
  }
  recipeModalOpen.value = false
  editingRecipe.value = null
}

function handleCreateClick() {
  editingRecipe.value = null
  recipeModalOpen.value = true
}

function handleEditRecipe(recipe: RecipeOption) {
  editingRecipe.value = recipe
  recipeModalOpen.value = true
}

function handleDeleteRecipe(recipe: RecipeOption) {
  deleteRecipe(recipe.id)
  recipeModalOpen.value = false
  editingRecipe.value = null
  if (activeRecipeId.value === recipe.id) {
    const nextQuery = { ...route.query }
    delete nextQuery.recipe
    router.replace({ query: nextQuery })
  }
}

watch(recipeModalOpen, (isOpen) => {
  if (!isOpen) {
    editingRecipe.value = null
  }
})

const activeRecipeId = computed(() => {
  const raw = route.query.recipe
  return typeof raw === 'string' && raw.trim().length > 0 ? raw : undefined
})

const selectedRecipe = computed(() => findRecipe(activeRecipeId.value))

const detailModalOpen = computed({
  get: () => Boolean(selectedRecipe.value) && !recipeModalOpen.value,
  set: (isOpen: boolean) => {
    if (!isOpen && !recipeModalOpen.value && activeRecipeId.value) {
      const nextQuery = { ...route.query }
      delete nextQuery.recipe
      router.replace({ query: nextQuery })
    }
  },
})

const isAnyRecipeModalOpen = computed(() =>
  detailModalOpen.value || recipeModalOpen.value,
)

const headerMeta = computed(() => {
  const total = recipes.value.length
  const visible = filteredRecipes.value.length
  if (hasActiveQuery.value && visible !== total) {
    return `${visible} von ${total} Rezepten`
  }
  return `${total} ${total === 1 ? 'Rezept' : 'Rezepte'}`
})

function handleRecipeClick(recipe: RecipeOption) {
  router.push({
    query: {
      ...route.query,
      recipe: recipe.id,
    },
  })
}
</script>

<template>
  <PageHeader
    v-model="activeTab"
    title="Kochbuch"
    :meta="headerMeta"
    :tabs="tabs"
    hide-tab-actions-on-mobile
    class="gap-2 pb-2.5 md:gap-4 md:pb-3"
    @sticky-change="mobileHeaderScrolled = $event"
  >
    <template #actions>
      <!-- Mobile: Filter & inline ExpandableSearch im selben Sticky-Header (kein Versatz beim Scrollen) -->
      <div class="flex items-center gap-0.5 md:hidden">
        <RecipeFilterMenu
          v-model:selected-diet-forms="selectedDietForms"
          v-model:selected-tags="selectedTags"
          :available-tags="availableTags"
          variant="icon"
        />

        <ExpandableSearch
          v-model="search"
          v-model:open="mobileSearchOpen"
          placeholder="Rezepte durchsuchen…"
          aria-label="Rezepte durchsuchen"
        />
      </div>

      <!-- Desktop: Rezept hinzufügen -->
      <Button
        size="sm"
        class="hidden md:inline-flex"
        @click="handleCreateClick"
      >
        <Plus class="size-4" />
        Rezept hinzufügen
      </Button>
    </template>

    <template #tab-actions>
      <RecipeFilterMenu
        v-model:selected-diet-forms="selectedDietForms"
        v-model:selected-tags="selectedTags"
        :available-tags="availableTags"
      />

      <SearchInput
        v-model="search"
        placeholder="Suche nach Rezepten"
        aria-label="Rezepte suchen"
        wrapper-class="w-60 shrink-0"
        input-class="h-8 rounded-lg"
      />
    </template>

    <div
      v-if="filteredRecipes.length > 0"
      class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-4 gap-y-9 pt-5 pb-20 md:gap-y-8 md:pt-4 md:pb-0"
    >
      <RecipeCard
        v-for="recipe in filteredRecipes"
        :key="recipe.id"
        :name="recipe.name"
        :category="activeTab === 'alle' ? recipe.category : undefined"
        :diet-form="recipe.dietForm"
        :portions="recipe.portions"
        :ingredients-count="recipe.ingredients.length"
        :usage-count="recipe.usageHistory?.length ?? 0"
        :tags="recipe.tags"
        :image-url="recipe.imageUrl"
        @click="handleRecipeClick(recipe)"
      />
    </div>

    <div
      v-else
      class="flex flex-1 items-center justify-center py-12"
    >
      <EmptyState
        :title="hasActiveQuery ? 'Keine passenden Rezepte gefunden' : 'Noch keine Rezepte vorhanden'"
        :description="hasActiveQuery
          ? 'Passe deine Suche, Kategorie oder Filter an, um Rezepte zu sehen.'
          : 'Lege dein erstes Rezept an, um es im Kochbuch und im Planer zu nutzen.'"
        :action-label="hasActiveQuery ? 'Filter zurücksetzen' : 'Rezept hinzufügen'"
        @action="hasActiveQuery ? resetAllQueries() : handleCreateClick()"
      />
    </div>
  </PageHeader>

  <!-- Mobile: Floating Action Button wie in der Einkaufsliste -->
  <Transition
    enter-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
    enter-from-class="scale-90 opacity-0"
    enter-to-class="scale-100 opacity-100"
    leave-active-class="transition-[opacity,transform] duration-150 ease-in motion-reduce:transition-none"
    leave-from-class="scale-100 opacity-100"
    leave-to-class="scale-90 opacity-0"
  >
    <Button
      v-if="!isAnyRecipeModalOpen && !mobileSearchOpen && showMobileFab"
      type="button"
      size="icon-lg"
      class="fixed right-5 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+4.5rem)] z-30 size-14 shadow-lg md:hidden"
      aria-label="Rezept hinzufügen"
      @click="handleCreateClick"
    >
      <Plus class="size-6" />
    </Button>
  </Transition>

  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isAnyRecipeModalOpen"
        class="fixed inset-0 z-40 bg-black/80"
        aria-hidden="true"
      />
    </Transition>
  </Teleport>

  <RecipeDetailModal
    v-model:open="detailModalOpen"
    :recipe="selectedRecipe"
    :show-overlay="false"
    @edit="handleEditRecipe"
  />

  <RecipeModal
    v-model:open="recipeModalOpen"
    :recipe="editingRecipe"
    :show-overlay="false"
    @save="handleSave"
    @delete="handleDeleteRecipe"
  />
</template>
