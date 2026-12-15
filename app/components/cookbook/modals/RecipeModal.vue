<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue'

import {
  ImagePlus,
  ChevronUp,
  ChevronDown,
  Plus,
  X,
  Carrot,
  BookOpenText,
  GripVertical,
  Croissant,
  Milk,
  PillBottle,
  Coffee,
  CakeSlice,
  Dna,
  Nut,
  Soup,
  Wine,
  Candy,
  Wheat,
  Package,
  SprayCan,
  CupSoda,
} from '@lucide/vue'

import AppModal from '@/components/common/AppModal.vue'
import RecipeStepEditor, { type RecipeStep } from './RecipeStepEditor.vue'

import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
} from '@/components/ui/number-field'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface Ingredient {
  id: string
  name: string
  amount: number | undefined
  unit: string
  category: string
  type: string
}

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  loading?: boolean
}>(), {
  loading: false,
})

const activeTab = ref<'ingredients' | 'instructions'>(
  'ingredients'
)

const fileInput = ref<HTMLInputElement | null>(null)
const imageFile = ref<File | null>(null)
const imagePreview = ref('')
const newTag = ref('')
const addingTag = ref(false)
const tagInputRef = ref<HTMLInputElement | null>(null)
const confirmCloseOpen = ref(false)

const categories = [
  'Frühstück',
  'Vorspeise',
  'Hauptgericht',
  'Beilage',
  'Dessert',
  'Snack',
]

const availableTags = ref([
  'Vegetarisch',
  'Vegan',
  'Laktose frei',
  'Gluten frei',
])

const units = ['Stk.', 'g', 'kg', 'ml', 'l', 'TL', 'EL']

const ingredientCategories = [
  { label: 'Obst, Gemüse & Kräuter', icon: Carrot },
  { label: 'Brot / Gebäck', icon: Croissant },
  { label: 'Milchprodukte, Käse, Eier & Co.', icon: Milk },
  { label: 'Brotaufstriche & Co.', icon: PillBottle },
  { label: 'Kaffee & Tee', icon: Coffee },
  { label: 'Backzutaten', icon: CakeSlice },
  { label: 'Nudeln, Reis & Co.', icon: Dna },
  { label: 'Nüsse, Kerne & Trockenobst', icon: Nut },
  { label: 'Konserven / Fertiggerichte', icon: Soup },
  { label: 'Essig, Öl & Soßen', icon: Wine },
  { label: 'Snack & Süßwaren', icon: Candy },
  { label: 'Cerialien', icon: Wheat },
  { label: 'Gewürze', icon: Package },
  { label: 'Drogerie', icon: SprayCan },
  { label: 'Getränke', icon: CupSoda },
]

const ingredientTypes = [
  'Normal',
  'Bio',
  'Regional',
  'Vegetarisch',
  'Vegan',
]

function createIngredient(): Ingredient {
  return {
    id: `ing-${Math.random().toString(36).slice(2, 9)}`,
    name: '',
    amount: undefined,
    unit: 'Stk.',
    category: '',
    type: '',
  }
}

const form = reactive({
  name: '',
  portions: 10,
  category: 'Hauptgericht',
  tags: [] as string[],
  ingredients: [createIngredient()],
  steps: [
    { id: 'step-1', title: 'Vorbereitung', segments: [] },
    { id: 'step-2', title: 'Zubereitung', segments: [] },
  ] as RecipeStep[],
})

const emit = defineEmits<{
  save: [data: typeof form & { image: File | null }]
}>()

const valid = computed(() =>
  form.name.trim().length > 0 &&
  form.portions > 0 &&
  form.ingredients.length > 0 &&
  form.ingredients.every(
    ingredient =>
      ingredient.name.trim() &&
      (ingredient.amount ?? 0) > 0
  )
)

function toggleTag(tag: string) {
  const index = form.tags.indexOf(tag)

  if (index >= 0) {
    form.tags.splice(index, 1)
  } else {
    form.tags.push(tag)
  }
}

function startAddingTag() {
  addingTag.value = true
  nextTick(() => {
    tagInputRef.value?.focus()
  })
}

function cancelAddTag() {
  newTag.value = ''
  addingTag.value = false
}

function addTag() {
  const tag = newTag.value.trim()

  if (!tag) return

  if (!availableTags.value.includes(tag)) {
    availableTags.value.push(tag)
  }

  if (!form.tags.includes(tag)) {
    form.tags.push(tag)
  }

  newTag.value = ''
  addingTag.value = false
}

const ingredientInputRefs = ref<Record<string, HTMLInputElement | null>>({})

function setIngredientInputRef(id: string, el: unknown) {
  const domEl = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLElement | null)
  const inputEl = domEl instanceof HTMLInputElement
    ? domEl
    : domEl?.querySelector?.('input') ?? null
  ingredientInputRefs.value[id] = inputEl
}

function addIngredient() {
  const item = createIngredient()
  form.ingredients.push(item)
  nextTick(() => {
    ingredientInputRefs.value[item.id]?.focus()
  })
}

function removeIngredient(index: number) {
  if (form.ingredients.length <= 1) return

  form.ingredients.splice(index, 1)
}

const draggingIndex = ref<number | null>(null)
const dragPosition = ref<{ x: number; y: number } | null>(null)
const dragOffset = ref({ x: 0, y: 0 })
const dragRowWidth = ref(0)
const dragRowHeight = ref(36)
const ingredientListRef = ref<HTMLElement | null>(null)
let lastSwapTime = 0

const draggedIngredient = computed(() =>
  draggingIndex.value !== null ? form.ingredients[draggingIndex.value] ?? null : null,
)

const draggedCategoryIcon = computed(() => {
  const label = draggedIngredient.value?.category
  if (!label) return null
  return ingredientCategories.find(c => c.label === label)?.icon ?? null
})

function moveIngredient(fromIndex: number, toIndex: number) {
  if (fromIndex === toIndex) return
  if (fromIndex < 0 || toIndex < 0) return
  if (fromIndex >= form.ingredients.length || toIndex >= form.ingredients.length) return

  const [moved] = form.ingredients.splice(fromIndex, 1)
  if (!moved) return
  form.ingredients.splice(toIndex, 0, moved)

  // Remap ingredientIndex references inside instruction steps
  for (const step of form.steps) {
    step.segments = step.segments.map((seg) => {
      if (seg.type !== 'ingredient') return seg
      let nextIdx = seg.ingredientIndex
      if (seg.ingredientIndex === fromIndex) {
        nextIdx = toIndex
      } else if (fromIndex < toIndex && seg.ingredientIndex > fromIndex && seg.ingredientIndex <= toIndex) {
        nextIdx = seg.ingredientIndex - 1
      } else if (fromIndex > toIndex && seg.ingredientIndex >= toIndex && seg.ingredientIndex < fromIndex) {
        nextIdx = seg.ingredientIndex + 1
      }
      return { ...seg, ingredientIndex: nextIdx }
    })
  }
}

function updateDragOverFromClientY() {
  if (draggingIndex.value === null || !dragPosition.value) return
  const now = Date.now()
  if (now - lastSwapTime < 100) return

  const listEl = ingredientListRef.value
  if (!listEl) return

  const rows = Array.from(listEl.querySelectorAll<HTMLElement>('[data-ingredient-row]'))
  const current = draggingIndex.value
  if (rows.length <= 1) return

  const dragCenterY = dragPosition.value.y + dragRowHeight.value / 2
  let targetIndex = current

  for (let i = 0; i < rows.length; i++) {
    if (i === current) continue
    const rect = rows[i]!.getBoundingClientRect()
    const rowCenterY = rect.top + rect.height / 2
    if (i < current && dragCenterY < rowCenterY) {
      targetIndex = i
      break
    }
    if (i > current && dragCenterY > rowCenterY) {
      targetIndex = i
    }
  }

  if (targetIndex !== current) {
    lastSwapTime = now
    moveIngredient(current, targetIndex)
    draggingIndex.value = targetIndex
  }
}

function handlePointerMove(event: PointerEvent) {
  if (draggingIndex.value === null) return
  dragPosition.value = {
    x: event.clientX - dragOffset.value.x,
    y: event.clientY - dragOffset.value.y,
  }
  updateDragOverFromClientY()
}

function cleanupDragListeners() {
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerup', handlePointerUp)
  window.removeEventListener('pointercancel', handlePointerUp)
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}

function handlePointerUp() {
  draggingIndex.value = null
  dragPosition.value = null
  cleanupDragListeners()
}

function startDrag(index: number, event: PointerEvent) {
  if (event.button !== 0) return
  const rowEl = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('[data-ingredient-row]')
  if (!rowEl) return

  const rect = rowEl.getBoundingClientRect()
  lastSwapTime = 0
  draggingIndex.value = index
  dragRowWidth.value = rect.width
  dragRowHeight.value = rect.height
  dragOffset.value = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  }
  dragPosition.value = {
    x: rect.left,
    y: rect.top,
  }

  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'grabbing'
  window.addEventListener('pointermove', handlePointerMove)
  window.addEventListener('pointerup', handlePointerUp)
  window.addEventListener('pointercancel', handlePointerUp)
}

onBeforeUnmount(() => {
  cleanupDragListeners()
})

function addStep() {
  form.steps.push({
    id: `step-${Date.now()}`,
    title: `Schritt ${form.steps.length + 1}`,
    segments: [],
  })
}

function removeStep(index: number) {
  if (form.steps.length <= 1) return

  form.steps.splice(index, 1)
}

function handleImageUpload(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]

  if (!file || !file.type.startsWith('image/')) return

  if (imagePreview.value) {
    URL.revokeObjectURL(imagePreview.value)
  }

  imageFile.value = file
  imagePreview.value = URL.createObjectURL(file)
}

onBeforeUnmount(() => {
  if (imagePreview.value) {
    URL.revokeObjectURL(imagePreview.value)
  }
})

function requestClose() {
  if (props.loading) return
  confirmCloseOpen.value = true
}

function confirmDiscardClose() {
  confirmCloseOpen.value = false
  open.value = false
  form.name = ''
  form.portions = 10
  form.category = 'Hauptgericht'
  form.tags = []
  form.ingredients = [createIngredient()]
  form.steps = [
    { id: 'step-1', title: 'Vorbereitung', segments: [] },
    { id: 'step-2', title: 'Zubereitung', segments: [] },
  ]
  if (imagePreview.value) {
    URL.revokeObjectURL(imagePreview.value)
  }
  imageFile.value = null
  imagePreview.value = ''
  activeTab.value = 'ingredients'
}

function handleSave() {
  if (!valid.value || props.loading) return

  emit('save', {
    ...form,
    tags: [...form.tags],
    ingredients: form.ingredients.map(item => ({
      ...item,
      amount: item.amount ?? 0,
    })),
    steps: form.steps.map(step => ({
      ...step,
      segments: step.segments.map(seg => ({ ...seg })),
    })),
    image: imageFile.value,
  })
}
</script>


<template>
  <AppModal
    v-model:open="open"
    title="Gericht erstellen"
    size="xl"
    :show-header="false"
    :loading="loading"
    :disabled="!valid"
    :prevent-close="loading"
    confirm-close
    dialog-class="h-[640px]"
    content-class="overflow-hidden p-0"
    @close-attempt="requestClose"
    @save="handleSave"
  >
    <div
      class="flex h-full min-h-0 flex-col md:flex-row"
    >

      <!-- Linke Sidebar -->
      <aside
        class="flex w-full shrink-0 flex-col gap-4
               overflow-y-auto border-b p-4
               md:w-[280px] md:border-b-0 md:border-r"
      >

        <!-- Rezeptbild -->
        <button
          type="button"
          class="group relative flex aspect-square w-full
                 cursor-pointer flex-col items-center justify-center
                 gap-2.5 overflow-hidden rounded-md bg-secondary
                 outline-none transition-colors hover:bg-secondary/80
                 focus-visible:border-ring focus-visible:ring-ring/50
                 focus-visible:ring-3"
          :aria-label="imagePreview ? 'Bild ändern' : 'Bild hochladen'"
          @click="fileInput?.click()"
        >
          <img
            v-if="imagePreview"
            :src="imagePreview"
            alt="Rezeptbild"
            class="absolute inset-0 size-full object-cover"
          />

          <template v-if="!imagePreview">
            <ImagePlus class="size-10 text-foreground" />
            <span class="text-sm font-medium text-foreground">
              Bild hochladen
            </span>
          </template>

          <span
            v-else
            class="relative inline-flex h-8 items-center justify-center
                   rounded-md bg-secondary px-3 text-sm font-medium
                   text-secondary-foreground shadow-sm opacity-0
                   transition-opacity group-hover:opacity-100
                   group-focus-visible:opacity-100"
          >
            Bild ändern
          </span>
        </button>

        <input
          ref="fileInput"
          type="file"
          accept="image/*"
          class="hidden"
          @change="handleImageUpload"
        />

        <!-- Portionen -->
        <div class="flex items-center justify-between">
          <Label for="recipe-portions">Anzahl der Portionen</Label>

          <NumberField
            id="recipe-portions"
            v-model="form.portions"
            :min="1"
            class="w-[78px]"
          >
            <NumberFieldContent
              class="flex h-8 overflow-hidden rounded-md border border-input bg-background shadow-xs"
            >
              <NumberFieldInput
                class="h-full w-[46px] rounded-none border-0 p-0 text-sm shadow-none focus-visible:ring-0"
              />

              <div class="flex w-8 shrink-0 flex-col border-l">
                <NumberFieldIncrement
                  aria-label="Portion hinzufügen"
                  class="static flex flex-1 translate-y-0 cursor-pointer items-center justify-center p-0 hover:bg-muted"
                >
                  <ChevronUp class="size-3" />
                </NumberFieldIncrement>

                <NumberFieldDecrement
                  aria-label="Portion entfernen"
                  class="static flex flex-1 translate-y-0 cursor-pointer items-center justify-center p-0 hover:bg-muted"
                >
                  <ChevronDown class="size-3" />
                </NumberFieldDecrement>
              </div>
            </NumberFieldContent>
          </NumberField>
        </div>

        <!-- Gerichtskategorie -->
        <div class="flex items-center justify-between">
          <Label>Kategorie</Label>

          <Select v-model="form.category">
            <SelectTrigger
              size="sm"
              aria-label="Gerichtskategorie"
              class="w-auto"
            >
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem
                v-for="category in categories"
                :key="category"
                :value="category"
              >
                {{ category }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Separator />

        <!-- Tags -->
        <div class="flex flex-col gap-2">
          <Label>Tags</Label>

          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="tag in availableTags"
              :key="tag"
              type="button"
              class="inline-flex"
              :aria-pressed="form.tags.includes(tag)"
              @click="toggleTag(tag)"
            >
              <Badge
                :variant="form.tags.includes(tag)
                  ? 'default'
                  : 'outline'"
              >
                {{ tag }}
              </Badge>
            </button>

            <input
              v-if="addingTag"
              ref="tagInputRef"
              v-model="newTag"
              type="text"
              placeholder="Tag …"
              aria-label="Neuer Tag"
              class="h-[22px] w-24 rounded-full border border-ring bg-background px-2.5 text-xs outline-none ring-ring/50 ring-3"
              @keydown.enter.prevent="addTag"
              @keydown.escape.prevent="cancelAddTag"
              @blur="cancelAddTag"
            >

            <button
              v-else
              type="button"
              class="inline-flex"
              @click="startAddingTag"
            >
              <Badge
                variant="outline"
                class="border-dashed text-muted-foreground hover:border-foreground hover:text-foreground"
              >
                <Plus />
                hinzufügen
              </Badge>
            </button>
          </div>
        </div>
      </aside>

      <!-- Rechter Inhaltsbereich -->
      <div class="flex min-h-0 min-w-0 flex-1 flex-col">

        <!-- Individueller Header -->
        <header
          class="flex shrink-0 flex-col gap-4
                 border-b px-4 pt-4"
        >
          <div class="flex items-center justify-between gap-2">
            <Input
              v-model="form.name"
              aria-label="Rezeptname"
              placeholder="Name hinzufügen ..."
              class="w-full max-w-[320px]
                     text-lg font-medium"
            />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Schließen"
              :disabled="loading"
              @click="requestClose"
            >
              <X class="size-4" />
            </Button>
          </div>

          <!-- Navigation -->
          <nav class="flex gap-2">
            <button
              type="button"
              class="flex items-center gap-1.5
                     border-b px-2.5 pb-2 text-sm font-medium"
              :class="activeTab === 'ingredients'
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground'"
              :aria-pressed="activeTab === 'ingredients'"
              @click="activeTab = 'ingredients'"
            >
              <Carrot class="size-4" />
              Zutaten
            </button>

            <button
              type="button"
              class="flex items-center gap-1.5
                     border-b px-2.5 pb-2 text-sm font-medium"
              :class="activeTab === 'instructions'
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground'"
              :aria-pressed="activeTab === 'instructions'"
              @click="activeTab = 'instructions'"
            >
              <BookOpenText class="size-4" />
              Anleitung
            </button>
          </nav>
        </header>

        <!-- Zutaten -->
        <div
          v-if="activeTab === 'ingredients'"
          class="flex min-h-0 flex-1 flex-col overflow-auto px-4 pb-5"
        >
          <div ref="ingredientListRef" class="flex min-w-[600px] flex-col gap-1.5">

            <!-- Tabellenkopf -->
            <div class="sticky top-0 z-10 -mx-4 -mb-1.5 px-4">
              <div
                class="grid grid-cols-[minmax(0,1fr)_144px_148px_90px]
                       gap-2 bg-background pt-5 text-sm font-medium text-muted-foreground"
              >
                <span>Zutaten</span>
                <span>Menge</span>
                <span>Kategorie</span>
                <span>Art</span>
              </div>
              <div
                class="pointer-events-none h-2 bg-linear-to-b from-background to-transparent"
                aria-hidden="true"
              />
            </div>

            <!-- Zutatenzeilen -->
            <TransitionGroup
              name="ingredient-list"
              tag="div"
              class="flex flex-col gap-1.5"
            >
              <div
                v-for="(ingredient, index) in form.ingredients"
                :key="ingredient.id"
                data-ingredient-row
                class="group relative"
              >
                <div
                  v-if="draggingIndex === index"
                  class="pointer-events-none absolute inset-0 flex items-center rounded-lg border-2 border-dashed border-primary/50 bg-primary/5 px-3 text-xs font-medium text-primary"
                >
                  {{ ingredient.name.trim() ? `${ingredient.name} — hier einordnen` : 'Hier einordnen' }}
                </div>

                <div
                  class="grid grid-cols-[minmax(0,1fr)_144px_148px_90px] items-center gap-2 rounded-md"
                  :class="{ 'pointer-events-none opacity-0': draggingIndex === index }"
                >
                  <button
                    type="button"
                    aria-label="Zutat verschieben"
                    class="absolute inset-y-0 -left-4 flex w-4
                           cursor-grab items-center justify-center rounded
                           text-muted-foreground opacity-0 transition-opacity
                           hover:text-foreground group-hover:opacity-100
                           focus-visible:opacity-100 active:cursor-grabbing"
                    @pointerdown.prevent="startDrag(index, $event)"
                  >
                    <GripVertical class="size-4" />
                  </button>
                <Input
                  :ref="el => setIngredientInputRef(ingredient.id, el)"
                  v-model="ingredient.name"
                  placeholder="Zutat"
                  aria-label="Zutat"
                />

                <!-- Menge und Einheit -->
                <div class="flex">
                  <Input
                    v-model.number="ingredient.amount"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    aria-label="Menge"
                    class="w-16 rounded-r-none text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />

                  <Select v-model="ingredient.unit">
                    <SelectTrigger
                      aria-label="Einheit"
                      class="w-20 rounded-l-none border-l-0"
                    >
                      <SelectValue />
                    </SelectTrigger>

                    <SelectContent>
                      <SelectItem
                        v-for="unit in units"
                        :key="unit"
                        :value="unit"
                      >
                        {{ unit }}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <!-- Zutatenkategorie -->
                <Select v-model="ingredient.category">
                  <SelectTrigger
                    aria-label="Zutatenkategorie"
                    class="w-full"
                  >
                    <SelectValue placeholder="Kategorie" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem
                      v-for="category in ingredientCategories"
                      :key="category.label"
                      :value="category.label"
                    >
                      <span class="flex min-w-0 flex-1 items-center gap-1.5">
                        <component
                          :is="category.icon"
                          class="size-4 shrink-0"
                        />
                        <span class="truncate">{{ category.label }}</span>
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>

                <!-- Zutatenart -->
                <Select v-model="ingredient.type">
                  <SelectTrigger
                    aria-label="Zutatenart"
                    class="w-full"
                  >
                    <SelectValue placeholder="Art" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem
                      v-for="type in ingredientTypes"
                      :key="type"
                      :value="type"
                      
                    >
                      {{ type }}
                    </SelectItem>
                  </SelectContent>
                </Select>
                </div>
              </div>
            </TransitionGroup>

          </div>

          <div class="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="w-fit"
              @click="addIngredient"
            >
              <Plus class="size-4" />
              Zutat hinzufügen
            </Button>

            <Button
              v-if="form.ingredients.length > 1"
              type="button"
              variant="ghost"
              size="sm"
              class="text-muted-foreground"
              @click="removeIngredient(
                form.ingredients.length - 1
              )"
            >
              Letzte Zutat entfernen
            </Button>
          </div>
        </div>

        <!-- Anleitung -->
        <div
          v-else
          class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-5"
        >
          <RecipeStepEditor
            v-for="(step, index) in form.steps"
            :key="step.id"
            :step-number="index + 1"
            :step="step"
            :ingredients="form.ingredients"
            :can-remove="form.steps.length > 1"
            @update:title="title => { step.title = title }"
            @update:segments="segments => { step.segments = segments }"
            @remove="removeStep(index)"
          />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="w-fit"
            @click="addStep"
          >
            <Plus class="size-4" />
            Schritt hinzufügen
          </Button>
        </div>

      </div>
    </div>
  </AppModal>

  <AlertDialog v-model:open="confirmCloseOpen">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Änderungen verwerfen?</AlertDialogTitle>
        <AlertDialogDescription>
          Alle ungespeicherten Eingaben für dieses Rezept gehen dabei verloren.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Weiter bearbeiten</AlertDialogCancel>
        <AlertDialogAction
          :class="buttonVariants({ variant: 'destructive' })"
          @click="confirmDiscardClose"
        >
          Verwerfen
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
  <Teleport to="body">
    <div
      v-if="draggingIndex !== null"
      aria-hidden="true"
      class="pointer-events-auto fixed inset-0 z-[99] cursor-grabbing select-none"
    />
    <div
      v-if="draggedIngredient && dragPosition"
      aria-hidden="true"
      class="pointer-events-none fixed z-[100] grid grid-cols-[minmax(0,1fr)_144px_148px_90px] items-center gap-2 rounded-2xl bg-background p-2 shadow-md"
      :style="{
        top: `${dragPosition.y - 8}px`,
        left: `${dragPosition.x - 8}px`,
        width: `${dragRowWidth + 16}px`,
      }"
    >
      <Input
        :model-value="draggedIngredient.name"
        placeholder="Zutat"
        readonly
        tabindex="-1"
      />

      <div class="flex">
        <Input
          :model-value="draggedIngredient.amount"
          type="number"
          placeholder="0"
          readonly
          tabindex="-1"
          class="w-16 rounded-r-none text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />

        <div
          class="border-input dark:bg-input/30 flex h-9 w-20 items-center justify-between gap-2 rounded-md rounded-l-none border border-l-0 bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs"
        >
          <span class="min-w-0 flex-1 truncate text-left">
            {{ draggedIngredient.unit }}
          </span>
          <ChevronDown class="size-4 shrink-0 opacity-50" />
        </div>
      </div>

      <div
        class="border-input dark:bg-input/30 flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs"
      >
        <span
          class="flex min-w-0 flex-1 items-center gap-1.5"
          :class="{ 'text-muted-foreground': !draggedIngredient.category }"
        >
          <component
            :is="draggedCategoryIcon"
            v-if="draggedCategoryIcon"
            class="size-4 shrink-0"
          />
          <span class="truncate">
            {{ draggedIngredient.category || 'Kategorie' }}
          </span>
        </span>
        <ChevronDown class="size-4 shrink-0 opacity-50" />
      </div>

      <div
        class="border-input dark:bg-input/30 flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs"
      >
        <span
          class="min-w-0 flex-1 truncate text-left"
          :class="{ 'text-muted-foreground': !draggedIngredient.type }"
        >
          {{ draggedIngredient.type || 'Art' }}
        </span>
        <ChevronDown class="size-4 shrink-0 opacity-50" />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.ingredient-list-move {
  transition: transform 180ms cubic-bezier(0.2, 0, 0, 1);
}
</style>