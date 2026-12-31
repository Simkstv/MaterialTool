<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  LayoutGrid,
  Plus,
} from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MobileChip from '@/components/common/MobileChip.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import MobileSearchFilterBar from '@/components/common/MobileSearchFilterBar.vue'
import RecipeCard from '@/components/cookbook/RecipeCard.vue'
import RecipeFilterMenu from '@/components/cookbook/RecipeFilterMenu.vue'
import RecipeDetailModal from '@/components/cookbook/modals/RecipeDetailModal.vue'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
import { Button } from '@/components/ui/button'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import {
  RECIPE_CATEGORIES,
  RECIPE_DIET_FORMS,
  createRecipeFromModalData,
  useRecipes,
  type RecipeDietForm,
  type RecipeModalSavePayload,
  type RecipeOption,
} from '@/composables/useRecipes'

const route = useRoute()
const router = useRouter()
const { recipes, recipesBusy, availableTags, addRecipe, updateRecipe, deleteRecipe, findRecipe } = useRecipes()

const tabs = [
  { label: 'Alle', value: 'alle', icon: LayoutGrid },
  ...RECIPE_CATEGORIES.map(category => ({
    label: category,
    value: category,
  })),
]

const activeTab = ref<string>('alle')
const search = ref('')
const mobileSearchFocused = ref(false)
const mobileFilterOpen = ref(false)
const selectedDietForms = ref<RecipeDietForm[]>([])
const selectedTags = ref<string[]>([])
const recipeModalOpen = ref(false)
const editingRecipe = ref<RecipeOption | null>(null)

const activeFilterCount = computed(() => selectedDietForms.value.length + selectedTags.value.length)
const hasFilters = computed(() => activeFilterCount.value > 0)
const hasSearch = computed(() => search.value.trim().length > 0)
const hasActiveQuery = computed(() =>
  activeTab.value !== 'alle' || hasFilters.value || hasSearch.value,
)

function toggleDietForm(dietForm: RecipeDietForm) {
  selectedDietForms.value = selectedDietForms.value.includes(dietForm)
    ? selectedDietForms.value.filter(item => item !== dietForm)
    : [...selectedDietForms.value, dietForm]
}

function toggleTagFilter(tag: string) {
  selectedTags.value = selectedTags.value.includes(tag)
    ? selectedTags.value.filter(item => item !== tag)
    : [...selectedTags.value, tag]
}

function resetFilterSheet() {
  selectedDietForms.value = []
  selectedTags.value = []
}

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
  mobileSearchFocused.value = false
  selectedDietForms.value = []
  selectedTags.value = []
}

async function handleSave(data: RecipeModalSavePayload) {
  const result = editingRecipe.value
    ? await updateRecipe(editingRecipe.value.id, createRecipeFromModalData(data, editingRecipe.value))
    : await addRecipe(createRecipeFromModalData(data))
  if (!result.ok) return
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

async function handleDeleteRecipe(recipe: RecipeOption) {
  const result = await deleteRecipe(recipe.id)
  if (!result.ok) return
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
    mobile-variant="tonal"
    class="gap-2 md:gap-4 md:pb-3"
  >
    <template #actions>
      <!-- Mobile: Rezept hinzufügen oben rechts im Sticky-Header -->
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="size-11 rounded-xl md:hidden"
        aria-label="Rezept hinzufügen"
        @click="handleCreateClick"
      >
        <Plus class="size-[22px]" />
      </Button>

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
        input-class="md:h-8 md:rounded-lg"
      />
    </template>

    <!-- Mobile: Trefferanzahl bei aktiver Suche + alles zurücksetzen (× im Suchfeld leert nur den Text) -->
    <div
      v-if="hasSearch"
      class="-mx-1 flex items-center justify-between gap-2 pt-2 md:hidden"
    >
      <p class="truncate text-[13px] font-medium leading-[18px] text-muted-foreground">
        {{ filteredRecipes.length }} Treffer für „{{ search.trim() }}“
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="-my-2 -mr-3 h-9 shrink-0 text-[13px] font-medium"
        @click="resetAllQueries"
      >
        Zurücksetzen
      </Button>
    </div>

    <div
      v-if="filteredRecipes.length > 0"
      key="recipe-grid"
      class="-mx-1 grid grid-cols-2 gap-x-3 gap-y-4 pt-2 pb-36 md:mx-0 md:pt-4 md:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] md:gap-x-4 md:gap-y-8 md:pb-0"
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
        :created-by-name="recipe.createdByName"
        @click="handleRecipeClick(recipe)"
      />
    </div>

    <div
      v-else
      key="recipe-empty"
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

  <!-- Mobile: Volles tonales Suchfeld + separater Filter-FAB (Pixel-Pattern) -->
  <MobileSearchFilterBar
    v-if="!isAnyRecipeModalOpen && !mobileFilterOpen"
    v-model="search"
    v-model:focused="mobileSearchFocused"
    placeholder="Rezepte suchen…"
    aria-label="Rezepte suchen"
    :filter-count="activeFilterCount"
    @filter-click="mobileFilterOpen = true"
  />

  <!-- Mobile: Filter Bottom Sheet (MobileModal + M3 MobileChip 40px) -->
  <MobileModal
    v-model:open="mobileFilterOpen"
    title="Filter"
    description="Rezepte nach Ernährungsform und Tags filtern"
    :show-overlay="true"
  >
    <div class="flex flex-col gap-5">
      <div class="flex flex-col gap-3">
        <h3 class="text-[13px] font-medium leading-[18px] text-muted-foreground">
          Ernährungsform
        </h3>
        <div class="flex flex-wrap gap-2.5">
          <MobileChip
            v-for="dietForm in RECIPE_DIET_FORMS"
            :key="dietForm"
            :label="dietForm"
            :selected="selectedDietForms.includes(dietForm)"
            @click="toggleDietForm(dietForm)"
          />
        </div>
      </div>

      <div
        v-if="availableTags.length > 0"
        class="flex flex-col gap-3"
      >
        <h3 class="text-[13px] font-medium leading-[18px] text-muted-foreground">
          Unverträglichkeiten &amp; Tags
        </h3>
        <div class="flex flex-wrap gap-2.5">
          <MobileChip
            v-for="tag in availableTags"
            :key="tag"
            :label="tag"
            :selected="selectedTags.includes(tag)"
            @click="toggleTagFilter(tag)"
          />
        </div>
      </div>
    </div>

    <template #footer>
      <Button
        type="button"
        variant="secondary"
        class="h-12 flex-1 rounded-xl text-sm font-semibold"
        :disabled="!hasFilters"
        @click="resetFilterSheet"
      >
        Zurücksetzen
      </Button>
      <Button
        type="button"
        class="h-12 flex-1 rounded-xl text-sm font-semibold"
        @click="mobileFilterOpen = false"
      >
        {{ filteredRecipes.length }} {{ filteredRecipes.length === 1 ? 'Rezept' : 'Rezepte' }} anzeigen
      </Button>
    </template>
  </MobileModal>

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
    show-delete
    @edit="handleEditRecipe"
    @delete="handleDeleteRecipe"
  />

  <RecipeModal
    v-model:open="recipeModalOpen"
    :recipe="editingRecipe"
    :loading="recipesBusy"
    :show-overlay="false"
    @save="handleSave"
    @delete="handleDeleteRecipe"
  />
</template>
