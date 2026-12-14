<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'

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

import { Button } from '@/components/ui/button'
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
  'Frisch',
  'TK',
  'Trocken',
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

function changePortions(amount: number) {
  form.portions = Math.max(1, form.portions + amount)
}

function toggleTag(tag: string) {
  const index = form.tags.indexOf(tag)

  if (index >= 0) {
    form.tags.splice(index, 1)
  } else {
    form.tags.push(tag)
  }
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
const dragOverIndex = ref<number | null>(null)
const dragEnabledIndex = ref<number | null>(null)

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

function handleDragStart(index: number, event: DragEvent) {
  if (dragEnabledIndex.value !== index) {
    event.preventDefault()
    return
  }
  draggingIndex.value = index
  dragOverIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function handleDragOver(index: number) {
  if (draggingIndex.value === null) return
  dragOverIndex.value = index
}

function handleDrop(index: number) {
  if (draggingIndex.value !== null) {
    moveIngredient(draggingIndex.value, index)
  }
  draggingIndex.value = null
  dragOverIndex.value = null
  dragEnabledIndex.value = null
}

function handleDragEnd() {
  draggingIndex.value = null
  dragOverIndex.value = null
  dragEnabledIndex.value = null
}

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
    dialog-class="h-[640px]"
    content-class="overflow-hidden p-0"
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
        <div
          class="relative flex aspect-square w-full
                 flex-col items-center justify-center
                 gap-2.5 overflow-hidden rounded-md
                 bg-secondary"
        >
          <img
            v-if="imagePreview"
            :src="imagePreview"
            alt="Rezeptbild"
            class="absolute inset-0 size-full object-cover"
          />

          <ImagePlus
            v-if="!imagePreview"
            class="size-10"
          />

          <Button
            type="button"
            :variant="imagePreview ? 'secondary' : 'ghost'"
            size="sm"
            class="relative"
            @click="fileInput?.click()"
          >
            {{ imagePreview
              ? 'Bild ändern'
              : 'Bild hochladen' }}
          </Button>

          <input
            ref="fileInput"
            type="file"
            accept="image/*"
            class="hidden"
            @change="handleImageUpload"
          />
        </div>

        <!-- Portionen -->
        <div class="flex items-center justify-between">
          <Label>Anzahl der Portionen</Label>

          <div
            class="flex h-8 overflow-hidden
                   rounded-[10px] border"
          >
            <span
              class="flex w-[46px] items-center
                     justify-center text-sm"
            >
              {{ form.portions }}
            </span>

            <div class="flex w-8 flex-col border-l">
              <button
                type="button"
                aria-label="Portion hinzufügen"
                class="flex flex-1 items-center
                       justify-center hover:bg-muted"
                @click="changePortions(1)"
              >
                <ChevronUp class="size-3" />
              </button>

              <button
                type="button"
                aria-label="Portion entfernen"
                class="flex flex-1 items-center
                       justify-center hover:bg-muted"
                @click="changePortions(-1)"
              >
                <ChevronDown class="size-3" />
              </button>
            </div>
          </div>
        </div>

        <!-- Gerichtskategorie -->
        <div class="flex items-center justify-between">
          <Label>Kategorie</Label>

          <Select v-model="form.category">
            <SelectTrigger
              aria-label="Gerichtskategorie"
              class="h-8 w-auto rounded-[10px]"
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

          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="tag in availableTags"
              :key="tag"
              type="button"
              :aria-pressed="form.tags.includes(tag)"
              @click="toggleTag(tag)"
            >
              <Badge
                :variant="form.tags.includes(tag)
                  ? 'default'
                  : 'outline'"
                class="cursor-pointer rounded-full"
              >
                {{ tag }}
              </Badge>
            </button>

            <Button
              type="button"
              variant="ghost"
              class="h-[22px] gap-1 rounded-full
                     px-2 text-xs"
              @click="addingTag = !addingTag"
            >
              <Plus class="size-3" />
              hinzufügen
            </Button>
          </div>

          <div v-if="addingTag" class="flex gap-2">
            <Input
              v-model="newTag"
              placeholder="Neuer Tag"
              @keydown.enter.prevent="addTag"
            />

            <Button
              type="button"
              size="icon"
              aria-label="Tag hinzufügen"
              @click="addTag"
            >
              <Plus class="size-4" />
            </Button>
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
                     rounded-[10px] text-lg font-medium"
            />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Schließen"
              :disabled="loading"
              @click="open = false"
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
          class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-5"
        >
          <div class="-mx-4 overflow-x-auto px-4 pb-1">
            <div class="flex min-w-[600px] flex-col gap-1.5">

              <!-- Tabellenkopf -->
              <div
                class="grid grid-cols-[minmax(0,1fr)_144px_148px_90px]
                       gap-2 text-sm font-medium"
              >
                <span>Zutaten</span>
                <span>Menge</span>
                <span>Kategorie</span>
                <span>Art</span>
              </div>

              <!-- Zutatenzeilen -->
              <div
                v-for="(ingredient, index) in form.ingredients"
                :key="ingredient.id"
                :draggable="dragEnabledIndex === index"
                class="group relative grid grid-cols-[minmax(0,1fr)_144px_148px_90px]
                       items-center gap-2 rounded-md transition-opacity"
                :class="{
                  'opacity-50': draggingIndex === index,
                  'bg-secondary/50': dragOverIndex === index && draggingIndex !== null && draggingIndex !== index,
                }"
                @dragstart="handleDragStart(index, $event)"
                @dragover.prevent="handleDragOver(index)"
                @drop.prevent="handleDrop(index)"
                @dragend="handleDragEnd"
              >
                <button
                  type="button"
                  aria-label="Zutat verschieben"
                  class="absolute inset-y-0 -left-4 flex w-4
                         cursor-grab items-center justify-center rounded
                         text-muted-foreground opacity-0 transition-opacity
                         hover:text-foreground group-hover:opacity-100
                         focus-visible:opacity-100 active:cursor-grabbing"
                  @mousedown="dragEnabledIndex = index"
                  @mouseup="dragEnabledIndex = null"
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
                      <span class="flex items-center gap-1.5">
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
          </div>

          <div class="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="w-fit gap-2"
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
            class="w-fit gap-2"
            @click="addStep"
          >
            <Plus class="size-4" />
            Schritt hinzufügen
          </Button>
        </div>

      </div>
    </div>
  </AppModal>
</template>