<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  Camera,
  Check,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from '@lucide/vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import FloatingToolbar from '@/components/common/FloatingToolbar.vue'
import MobileAddRowButton from '@/components/common/MobileAddRowButton.vue'
import MobileChip from '@/components/common/MobileChip.vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import MobileSwipeRow from '@/components/common/MobileSwipeRow.vue'
import MobileStepper from '@/components/common/MobileStepper.vue'
import RecipeStepEditor, { type RecipeStep } from './RecipeStepEditor.vue'
import MobileIngredientSheet from './MobileIngredientSheet.vue'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { RECIPE_DIET_FORMS } from '@/composables/useRecipes'
import type { CatalogIngredient } from '@/composables/useIngredientCatalog'

export interface MobileEditIngredient {
  id: string
  name: string
  amount: number | undefined
  unit: string
  category: string
  type: string
}

const props = defineProps<{
  title: string
  loading: boolean
  valid: boolean
  isEditMode: boolean
  imagePreview: string
  name: string
  portions: number
  category: string
  dietForm: string
  tags: string[]
  categories: string[]
  availableTags: string[]
  ingredients: MobileEditIngredient[]
  steps: RecipeStep[]
  units: string[]
  searchIngredients: (query: string, limit?: number) => CatalogIngredient[]
}>()

const { canDeleteRecipes } = useRecipePermissions()
const emit = defineEmits<{
  close: []
  save: []
  'pick-image': []
  'remove-image': []
  'update:name': [value: string]
  'update:portions': [value: number]
  'update:category': [value: string]
  'update:dietForm': [value: string]
  'update:tags': [tags: string[]]
  'add-ingredient': []
  'remove-ingredient': [index: number]
  'move-ingredient': [fromIndex: number, toIndex: number]
  'clear-ingredient-base': [id: string]
  'apply-suggestion': [index: number, suggestion: CatalogIngredient]
  'paste-ingredients': [index: number, event: ClipboardEvent]
  'add-step': []
  'remove-step': [index: number]
  'update-step-title': [index: number, title: string]
  'update-step-segments': [index: number, segments: RecipeStep['segments']]
  'request-delete': []
}>()

const activeMobileTab = ref<'details' | 'ingredients' | 'instructions'>('details')
const categorySheetOpen = ref(false)
const dietSheetOpen = ref(false)
const tagsSheetOpen = ref(false)
const addingNewTag = ref(false)
const newTagValue = ref('')
const newTagInputRef = ref<HTMLInputElement | null>(null)
// Auswahl im Sheet ist ein Entwurf und wird erst mit „Fertig“ übernommen
const draftTags = ref<string[]>([])
const tagOptions = computed(() => [...new Set([...props.availableTags, ...draftTags.value])])

function openTagsSheet() {
  addingNewTag.value = false
  newTagValue.value = ''
  draftTags.value = [...props.tags]
  tagsSheetOpen.value = true
}

function toggleDraftTag(tag: string) {
  draftTags.value = draftTags.value.includes(tag)
    ? draftTags.value.filter(item => item !== tag)
    : [...draftTags.value, tag]
}

function applyTags() {
  if (addingNewTag.value) submitNewTag()
  emit('update:tags', [...draftTags.value])
  tagsSheetOpen.value = false
}

function startNewTag() {
  addingNewTag.value = true
  nextTick(() => {
    newTagInputRef.value?.focus()
  })
}

function submitNewTag() {
  const trimmed = newTagValue.value.trim()
  if (!trimmed) return
  if (!draftTags.value.includes(trimmed)) draftTags.value = [...draftTags.value, trimmed]
  newTagValue.value = ''
  addingNewTag.value = false
}

function selectCategory(cat: string) {
  emit('update:category', cat)
  categorySheetOpen.value = false
}

function selectDietForm(diet: string) {
  emit('update:dietForm', diet)
  dietSheetOpen.value = false
}

const ingredientSheetOpen = ref(false)
const editingIngredientId = ref<string | null>(null)
const isNewIngredient = ref(false)
const swipedIngredientId = ref<string | null>(null)

const editingIndex = computed(() =>
  props.ingredients.findIndex(item => item.id === editingIngredientId.value),
)
const editingIngredient = computed(() => props.ingredients[editingIndex.value] ?? null)

function formatIngredientAmount(ingredient: MobileEditIngredient) {
  // Leeres Zahlenfeld liefert '' statt undefined
  const amount = Number(ingredient.amount) || 0
  return `${amount.toLocaleString('de-DE')} ${ingredient.unit}`.trim()
}

function openIngredientSheet(id: string, isNew = false) {
  swipedIngredientId.value = null
  editingIngredientId.value = id
  isNewIngredient.value = isNew
  ingredientSheetOpen.value = true
}

function addIngredientRow() {
  emit('add-ingredient')
  nextTick(() => {
    const added = props.ingredients.at(-1)
    if (added) openIngredientSheet(added.id, true)
  })
}

function removeIngredient(index: number) {
  swipedIngredientId.value = null
  emit('remove-ingredient', index)
}

function removeEditingIngredient() {
  const index = editingIndex.value
  ingredientSheetOpen.value = false
  if (index >= 0) removeIngredient(index)
}

function pasteIngredients(event: ClipboardEvent) {
  emit('paste-ingredients', editingIndex.value, event)
  // Mehrzeilige Listen übernimmt der Parent als neue Zeilen, die Liste zeigt dann das Ergebnis
  if (event.defaultPrevented) ingredientSheetOpen.value = false
}

// Neu angelegte, leer gelassene Zutat nicht als leere Zeile stehen lassen
watch(ingredientSheetOpen, (isOpen) => {
  if (isOpen || !isNewIngredient.value) return
  isNewIngredient.value = false
  if (editingIngredient.value && !editingIngredient.value.name.trim()) removeIngredient(editingIndex.value)
})

const stepEditorRefs = ref<InstanceType<typeof RecipeStepEditor>[]>([])

function addStepRow() {
  emit('add-step')
  nextTick(() => {
    stepEditorRefs.value.at(-1)?.focusTitle()
  })
}
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col bg-background md:hidden">
    <!-- MobileModalHeader (× links, Titel, Speichern rechts — ohne Subline) -->
    <header class="flex h-16 shrink-0 items-center justify-between gap-2 bg-background pr-4 pl-3 pt-[max(0.25rem,env(safe-area-inset-top))]">
      <div class="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="size-10 shrink-0 rounded-xl"
          aria-label="Schließen"
          :disabled="props.loading"
          @click="emit('close')"
        >
          <X class="size-5" />
        </Button>

        <h2 class="truncate text-lg font-semibold leading-6 text-foreground">
          {{ props.title }}
        </h2>
      </div>

      <Button
        type="button"
        class="h-10 shrink-0 rounded-xl px-4 text-sm font-medium"
        :disabled="!props.valid || props.loading"
        @click="emit('save')"
      >
        {{ props.loading ? 'Speichert…' : 'Speichern' }}
      </Button>
    </header>

    <!-- Scrollable body -->
    <div
      class="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-3 pb-28"
    >
      <!-- Tab 1: Details (Screen 07) -->
      <div
        v-if="activeMobileTab === 'details'"
        class="flex flex-1 flex-col gap-4 pt-1"
      >
        <!-- Rezeptbild -->
        <div class="relative flex aspect-[358/176] w-full overflow-hidden rounded-xl bg-secondary">
          <img
            v-if="props.imagePreview"
            :src="props.imagePreview"
            alt="Rezeptbild"
            class="size-full object-cover"
          >
          <button
            v-else
            type="button"
            class="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground transition-colors active:bg-secondary/70"
            @click="emit('pick-image')"
          >
            <ImagePlus class="size-8" />
            <span class="text-sm font-medium">Bild hochladen</span>
          </button>

          <div
            v-if="props.imagePreview"
            class="absolute right-3 bottom-3 flex items-center gap-2"
          >
            <Button
              type="button"
              variant="secondary"
              size="sm"
              class="h-9 rounded-lg bg-background/95 px-3 text-foreground shadow-sm"
              @click="emit('pick-image')"
            >
              <Camera class="size-4" />
              Bild ändern
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              class="size-9 rounded-lg bg-background/95 text-foreground shadow-sm"
              aria-label="Bild entfernen"
              @click="emit('remove-image')"
            >
              <Trash2 class="size-4" />
            </Button>
          </div>
        </div>

        <!-- Rezeptname + Portionen in einer Row (Screen 07) -->
        <div class="flex items-end gap-3">
          <div class="flex min-w-0 flex-1 flex-col gap-1.5">
            <label
              for="mobile-recipe-name"
              class="text-[13px] font-medium leading-[18px] text-muted-foreground"
            >
              Rezeptname
            </label>
            <input
              id="mobile-recipe-name"
              :value="props.name"
              type="text"
              placeholder="Name hinzufügen…"
              class="h-11 w-full rounded-[10px] bg-secondary px-3.5 text-sm leading-5 text-foreground outline-none placeholder:text-muted-foreground focus-visible:field-focus"
              @input="emit('update:name', ($event.target as HTMLInputElement).value)"
            >
          </div>

          <div class="flex shrink-0 flex-col gap-1.5">
            <span class="text-[13px] font-medium leading-[18px] text-muted-foreground">
              Portionen
            </span>
            <MobileStepper
              :model-value="props.portions"
              :min="1"
              aria-label="Anzahl der Portionen"
              decrement-label="Portion entfernen"
              increment-label="Portion hinzufügen"
              @update:model-value="emit('update:portions', $event)"
            />
          </div>
        </div>

        <!-- Kategorie & Ernährungsform (M3 Expressive Segmented List) -->
        <MobileListWrapper>
          <MobileListItem
            label="Kategorie"
            :value="props.category"
            type="chevron"
            @click="categorySheetOpen = true"
          />
          <MobileListItem
            label="Ernährungsform"
            :value="props.dietForm"
            type="chevron"
            @click="dietSheetOpen = true"
          />
        </MobileListWrapper>

        <!-- Unverträglichkeiten & Tags -->
        <div class="flex flex-col gap-2">
          <span class="text-[13px] font-medium leading-[18px] text-muted-foreground">
            Unverträglichkeiten &amp; Tags
          </span>
          <div class="flex flex-wrap items-center gap-2.5">
            <MobileChip
              v-for="tag in props.tags"
              :key="tag"
              :label="tag"
              :selected="false"
              @click="openTagsSheet"
            />
            <MobileChip
              label="+ Tag"
              @click="openTagsSheet"
            />
          </div>
        </div>

        <Button
          v-if="props.isEditMode && canDeleteRecipes"
          type="button"
          variant="ghost-destructive"
          class="mt-auto w-full"
          :disabled="props.loading"
          @click="emit('request-delete')"
        >
          <Trash2 class="size-4" />
          Rezept löschen
        </Button>
      </div>

      <!-- Tab 2: Zutaten (Screen 08) -->
      <div
        v-else-if="activeMobileTab === 'ingredients'"
        class="flex flex-col gap-2.5"
      >
        <span class="text-[13px] font-medium leading-[18px] text-muted-foreground">
          Zutaten (für {{ props.portions }} {{ props.portions === 1 ? 'Person' : 'Personen' }})
        </span>

        <!-- Antippen = bearbeiten, nach links wischen = löschen, gedrückt halten = verschieben -->
        <MobileListWrapper>
          <DraggableRowList
            :items="props.ingredients"
            grid-class="block"
            gap-class="gap-0.5"
            handle-mode="longpress"
            @drag-start="swipedIngredientId = null"
            @move="(from, to) => emit('move-ingredient', from, to)"
          >
            <template #row="{ item: ingredient, index }">
              <MobileSwipeRow
                :open="swipedIngredientId === ingredient.id"
                :disabled="props.ingredients.length <= 1"
                :action-aria-label="`${ingredient.name || 'Zutat'} löschen`"
                @update:open="isOpen => { swipedIngredientId = isOpen ? ingredient.id : null }"
                @action="removeIngredient(index)"
              >
                <MobileListItem
                  :label="ingredient.name || 'Zutat'"
                  :value="formatIngredientAmount(ingredient)"
                  interactive
                  @click="openIngredientSheet(ingredient.id)"
                />
              </MobileSwipeRow>
            </template>
            <template #ghost="{ item: ingredient }">
              <MobileListItem
                :label="ingredient.name || 'Zutat'"
                :value="formatIngredientAmount(ingredient)"
                class="bg-background"
              />
            </template>
          </DraggableRowList>
        </MobileListWrapper>

        <MobileAddRowButton
          label="Zutat hinzufügen"
          class="mt-1.5"
          @click="addIngredientRow"
        />
      </div>

      <!-- Tab 3: Anleitung (Screen 12 & 13) -->
      <div
        v-else
        class="flex flex-col gap-[22px] pt-1.5"
      >
        <div class="flex flex-col gap-0.5">
          <h3 class="text-[17px] font-semibold leading-[25px] text-foreground">
            Anleitung
          </h3>
          <span class="text-[13px] leading-[19px] text-muted-foreground">
            {{ props.steps.length }} {{ props.steps.length === 1 ? 'Schritt' : 'Schritte' }}
          </span>
        </div>

        <RecipeStepEditor
          v-for="(step, index) in props.steps"
          :key="step.id"
          ref="stepEditorRefs"
          variant="mobile"
          :step-number="index + 1"
          :step="step"
          :ingredients="props.ingredients"
          :can-delete="props.steps.length > 1"
          :is-last="index === props.steps.length - 1"
          @update:title="title => emit('update-step-title', index, title)"
          @update:segments="segments => emit('update-step-segments', index, segments)"
          @remove="emit('remove-step', index)"
        />

        <MobileAddRowButton
          label="Schritt hinzufügen"
          @click="addStepRow"
        />
      </div>
    </div>

    <!-- M3 Floating Bottom Toolbar (Details | Zutaten | Anleitung) -->
    <FloatingToolbar
      aria-label="Rezept bearbeiten"
      position="absolute"
      visibility-class="z-20 md:hidden"
    >
      <button
        v-for="tab in ([
          { value: 'details', label: 'Details' },
          { value: 'ingredients', label: 'Zutaten' },
          { value: 'instructions', label: 'Anleitung' },
        ] as const)"
        :key="tab.value"
        type="button"
        :aria-pressed="activeMobileTab === tab.value"
        :class="cn(
          'inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          activeMobileTab === tab.value
            ? 'bg-secondary font-semibold text-foreground'
            : 'text-muted-foreground hover:text-foreground',
        )"
        @click="activeMobileTab = tab.value"
      >
        {{ tab.label }}
      </button>
    </FloatingToolbar>

    <!-- Screen 09: Kategorie wählen (Single-Select Bottom Sheet) -->
    <MobileModal
      v-model:open="categorySheetOpen"
      title="Kategorie wählen"
      description="Gerichtskategorie auswählen"
    >
      <MobileListWrapper>
        <MobileListItem
          v-for="cat in props.categories"
          :key="cat"
          :label="cat"
          type="check"
          :selected="props.category === cat"
          @click="selectCategory(cat)"
        />
      </MobileListWrapper>
    </MobileModal>

    <!-- Ernährungsform wählen (Single-Select Bottom Sheet) -->
    <MobileModal
      v-model:open="dietSheetOpen"
      title="Ernährungsform wählen"
      description="Ernährungsform auswählen"
    >
      <MobileListWrapper>
        <MobileListItem
          v-for="diet in RECIPE_DIET_FORMS"
          :key="diet"
          :label="diet"
          type="check"
          :selected="props.dietForm === diet"
          @click="selectDietForm(diet)"
        />
      </MobileListWrapper>
    </MobileModal>

    <!-- Zutat bearbeiten / hinzufügen (Bottom Sheet) -->
    <MobileIngredientSheet
      v-model:open="ingredientSheetOpen"
      :ingredient="editingIngredient"
      :is-new="isNewIngredient"
      :can-remove="props.ingredients.length > 1"
      :units="props.units"
      :search-ingredients="props.searchIngredients"
      @remove="removeEditingIngredient"
      @amount-input="editingIngredient && emit('clear-ingredient-base', editingIngredient.id)"
      @apply-suggestion="suggestion => emit('apply-suggestion', editingIndex, suggestion)"
      @paste-ingredients="pasteIngredients"
    />

    <!-- Screen 10 & 11: Tags (Multi-Select Bottom Sheet + inline neuen Tag anlegen) -->
    <MobileModal
      v-model:open="tagsSheetOpen"
      title="Unverträglichkeiten & Tags"
      description="Tags für das Rezept auswählen oder neu anlegen"
    >
      <div class="flex flex-col gap-3">
        <MobileListWrapper>
          <MobileListItem
            v-for="tag in tagOptions"
            :key="tag"
            :label="tag"
            type="checkbox"
            :selected="draftTags.includes(tag)"
            @click="toggleDraftTag(tag)"
          />
        </MobileListWrapper>

        <!-- Screen 11: Inline new tag input -->
        <div
          v-if="addingNewTag"
          class="flex h-12 items-center gap-2 rounded-xl border border-input bg-background px-3 focus-within:field-focus"
        >
          <input
            ref="newTagInputRef"
            v-model="newTagValue"
            type="text"
            placeholder="Tag-Name…"
            aria-label="Neuer Tag"
            class="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            @keydown.enter.prevent="submitNewTag"
            @keydown.esc.prevent="addingNewTag = false"
          >
          <Button
            type="button"
            size="icon-sm"
            class="size-8 shrink-0 rounded-lg"
            :disabled="!newTagValue.trim()"
            aria-label="Tag hinzufügen"
            @click="submitNewTag"
          >
            <Check class="size-4" />
          </Button>
        </div>

        <!-- Screen 10: Unified MobileAddRowButton (no dashed border!) -->
        <MobileAddRowButton
          v-else
          label="Neuen Tag anlegen"
          @click="startNewTag"
        />
      </div>

      <template #footer>
        <Button
          type="button"
          variant="secondary"
          class="h-12 flex-1 rounded-xl text-sm font-semibold"
          @click="tagsSheetOpen = false"
        >
          Abbrechen
        </Button>
        <Button
          type="button"
          class="h-12 flex-1 rounded-xl text-sm font-semibold"
          @click="applyTags"
        >
          Fertig
        </Button>
      </template>
    </MobileModal>
  </div>
</template>
