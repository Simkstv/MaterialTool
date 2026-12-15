<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Plus, Trash2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'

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

const props = withDefaults(
  defineProps<{
    stepNumber: number
    step: RecipeStep
    ingredients: RecipeIngredientRef[]
    canRemove?: boolean
  }>(),
  {
    canRemove: false,
  },
)

const emit = defineEmits<{
  'update:title': [title: string]
  'update:segments': [segments: StepSegment[]]
  remove: []
}>()

const editorRef = ref<HTMLDivElement | null>(null)
const isFocused = ref(false)
const popoverOpen = ref(false)
const searchQuery = ref('')
const editingPillEl = ref<HTMLElement | null>(null)
const selectedIngredientIndex = ref<number | null>(null)
const draftAmounts = ref<Record<number, number | undefined>>({})
const savedRange = ref<Range | null>(null)
const mentionRange = ref<Range | null>(null)
const anchorStyle = ref({ top: '0px', left: '0px', width: '0px', height: '0px' })
const hintStyle = ref({ top: '0px', left: '0px' })
const highlightedIndex = ref<number | null>(null)
const amountInputRefs = ref<Record<number, HTMLInputElement | null>>({})

const validIngredients = computed(() =>
  props.ingredients
    .map((item, index) => ({ ...item, index }))
    .filter(item => item.name.trim().length > 0),
)

const filteredIngredients = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return validIngredients.value
  return validIngredients.value.filter(item =>
    item.name.toLowerCase().includes(q),
  )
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

function getIngredientLabel(ingredientIndex: number, amount: number) {
  const ing = props.ingredients[ingredientIndex]
  if (!ing) return `${amount} Zutat`
  return `${amount} ${ing.unit} ${ing.name}`.trim()
}

function createPillElement(ingredientIndex: number, amount: number, isOpen = false) {
  const pill = document.createElement('span')
  pill.contentEditable = 'false'
  pill.dataset.ingredientIndex = String(ingredientIndex)
  pill.dataset.amount = String(amount)
  pill.className = [
    'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 mx-0.5',
    'bg-[#e6f7ed] text-[#193b2d] text-sm font-medium leading-5',
    'cursor-pointer select-none align-baseline transition-colors hover:bg-[#d7f2e2]',
  ].join(' ')

  const textSpan = document.createElement('span')
  textSpan.textContent = getIngredientLabel(ingredientIndex, amount)
  pill.appendChild(textSpan)

  const iconSpan = document.createElement('span')
  iconSpan.className = 'inline-flex size-3.5 items-center justify-center'
  iconSpan.innerHTML = isOpen
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="size-3.5"><path d="m18 15-6-6-6 6"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="size-3.5"><path d="m6 9 6 6 6-6"/></svg>'
  pill.appendChild(iconSpan)

  return pill
}

function renderSegmentsToDom() {
  const el = editorRef.value
  if (!el) return

  el.innerHTML = ''
  for (const segment of props.step.segments) {
    if (segment.type === 'text') {
      if (segment.text) {
        el.appendChild(document.createTextNode(segment.text))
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
  el.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? ''
      if (text) {
        segments.push({ id: createSegmentId(), type: 'text', text })
      }
    } else if (node instanceof HTMLElement) {
      if (node.dataset.ingredientIndex !== undefined) {
        segments.push({
          id: createSegmentId(),
          type: 'ingredient',
          ingredientIndex: Number(node.dataset.ingredientIndex),
          amount: Number(node.dataset.amount ?? 0),
        })
      } else {
        const text = node.innerText || node.textContent || ''
        if (text) {
          segments.push({ id: createSegmentId(), type: 'text', text })
        }
      }
    }
  })

  emit('update:segments', segments)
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

function detectAtMention() {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return

  const range = selection.getRangeAt(0)
  if (!range.collapsed || !editorRef.value?.contains(range.startContainer)) return

  if (range.startContainer.nodeType !== Node.TEXT_NODE) {
    if (mentionRange.value) {
      mentionRange.value = null
      popoverOpen.value = false
    }
    return
  }

  const textNode = range.startContainer as Text
  const beforeCaret = (textNode.textContent ?? '').slice(0, range.startOffset)
  const match = beforeCaret.match(/@([^\s@]*)$/)

  if (match) {
    const startOffset = range.startOffset - match[0].length
    const mRange = document.createRange()
    mRange.setStart(textNode, startOffset)
    mRange.setEnd(textNode, range.startOffset)
    mentionRange.value = mRange
    savedRange.value = range.cloneRange()
    editingPillEl.value = null
    selectedIngredientIndex.value = null
    searchQuery.value = match[1] ?? ''
    highlightedIndex.value = null
    initDraftAmounts()
    updateAnchorFromRect(mRange.getBoundingClientRect())
    if (!searchQuery.value) {
      updateHintFromRange(mRange)
    }
    popoverOpen.value = true
  } else if (mentionRange.value) {
    mentionRange.value = null
    popoverOpen.value = false
  }
}

function handleEditorInput() {
  saveCaretRange()
  syncDomToSegments()
  detectAtMention()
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

function selectIngredient(ingredientIndex: number) {
  const el = editorRef.value
  if (!el) return

  const amount = Math.max(
    0,
    Number(draftAmounts.value[ingredientIndex] ?? props.ingredients[ingredientIndex]?.amount ?? 1),
  )

  if (editingPillEl.value && el.contains(editingPillEl.value)) {
    const updatedPill = createPillElement(ingredientIndex, amount, false)
    editingPillEl.value.replaceWith(updatedPill)
    editingPillEl.value = null
    popoverOpen.value = false
    syncDomToSegments()
    return
  }

  const newPill = createPillElement(ingredientIndex, amount, false)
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
    if (input) {
      const row = input.closest<HTMLElement>('[role="button"]') ?? input
      if (listIndex === 0) {
        row.scrollIntoView({ block: 'start' })
      } else if (listIndex === filteredIngredients.value.length - 1) {
        row.scrollIntoView({ block: 'end' })
      } else {
        row.scrollIntoView({ block: 'nearest' })
      }
      input.focus()
      input.select()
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

  if (event.key === 'ArrowDown' && filteredIngredients.value.length > 0) {
    event.preventDefault()
    focusMenuItem(0)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeAndFocusEditor()
  }
}

watch(popoverOpen, (isOpen) => {
  if (!isOpen) {
    highlightedIndex.value = null
  }
})

watch(
  () => props.ingredients,
  () => {
    const el = editorRef.value
    if (!el) return
    el.querySelectorAll<HTMLElement>('[data-ingredient-index]').forEach((pill) => {
      const idx = Number(pill.dataset.ingredientIndex)
      const amt = Number(pill.dataset.amount ?? 0)
      const textSpan = pill.querySelector('span')
      if (textSpan) {
        textSpan.textContent = getIngredientLabel(idx, amt)
      }
    })
  },
  { deep: true },
)

onMounted(() => {
  renderSegmentsToDom()
})
</script>

<template>
  <div class="flex flex-col gap-2">
    <!-- Step Header -->
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
        >
          {{ stepNumber }}
        </span>

        <input
          :value="step.title"
          type="text"
          aria-label="Schritt-Titel"
          placeholder="Schritt-Titel ..."
          class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground"
          @input="emit('update:title', ($event.target as HTMLInputElement).value)"
        />
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <span
          v-if="usedIngredientCount > 0"
          class="text-xs text-muted-foreground"
        >
          {{ usedIngredientCount }} {{ usedIngredientCount === 1 ? 'Zutat' : 'Zutaten' }}
        </span>

        <Button
          v-if="canRemove"
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Schritt entfernen"
          class="text-muted-foreground hover:text-destructive"
          @click="emit('remove')"
        >
          <Trash2 class="size-3.5" />
        </Button>
      </div>
    </div>

    <!-- Step Editor Box + Popover -->
    <Popover v-model:open="popoverOpen">
      <div
        class="relative flex min-h-[140px] flex-col justify-between gap-3 rounded-lg border bg-background p-3 transition-shadow focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-3"
      >
        <div class="relative min-h-[84px]">
          <PopoverAnchor
            class="pointer-events-none absolute"
            :style="anchorStyle"
          />

          <span
            v-if="isEmpty"
            class="pointer-events-none absolute inset-0 text-sm leading-7 text-muted-foreground"
          >
            Beschreibung hinzufügen ...
          </span>

          <span
            v-if="popoverOpen && mentionRange && !searchQuery"
            class="pointer-events-none absolute text-sm italic leading-none text-muted-foreground"
            :style="{
              top: hintStyle.top,
              left: hintStyle.left,
            }"
          >
            Im Menü suchen
          </span>

          <div
            ref="editorRef"
            contenteditable="true"
            role="textbox"
            aria-multiline="true"
            :aria-label="`Beschreibung für ${step.title || `Schritt ${stepNumber}`}`"
            class="min-h-[84px] w-full text-sm leading-7 text-foreground outline-none"
            @focus="isFocused = true"
            @blur="isFocused = false; saveCaretRange()"
            @input="handleEditorInput"
            @keydown="handleEditorKeydown"
            @keyup="saveCaretRange"
            @click="handleEditorClick"
          />
        </div>

        <div class="flex items-center justify-end gap-2">
          <span class="text-xs text-muted-foreground">
            @ auf Tastatur oder
          </span>

          <Button
            type="button"
            variant="outline"
            size="xs"
            @mousedown.prevent
            @click="openFromButton"
          >
            <Plus class="size-3.5" />
            Zutat hinzufügen
          </Button>
        </div>
      </div>

      <PopoverContent
        align="start"
        side="bottom"
        :side-offset="6"
        class="w-[340px] overflow-hidden p-0"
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
          max-height="248px"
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
            role="button"
            tabindex="0"
            class="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-secondary"
            :class="{
              'bg-secondary': selectedIngredientIndex === ing.index || highlightedIndex === listIndex,
            }"
            @mouseenter="highlightedIndex = listIndex"
            @click="selectIngredient(ing.index)"
            @keydown.enter.prevent="selectIngredient(ing.index)"
          >
            <div class="flex min-w-0 flex-1 items-center gap-2">
              <span
                class="flex size-4 shrink-0 items-center justify-center rounded-full border"
                :class="selectedIngredientIndex === ing.index
                  ? 'border-4 border-primary bg-background'
                  : 'border-border bg-background'"
              />

              <span class="truncate text-foreground">
                {{ ing.name }}
              </span>
            </div>

            <div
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
                von {{ ing.amount ?? 0 }} {{ ing.unit }}
              </span>
            </div>
          </div>
        </MenuScrollContainer>
      </PopoverContent>
    </Popover>
  </div>
</template>
