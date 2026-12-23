<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'

import {
  ImagePlus,
  ChevronUp,
  ChevronDown,
  Plus,
  X,
  Carrot,
  BookOpenText,
  Tag,
  Check,
  Trash2,
} from '@lucide/vue'

import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import RowRemoveButton from '@/components/common/RowRemoveButton.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import {
  getCategoryColorClass,
  getCategoryFillClass,
  getCategoryIcon,
  getCategoryTextClass,
  ingredientCategories,
} from '@/lib/ingredientCategories'
import RecipeStepEditor, { type RecipeStep } from './RecipeStepEditor.vue'
import RecipePortionsStepper from '@/components/cookbook/RecipePortionsStepper.vue'
import { useRecipes, type RecipeOption } from '@/composables/useRecipes'
import {
  useIngredientCatalog,
  type CatalogIngredient,
} from '@/composables/useIngredientCatalog'

import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'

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
  recipe?: RecipeOption | null
  showOverlay?: boolean
}>(), {
  loading: false,
  recipe: null,
  showOverlay: true,
})

const isEditMode = computed(() => Boolean(props.recipe))

const activeTab = ref<'ingredients' | 'instructions'>(
  'ingredients'
)

const fileInput = ref<HTMLInputElement | null>(null)
const imageFile = ref<File | null>(null)
const imagePreview = ref('')
const imageRemoved = ref(false)
const newTag = ref('')
const addingTag = ref(false)
const tagInputRef = ref<HTMLInputElement | null>(null)
const confirmCloseOpen = ref(false)
const confirmDeleteOpen = ref(false)
const initialSnapshot = ref('')

function getFormSnapshot(): string {
  return JSON.stringify({
    name: form.name,
    portions: form.portions,
    category: form.category,
    tags: form.tags,
    ingredients: form.ingredients.map(({ name, amount, unit, category, type }) => ({
      name,
      amount,
      unit,
      category,
      type,
    })),
    steps: form.steps.map(step => ({
      title: step.title,
      segments: step.segments.map((seg) =>
        seg.type === 'text'
          ? { type: 'text', text: seg.text }
          : { type: 'ingredient', ingredientIndex: seg.ingredientIndex, amount: seg.amount },
      ),
    })),
  })
}

const isDirty = computed(() =>
  Boolean(imageFile.value) ||
  (imageRemoved.value && Boolean(props.recipe?.imageUrl)) ||
  (initialSnapshot.value !== '' && getFormSnapshot() !== initialSnapshot.value),
)

const categories = [
  'Frühstück',
  'Vorspeise',
  'Hauptgericht',
  'Beilage',
  'Dessert',
  'Snack',
]

const { availableTags, registerTag } = useRecipes()

const units = ['Stk.', 'g', 'kg', 'ml', 'l', 'EL', 'TL', 'Dose', 'Kästen']

const ingredientTypes = [
  'Normal',
  'Bio',
  'Regional',
  'Vegetarisch',
  'Vegan',
]

const produceIngredientTypes = [
  'Normal',
  'Bio',
  'Regional',
]

function getIngredientTypesForCategory(category: string) {
  return category === 'Obst, Gemüse & Kräuter' ? produceIngredientTypes : ingredientTypes
}

function handleIngredientCategoryChange(ingredient: Ingredient, category: string) {
  ingredient.category = category
  if (category === 'Obst, Gemüse & Kräuter' && (ingredient.type === 'Vegan' || ingredient.type === 'Vegetarisch')) {
    ingredient.type = 'Normal'
  }
}

const ingredientTypeDotClasses: Record<string, string> = {
  Vegan: 'bg-emerald-500',
  Vegetarisch: 'bg-lime-500',
  Bio: 'bg-teal-500',
  Regional: 'bg-sky-500',
  Normal: 'bg-muted-foreground/50',
}

function getIngredientTypeDotClass(type: string) {
  return ingredientTypeDotClasses[type] ?? 'bg-muted-foreground/50'
}

const { searchIngredients, learnIngredients } = useIngredientCatalog()
const perPortionAmounts = new Map<string, number>()
const perPortionStepAmounts = new Map<string, number>()
let isResettingForm = false

function clearIngredientBaseAmount(id: string) {
  perPortionAmounts.delete(id)
}

function createIngredient(): Ingredient {
  return {
    id: `ing-${Math.random().toString(36).slice(2, 9)}`,
    name: '',
    amount: 1,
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
const activeSuggestionRowId = ref<string | null>(null)
const highlightedSuggestionIndex = ref(-1)
const suggestionItemRefs = ref<HTMLElement[]>([])
const ingredientAnchorRefs = new Map<string, HTMLElement>()
const ZERO_ANCHOR_STYLE = { top: '0px', left: '0px', width: '0px', height: '0px' }
const autocompleteAnchorStyle = ref({ ...ZERO_ANCHOR_STYLE })

type CellDropdownKind = 'unit' | 'category' | 'type'
const activeDropdown = ref<{ rowIndex: number; kind: CellDropdownKind } | null>(null)
const activeDropdownTriggerEl = ref<HTMLElement | null>(null)
const dropdownAnchorStyle = ref({ ...ZERO_ANCHOR_STYLE })

function updateAnchorStyleFromEl(
  el: HTMLElement | null | undefined,
  target: { value: { top: string; left: string; width: string; height: string } },
) {
  const listRect = ingredientListRef.value?.getBoundingClientRect()
  if (!el || !listRect) return
  const rect = el.getBoundingClientRect()
  target.value = {
    top: `${rect.top - listRect.top}px`,
    left: `${rect.left - listRect.left}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  }
}

const activeDropdownIngredient = computed(() =>
  activeDropdown.value !== null
    ? form.ingredients[activeDropdown.value.rowIndex] ?? null
    : null,
)

function openCellDropdown(rowIndex: number, kind: CellDropdownKind, triggerEl: HTMLElement | null) {
  if (
    activeDropdown.value?.rowIndex === rowIndex &&
    activeDropdown.value.kind === kind
  ) {
    activeDropdown.value = null
    activeDropdownTriggerEl.value = null
    return
  }

  activeSuggestionRowId.value = null
  activeDropdownTriggerEl.value = triggerEl
  updateAnchorStyleFromEl(triggerEl, dropdownAnchorStyle)
  activeDropdown.value = { rowIndex, kind }
}

function selectDropdownOption(value: string) {
  const current = activeDropdown.value
  const ing = activeDropdownIngredient.value
  if (!current || !ing) return

  if (current.kind === 'unit') {
    ing.unit = value
  }
  else if (current.kind === 'category') {
    handleIngredientCategoryChange(ing, value)
  }
  else {
    ing.type = value
  }

  activeDropdown.value = null
  activeDropdownTriggerEl.value = null
}

const activeIngredientRow = computed(() =>
  form.ingredients.find(item => item.id === activeSuggestionRowId.value) ?? null,
)

const activeSuggestions = computed(() => {
  if (!activeIngredientRow.value || isDraggingIngredient.value) return []
  return searchIngredients(activeIngredientRow.value.name, 8)
})

function setIngredientAnchorRef(id: string, el: unknown) {
  const domEl = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLElement | null)
  if (domEl) {
    ingredientAnchorRefs.set(id, domEl)
  }
  else {
    ingredientAnchorRefs.delete(id)
  }
}

function openIngredientSuggestions(id: string) {
  activeDropdown.value = null
  const isAlreadyOpen = activeSuggestionRowId.value === id
  activeSuggestionRowId.value = id
  highlightedSuggestionIndex.value = -1
  if (!isAlreadyOpen) {
    updateAnchorStyleFromEl(ingredientAnchorRefs.get(id), autocompleteAnchorStyle)
  }
}

function applyIngredientSuggestion(ingredient: Ingredient, item: CatalogIngredient) {
  ingredient.name = item.name
  ingredient.unit = item.defaultUnit
  ingredient.category = item.category
  ingredient.type = item.defaultType
  activeSuggestionRowId.value = null
  highlightedSuggestionIndex.value = -1
  nextTick(() => {
    const amountInput = ingredientAmountRefs.value[ingredient.id]
    amountInput?.focus()
    amountInput?.select()
  })
}

function getInlineCompletionSuffix(ingredient: Ingredient): string {
  if (activeSuggestionRowId.value !== ingredient.id || isDraggingIngredient.value) return ''
  const typed = ingredient.name
  if (!typed.trim()) return ''
  const top = activeSuggestions.value[0]
  if (!top) return ''
  if (!top.name.toLowerCase().startsWith(typed.toLowerCase())) return ''
  if (top.name.length <= typed.length) return ''
  return top.name.slice(typed.length)
}

function handleIngredientNameKeydown(ingredient: Ingredient, event: KeyboardEvent) {
  const list = activeSuggestions.value
  if (activeSuggestionRowId.value !== ingredient.id || list.length === 0) return

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    const nextIdx = highlightedSuggestionIndex.value < list.length - 1
      ? highlightedSuggestionIndex.value + 1
      : 0
    highlightedSuggestionIndex.value = nextIdx
    nextTick(() => {
      suggestionItemRefs.value[nextIdx]?.scrollIntoView({ block: 'nearest' })
    })
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    const nextIdx = highlightedSuggestionIndex.value > 0
      ? highlightedSuggestionIndex.value - 1
      : -1
    highlightedSuggestionIndex.value = nextIdx
    if (nextIdx >= 0) {
      nextTick(() => {
        suggestionItemRefs.value[nextIdx]?.scrollIntoView({ block: 'nearest' })
      })
    }
    return
  }

  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    activeSuggestionRowId.value = null
    highlightedSuggestionIndex.value = -1
    return
  }

  if (event.key === 'Tab' && getInlineCompletionSuffix(ingredient)) {
    event.preventDefault()
    applyIngredientSuggestion(ingredient, list[0]!)
    return
  }

  if (event.key === 'Enter') {
    if (highlightedSuggestionIndex.value >= 0 && list[highlightedSuggestionIndex.value]) {
      event.preventDefault()
      applyIngredientSuggestion(ingredient, list[highlightedSuggestionIndex.value]!)
      return
    }
    if (ingredient.name.trim() && list[0] && ingredient.name.toLowerCase() !== list[0].name.toLowerCase()) {
      event.preventDefault()
      applyIngredientSuggestion(ingredient, list[0])
    }
    else {
      event.preventDefault()
      activeSuggestionRowId.value = null
      nextTick(() => {
        const amountInput = ingredientAmountRefs.value[ingredient.id]
        amountInput?.focus()
        amountInput?.select()
      })
    }
  }
}

function scaleAmountForPortions(
  id: string,
  amount: number | undefined,
  cache: Map<string, number>,
  prevPortions: number,
  nextPortions: number,
): number | undefined {
  if (typeof amount !== 'number' || Number.isNaN(amount) || amount <= 0) {
    return amount
  }
  if (!cache.has(id)) {
    cache.set(id, amount / prevPortions)
  }
  return Math.round(cache.get(id)! * nextPortions * 100) / 100
}

watch(
  () => form.portions,
  (nextPortions, prevPortions) => {
    if (isResettingForm) return
    if (
      typeof nextPortions !== 'number' ||
      typeof prevPortions !== 'number' ||
      nextPortions < 1 ||
      prevPortions < 1 ||
      nextPortions === prevPortions
    ) {
      return
    }

    for (const ingredient of form.ingredients) {
      ingredient.amount = scaleAmountForPortions(
        ingredient.id,
        ingredient.amount,
        perPortionAmounts,
        prevPortions,
        nextPortions,
      )
    }

    for (const step of form.steps) {
      for (const segment of step.segments) {
        if (segment.type !== 'ingredient') continue
        segment.amount = scaleAmountForPortions(
          segment.id,
          segment.amount,
          perPortionStepAmounts,
          prevPortions,
          nextPortions,
        ) ?? segment.amount
      }
    }
  },
)

const emit = defineEmits<{
  save: [data: typeof form & { image: File | null; removeImage: boolean }]
  delete: [recipe: RecipeOption]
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

  registerTag(tag)

  if (!form.tags.includes(tag)) {
    form.tags.push(tag)
  }

  newTag.value = ''
  addingTag.value = false
}

const ingredientInputRefs = ref<Record<string, HTMLInputElement | null>>({})
const ingredientAmountRefs = ref<Record<string, HTMLInputElement | null>>({})

function resolveInputEl(el: unknown): HTMLInputElement | null {
  const domEl = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLElement | null)
  return domEl instanceof HTMLInputElement
    ? domEl
    : domEl?.querySelector?.('input') ?? null
}

function setIngredientInputRef(id: string, el: unknown) {
  ingredientInputRefs.value[id] = resolveInputEl(el)
}

function setIngredientAmountRef(id: string, el: unknown) {
  ingredientAmountRefs.value[id] = resolveInputEl(el)
}

function handleIngredientAmountEnter(index: number) {
  const nextIngredient = form.ingredients[index + 1]
  if (nextIngredient) {
    nextTick(() => {
      ingredientInputRefs.value[nextIngredient.id]?.focus()
    })
    return
  }
  addIngredient()
}

const PASTE_UNIT_ALIASES: Array<[RegExp, string]> = [
  [/^(?:stk\.?|stück|stueck)$/i, 'Stk.'],
  [/^(?:g|gr|gramm)$/i, 'g'],
  [/^(?:kg|kilo|kilogramm)$/i, 'kg'],
  [/^(?:ml|milliliter)$/i, 'ml'],
  [/^(?:l|liter)$/i, 'l'],
  [/^(?:el|esslöffel|essloeffel)$/i, 'EL'],
  [/^(?:tl|teelöffel|teeloeffel)$/i, 'TL'],
  [/^(?:dose|dosen)$/i, 'Dose'],
  [/^(?:kasten|kästen|kaesten)$/i, 'Kästen'],
]

function normalizePastedUnit(token: string): string | null {
  for (const [pattern, unit] of PASTE_UNIT_ALIASES) {
    if (pattern.test(token)) return unit
  }
  return null
}

const PASTE_NUMBER_PATTERN = '(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?|½|¼|¾)'
const LEADING_PASTE_REGEX = new RegExp(`^(${PASTE_NUMBER_PATTERN})(?:\\s*[x×](?=\\s|$))?\\s*(.*)$`, 'i')
const TRAILING_PASTE_REGEX = new RegExp(`^(.+?)\\s+(${PASTE_NUMBER_PATTERN})(?:\\s*([a-zA-ZäöüÄÖÜß.×]+))?$`)

function parsePastedNumber(raw: string): number | null {
  if (raw === '½') return 0.5
  if (raw === '¼') return 0.25
  if (raw === '¾') return 0.75

  const normalized = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(raw)
    ? raw.replace(/\./g, '').replace(',', '.')
    : raw.replace(',', '.')

  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function matchPastedCategory(token: string): string | null {
  const lower = token.trim().toLowerCase()
  if (!lower) return null
  return ingredientCategories.find(c => c.label.toLowerCase() === lower)?.label ?? null
}

function matchPastedType(token: string): string | null {
  const lower = token.trim().toLowerCase()
  if (!lower) return null
  return ingredientTypes.find(t => t.toLowerCase() === lower) ?? null
}

function parseAmountAndUnit(remaining: string): {
  name: string
  amount: number
  unit: string | null
} {
  let text = remaining.trim()
  let amount = 1
  let parsedUnit: string | null = null

  const leadingMatch = text.match(LEADING_PASTE_REGEX)
  if (leadingMatch) {
    const parsed = parsePastedNumber(leadingMatch[1]!)
    if (parsed !== null) {
      amount = parsed
      text = leadingMatch[2]!.trim()

      // Check attached or space-separated unit token (e.g. "500g Mehl" or "500 g Mehl")
      const unitMatch = text.match(/^([a-zA-ZäöüÄÖÜß.]+)\s+(.+)$/)
      if (unitMatch) {
        const candidate = normalizePastedUnit(unitMatch[1]!)
        if (candidate) {
          parsedUnit = candidate
          text = unitMatch[2]!.trim()
        }
      }
      return { name: text, amount, unit: parsedUnit }
    }
  }

  const trailingMatch = text.match(TRAILING_PASTE_REGEX)
  if (trailingMatch) {
    const parsed = parsePastedNumber(trailingMatch[2]!)
    const trailingToken = trailingMatch[3]
    const candidateUnit = trailingToken ? normalizePastedUnit(trailingToken) : null
    const isMultiplier = trailingToken ? /^[x×]$/i.test(trailingToken) : false

    if (parsed !== null && (!trailingToken || candidateUnit !== null || isMultiplier)) {
      amount = parsed
      parsedUnit = candidateUnit
      text = trailingMatch[1]!.trim()
    }
  }

  return { name: text, amount, unit: parsedUnit }
}

function parseIngredientLine(rawLine: string): Ingredient {
  let amount = 1
  let parsedUnit: string | null = null
  let parsedCategory: string | null = null
  let parsedType: string | null = null
  let name = ''

  if (rawLine.includes('\t')) {
    const cells = rawLine.split('\t').map(c => c.trim()).filter(Boolean)
    const remainingCells: string[] = []

    for (const cell of cells) {
      const matchedCategory = !parsedCategory ? matchPastedCategory(cell) : null
      if (matchedCategory) {
        parsedCategory = matchedCategory
        continue
      }

      const matchedType = !parsedType ? matchPastedType(cell) : null
      if (matchedType) {
        parsedType = matchedType
        continue
      }

      const matchedUnit = !parsedUnit ? normalizePastedUnit(cell) : null
      if (matchedUnit) {
        parsedUnit = matchedUnit
        continue
      }

      const amountCellMatch = cell.match(new RegExp(`^(${PASTE_NUMBER_PATTERN})(?:\\s*([a-zA-ZäöüÄÖÜß.×]+))?$`))
      if (amountCellMatch && amount === 1) {
        const parsed = parsePastedNumber(amountCellMatch[1]!)
        const unitToken = amountCellMatch[2]
        const cellUnit = unitToken ? normalizePastedUnit(unitToken) : null
        const isMultiplier = unitToken ? /^[x×]$/i.test(unitToken) : false
        if (parsed !== null && (!unitToken || cellUnit !== null || isMultiplier)) {
          amount = parsed
          if (cellUnit && !parsedUnit) parsedUnit = cellUnit
          continue
        }
      }

      remainingCells.push(cell)
    }

    const joined = remainingCells.join(' ').replace(/\s{2,}/g, ' ').trim()
    const cleaned = joined.replace(/^[-*•\d.)]+\s+(?=\d|[a-zA-ZäöüÄÖÜß])/, '')
    if (amount === 1) {
      const parsed = parseAmountAndUnit(cleaned)
      name = parsed.name || cleaned
      amount = parsed.amount
      if (parsed.unit && !parsedUnit) parsedUnit = parsed.unit
    }
    else {
      name = cleaned
    }
  }
  else {
    const normalizedSpaces = rawLine.replace(/\s{2,}/g, ' ').trim()
    let remaining = normalizedSpaces.replace(/^[-*•\d.)]+\s+(?=\d|[a-zA-ZäöüÄÖÜß])/, '')

    // Strip trailing category and/or type only when structured (category present or preceded by amount/unit)
    const lastWordMatch = remaining.match(/^(.+?)\s+([^\s]+)$/)
    if (lastWordMatch) {
      const maybeType = matchPastedType(lastWordMatch[2]!)
      if (maybeType) {
        const beforeType = lastWordMatch[1]!.trim()
        const endsWithCategory = ingredientCategories.some(c =>
          beforeType.toLowerCase().endsWith(c.label.toLowerCase()),
        )
        const endsWithAmount = new RegExp(`\\s${PASTE_NUMBER_PATTERN}(?:\\s*[a-zA-ZäöüÄÖÜß.×]+)?$`).test(beforeType)
        if (endsWithCategory || endsWithAmount) {
          parsedType = maybeType
          remaining = beforeType
        }
      }
    }

    for (const cat of ingredientCategories) {
      if (remaining.toLowerCase().endsWith(` ${cat.label.toLowerCase()}`)) {
        parsedCategory = cat.label
        remaining = remaining.slice(0, remaining.length - cat.label.length).trim()
        break
      }
    }

    const parsed = parseAmountAndUnit(remaining)
    name = parsed.name || normalizedSpaces
    amount = parsed.amount
    parsedUnit = parsed.unit
  }

  const catalogMatch = searchIngredients(name, 1)[0]
  const category = parsedCategory ?? catalogMatch?.category ?? ''
  const rawType = parsedType ?? catalogMatch?.defaultType ?? ''
  const type = category === 'Obst, Gemüse & Kräuter' && (rawType === 'Vegan' || rawType === 'Vegetarisch')
    ? 'Normal'
    : rawType

  return {
    id: `ing-${Math.random().toString(36).slice(2, 9)}`,
    name,
    amount,
    unit: parsedUnit ?? catalogMatch?.defaultUnit ?? 'Stk.',
    category,
    type,
  }
}

function handleIngredientPaste(index: number, event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text') ?? ''
  if (!text.includes('\n')) return

  const lines = text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
  if (lines.length <= 1) return

  event.preventDefault()
  activeSuggestionRowId.value = null
  const parsed = lines.map(parseIngredientLine)
  const current = form.ingredients[index]
  const replaceCurrent = Boolean(current && !current.name.trim())

  form.ingredients.splice(
    replaceCurrent ? index : index + 1,
    replaceCurrent ? 1 : 0,
    ...parsed,
  )

  ;(event.target as HTMLElement | null)?.blur()
}

const ingredientScrollRef = ref<HTMLElement | null>(null)

function addIngredient() {
  const item = createIngredient()
  form.ingredients.push(item)
  nextTick(() => {
    if (ingredientScrollRef.value) {
      ingredientScrollRef.value.scrollTop = ingredientScrollRef.value.scrollHeight
    }
    ingredientInputRefs.value[item.id]?.focus()
  })
}

function removeIngredient(index: number) {
  if (form.ingredients.length <= 1) return

  const [removed] = form.ingredients.splice(index, 1)
  if (removed) {
    perPortionAmounts.delete(removed.id)
    if (activeSuggestionRowId.value === removed.id) {
      activeSuggestionRowId.value = null
    }
  }
  activeDropdown.value = null
  activeDropdownTriggerEl.value = null
  autocompleteAnchorStyle.value = { ...ZERO_ANCHOR_STYLE }
  dropdownAnchorStyle.value = { ...ZERO_ANCHOR_STYLE }
}

const ingredientListRef = ref<HTMLElement | null>(null)
const ingredientDragListRef = ref<{
  isDragging?: boolean
  updateDragOver?: () => void
} | null>(null)
const isDraggingIngredient = computed(() => ingredientDragListRef.value?.isDragging ?? false)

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

const stepEditorRefs = ref<Record<string, { focusTitle?: () => void } | null>>({})

function setStepEditorRef(id: string, el: unknown) {
  stepEditorRefs.value[id] = (el as { focusTitle?: () => void } | null) ?? null
}

function addStep() {
  const step: RecipeStep = {
    id: `step-${Math.random().toString(36).slice(2, 9)}`,
    title: `Schritt ${form.steps.length + 1}`,
    segments: [],
  }
  form.steps.push(step)
  nextTick(() => {
    stepEditorRefs.value[step.id]?.focusTitle?.()
  })
}

function removeStep(index: number) {
  if (form.steps.length <= 1) return
  form.steps.splice(index, 1)
}

function handleIngredientListScroll() {
  if (isDraggingIngredient.value) {
    ingredientDragListRef.value?.updateDragOver?.()
  }
}

function revokeBlobPreview(url: string) {
  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url)
  }
}

function splitAmountAndUnit(raw: string): { amount: number | undefined; unit: string } {
  const trimmed = raw.trim()
  const match = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!match) return { amount: undefined, unit: 'Stk.' }
  const amount = Number.parseFloat(match[1]!.replace(',', '.'))
  return {
    amount: Number.isFinite(amount) ? amount : undefined,
    unit: match[2]?.trim() || 'Stk.',
  }
}

function hydrateFormFromRecipe(recipe: RecipeOption) {
  isResettingForm = true
  perPortionAmounts.clear()
  perPortionStepAmounts.clear()

  form.name = recipe.name
  form.portions = recipe.portions > 0 ? recipe.portions : 10
  form.category = recipe.category
  form.tags = [...recipe.tags]
  form.ingredients = recipe.ingredients.length
    ? recipe.ingredients.map((item) => {
        const { amount, unit } = splitAmountAndUnit(item.amount)
        return {
          id: `ing-${Math.random().toString(36).slice(2, 9)}`,
          name: item.name,
          amount,
          unit,
          category: item.category,
          type: item.type ?? '',
        }
      })
    : [createIngredient()]

  form.steps = recipe.steps.length
    ? recipe.steps.map((step, stepIndex) => {
        const segments: RecipeStep['segments'] = []
        step.lines.forEach((line, lineIdx) => {
          if (lineIdx > 0) {
            segments.push({ id: `seg-${stepIndex}-${lineIdx}-br`, type: 'text', text: '\n' })
          }
          line.forEach((seg, segIdx) => {
            if (seg.chip) {
              const matchedIdx = form.ingredients.findIndex(ing =>
                seg.chip!.toLowerCase().includes(ing.name.toLowerCase()),
              )
              if (matchedIdx !== -1) {
                const { amount } = splitAmountAndUnit(seg.chip)
                segments.push({
                  id: `seg-${stepIndex}-${lineIdx}-${segIdx}`,
                  type: 'ingredient',
                  ingredientIndex: matchedIdx,
                  amount: amount ?? form.ingredients[matchedIdx]?.amount ?? 0,
                })
              }
              else {
                segments.push({ id: `seg-${stepIndex}-${lineIdx}-${segIdx}`, type: 'text', text: seg.chip })
              }
            }
            else if (seg.text) {
              segments.push({ id: `seg-${stepIndex}-${lineIdx}-${segIdx}`, type: 'text', text: seg.text })
            }
          })
        })
        return {
          id: `step-${stepIndex + 1}`,
          title: step.title,
          segments,
        }
      })
    : [
        { id: 'step-1', title: 'Vorbereitung', segments: [] },
        { id: 'step-2', title: 'Zubereitung', segments: [] },
      ]

  revokeBlobPreview(imagePreview.value)
  imageFile.value = null
  imagePreview.value = recipe.imageUrl ?? ''
  imageRemoved.value = false
  activeTab.value = 'ingredients'
  nextTick(() => {
    initialSnapshot.value = getFormSnapshot()
    isResettingForm = false
  })
}

function resetFormToEmpty() {
  isResettingForm = true
  perPortionAmounts.clear()
  perPortionStepAmounts.clear()
  form.name = ''
  form.portions = 10
  form.category = 'Hauptgericht'
  form.tags = []
  form.ingredients = [createIngredient()]
  form.steps = [
    { id: 'step-1', title: 'Vorbereitung', segments: [] },
    { id: 'step-2', title: 'Zubereitung', segments: [] },
  ]
  revokeBlobPreview(imagePreview.value)
  imageFile.value = null
  imagePreview.value = ''
  imageRemoved.value = false
  activeTab.value = 'ingredients'
  nextTick(() => {
    initialSnapshot.value = getFormSnapshot()
    isResettingForm = false
  })
}

watch(
  [open, () => props.recipe],
  ([isOpen, recipe]) => {
    if (!isOpen) return
    if (recipe) {
      hydrateFormFromRecipe(recipe)
    }
    else {
      resetFormToEmpty()
    }
  },
  { immediate: true },
)

function handleImageUpload(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]

  if (!file || !file.type.startsWith('image/')) return

  revokeBlobPreview(imagePreview.value)

  imageFile.value = file
  imagePreview.value = URL.createObjectURL(file)
  imageRemoved.value = false
}

function handleRemoveImage() {
  revokeBlobPreview(imagePreview.value)
  imageFile.value = null
  imagePreview.value = ''
  imageRemoved.value = Boolean(props.recipe?.imageUrl)
  if (fileInput.value) {
    fileInput.value.value = ''
  }
}

onBeforeUnmount(() => {
  revokeBlobPreview(imagePreview.value)
})

function requestClose() {
  if (props.loading) return
  if (!isDirty.value) {
    open.value = false
    resetFormToEmpty()
    return
  }
  confirmCloseOpen.value = true
}

function confirmDiscardClose() {
  confirmCloseOpen.value = false
  open.value = false
  resetFormToEmpty()
}

function confirmDelete() {
  if (!props.recipe || props.loading) return
  confirmDeleteOpen.value = false
  emit('delete', props.recipe)
}

function handleSave() {
  if (!valid.value || props.loading) return

  learnIngredients(form.ingredients)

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
    removeImage: imageRemoved.value,
  })
}
</script>


<template>
  <AppModal
    v-model:open="open"
    :title="isEditMode ? 'Rezept bearbeiten' : 'Gericht erstellen'"
    :save-label="isEditMode ? 'Änderungen speichern' : 'Speichern'"
    size="xl"
    :show-header="false"
    :show-overlay="props.showOverlay"
    :loading="loading"
    :disabled="!valid"
    :prevent-close="loading"
    :confirm-close="isDirty"
    dialog-class="md:h-[720px] md:max-w-[1080px]"
    content-class="overflow-hidden p-0 md:p-0"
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
        <div
          class="group relative flex aspect-square w-full
                 overflow-hidden rounded-md bg-secondary"
        >
          <button
            v-if="!imagePreview"
            type="button"
            class="flex size-full cursor-pointer flex-col items-center
                   justify-center gap-2.5 rounded-md outline-none
                   transition-colors hover:bg-secondary/80
                   focus-visible:border-ring focus-visible:ring-ring/50
                   focus-visible:ring-3"
            aria-label="Bild hochladen"
            @click="fileInput?.click()"
          >
            <ImagePlus class="size-10 text-foreground" />
            <span class="text-sm font-medium text-foreground">
              Bild hochladen
            </span>
          </button>

          <template v-else>
            <img
              :src="imagePreview"
              alt="Rezeptbild"
              class="absolute inset-0 size-full object-cover"
            />

            <div
              class="relative z-10 flex size-full items-center justify-center
                     gap-2 bg-black/35 opacity-0 transition-opacity
                     group-hover:opacity-100 group-has-[:focus-visible]:opacity-100"
            >
              <Button
                type="button"
                variant="secondary"
                size="sm"
                @click="fileInput?.click()"
              >
                Bild ändern
              </Button>

              <Button
                type="button"
                variant="destructive"
                size="icon-sm"
                aria-label="Bild löschen"
                title="Bild löschen"
                @click="handleRemoveImage"
              >
                <Trash2 class="size-4" />
              </Button>
            </div>
          </template>
        </div>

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

          <RecipePortionsStepper
            id="recipe-portions"
            v-model="form.portions"
          />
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
                 border-b pt-4 pr-4 pl-6"
        >
          <div class="flex items-center justify-between gap-2">
            <Input
              v-model="form.name"
              aria-label="Rezeptname"
              placeholder="Name hinzufügen ..."
              class="-mx-3 h-auto w-full max-w-[360px] border-transparent bg-transparent px-3 py-1 font-sans text-xl leading-7 font-semibold tracking-normal shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:border-ring focus-visible:bg-background focus-visible:shadow-xs md:text-xl dark:bg-transparent dark:focus-visible:bg-input/30"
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
          <Tabs v-model="activeTab" class="w-full gap-0 pb-3">
            <TabsList variant="nav">
              <TabsTrigger value="ingredients" variant="nav">
                <Carrot class="size-4" />
                Zutaten
              </TabsTrigger>

              <TabsTrigger value="instructions" variant="nav">
                <BookOpenText class="size-4" />
                Anleitung
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </header>

        <!-- Zutaten -->
        <div
          v-if="activeTab === 'ingredients'"
          ref="ingredientScrollRef"
          class="flex min-h-0 flex-1 flex-col overflow-auto pr-8 pb-6 pl-6"
          @scroll="handleIngredientListScroll"
        >
          <div ref="ingredientListRef" class="relative flex min-w-[600px] flex-col gap-1.5">

            <!-- Tabellenkopf -->
            <div class="sticky top-0 z-20 -mr-8 -mb-1.5 -ml-6 pr-8 pl-6">
              <div
                class="grid grid-cols-[minmax(0,1fr)_136px_72px_124px]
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

            <!-- Zutatenzeilen (gemeinsame DraggableRowList-Komponente) -->
            <DraggableRowList
              ref="ingredientDragListRef"
              :items="form.ingredients"
              grid-class="grid grid-cols-[minmax(0,1fr)_136px_72px_124px] items-center gap-2"
              gap-class="gap-1.5"
              row-label="Zutat verschieben"
              @move="moveIngredient"
            >
              <template #row="{ item: ingredient, index }">

                  <div
                    :ref="el => setIngredientAnchorRef(ingredient.id, el)"
                    class="relative min-w-0"
                  >
                    <div
                      v-if="getInlineCompletionSuffix(ingredient)"
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent px-3 py-1 text-base whitespace-pre md:text-sm"
                    >
                      <span class="invisible">{{ ingredient.name }}</span>
                      <span class="text-muted-foreground">{{ getInlineCompletionSuffix(ingredient) }}</span>
                    </div>
                    <Input
                      :ref="el => setIngredientInputRef(ingredient.id, el)"
                      v-model="ingredient.name"
                      placeholder="Zutat"
                      aria-label="Zutat"
                      @focus="openIngredientSuggestions(ingredient.id)"
                      @input="openIngredientSuggestions(ingredient.id)"
                      @keydown="handleIngredientNameKeydown(ingredient, $event)"
                      @paste="handleIngredientPaste(index, $event)"
                    />
                  </div>

                  <!-- Menge und Einheit -->
                  <ButtonGroup class="w-full">
                    <Input
                      :ref="el => setIngredientAmountRef(ingredient.id, el)"
                      v-model.number="ingredient.amount"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0"
                      aria-label="Menge"
                      class="w-16 rounded-r-none text-right [appearance:textfield] md:rounded-r-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      @update:model-value="clearIngredientBaseAmount(ingredient.id)"
                      @keydown.enter.prevent="handleIngredientAmountEnter(index)"
                    />

                    <button
                      type="button"
                      aria-label="Einheit"
                      class="border-input dark:bg-input/30 hover:bg-accent/50 flex h-11 w-[72px] shrink-0 items-center justify-between gap-1 rounded-xl rounded-l-none border border-l-0 bg-transparent px-2 py-2 text-sm whitespace-nowrap shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:h-9 md:rounded-md md:rounded-l-none"
                      @click="openCellDropdown(index, 'unit', $event.currentTarget as HTMLElement)"
                    >
                      <span class="min-w-0 flex-1 truncate text-left">
                        {{ ingredient.unit }}
                      </span>
                      <ChevronDown class="size-4 shrink-0 opacity-50" />
                    </button>
                  </ButtonGroup>

                  <!-- Zutatenkategorie (Icon-only + natives title) -->
                  <button
                    type="button"
                    aria-label="Zutatenkategorie"
                    :title="ingredient.category || 'Kategorie wählen'"
                    class="border-input dark:bg-input/30 hover:bg-accent/50 relative flex h-11 w-full items-center justify-between rounded-xl border bg-transparent px-2.5 py-2 text-sm whitespace-nowrap shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:h-9 md:rounded-md"
                    :class="ingredient.category && [getCategoryTextClass(ingredient.category), '[&_svg]:text-current!']"
                    @click="openCellDropdown(index, 'category', $event.currentTarget as HTMLElement)"
                  >
                    <template v-if="ingredient.category && getCategoryIcon(ingredient.category)">
                      <span
                        aria-hidden="true"
                        class="pointer-events-none absolute inset-1 rounded-sm"
                        :class="getCategoryFillClass(ingredient.category)"
                      />
                      <component
                        :is="getCategoryIcon(ingredient.category)"
                        class="relative z-[1] size-4 shrink-0 text-current!"
                      />
                    </template>
                    <Tag
                      v-else
                      class="size-4 shrink-0 text-muted-foreground"
                    />
                    <ChevronDown class="relative z-[1] size-4 shrink-0 opacity-50" />
                  </button>

                  <!-- Zutatenart -->
                  <button
                    type="button"
                    aria-label="Zutatenart"
                    class="border-input dark:bg-input/30 hover:bg-accent/50 flex h-11 w-full items-center justify-between gap-2 rounded-xl border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:h-9 md:rounded-md"
                    @click="openCellDropdown(index, 'type', $event.currentTarget as HTMLElement)"
                  >
                    <span
                      v-if="ingredient.type"
                      class="flex min-w-0 items-center gap-2"
                      :class="ingredient.type === 'Normal' && 'text-muted-foreground'"
                    >
                      <span
                        class="size-1.5 shrink-0 rounded-full"
                        :class="getIngredientTypeDotClass(ingredient.type)"
                      />
                      <span class="truncate">{{ ingredient.type }}</span>
                    </span>
                    <span
                      v-else
                      class="truncate text-muted-foreground"
                    >
                      Art
                    </span>
                    <ChevronDown class="size-4 shrink-0 opacity-50" />
                  </button>

                  <RowRemoveButton
                    v-if="form.ingredients.length > 1"
                    label="Zutat entfernen"
                    class="absolute top-1/2 -right-7 -translate-y-1/2"
                    @click="removeIngredient(index)"
                  />
              </template>

              <template #ghost="{ item: ingredient }">
                <Input
                  :model-value="ingredient.name"
                  placeholder="Zutat"
                  readonly
                  tabindex="-1"
                />

                <ButtonGroup class="w-full">
                  <Input
                    :model-value="ingredient.amount"
                    type="number"
                    placeholder="0"
                    readonly
                    tabindex="-1"
                    class="w-16 rounded-r-none text-right [appearance:textfield] md:rounded-r-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />

                  <div
                    class="border-input dark:bg-input/30 flex h-11 w-[72px] shrink-0 items-center justify-between gap-2 rounded-xl rounded-l-none border border-l-0 bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs md:h-9 md:rounded-md md:rounded-l-none"
                  >
                    <span class="min-w-0 flex-1 truncate text-left">
                      {{ ingredient.unit }}
                    </span>
                    <ChevronDown class="size-4 shrink-0 opacity-50" />
                  </div>
                </ButtonGroup>

                <div
                  class="border-input dark:bg-input/30 flex h-11 w-full items-center rounded-xl border bg-transparent p-1 text-sm whitespace-nowrap shadow-xs md:h-9 md:rounded-md"
                >
                  <div
                    class="flex h-full w-full items-center justify-between gap-1.5 rounded-sm px-1.5"
                    :class="getCategoryIcon(ingredient.category) && getCategoryColorClass(ingredient.category)"
                  >
                    <component
                      :is="getCategoryIcon(ingredient.category)"
                      v-if="getCategoryIcon(ingredient.category)"
                      class="size-4 shrink-0 text-current!"
                    />
                    <Tag
                      v-else
                      class="size-4 shrink-0 text-muted-foreground"
                    />
                    <ChevronDown
                      class="size-4 shrink-0"
                      :class="getCategoryIcon(ingredient.category) ? 'text-current! opacity-80' : 'opacity-50'"
                    />
                  </div>
                </div>

                <div
                  class="border-input dark:bg-input/30 flex h-11 w-full items-center justify-between gap-2 rounded-xl border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs md:h-9 md:rounded-md"
                >
                  <span
                    class="flex min-w-0 flex-1 items-center gap-2 text-left"
                    :class="{ 'text-muted-foreground': !ingredient.type }"
                  >
                    <span
                      v-if="ingredient.type"
                      class="size-1.5 shrink-0 rounded-full"
                      :class="getIngredientTypeDotClass(ingredient.type)"
                    />
                    <span class="truncate">{{ ingredient.type || 'Art' }}</span>
                  </span>
                  <ChevronDown class="size-4 shrink-0 opacity-50" />
                </div>
              </template>
            </DraggableRowList>

            <!-- Gemeinsames Autocomplete-Popover (1 Instanz für alle Zeilen) -->
            <Popover
              :open="activeIngredientRow !== null && activeSuggestions.length > 0 && !isDraggingIngredient"
              @update:open="(isOpen) => { if (!isOpen) { activeSuggestionRowId = null; autocompleteAnchorStyle = { ...ZERO_ANCHOR_STYLE } } }"
            >
              <PopoverAnchor
                class="pointer-events-none absolute"
                :style="autocompleteAnchorStyle"
              />
              <PopoverContent
                align="start"
                side="bottom"
                :side-offset="4"
                :collision-padding="16"
                avoid-collisions
                class="w-[280px] overflow-hidden p-0"
                @open-auto-focus.prevent
                @interact-outside="(e) => { if (activeIngredientRow && ingredientAnchorRefs.get(activeIngredientRow.id)?.contains(e.target as Node)) e.preventDefault() }"
              >
                <MenuScrollContainer
                  available-height-var="--reka-popover-content-available-height"
                  max-height="200px"
                >
                  <button
                    v-for="(suggestion, sIdx) in activeSuggestions"
                    :key="suggestion.name"
                    :ref="el => { if (el) suggestionItemRefs[sIdx] = el as HTMLElement }"
                    type="button"
                    class="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                    :class="highlightedSuggestionIndex === sIdx && 'bg-accent text-accent-foreground'"
                    @mouseenter="highlightedSuggestionIndex = sIdx"
                    @mousedown.prevent
                    @click="activeIngredientRow && applyIngredientSuggestion(activeIngredientRow, suggestion)"
                  >
                    <span class="flex min-w-0 items-center gap-2">
                      <span
                        v-if="getCategoryIcon(suggestion.category)"
                        class="flex size-5 shrink-0 items-center justify-center rounded"
                        :class="getCategoryColorClass(suggestion.category)"
                      >
                        <component
                          :is="getCategoryIcon(suggestion.category)"
                          class="size-3.5 shrink-0 text-current!"
                        />
                      </span>
                      <span class="truncate font-medium">{{ suggestion.name }}</span>
                    </span>
                    <span class="shrink-0 text-xs text-muted-foreground">
                      {{ suggestion.defaultUnit }}
                    </span>
                  </button>
                </MenuScrollContainer>
              </PopoverContent>
            </Popover>

            <!-- Gemeinsames Auswahl-Popover für Einheit / Kategorie / Art -->
            <Popover
              :open="activeDropdown !== null && activeDropdownIngredient !== null"
              @update:open="(isOpen) => { if (!isOpen) { activeDropdown = null; activeDropdownTriggerEl = null; dropdownAnchorStyle = { ...ZERO_ANCHOR_STYLE } } }"
            >
              <PopoverAnchor
                class="pointer-events-none absolute"
                :style="dropdownAnchorStyle"
              />
              <PopoverContent
                align="start"
                side="bottom"
                :side-offset="4"
                :collision-padding="16"
                avoid-collisions
                class="overflow-hidden p-0"
                :class="activeDropdown?.kind === 'category' ? 'w-[240px]' : activeDropdown?.kind === 'unit' ? 'w-[110px]' : 'w-[150px]'"
                @interact-outside="(e) => { if (activeDropdownTriggerEl?.contains(e.target as Node)) e.preventDefault() }"
              >
                <MenuScrollContainer
                  v-if="activeDropdown && activeDropdownIngredient"
                  available-height-var="--reka-popover-content-available-height"
                  max-height="240px"
                >
                  <template v-if="activeDropdown.kind === 'unit'">
                    <button
                      v-for="unit in units"
                      :key="unit"
                      type="button"
                      class="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                      @click="selectDropdownOption(unit)"
                    >
                      <span>{{ unit }}</span>
                      <Check
                        v-if="activeDropdownIngredient.unit === unit"
                        class="size-4 shrink-0 text-muted-foreground"
                      />
                    </button>
                  </template>

                  <template v-else-if="activeDropdown.kind === 'category'">
                    <button
                      v-for="category in ingredientCategories"
                      :key="category.label"
                      type="button"
                      class="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                      @click="selectDropdownOption(category.label)"
                    >
                      <span class="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          class="flex size-5 shrink-0 items-center justify-center rounded"
                          :class="[category.fillClass, category.textClass]"
                        >
                          <component
                            :is="category.icon"
                            class="size-3.5 shrink-0 text-current!"
                          />
                        </span>
                        <span class="truncate">{{ category.label }}</span>
                      </span>
                      <Check
                        v-if="activeDropdownIngredient.category === category.label"
                        class="size-4 shrink-0 text-muted-foreground"
                      />
                    </button>
                  </template>

                  <template v-else>
                    <button
                      v-for="type in getIngredientTypesForCategory(activeDropdownIngredient.category)"
                      :key="type"
                      type="button"
                      class="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                      @click="selectDropdownOption(type)"
                    >
                      <span class="flex items-center gap-2">
                        <span
                          class="size-1.5 shrink-0 rounded-full"
                          :class="getIngredientTypeDotClass(type)"
                        />
                        <span>{{ type }}</span>
                      </span>
                      <Check
                        v-if="activeDropdownIngredient.type === type"
                        class="size-4 shrink-0 text-muted-foreground"
                      />
                    </button>
                  </template>
                </MenuScrollContainer>
              </PopoverContent>
            </Popover>

          </div>

          <div
            class="mt-3 flex flex-wrap gap-2"
            :class="isDraggingIngredient && 'pointer-events-none'"
          >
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
          </div>
        </div>

        <!-- Anleitung -->
        <div
          v-else
          class="flex min-h-0 flex-1 flex-col overflow-y-auto py-5 pr-4 pl-6"
        >
          <RecipeStepEditor
            v-for="(step, index) in form.steps"
            :key="step.id"
            :ref="el => setStepEditorRef(step.id, el)"
            :step-number="index + 1"
            :step="step"
            :ingredients="form.ingredients"
            :can-delete="form.steps.length > 1"
            :is-last="index === form.steps.length - 1"
            @update:title="title => { step.title = title }"
            @update:segments="segments => { step.segments = segments }"
            @remove="removeStep(index)"
          />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="mt-4 w-fit"
            @click="addStep"
          >
            <Plus class="size-4" />
            Schritt hinzufügen
          </Button>
        </div>

      </div>
    </div>

    <template #footer>
      <Button
        v-if="isEditMode"
        type="button"
        variant="ghost"
        class="mr-auto rounded-lg px-2.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
        :disabled="loading"
        @click="confirmDeleteOpen = true"
      >
        <Trash2 class="size-4" />
        Rezept löschen
      </Button>

      <Button
        type="button"
        variant="outline"
        class="rounded-lg px-2.5"
        :disabled="loading"
        @click="requestClose"
      >
        Abbrechen
      </Button>

      <Button
        type="button"
        class="rounded-lg px-2.5"
        :disabled="!valid || loading"
        @click="handleSave"
      >
        {{ loading
          ? 'Wird gespeichert ...'
          : (isEditMode ? 'Änderungen speichern' : 'Speichern') }}
      </Button>
    </template>
  </AppModal>

  <ConfirmDialog
    v-model:open="confirmCloseOpen"
    title="Änderungen verwerfen?"
    description="Alle ungespeicherten Eingaben für dieses Rezept gehen dabei verloren."
    cancel-label="Weiter bearbeiten"
    confirm-label="Verwerfen"
    @confirm="confirmDiscardClose"
  />

  <ConfirmDialog
    v-model:open="confirmDeleteOpen"
    :title="props.recipe ? `„${props.recipe.name}“ löschen?` : 'Rezept löschen?'"
    description="Das Rezept wird dauerhaft aus dem Kochbuch entfernt. Diese Aktion kann nicht rückgängig gemacht werden."
    confirm-label="Rezept löschen"
    @confirm="confirmDelete"
  />
</template>