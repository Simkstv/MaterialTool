<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Check,
  ChevronDown,
  LayoutGrid,
  ListFilter,
  Plus,
} from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecipeCard from '@/components/cookbook/RecipeCard.vue'
import RecipeDetailModal from '@/components/cookbook/modals/RecipeDetailModal.vue'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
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
const selectedDietForms = ref<RecipeDietForm[]>([])
const selectedTags = ref<string[]>([])
const recipeModalOpen = ref(false)
const editingRecipe = ref<RecipeOption | null>(null)

const activeFilterCount = computed(() => selectedDietForms.value.length + selectedTags.value.length)
const hasFilters = computed(() => activeFilterCount.value > 0)
const hasActiveQuery = computed(() =>
  activeTab.value !== 'alle' || hasFilters.value || search.value.trim().length > 0,
)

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

function resetAllQueries() {
  activeTab.value = 'alle'
  search.value = ''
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
  >
    <template #actions>
      <Button
        size="icon-sm"
        class="md:hidden"
        aria-label="Rezept hinzufügen"
        @click="handleCreateClick"
      >
        <Plus class="size-4" />
      </Button>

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
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button
            variant="outline"
            size="sm"
            class="shrink-0"
          >
            <ListFilter class="size-4" />
            <span>Filter</span>
            <Badge
              v-if="hasFilters"
              variant="secondary"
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
            v-for="tag in availableTags"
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

      <SearchInput
        v-model="search"
        placeholder="Suche nach Rezepten"
        aria-label="Rezepte suchen"
        wrapper-class="min-w-0 flex-1 md:w-60 md:flex-none"
        input-class="md:h-8 md:rounded-lg"
      />
    </template>

    <div
      v-if="filteredRecipes.length > 0"
      class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-4 gap-y-9 pt-5 md:gap-y-8 md:pt-4"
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
