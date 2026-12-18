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
  Tag,
  Trash2,
  Check,
} from '@lucide/vue'

import AppModal from '@/components/common/AppModal.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import RecipeStepEditor, { type RecipeStep } from './RecipeStepEditor.vue'
import { useDragWiggle } from '@/composables/useDragWiggle'
import {
  useIngredientCatalog,
  type CatalogIngredient,
} from '@/composables/useIngredientCatalog'

import { Button, buttonVariants } from '@/components/ui/button'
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
  'Laktosefrei',
  'Glutenfrei',
])

const units = ['Stk.', 'g', 'kg', 'ml', 'l', 'EL', 'TL', 'Dose', 'Kästen']

const ingredientCategories = [
  { label: 'Obst, Gemüse & Kräuter', icon: Carrot, fillClass: 'bg-emerald-500/12', textClass: 'text-emerald-700 dark:text-emerald-400' },
  { label: 'Brot / Gebäck', icon: Croissant, fillClass: 'bg-amber-500/12', textClass: 'text-amber-700 dark:text-amber-400' },
  { label: 'Milchprodukte, Käse, Eier & Co.', icon: Milk, fillClass: 'bg-yellow-500/15', textClass: 'text-yellow-700 dark:text-yellow-400' },
  { label: 'Brotaufstriche & Co.', icon: PillBottle, fillClass: 'bg-yellow-500/15', textClass: 'text-yellow-700 dark:text-yellow-400' },
  { label: 'Kaffee & Tee', icon: Coffee, fillClass: 'bg-orange-500/12', textClass: 'text-orange-700 dark:text-orange-400' },
  { label: 'Backzutaten', icon: CakeSlice, fillClass: 'bg-amber-500/12', textClass: 'text-amber-700 dark:text-amber-400' },
  { label: 'Nudeln, Reis & Co.', icon: Dna, fillClass: 'bg-rose-500/12', textClass: 'text-rose-700 dark:text-rose-400' },
  { label: 'Nüsse, Kerne & Trockenobst', icon: Nut, fillClass: 'bg-orange-500/12', textClass: 'text-orange-700 dark:text-orange-400' },
  { label: 'Konserven / Fertiggerichte', icon: Soup, fillClass: 'bg-rose-500/12', textClass: 'text-rose-700 dark:text-rose-400' },
  { label: 'Essig, Öl & Soßen', icon: Wine, fillClass: 'bg-rose-500/12', textClass: 'text-rose-700 dark:text-rose-400' },
  { label: 'Snack & Süßwaren', icon: Candy, fillClass: 'bg-pink-500/12', textClass: 'text-pink-700 dark:text-pink-400' },
  { label: 'Cerialien', icon: Wheat, fillClass: 'bg-amber-500/12', textClass: 'text-amber-700 dark:text-amber-400' },
  { label: 'Gewürze', icon: Package, fillClass: 'bg-violet-500/12', textClass: 'text-violet-700 dark:text-violet-400' },
  { label: 'Drogerie', icon: SprayCan, fillClass: 'bg-slate-500/12', textClass: 'text-slate-700 dark:text-slate-400' },
  { label: 'Getränke', icon: CupSoda, fillClass: 'bg-sky-500/12', textClass: 'text-sky-700 dark:text-sky-400' },
]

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

const categoryByLabel = new Map(
  ingredientCategories.map(c => [c.label, c] as const),
)

function getCategoryFillClass(label: string) {
  return categoryByLabel.get(label)?.fillClass ?? 'bg-muted'
}

function getCategoryTextClass(label: string) {
  return categoryByLabel.get(label)?.textClass ?? 'text-muted-foreground'
}

function getCategoryColorClass(label: string) {
  const found = categoryByLabel.get(label)
  return found ? `${found.fillClass} ${found.textClass}` : 'bg-muted text-muted-foreground'
}

function getCategoryIcon(label: string) {
  return categoryByLabel.get(label)?.icon ?? null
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
  if (!activeIngredientRow.value || draggingIndex.value !== null) return []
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
  if (activeSuggestionRowId.value !== ingredient.id || draggingIndex.value !== null) return ''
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

const draggingIndex = ref<number | null>(null)
const dragPosition = ref<{ x: number; y: number } | null>(null)
const dragOffset = ref({ x: 0, y: 0 })
const dragRowWidth = ref(0)
const dragRowHeight = ref(36)
const dragWiggle = useDragWiggle()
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

function handleDragOverlayWheel(event: WheelEvent) {
  if (!ingredientScrollRef.value) return
  ingredientScrollRef.value.scrollTop += event.deltaY
  ingredientScrollRef.value.scrollLeft += event.deltaX
}

function handleIngredientListScroll() {
  if (draggingIndex.value !== null) {
    updateDragOverFromClientY()
  }
}

function handlePointerMove(event: PointerEvent) {
  if (draggingIndex.value === null) return
  dragWiggle.update(event.clientX, event.clientY)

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
  dragWiggle.reset()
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
  dragWiggle.start(event.clientX, event.clientY)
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
  isResettingForm = true
  perPortionAmounts.clear()
  perPortionStepAmounts.clear()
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
  nextTick(() => {
    isResettingForm = false
  })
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
                 border-b pt-4 pr-4 pl-6"
        >
          <div class="flex items-center justify-between gap-2">
            <Input
              v-model="form.name"
              aria-label="Rezeptname"
              placeholder="Name hinzufügen ..."
              class="h-auto w-full max-w-[360px] border-transparent bg-transparent px-1.5 py-1 font-sans text-xl leading-7 font-semibold tracking-normal shadow-none transition-[color,box-shadow,background-color,border-color,padding] hover:bg-muted/50 focus-visible:border-ring focus-visible:bg-background focus-visible:px-3 focus-visible:shadow-xs md:text-xl"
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
          ref="ingredientScrollRef"
          class="flex min-h-0 flex-1 flex-col overflow-auto pr-3 pb-6 pl-6"
          @scroll="handleIngredientListScroll"
        >
          <div ref="ingredientListRef" class="relative flex min-w-[600px] flex-col gap-1.5">

            <!-- Tabellenkopf -->
            <div class="sticky top-0 z-20 -mr-3 -mb-1.5 -ml-6 pr-3 pl-6">
              <div
                class="grid grid-cols-[minmax(0,1fr)_136px_72px_124px_32px]
                       gap-2 bg-background pt-5 text-sm font-medium text-muted-foreground"
              >
                <span>Zutaten</span>
                <span>Menge</span>
                <span>Kategorie</span>
                <span>Art</span>
                <span class="sr-only">Aktionen</span>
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
              :class="draggingIndex !== null && 'pointer-events-none'"
            >
              <div
                v-for="(ingredient, index) in form.ingredients"
                :key="ingredient.id"
                v-memo="[
                  ingredient.id,
                  ingredient.name,
                  ingredient.amount,
                  ingredient.unit,
                  ingredient.category,
                  ingredient.type,
                  draggingIndex === index,
                  activeSuggestionRowId === ingredient.id,
                  form.ingredients.length > 1,
                ]"
                data-ingredient-row
                class="group relative [contain:layout_style]"
              >
                <div
                  v-if="draggingIndex === index"
                  aria-hidden="true"
                  class="pointer-events-none absolute inset-0 rounded-md bg-muted/65"
                />

                <div
                  class="grid grid-cols-[minmax(0,1fr)_136px_72px_124px_32px] items-center gap-2 rounded-md"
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
                  <div class="flex">
                    <Input
                      :ref="el => setIngredientAmountRef(ingredient.id, el)"
                      v-model.number="ingredient.amount"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0"
                      aria-label="Menge"
                      class="w-16 rounded-r-none text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      @update:model-value="clearIngredientBaseAmount(ingredient.id)"
                      @keydown.enter.prevent="handleIngredientAmountEnter(index)"
                    />

                    <button
                      type="button"
                      aria-label="Einheit"
                      class="border-input dark:bg-input/30 hover:bg-accent/50 flex h-9 w-[72px] items-center justify-between gap-1 rounded-md rounded-l-none border border-l-0 bg-transparent px-2 py-2 text-sm whitespace-nowrap shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
                      @click="openCellDropdown(index, 'unit', $event.currentTarget as HTMLElement)"
                    >
                      <span class="min-w-0 flex-1 truncate text-left">
                        {{ ingredient.unit }}
                      </span>
                      <ChevronDown class="size-4 shrink-0 opacity-50" />
                    </button>
                  </div>

                  <!-- Zutatenkategorie (Icon-only + natives title) -->
                  <button
                    type="button"
                    aria-label="Zutatenkategorie"
                    :title="ingredient.category || 'Kategorie wählen'"
                    class="border-input dark:bg-input/30 hover:bg-accent/50 relative flex h-9 w-full items-center justify-between rounded-md border bg-transparent px-2.5 py-2 text-sm whitespace-nowrap shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
                    :class="ingredient.category && [getCategoryTextClass(ingredient.category), '[&_svg]:text-current!']"
                    @click="openCellDropdown(index, 'category', $event.currentTarget as HTMLElement)"
                  >
                    <template v-if="ingredient.category && getCategoryIcon(ingredient.category)">
                      <span
                        aria-hidden="true"
                        class="pointer-events-none absolute inset-1 rounded-[5px]"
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
                    class="border-input dark:bg-input/30 hover:bg-accent/50 flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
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

                  <div class="flex items-center justify-center">
                    <Button
                      v-if="form.ingredients.length > 1"
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Zutat entfernen"
                      class="text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                      @click="removeIngredient(index)"
                    >
                      <Trash2 class="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </TransitionGroup>

            <!-- Gemeinsames Autocomplete-Popover (1 Instanz für alle Zeilen) -->
            <Popover
              :open="activeIngredientRow !== null && activeSuggestions.length > 0 && draggingIndex === null"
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
            :class="draggingIndex !== null && 'pointer-events-none'"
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
          class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto py-5 pr-4 pl-6"
        >
          <RecipeStepEditor
            v-for="(step, index) in form.steps"
            :key="step.id"
            :ref="el => setStepEditorRef(step.id, el)"
            :step-number="index + 1"
            :step="step"
            :ingredients="form.ingredients"
            :can-delete="form.steps.length > 1"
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
      @wheel.prevent="handleDragOverlayWheel"
    />
    <div
      v-if="draggedIngredient && dragPosition"
      aria-hidden="true"
      class="pointer-events-none fixed z-[100] grid grid-cols-[minmax(0,1fr)_136px_72px_124px_32px] items-center gap-2 rounded-2xl border border-border/80 bg-background p-2 shadow-md"
      :class="dragWiggle.transitionClass.value"
      :style="{
        top: `${dragPosition.y - 8}px`,
        left: `${dragPosition.x - 8}px`,
        width: `${dragRowWidth + 16}px`,
        ...dragWiggle.getWiggleStyle(dragPosition.x - 8, dragPosition.y - 8, dragRowHeight + 16, dragRowWidth + 16),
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
          class="border-input dark:bg-input/30 flex h-9 w-[72px] items-center justify-between gap-2 rounded-md rounded-l-none border border-l-0 bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs"
        >
          <span class="min-w-0 flex-1 truncate text-left">
            {{ draggedIngredient.unit }}
          </span>
          <ChevronDown class="size-4 shrink-0 opacity-50" />
        </div>
      </div>

      <div
        class="border-input dark:bg-input/30 flex h-9 w-full items-center rounded-md border bg-transparent p-1 text-sm whitespace-nowrap shadow-xs"
      >
        <div
          class="flex h-full w-full items-center justify-between gap-1.5 rounded-[5px] px-1.5"
          :class="draggedCategoryIcon && getCategoryColorClass(draggedIngredient.category)"
        >
          <component
            :is="draggedCategoryIcon"
            v-if="draggedCategoryIcon"
            class="size-4 shrink-0 text-current!"
          />
          <Tag
            v-else
            class="size-4 shrink-0 text-muted-foreground"
          />
          <ChevronDown
            class="size-4 shrink-0"
            :class="draggedCategoryIcon ? 'text-current! opacity-80' : 'opacity-50'"
          />
        </div>
      </div>

      <div
        class="border-input dark:bg-input/30 flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs"
      >
        <span
          class="flex min-w-0 flex-1 items-center gap-2 text-left"
          :class="{ 'text-muted-foreground': !draggedIngredient.type }"
        >
          <span
            v-if="draggedIngredient.type"
            class="size-1.5 shrink-0 rounded-full"
            :class="getIngredientTypeDotClass(draggedIngredient.type)"
          />
          <span class="truncate">{{ draggedIngredient.type || 'Art' }}</span>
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