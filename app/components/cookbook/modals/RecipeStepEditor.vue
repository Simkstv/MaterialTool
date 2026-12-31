<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, render, watch } from 'vue'
import { ChevronDown, MoreVertical, Plus, Trash2 } from '@lucide/vue'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import { RECIPE_INGREDIENT_CHIP_CLASS, splitStepTextMetrics } from '@/lib/recipeFormatting'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import MobileMenu from '@/components/common/MobileMenu.vue'
import MobileMenuItem from '@/components/common/MobileMenuItem.vue'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface RecipeIngredientRef {
  name: string
  amount: number | undefined
  unit: string
  category: string
  type: string
}

export type StepSegment =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'ingredient'; ingredientIndex: number; amount: number }

export interface RecipeStep {
  id: string
  title: string
  segments: StepSegment[]
}

const props = withDefaults(defineProps<{
  stepNumber: number
  step: RecipeStep
  ingredients: RecipeIngredientRef[]
  canDelete?: boolean
  isLast?: boolean
  /** `mobile`: Outline-Feld, ⋮-Menü, sichtbare Aktionen und Zutat-Menü ohne Mengeneingabe (Figma 12/13). */
  variant?: 'default' | 'mobile'
}>(), {
  canDelete: false,
  isLast: true,
  variant: 'default',
})

const isMobileVariant = computed(() => props.variant === 'mobile')

const emit = defineEmits<{
  'update:title': [title: string]
  'update:segments': [segments: StepSegment[]]
  'remove': []
}>()

const titleInputRef = ref<HTMLInputElement | null>(null)
const confirmingDelete = ref(false)
let confirmDeleteTimer: ReturnType<typeof setTimeout> | null = null

function cancelConfirmDelete() {
  if (confirmDeleteTimer) {
    clearTimeout(confirmDeleteTimer)
    confirmDeleteTimer = null
  }
  confirmingDelete.value = false
}

function handleRemoveClick() {
  if (isEmpty.value || confirmingDelete.value) {
    cancelConfirmDelete()
    emit('remove')
    return
  }

  confirmingDelete.value = true
  confirmDeleteTimer = setTimeout(() => {
    confirmingDelete.value = false
    confirmDeleteTimer = null
  }, 3000)
}

function handleMenuRemoveSelect(event: Event) {
  // Erster Tipp fragt nach, das Menü bleibt dafür offen
  if (!isEmpty.value && !confirmingDelete.value) event.preventDefault()
  handleRemoveClick()
}

const editorRef = ref<HTMLDivElement | null>(null)
const isFocused = ref(false)
const popoverOpen = ref(false)
const isAtMention = ref(false)
const searchQuery = ref('')
const editingPillEl = ref<HTMLElement | null>(null)
const selectedIngredientIndex = ref<number | null>(null)
const draftAmounts = ref<Record<number, number | undefined>>({})
const savedRange = ref<Range | null>(null)
const mentionRange = ref<Range | null>(null)
const anchorStyle = ref({ top: '0px', left: '0px', width: '0px', height: '0px' })
const hintStyle = ref({ top: '0px', left: '0px' })
// Mobile: Menü auf voller Feldbreite (12 px Feld-Padding ausgleichen), vertikal am Chip bzw. Cursor
const popoverAnchorStyle = computed(() => isMobileVariant.value
  ? { ...anchorStyle.value, left: '-12px', width: 'calc(100% + 24px)' }
  : anchorStyle.value,
)
const highlightedIndex = ref<number | null>(null)
const amountInputRefs = ref<Record<number, HTMLInputElement | null>>({})
const menuRowRefs = ref<Record<number, HTMLElement | null>>({})

const validIngredients = computed(() =>
  props.ingredients
    .map((item, index) => ({ ...item, index }))
    .filter(item => item.name.trim().length > 0),
)

const filteredIngredients = computed(() => {
  const q = searchQuery.value.trim()
  if (!q) return validIngredients.value
  return validIngredients.value.filter(item =>
    matchesFuzzyQuery(q, [item.name]),
  )
})

const inlineCompletionSuffix = computed(() => {
  if (!popoverOpen.value || !mentionRange.value) return ''
  const q = searchQuery.value
  if (!q) return ''
  const top = filteredIngredients.value[0]
  if (!top) return ''
  if (top.name.toLowerCase().startsWith(q.toLowerCase())) {
    return top.name.slice(q.length)
  }
  return ''
})

const usedIngredientCount = computed(() =>
  props.step.segments.filter(segment => segment.type === 'ingredient').length,
)

const isEmpty = computed(() => {
  if (props.step.segments.length === 0) return true
  return props.step.segments.every(
    segment => segment.type === 'text' && segment.text.trim() === '',
  )
})

function createSegmentId() {
  return `seg-${Math.random().toString(36).slice(2, 9)}`
}

function formatAmount(amount: number) {
  return amount.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false })
}

function getIngredientLabel(ingredientIndex: number, amount: number) {
  const ing = props.ingredients[ingredientIndex]
  if (!ing) return `${formatAmount(amount)} Zutat`
  return `${formatAmount(amount)} ${ing.unit} ${ing.name}`.trim()
}

function createPillElement(ingredientIndex: number, amount: number) {
  const pill = document.createElement('span')
  pill.contentEditable = 'false'
  pill.title = 'Klicken zum Anpassen'
  pill.dataset.ingredientIndex = String(ingredientIndex)
  pill.dataset.amount = String(amount)
  pill.className = [
    isMobileVariant.value
      ? 'group/pill inline-flex max-w-full items-center gap-1 rounded-full bg-brand-mint py-[3px] pr-1.5 pl-2 align-middle text-xs font-medium leading-[17px] text-brand-mint-foreground'
      : RECIPE_INGREDIENT_CHIP_CLASS,
    'mx-0.5 cursor-pointer select-none transition-colors hover:bg-brand-mint-hover',
    isMobileVariant.value ? '' : 'align-baseline',
  ].join(' ')

  const textSpan = document.createElement('span')
  textSpan.textContent = getIngredientLabel(ingredientIndex, amount)
  pill.appendChild(textSpan)

  if (isMobileVariant.value) {
    textSpan.className = 'min-w-0 truncate'
    const iconSpan = document.createElement('span')
    iconSpan.className = 'shrink-0'
    render(h(ChevronDown, {
      'class': 'size-3 transition-transform group-data-[open=true]/pill:rotate-180',
      'aria-hidden': 'true',
    }), iconSpan)
    pill.appendChild(iconSpan)
  }

  return pill
}

function appendFormattedText(parent: HTMLElement, text: string) {
  for (const part of splitStepTextMetrics(text)) {
    if (part.metric) {
      const strong = document.createElement('strong')
      strong.dataset.metric = 'true'
      strong.className = 'font-semibold text-foreground'
      strong.textContent = part.text
      parent.appendChild(strong)
    } else {
      parent.appendChild(document.createTextNode(part.text))
    }
  }
}

function renderSegmentsToDom() {
  const el = editorRef.value
  if (!el) return

  el.innerHTML = ''
  for (const segment of props.step.segments) {
    if (segment.type === 'text') {
      if (segment.text) {
        appendFormattedText(el, segment.text)
      }
    } else {
      el.appendChild(createPillElement(segment.ingredientIndex, segment.amount))
    }
  }
}

function syncDomToSegments() {
  const el = editorRef.value
  if (!el) return

  const segments: StepSegment[] = []
  const pushText = (text: string) => {
    if (!text) return
    const prev = segments[segments.length - 1]
    if (prev && prev.type === 'text') {
      prev.text += text
    } else {
      segments.push({ id: createSegmentId(), type: 'text', text })
    }
  }

  el.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushText(node.textContent ?? '')
    } else if (node instanceof HTMLElement) {
      if (node.dataset.ingredientIndex !== undefined) {
        segments.push({
          id: createSegmentId(),
          type: 'ingredient',
          ingredientIndex: Number(node.dataset.ingredientIndex),
          amount: Number(node.dataset.amount ?? 0),
        })
      } else {
        pushText(node.innerText || node.textContent || '')
      }
    }
  })

  emit('update:segments', segments)
}

function handleEditorBlur() {
  isFocused.value = false
  saveCaretRange()
  syncDomToSegments()
  // Offenes Zutat-Menü hält Chip- und Cursor-Referenzen: Neuaufbau erst nach dem Schließen
  if (popoverOpen.value) return
  nextTick(() => {
    renderSegmentsToDom()
  })
}

function initDraftAmounts() {
  const next: Record<number, number | undefined> = {}
  for (const item of validIngredients.value) {
    next[item.index] = draftAmounts.value[item.index] ?? item.amount
  }
  draftAmounts.value = next
}

function updateAnchorFromRect(rect: DOMRect) {
  const container = editorRef.value?.parentElement
  if (!container) return
  const containerRect = container.getBoundingClientRect()
  anchorStyle.value = {
    top: `${rect.top - containerRect.top}px`,
    left: `${rect.left - containerRect.left}px`,
    width: `${Math.max(1, rect.width)}px`,
    height: `${Math.max(20, rect.height)}px`,
  }
}

function updateHintFromRange(range: Range) {
  const container = editorRef.value?.parentElement
  if (!container) return
  const containerRect = container.getBoundingClientRect()

  const marker = document.createElement('span')
  marker.className = 'text-sm leading-none'
  marker.textContent = '\u200b'
  const clone = range.cloneRange()
  clone.collapse(false)
  clone.insertNode(marker)
  const rect = marker.getBoundingClientRect()
  marker.remove()

  hintStyle.value = {
    top: `${rect.top - containerRect.top}px`,
    left: `${rect.left - containerRect.left + 2}px`,
  }
}

function saveCaretRange() {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return
  const range = selection.getRangeAt(0)
  if (editorRef.value?.contains(range.commonAncestorContainer)) {
    savedRange.value = range.cloneRange()
  }
}

function findAutoMentionMatch(beforeCaret: string): { raw: string; query: string } | null {
  const twoWordMatch = beforeCaret.match(/(?:^|[\s,(])([^\s@]+\s+[^\s@]+)$/)
  if (twoWordMatch) {
    const candidate = twoWordMatch[1]!
    if (candidate.length >= 2 && validIngredients.value.some(item => matchesFuzzyQuery(candidate, [item.name]))) {
      return { raw: candidate, query: candidate }
    }
  }

  const oneWordMatch = beforeCaret.match(/(?:^|[\s,(])([^\s@]{2,})$/)
  if (oneWordMatch) {
    const candidate = oneWordMatch[1]!
    if (validIngredients.value.some(item => matchesFuzzyQuery(candidate, [item.name]))) {
      return { raw: candidate, query: candidate }
    }
  }

  return null
}

function openMentionForRange(mRange: Range, query: string, explicitAt: boolean) {
  mentionRange.value = mRange
  isAtMention.value = explicitAt
  editingPillEl.value = null
  selectedIngredientIndex.value = null
  searchQuery.value = query
  highlightedIndex.value = explicitAt ? null : 0
  initDraftAmounts()
  updateAnchorFromRect(mRange.getBoundingClientRect())
  updateHintFromRange(mRange)
  popoverOpen.value = true
}

function detectMention() {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return

  const range = selection.getRangeAt(0)
  if (!range.collapsed || !editorRef.value?.contains(range.startContainer)) return

  if (range.startContainer.nodeType !== Node.TEXT_NODE) {
    if (mentionRange.value) {
      mentionRange.value = null
      isAtMention.value = false
      popoverOpen.value = false
    }
    return
  }

  const textNode = range.startContainer as Text
  const beforeCaret = (textNode.textContent ?? '').slice(0, range.startOffset)
  const atMatch = beforeCaret.match(/@([^\s@]*)$/)

  if (atMatch) {
    const startOffset = range.startOffset - atMatch[0].length
    const mRange = document.createRange()
    mRange.setStart(textNode, startOffset)
    mRange.setEnd(textNode, range.startOffset)
    savedRange.value = range.cloneRange()
    openMentionForRange(mRange, atMatch[1] ?? '', true)
    return
  }

  const autoMatch = findAutoMentionMatch(beforeCaret)
  if (autoMatch) {
    const startOffset = range.startOffset - autoMatch.raw.length
    const mRange = document.createRange()
    mRange.setStart(textNode, startOffset)
    mRange.setEnd(textNode, range.startOffset)
    savedRange.value = range.cloneRange()
    openMentionForRange(mRange, autoMatch.query, false)
    return
  }

  if (mentionRange.value) {
    mentionRange.value = null
    isAtMention.value = false
    popoverOpen.value = false
  }
}

function handleEditorInput() {
  saveCaretRange()
  syncDomToSegments()
  detectMention()
}

function handleEditorClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  const pill = target?.closest<HTMLElement>('[data-ingredient-index]')
  if (pill && editorRef.value?.contains(pill)) {
    event.preventDefault()
    editingPillEl.value = pill
    mentionRange.value = null
    const ingIndex = Number(pill.dataset.ingredientIndex)
    const currentAmount = Number(pill.dataset.amount ?? 0)
    selectedIngredientIndex.value = ingIndex
    searchQuery.value = ''
    initDraftAmounts()
    draftAmounts.value[ingIndex] = currentAmount
    updateAnchorFromRect(pill.getBoundingClientRect())
    popoverOpen.value = true
    return
  }

  saveCaretRange()
}

function getCaretRect(): DOMRect | null {
  const el = editorRef.value
  if (!el) return null

  const range = savedRange.value && el.contains(savedRange.value.commonAncestorContainer)
    ? savedRange.value
    : null

  if (range) {
    const rects = range.getClientRects()
    const rect = rects[0] ?? range.getBoundingClientRect()
    if (rect && (rect.width > 0 || rect.height > 0 || rect.top > 0 || rect.left > 0)) {
      return rect
    }

    const marker = document.createElement('span')
    marker.textContent = '\u200b'
    const clone = range.cloneRange()
    clone.insertNode(marker)
    const markerRect = marker.getBoundingClientRect()
    marker.remove()
    if (markerRect.top > 0 || markerRect.left > 0) {
      return markerRect
    }
  }

  const elRect = el.getBoundingClientRect()
  return new DOMRect(elRect.left, elRect.top, 1, 24)
}

function openFromButton() {
  const el = editorRef.value
  if (!el) return

  editingPillEl.value = null
  selectedIngredientIndex.value = null
  isAtMention.value = true
  searchQuery.value = ''
  initDraftAmounts()

  const atText = document.createTextNode('@')
  let range: Range

  if (savedRange.value && el.contains(savedRange.value.commonAncestorContainer)) {
    range = savedRange.value.cloneRange()
    range.deleteContents()
  } else {
    range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
  }

  range.insertNode(atText)

  const mRange = document.createRange()
  mRange.setStart(atText, 0)
  mRange.setEnd(atText, 1)
  mentionRange.value = mRange

  const caretRange = document.createRange()
  caretRange.setStart(atText, 1)
  caretRange.collapse(true)
  savedRange.value = caretRange.cloneRange()

  el.focus()
  const selection = window.getSelection()
  if (selection) {
    selection.removeAllRanges()
    selection.addRange(caretRange)
  }

  syncDomToSegments()

  const mRect = mRange.getBoundingClientRect()
  if (mRect.width > 0 || mRect.height > 0) {
    updateAnchorFromRect(mRect)
  } else {
    const caretRect = getCaretRect()
    if (caretRect) {
      updateAnchorFromRect(caretRect)
    }
  }
  updateHintFromRange(caretRange)
  highlightedIndex.value = null
  popoverOpen.value = true
}

function resolveAmount(ingredientIndex: number) {
  const recipeAmount = props.ingredients[ingredientIndex]?.amount
  if (!isMobileVariant.value) return draftAmounts.value[ingredientIndex] ?? recipeAmount

  // Mobile ohne Mengeneingabe: am Desktop gesetzte Teilmenge des Chips behalten, sonst volle Rezeptmenge
  const pill = editingPillEl.value
  return pill && Number(pill.dataset.ingredientIndex) === ingredientIndex
    ? Number(pill.dataset.amount ?? 0)
    : recipeAmount
}

function selectIngredient(ingredientIndex: number) {
  const el = editorRef.value
  if (!el) return

  const amount = Math.max(0, Number(resolveAmount(ingredientIndex) ?? 1))

  if (editingPillEl.value && el.contains(editingPillEl.value)) {
    const updatedPill = createPillElement(ingredientIndex, amount)
    editingPillEl.value.replaceWith(updatedPill)
    editingPillEl.value = null
    popoverOpen.value = false
    syncDomToSegments()
    return
  }

  const newPill = createPillElement(ingredientIndex, amount)
  const spaceNode = document.createTextNode(' ')

  if (mentionRange.value) {
    const range = mentionRange.value
    range.deleteContents()
    range.insertNode(spaceNode)
    range.insertNode(newPill)
    mentionRange.value = null
  } else if (savedRange.value && el.contains(savedRange.value.commonAncestorContainer)) {
    const range = savedRange.value
    range.deleteContents()
    range.insertNode(spaceNode)
    range.insertNode(newPill)
  } else {
    el.appendChild(newPill)
    el.appendChild(spaceNode)
  }

  popoverOpen.value = false
  isAtMention.value = false
  searchQuery.value = ''

  nextTick(() => {
    const selection = window.getSelection()
    if (selection) {
      const nextRange = document.createRange()
      nextRange.setStartAfter(spaceNode)
      nextRange.collapse(true)
      selection.removeAllRanges()
      selection.addRange(nextRange)
      savedRange.value = nextRange.cloneRange()
    }
    el.focus()
    syncDomToSegments()
  })
}

function setAmountInputRef(index: number, el: unknown) {
  const domEl = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLElement | null)
  const inputEl = domEl instanceof HTMLInputElement
    ? domEl
    : domEl?.querySelector?.('input') ?? null
  amountInputRefs.value[index] = inputEl
}

function focusMenuItem(listIndex: number) {
  const item = filteredIngredients.value[listIndex]
  if (!item) return
  highlightedIndex.value = listIndex
  nextTick(() => {
    const input = amountInputRefs.value[item.index]
    const row = menuRowRefs.value[item.index]
    if (row) {
      if (listIndex === 0) {
        row.scrollIntoView({ block: 'start' })
      } else if (listIndex === filteredIngredients.value.length - 1) {
        row.scrollIntoView({ block: 'end' })
      } else {
        row.scrollIntoView({ block: 'nearest' })
      }
      if (input) {
        input.focus()
        input.select()
      } else {
        row.focus()
      }
    }
  })
}

function moveHighlight(delta: -1 | 1) {
  const total = filteredIngredients.value.length
  if (total === 0) return

  if (highlightedIndex.value === null) {
    focusMenuItem(delta > 0 ? 0 : total - 1)
    return
  }

  const next = highlightedIndex.value + delta
  if (next < 0) {
    highlightedIndex.value = null
    focusEditorAtSavedRange()
    return
  }

  focusMenuItem(Math.min(total - 1, next))
}

function focusEditorAtSavedRange() {
  const el = editorRef.value
  if (!el) return
  el.focus()
  if (savedRange.value && el.contains(savedRange.value.commonAncestorContainer)) {
    const selection = window.getSelection()
    if (selection) {
      selection.removeAllRanges()
      selection.addRange(savedRange.value)
    }
  }
}

function closeAndFocusEditor() {
  popoverOpen.value = false
  highlightedIndex.value = null
  focusEditorAtSavedRange()
}

function handleEditorKeydown(event: KeyboardEvent) {
  if (!popoverOpen.value) return

  if ((event.key === 'Tab' || event.key === 'Enter') && filteredIngredients.value.length > 0) {
    const targetListIndex = highlightedIndex.value ?? 0
    const targetItem = filteredIngredients.value[targetListIndex] ?? filteredIngredients.value[0]
    if (targetItem) {
      event.preventDefault()
      selectIngredient(targetItem.index)
      return
    }
  }

  if (event.key === 'ArrowDown' && filteredIngredients.value.length > 0) {
    event.preventDefault()
    focusMenuItem(0)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeAndFocusEditor()
  }
}

// Nur die Menüliste scrollen (kein scrollIntoView), damit die Seite dahinter stehen bleibt
function scrollToSelectedIngredient() {
  if (selectedIngredientIndex.value === null) return
  const row = menuRowRefs.value[selectedIngredientIndex.value]
  const viewport = row?.parentElement
  if (!row || !viewport) return
  viewport.scrollTop = row.offsetTop - viewport.offsetTop - (viewport.clientHeight - row.offsetHeight) / 2
}

watch([popoverOpen, editingPillEl], async ([isOpen, pill], [, previousPill]) => {
  if (previousPill) delete previousPill.dataset.open
  if (pill && isOpen) pill.dataset.open = 'true'
  else if (pill) delete pill.dataset.open

  if (!pill || !isOpen) return
  await nextTick()
  // Menühöhe steht erst fest, nachdem das Popover positioniert ist
  requestAnimationFrame(scrollToSelectedIngredient)
})

watch(popoverOpen, (isOpen) => {
  if (!isOpen) {
    highlightedIndex.value = null
    nextTick(() => {
      if (!isFocused.value) renderSegmentsToDom()
    })
  }
})

function syncPillElementsFromProps() {
  const el = editorRef.value
  if (!el) return
  const ingredientSegments = props.step.segments.filter(
    (s): s is Extract<StepSegment, { type: 'ingredient' }> => s.type === 'ingredient',
  )
  el.querySelectorAll<HTMLElement>('[data-ingredient-index]').forEach((pill, i) => {
    const seg = ingredientSegments[i]
    const idx = seg ? seg.ingredientIndex : Number(pill.dataset.ingredientIndex)
    const amt = seg ? seg.amount : Number(pill.dataset.amount ?? 0)
    pill.dataset.ingredientIndex = String(idx)
    pill.dataset.amount = String(amt)
    const textSpan = pill.querySelector('span')
    if (textSpan) {
      textSpan.textContent = getIngredientLabel(idx, amt)
    }
  })
}

watch(
  [() => props.ingredients, () => props.step.segments],
  () => {
    // Zutat gelöscht: Chip-Anzahl passt nicht mehr zu den Segmenten → neu aufbauen
    const chipCount = editorRef.value?.querySelectorAll('[data-ingredient-index]').length ?? 0
    const segmentCount = props.step.segments.filter(segment => segment.type === 'ingredient').length
    if (chipCount !== segmentCount) {
      renderSegmentsToDom()
      return
    }
    if (usedIngredientCount.value === 0) return
    syncPillElementsFromProps()
  },
  { deep: true },
)

let hadSelectedPills = false

function updateSelectedPills() {
  if (!isFocused.value && !hadSelectedPills) return

  const el = editorRef.value
  if (!el) return

  const selection = window.getSelection()
  const range =
    selection &&
    selection.rangeCount > 0 &&
    !selection.isCollapsed &&
    el.contains(selection.getRangeAt(0).commonAncestorContainer)
      ? selection.getRangeAt(0)
      : null

  if (!range && !hadSelectedPills) return

  let anySelected = false
  el.querySelectorAll<HTMLElement>('[data-ingredient-index]').forEach((pill) => {
    const isSelected = Boolean(range && range.intersectsNode(pill))
    if (isSelected) anySelected = true
    pill.classList.toggle('bg-muted/70', !isSelected)
    pill.classList.toggle('border-border', !isSelected)
    pill.classList.toggle('text-foreground', !isSelected)
    pill.classList.toggle('bg-brand-indigo', isSelected)
    pill.classList.toggle('border-brand-indigo-ring', isSelected)
    pill.classList.toggle('text-brand-indigo-foreground', isSelected)
    pill.classList.toggle('ring-2', isSelected)
    pill.classList.toggle('ring-brand-indigo-ring', isSelected)
  })
  hadSelectedPills = anySelected
}

onMounted(() => {
  renderSegmentsToDom()
  document.addEventListener('selectionchange', updateSelectedPills)
})

onBeforeUnmount(() => {
  cancelConfirmDelete()
  document.removeEventListener('selectionchange', updateSelectedPills)
})

defineExpose({
  focusTitle: () => {
    titleInputRef.value?.focus()
    titleInputRef.value?.select()
  },
})
</script>

<template>
  <div
    :class="cn(
      'group/step flex min-w-0 flex-col',
      isMobileVariant ? 'gap-2.5' : ['gap-2', !isLast ? 'pb-6' : 'pb-1'],
    )"
  >
    <!-- Step Header: badge + title + remove action -->
    <div :class="cn('flex min-h-7 items-center', isMobileVariant ? 'gap-2.5' : 'gap-3')">
      <span
        :class="cn(isMobileVariant ? 'size-[26px]' : 'size-7')"
        class="flex shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold tabular-nums text-foreground"
      >
        {{ stepNumber }}
      </span>

      <input
        ref="titleInputRef"
        :value="step.title"
        type="text"
        :placeholder="`Schritt ${stepNumber}`"
        aria-label="Titel des Schritts"
        class="-mx-2 h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-semibold leading-6 text-foreground transition-[color,box-shadow,background-color,border-color] outline-none placeholder:font-normal placeholder:text-muted-foreground hover:border-border focus:field-focus focus:bg-background focus:shadow-xs dark:focus:bg-input/30"
        @input="emit('update:title', ($event.target as HTMLInputElement).value)"
        @keydown.enter.prevent="editorRef?.focus()"
      >

      <DropdownMenu
        v-if="canDelete && isMobileVariant"
        @update:open="isOpen => { if (!isOpen) cancelConfirmDelete() }"
      >
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="-my-1.5 -mr-2 size-11 shrink-0 text-muted-foreground"
            :aria-label="`Aktionen für ${step.title || `Schritt ${stepNumber}`}`"
          >
            <MoreVertical class="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <MobileMenu>
          <MobileMenuItem
            state="destructive"
            @select="handleMenuRemoveSelect"
          >
            <Trash2 />
            {{ confirmingDelete ? 'Wirklich löschen?' : 'Schritt löschen' }}
          </MobileMenuItem>
        </MobileMenu>
      </DropdownMenu>

      <Button
        v-else-if="canDelete"
        type="button"
        :variant="confirmingDelete ? 'destructive' : 'ghost'"
        :size="confirmingDelete ? 'xs' : 'icon-sm'"
        :aria-label="confirmingDelete ? 'Schritt wirklich löschen' : 'Schritt entfernen'"
        :title="confirmingDelete ? 'Erneut klicken zum Löschen' : 'Schritt entfernen'"
        :class="confirmingDelete
          ? 'shrink-0 opacity-100'
          : 'size-7 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover/step:opacity-100 focus-visible:opacity-100'"
        @click="handleRemoveClick"
        @blur="cancelConfirmDelete"
        @keydown.escape.prevent="cancelConfirmDelete"
      >
        <Trash2 class="size-3.5" />
        <span v-if="confirmingDelete">Löschen?</span>
      </Button>
    </div>

    <!-- Step Editor Box + Popover -->
    <Popover v-model:open="popoverOpen">
      <div
        :class="cn(
          'group relative flex flex-col justify-between',
          isMobileVariant
            ? 'gap-1.5 rounded-xl border-[1.5px] p-3 transition-colors focus-within:field-focus'
            : 'min-h-[96px] gap-2.5 rounded-lg border bg-background px-4 py-3.5 transition-shadow focus-within:field-focus',
          isMobileVariant && (popoverOpen ? 'field-focus' : 'border-border'),
        )"
      >
        <div :class="cn('relative', !isMobileVariant && 'min-h-[56px]')">
          <PopoverAnchor
            class="pointer-events-none absolute"
            :style="popoverAnchorStyle"
          />

          <span
            v-if="isEmpty"
            :class="cn('pointer-events-none absolute inset-0 text-muted-foreground', isMobileVariant ? 'text-[13px] leading-[19px]' : 'text-sm leading-8')"
          >
            Beschreibung hinzufügen ...
          </span>

          <span
            v-if="popoverOpen && mentionRange && isAtMention && !searchQuery"
            class="pointer-events-none absolute text-sm italic leading-none text-muted-foreground"
            :style="{
              top: hintStyle.top,
              left: hintStyle.left,
            }"
          >
            Im Menü suchen
          </span>
          <span
            v-else-if="inlineCompletionSuffix"
            class="pointer-events-none absolute text-sm leading-none text-muted-foreground"
            :style="{
              top: hintStyle.top,
              left: hintStyle.left,
            }"
          >
            {{ inlineCompletionSuffix }}
          </span>

          <div
            ref="editorRef"
            contenteditable="true"
            role="textbox"
            aria-multiline="true"
            :aria-label="`Beschreibung für ${step.title || `Schritt ${stepNumber}`}`"
            :class="cn(
              'w-full text-foreground outline-none',
              isMobileVariant
                ? ['text-[13px]', isEmpty ? 'min-h-[19px] leading-[19px]' : 'leading-[31px]']
                : 'min-h-[56px] text-base leading-8',
            )"
            @focus="isFocused = true"
            @blur="handleEditorBlur"
            @input="handleEditorInput"
            @keydown="handleEditorKeydown"
            @keyup="saveCaretRange"
            @click="handleEditorClick"
          />
        </div>

        <button
          v-if="isMobileVariant && (!isEmpty || isFocused || popoverOpen)"
          type="button"
          class="relative inline-flex w-fit items-center gap-[3px] rounded-full bg-secondary px-2 py-[3px] text-xs font-medium leading-[17px] text-foreground outline-none after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:ring-2 focus-visible:ring-ring active:bg-secondary/70"
          aria-label="Zutat einfügen"
          @mousedown.prevent
          @click="openFromButton"
        >
          <Plus
            class="size-[11px]"
            aria-hidden="true"
          />
          Zutat
        </button>

        <div
          v-if="!isMobileVariant"
          class="flex items-center justify-between gap-2"
        >
          <span
            v-if="usedIngredientCount > 0"
            class="text-xs text-muted-foreground"
          >
            {{ usedIngredientCount }} {{ usedIngredientCount === 1 ? 'Zutat' : 'Zutaten' }}
          </span>
          <span v-else />

          <div
            class="flex items-center gap-2 opacity-0 transition-opacity group-hover/step:opacity-100 group-focus-within/step:opacity-100"
            :class="{ 'opacity-100': popoverOpen }"
          >
            <Button
              type="button"
              variant="ghost"
              size="xs"
              class="text-muted-foreground hover:text-foreground"
              @mousedown.prevent
              @click="openFromButton"
            >
              <Plus class="size-3.5" />
              Zutat
            </Button>
          </div>
        </div>
      </div>

      <PopoverContent
        align="start"
        side="bottom"
        :side-offset="6"
        :collision-padding="isMobileVariant ? 16 : 20"
        :class="cn(
          'overflow-hidden p-0',
          isMobileVariant ? 'w-(--reka-popover-trigger-width) rounded-[16px] shadow-lg' : 'w-[340px]',
        )"
        @open-auto-focus.prevent
      >
        <div
          v-if="validIngredients.length === 0"
          class="px-3 py-4 text-center text-sm text-muted-foreground"
        >
          Noch keine Zutaten im Tab „Zutaten“ eingetragen.
        </div>

        <MenuScrollContainer
          v-else
          :max-height="isMobileVariant ? '264px' : '248px'"
          :class="isMobileVariant ? 'p-1.5' : undefined"
          available-height-var="--reka-popover-content-available-height"
        >
          <div
            v-if="filteredIngredients.length === 0"
            class="px-3 py-3 text-center text-sm text-muted-foreground"
          >
            Keine passende Zutat gefunden.
          </div>

          <div
            v-for="(ing, listIndex) in filteredIngredients"
            :key="ing.index"
            :ref="el => { menuRowRefs[ing.index] = el as HTMLElement | null }"
            role="button"
            tabindex="0"
            :class="cn(
              'flex cursor-pointer items-center justify-between text-sm transition-colors hover:bg-secondary',
              isMobileVariant ? 'min-h-[50px] gap-2.5 rounded-lg px-3 py-2' : 'gap-2 rounded-md px-2 py-1.5',
              (selectedIngredientIndex === ing.index || highlightedIndex === listIndex) && 'bg-secondary',
            )"
            @mouseenter="highlightedIndex = listIndex"
            @click="selectIngredient(ing.index)"
            @keydown.enter.prevent="selectIngredient(ing.index)"
            @keydown.down.prevent="moveHighlight(1)"
            @keydown.up.prevent="moveHighlight(-1)"
            @keydown.escape.prevent.stop="closeAndFocusEditor()"
          >
            <div :class="cn('flex min-w-0 flex-1 items-center', isMobileVariant ? 'gap-2.5' : 'gap-2')">
              <span
                :class="cn(
                  'flex shrink-0 items-center justify-center rounded-full border bg-background',
                  isMobileVariant ? 'size-[18px]' : 'size-4',
                  selectedIngredientIndex === ing.index
                    ? [isMobileVariant ? 'border-[5px]' : 'border-4', 'border-primary']
                    : isMobileVariant ? 'border-[1.5px] border-muted-foreground' : 'border-border',
                )"
              />

              <span
                :class="cn(
                  'text-foreground',
                  isMobileVariant ? 'line-clamp-2 leading-[18px]' : 'truncate',
                  isMobileVariant && selectedIngredientIndex === ing.index && 'font-semibold',
                )"
              >
                {{ ing.name }}
              </span>
            </div>

            <span
              v-if="isMobileVariant"
              class="shrink-0 text-[13px] leading-[18px] tabular-nums text-foreground"
            >
              {{ ing.amount ? `${formatAmount(ing.amount)} ${ing.unit}` : '' }}
            </span>

            <div
              v-else
              class="flex shrink-0 items-center gap-2"
              @click.stop
            >
              <Input
                :ref="el => setAmountInputRef(ing.index, el)"
                v-model.number="draftAmounts[ing.index]"
                type="number"
                min="0"
                step="any"
                placeholder="0"
                aria-label="Menge für Schritt"
                class="h-7 w-16 text-right text-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                @keydown.down.prevent.stop="moveHighlight(1)"
                @keydown.up.prevent.stop="moveHighlight(-1)"
                @keydown.escape.prevent.stop="closeAndFocusEditor()"
                @keydown.enter.prevent.stop="selectIngredient(ing.index)"
              />

              <span class="w-20 truncate text-xs text-muted-foreground">
                von {{ formatAmount(ing.amount ?? 0) }} {{ ing.unit }}
              </span>
            </div>
          </div>
        </MenuScrollContainer>
      </PopoverContent>
    </Popover>

    <p
      v-if="isMobileVariant && usedIngredientCount > 0"
      class="text-xs leading-[17px] text-muted-foreground"
    >
      {{ usedIngredientCount }} {{ usedIngredientCount === 1 ? 'Zutat' : 'Zutaten' }} verknüpft
    </p>
  </div>
</template>
