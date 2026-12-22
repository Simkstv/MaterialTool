<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import {
  ArrowRightToLine,
  Bold,
  Calendar,
  Check,
  ChevronDown,
  CookingPot,
  Copy,
  Ellipsis,
  Eye,
  FileText,
  Flag,
  Italic,
  Link2,
  List,
  ListOrdered,
  LoaderCircle,
  Package,
  Plus,
  Rocket,
  Tag,
  Tent,
  Trash2,
  Underline,
  Users,
  Utensils,
  UtensilsCrossed,
  Wifi,
  X,
} from '@lucide/vue'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
import RecipeIngredientsList from '@/components/cookbook/RecipeIngredientsList.vue'
import RecipeDetailModal from '@/components/cookbook/modals/RecipeDetailModal.vue'
import { createRecipeFromModalData } from '@/composables/useRecipes'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import RowRemoveButton from '@/components/common/RowRemoveButton.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import PersonTag from '@/components/common/PersonTag.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { formatFileSize, formatMinutes } from '@/lib/format'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import { needsSpaceBeforeSegment, scaleIngredientAmount, splitStepTextMetrics } from '@/lib/recipeFormatting'
import { cn } from '@/lib/utils'
import type { PlanerBlockType } from './PlanerBlock.vue'
import PlanerAttachments, { type PlanerAttachment } from './PlanerAttachments.vue'
import PlanerDateTimeRange from './PlanerDateTimeRange.vue'
import PlanerPeopleList from './PlanerPeopleList.vue'
import PlanerRecipePicker from './PlanerRecipePicker.vue'
import {
  PLANER_BLOCK_TYPES,
  PLANER_PEOPLE,
  resolvePlanerPerson,
  usePlanerRecipes,
  type PersonOption,
  type PlanerDayOption,
  type RecipeOption,
} from './planerConfig'

export type { PlanerAttachment }

export interface PlanerBlockMaterial {
  id: string
  name: string
  amount: number
  category: string
  catalogId?: string
  maxAvailable?: number
}

export interface PlanerDrawerBlock {
  id: string
  dayId: string
  title: string
  startMinutes: number
  endMinutes: number
  type: PlanerBlockType
  people: string[]
  recipeId?: string
  recipeName?: string
  recipeIds?: string[]
  notesHtml?: string
  attachments?: PlanerAttachment[]
  materials?: PlanerBlockMaterial[]
}

interface MaterialCatalogItem {
  id: string
  name: string
  unit: string
  category: string
  /** Freie Stückzahl im gesamten Aktionszeitraum (nicht nur am Block-Tag). */
  available: number
  /** True, wenn das Material im gesamten Aktionszeitraum anderweitig belegt ist. */
  blocked?: boolean
}

export interface MaterialAvailabilityQuery {
  actionStartDate: string
  actionEndDate: string
  excludeActionId?: string
}

const props = defineProps<{
  block: PlanerDrawerBlock | null
  days: PlanerDayOption[]
  subtitle?: string
  /**
   * Gesamter Zeitraum der Aktion (ISO-Daten `YYYY-MM-DD`).
   * Wird für die Material-Verfügbarkeitsprüfung genutzt, damit Belegungen
   * über die gesamte Aktion hinweg (nicht nur am Tag des Blocks) erkannt werden.
   */
  actionDateRange?: { start: string; end: string }
  actionId?: string
  /** Teilnehmeranzahl der Aktion, auf die Rezepte automatisch skaliert werden. */
  // TODO(backend): Teilnehmeranzahl aus Aktionsdaten übergeben (später aus Anmeldungen berechnet)
  participantCount?: number
}>()

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  update: [payload: PlanerDrawerBlock]
  delete: [id: string]
  duplicate: [id: string]
}>()

const ACCEPTED_FILES = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.txt'
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024

// TODO(backend): Platzhalter-Materialliste inkl. Verfügbarkeit später über Lager-/Buchungs-API laden
// TODO(backend): Durch API-Abfrage gegen den gesamten Aktionszeitraum ersetzen:
// `materialAvailabilityQuery` (actionStartDate..actionEndDate, excludeActionId).
// Belegungen durch andere Aktionen in diesem Zeitraum setzen `blocked: true`
// und reduzieren `available`. Buchungen innerhalb derselben Aktion dürfen nur
// gegen die Gesamtmenge gegengerechnet werden (nicht pauschal blockieren).
const materialAvailabilityQuery = computed<MaterialAvailabilityQuery | null>(() => {
  if (!props.actionDateRange?.start || !props.actionDateRange?.end) return null
  return {
    actionStartDate: props.actionDateRange.start,
    actionEndDate: props.actionDateRange.end,
    excludeActionId: props.actionId,
  }
})

const materialCatalog: MaterialCatalogItem[] = [
  { id: 'seil-sisal', name: 'Seile (10m) — Sisal', unit: 'Stk.', category: 'Zelte', available: 12 },
  { id: 'heringe-stahl', name: 'Heringe (Stahl)', unit: 'Stk.', category: 'Zelte', available: 24 },
  { id: 'erste-hilfe', name: 'Erste-Hilfe-Set', unit: 'Stk.', category: 'Orga', available: 1 },
  { id: 'jurtenstangen', name: 'Jurtenstangen', unit: 'Stk.', category: 'Zelte', available: 0, blocked: true },
  { id: 'abspannseil', name: 'Abspannseil Kothe', unit: 'Stk.', category: 'Zelte', available: 20 },
  { id: 'jurtenplane', name: 'Jurtenplane', unit: 'Stk.', category: 'Zelte', available: 4 },
  { id: 'flatterband', name: 'Flatterband rot', unit: 'Roll.', category: 'Orga', available: 6 },
  { id: 'walkie-talkies', name: 'Walkie-Talkies', unit: 'Stk.', category: 'Technik', available: 6 },
]

const materialCategories = [
  { label: 'Zelte', icon: Tent },
  { label: 'Orga', icon: Flag },
  { label: 'Technik', icon: Wifi },
  { label: 'Küche', icon: Utensils },
  { label: 'Sonstiges', icon: Package },
] as const

function getMaterialCategoryIcon(label: string) {
  return materialCategories.find(c => c.label === label)?.icon ?? Tag
}

const { recipes: availableRecipes, addRecipe } = usePlanerRecipes()

const activeTab = ref<'overview' | 'material' | 'recipe'>('overview')
const dateTimePopoverOpen = ref(false)
const dayPickerOpen = ref(false)
const peopleOpen = ref(false)
const personQuery = ref('')
const deleteDialogOpen = ref(false)
const moreMenuOpen = ref(false)
const copyFeedback = ref(false)
const recipeModalOpen = ref(false)
const recipeDetailModalOpen = ref(false)
const detailRecipe = ref<RecipeOption | null>(null)
const openEyeTooltipId = ref<string | null>(null)
const suppressEyeTooltip = ref(false)
let suppressEyeTooltipTimer: ReturnType<typeof setTimeout> | null = null
const recipeOpen = ref(false)
const recipeQuery = ref('')
const expandedRecipeIds = reactive<Record<string, boolean>>({})
const notesEditorRef = ref<HTMLDivElement | null>(null)
const scrollAreaRef = ref<{ $el?: HTMLElement } | null>(null)
const titleAnchorRef = ref<HTMLElement | null>(null)
const drawerHeaderRef = ref<HTMLElement | null>(null)
const tabNavRef = ref<HTMLElement | null>(null)
const tabContentMinHeight = ref(0)
const isTitleHidden = ref(false)
let titleObserver: IntersectionObserver | null = null
let layoutObserver: ResizeObserver | null = null
const noteLinkPopoverOpen = ref(false)
const noteLinkUrl = ref('')
const noteLinkText = ref('')
const noteLinkError = ref('')
let savedNoteRange: Range | null = null
const noteFormats = reactive({
  bold: false,
  italic: false,
  underline: false,
  unorderedList: false,
  orderedList: false,
  link: false,
})
const saveState = ref<'idle' | 'saving' | 'saved'>('idle')
let saveFeedbackTimer: ReturnType<typeof setTimeout> | null = null

// Local editable mirror of active block for instant live editing
const draft = ref<PlanerDrawerBlock | null>(null)
const activeMaterialRowId = ref<string | null>(null)
const highlightedMaterialIndex = ref(-1)
const materialListRef = ref<{ isDragging?: boolean } | null>(null)
const isDraggingMaterial = ref(false)
const materialNameInputRefs = new Map<string, HTMLInputElement>()
const materialAmountInputRefs = new Map<string, HTMLInputElement>()
const materialAnchorRefs = new Map<string, HTMLElement>()

function createEmptyMaterial(): PlanerBlockMaterial {
  return {
    id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    amount: 1,
    category: '',
  }
}

function setMaterialNameRef(id: string, el: unknown) {
  const input = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLInputElement | null)
  if (input instanceof HTMLInputElement) materialNameInputRefs.set(id, input)
  else materialNameInputRefs.delete(id)
}

function setMaterialAmountRef(id: string, el: unknown) {
  const input = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLInputElement | null)
  if (input instanceof HTMLInputElement) materialAmountInputRefs.set(id, input)
  else materialAmountInputRefs.delete(id)
}

function setMaterialAnchorRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) materialAnchorRefs.set(id, el)
  else materialAnchorRefs.delete(id)
}

const filledMaterialsCount = computed(() =>
  (draft.value?.materials ?? []).filter(m => m.name.trim().length > 0).length,
)

const createdObjectUrls = new Set<string>()
let emitUpdateTimer: ReturnType<typeof setTimeout> | null = null

function clearEmitUpdateTimer() {
  if (emitUpdateTimer) {
    clearTimeout(emitUpdateTimer)
    emitUpdateTimer = null
  }
}

function flushEmitUpdate() {
  if (!emitUpdateTimer) return
  clearEmitUpdateTimer()
  emitUpdate()
}

function clearSaveFeedbackTimer() {
  if (saveFeedbackTimer) {
    clearTimeout(saveFeedbackTimer)
    saveFeedbackTimer = null
  }
}

function scheduleEmitUpdate(delayMs = 150) {
  clearEmitUpdateTimer()
  clearSaveFeedbackTimer()
  saveState.value = 'saving'
  emitUpdateTimer = setTimeout(() => {
    emitUpdateTimer = null
    emitUpdate()
  }, delayMs)
}

function disconnectTitleObserver() {
  if (titleObserver) {
    titleObserver.disconnect()
    titleObserver = null
  }
}

function disconnectLayoutObserver() {
  if (layoutObserver) {
    layoutObserver.disconnect()
    layoutObserver = null
  }
}

function getScrollViewport(): HTMLElement | null {
  const el = scrollAreaRef.value?.$el
  if (!(el instanceof HTMLElement)) return null
  return el.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')
}

function updateTabContentMinHeight() {
  const viewport = getScrollViewport()
  if (!viewport) {
    tabContentMinHeight.value = 0
    return
  }
  const navHeight = tabNavRef.value?.offsetHeight ?? 0
  tabContentMinHeight.value = Math.max(0, Math.floor(viewport.clientHeight - navHeight))
}

function setupLayoutObserver() {
  disconnectLayoutObserver()
  if (!open.value) {
    tabContentMinHeight.value = 0
    return
  }
  const viewport = getScrollViewport()
  if (!viewport) return
  updateTabContentMinHeight()
  layoutObserver = new ResizeObserver(() => {
    updateTabContentMinHeight()
  })
  layoutObserver.observe(viewport)
  if (tabNavRef.value) {
    layoutObserver.observe(tabNavRef.value)
  }
}

function setupTitleObserver() {
  disconnectTitleObserver()
  if (!open.value || !titleAnchorRef.value) {
    isTitleHidden.value = false
    return
  }
  const root = getScrollViewport()
  if (!root) {
    isTitleHidden.value = false
    return
  }
  titleObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0]
      if (!entry) return
      isTitleHidden.value = !entry.isIntersecting
    },
    { root, threshold: 0 },
  )
  titleObserver.observe(titleAnchorRef.value)
}

const tabContentStyle = computed(() =>
  tabContentMinHeight.value > 0
    ? { minHeight: `${tabContentMinHeight.value}px` }
    : undefined,
)

onMounted(() => {
  document.addEventListener('selectionchange', syncNoteFormats)
})

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', syncNoteFormats)
  disconnectTitleObserver()
  disconnectLayoutObserver()
  flushEmitUpdate()
  clearSaveFeedbackTimer()
  if (suppressEyeTooltipTimer) {
    clearTimeout(suppressEyeTooltipTimer)
    suppressEyeTooltipTimer = null
  }
  for (const url of createdObjectUrls) {
    URL.revokeObjectURL(url)
  }
  createdObjectUrls.clear()
})

watch(
  [() => open.value, scrollAreaRef, titleAnchorRef, tabNavRef],
  () => {
    nextTick(() => {
      setupTitleObserver()
      setupLayoutObserver()
    })
  },
  { flush: 'post' },
)

watch(activeTab, () => {
  const viewport = getScrollViewport()
  const stickyThreshold = drawerHeaderRef.value?.offsetHeight ?? 0
  if (!viewport || viewport.scrollTop <= stickyThreshold) return
  nextTick(() => {
    updateTabContentMinHeight()
    viewport.scrollTop = stickyThreshold
  })
})

watch(
  [() => open.value, () => props.block?.id],
  ([isOpen, blockId], prev) => {
    if (prev && isOpen !== prev[0] && !isOpen) {
      flushEmitUpdate()
    }
    if (!isOpen || !props.block) return
    if (prev && isOpen === prev[0] && blockId === prev[1]) return
    if (prev && blockId !== prev[1]) {
      flushEmitUpdate()
    }
    draft.value = {
      ...props.block,
      people: [...props.block.people],
      recipeIds: props.block.recipeIds?.length
        ? [...props.block.recipeIds]
        : (props.block.recipeId ? [props.block.recipeId] : []),
      attachments: [...(props.block.attachments ?? [])],
      materials: (props.block.materials?.length ?? 0) > 0
        ? props.block.materials!.map(m => ({ ...m }))
        : [createEmptyMaterial()],
      notesHtml: props.block.notesHtml ?? '',
    }
    activeTab.value = draft.value.type === 'Essen' ? 'recipe' : 'overview'
    personQuery.value = ''
    recipeOpen.value = false
    recipeQuery.value = ''
    detailRecipe.value = null
    for (const key of Object.keys(expandedRecipeIds)) {
      delete expandedRecipeIds[key]
    }
    activeMaterialRowId.value = null
    highlightedMaterialIndex.value = -1
    isDraggingMaterial.value = false
    clearSaveFeedbackTimer()
    saveState.value = 'idle'
    isTitleHidden.value = false
    nextTick(() => {
      const viewport = getScrollViewport()
      if (viewport) viewport.scrollTop = 0
      if (notesEditorRef.value) {
        notesEditorRef.value.innerHTML = draft.value?.notesHtml ?? ''
      }
      requestAnimationFrame(() => {
        if (!open.value) return
        setupTitleObserver()
        setupLayoutObserver()
      })
    })
  },
  { immediate: true },
)

watch(
  notesEditorRef,
  (el) => {
    if (el && draft.value) {
      el.innerHTML = draft.value.notesHtml ?? ''
    }
  },
)

function emitUpdate() {
  clearEmitUpdateTimer()
  if (!draft.value) return
  emit('update', {
    ...draft.value,
    people: [...draft.value.people],
    attachments: [...(draft.value.attachments ?? [])],
    materials: (draft.value.materials ?? []).map(m => ({ ...m })),
  })
  clearSaveFeedbackTimer()
  saveState.value = 'saved'
  saveFeedbackTimer = setTimeout(() => {
    saveFeedbackTimer = null
    saveState.value = 'idle'
  }, 1800)
}

const currentTypeMeta = computed(() => PLANER_BLOCK_TYPES[draft.value?.type ?? 'Programm'])

const formattedDateTimeSummary = computed(() => {
  if (!draft.value) return ''
  const day = props.days.find(d => d.id === draft.value!.dayId)
  const dayText = day ? `${day.label.slice(0, 2)}, ${day.date}` : ''
  const timeText = `${formatMinutes(draft.value.startMinutes)}–${formatMinutes(draft.value.endMinutes)}`
  return dayText ? `${dayText} · ${timeText}` : timeText
})

const fullDateTimeTitle = computed(() => {
  if (!draft.value) return undefined
  const day = props.days.find(d => d.id === draft.value!.dayId)
  const dayText = day ? `${day.label}, ${day.date}` : ''
  const timeText = `${formatMinutes(draft.value.startMinutes)}–${formatMinutes(draft.value.endMinutes)}`
  return `Zeitraum ändern: ${dayText ? `${dayText}, ` : ''}${timeText}`
})

function setBlockType(type: PlanerBlockType) {
  if (!draft.value) return
  draft.value.type = type
  if (type !== 'Essen' && activeTab.value === 'recipe') {
    activeTab.value = 'overview'
  }
  emitUpdate()
}

function handleTitleInput(event: Event) {
  if (!draft.value) return
  draft.value.title = (event.target as HTMLInputElement).value
  scheduleEmitUpdate()
}

// ── People helpers ──────────────────────────────────────
const filteredPeople = computed(() => {
  const q = personQuery.value.trim().toLowerCase()
  if (!q) return PLANER_PEOPLE
  return PLANER_PEOPLE.filter(p =>
    p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q),
  )
})

function isPersonSelected(person: PersonOption): boolean {
  if (!draft.value) return false
  return draft.value.people.includes(person.shortName) || draft.value.people.includes(person.name)
}

function togglePerson(person: PersonOption) {
  if (!draft.value) return
  if (isPersonSelected(person)) {
    draft.value.people = draft.value.people.filter(e => e !== person.shortName && e !== person.name)
  }
  else {
    draft.value.people = [...draft.value.people, person.shortName]
  }
  emitUpdate()
}

function removePerson(label: string) {
  if (!draft.value) return
  draft.value.people = draft.value.people.filter(e => e !== label)
  emitUpdate()
}

// ── Rich Text Notes helpers ─────────────────────────────
function handleNotesInput() {
  if (!draft.value || !notesEditorRef.value) return
  draft.value.notesHtml = notesEditorRef.value.innerHTML
  scheduleEmitUpdate()
}

function syncNoteFormats() {
  const editor = notesEditorRef.value
  const selection = window.getSelection()
  const isInside = Boolean(
    editor &&
    selection &&
    selection.rangeCount > 0 &&
    editor.contains(selection.anchorNode),
  )
  if (!isInside) {
    noteFormats.bold = false
    noteFormats.italic = false
    noteFormats.underline = false
    noteFormats.unorderedList = false
    noteFormats.orderedList = false
    noteFormats.link = false
    return
  }
  try {
    noteFormats.bold = document.queryCommandState('bold')
    noteFormats.italic = document.queryCommandState('italic')
    noteFormats.underline = document.queryCommandState('underline')
    noteFormats.unorderedList = document.queryCommandState('insertUnorderedList')
    noteFormats.orderedList = document.queryCommandState('insertOrderedList')
  }
  catch {
    // ignore browser queryCommandState errors
  }
  const anchorEl = selection?.anchorNode instanceof HTMLElement
    ? selection.anchorNode
    : selection?.anchorNode?.parentElement
  noteFormats.link = Boolean(anchorEl?.closest('a') && editor?.contains(anchorEl.closest('a')))
}

function execFormat(command: string) {
  notesEditorRef.value?.focus()
  document.execCommand(command, false)
  syncNoteFormats()
  handleNotesInput()
}

function resetNoteLinkForm() {
  noteLinkUrl.value = ''
  noteLinkText.value = ''
  noteLinkError.value = ''
  savedNoteRange = null
}

function captureNoteSelection() {
  const editor = notesEditorRef.value
  const selection = window.getSelection()
  if (!editor || !selection || selection.rangeCount === 0) {
    savedNoteRange = null
    noteLinkText.value = ''
    return
  }
  const range = selection.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) {
    savedNoteRange = null
    noteLinkText.value = ''
    return
  }
  savedNoteRange = range.cloneRange()
  noteLinkText.value = range.toString()
}

function handleNoteLinkOpenChange(isOpen: boolean) {
  if (isOpen) {
    if (!savedNoteRange) {
      captureNoteSelection()
    }
  }
  else {
    resetNoteLinkForm()
  }
}

function submitNoteLink() {
  let raw = noteLinkUrl.value.trim()
  if (!raw) {
    noteLinkError.value = 'Bitte einen Link einfügen.'
    return
  }
  if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`
  }

  try {
    // eslint-disable-next-line no-new
    new URL(raw)
  }
  catch {
    noteLinkError.value = 'Bitte eine gültige URL eingeben.'
    return
  }

  const editor = notesEditorRef.value
  if (!editor) return

  const linkLabel = noteLinkText.value.trim() || raw
  const rangeToRestore = savedNoteRange
  editor.focus()

  const selection = window.getSelection()
  if (selection && rangeToRestore && editor.contains(rangeToRestore.commonAncestorContainer)) {
    selection.removeAllRanges()
    selection.addRange(rangeToRestore)
    if (!rangeToRestore.collapsed) {
      document.execCommand('createLink', false, raw)
      const anchor = selection.anchorNode?.parentElement?.closest('a')
      if (anchor) {
        anchor.target = '_blank'
        anchor.rel = 'noopener noreferrer'
        if (noteLinkText.value.trim() && anchor.textContent !== noteLinkText.value.trim()) {
          anchor.textContent = noteLinkText.value.trim()
        }
      }
    }
    else {
      const anchor = document.createElement('a')
      anchor.href = raw
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer'
      anchor.textContent = linkLabel
      rangeToRestore.insertNode(anchor)
      rangeToRestore.setStartAfter(anchor)
      rangeToRestore.collapse(true)
      selection.removeAllRanges()
      selection.addRange(rangeToRestore)
    }
  }
  else {
    const anchor = document.createElement('a')
    anchor.href = raw
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
    anchor.textContent = linkLabel
    editor.appendChild(anchor)
  }

  handleNotesInput()
  noteLinkPopoverOpen.value = false
}

function handleNotesKeydown(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 'b') {
    event.preventDefault()
    event.stopPropagation()
    execFormat('bold')
  }
  else if (key === 'i') {
    event.preventDefault()
    event.stopPropagation()
    execFormat('italic')
  }
  else if (key === 'u') {
    event.preventDefault()
    event.stopPropagation()
    execFormat('underline')
  }
}

const isNotesEmpty = computed(() => {
  const html = draft.value?.notesHtml ?? ''
  if (/<(ul|ol|li)\b/i.test(html)) return false
  const stripped = html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
  return stripped.length === 0
})

// ── Attachments helpers ─────────────────────────────────
function addFiles(files: File[]) {
  if (!draft.value) return
  const next = [...(draft.value.attachments ?? [])]
  for (const file of files) {
    if (file.size > MAX_FILE_SIZE_BYTES) continue
    const ext = file.name.split('.').pop() ?? 'dat'
    const url = URL.createObjectURL(file)
    createdObjectUrls.add(url)
    next.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      ext,
      sizeLabel: formatFileSize(file.size),
      uploadedBy: 'Benjamin',
      url,
      isObjectUrl: true,
    })
  }
  draft.value.attachments = next
  emitUpdate()
}

function addLinkAttachment(attachment: PlanerAttachment) {
  if (!draft.value) return
  draft.value.attachments = [...(draft.value.attachments ?? []), attachment]
  emitUpdate()
}

function removeAttachment(id: string) {
  if (!draft.value) return
  const target = (draft.value.attachments ?? []).find(a => a.id === id)
  if (target?.isObjectUrl && target.url) {
    URL.revokeObjectURL(target.url)
    createdObjectUrls.delete(target.url)
  }
  draft.value.attachments = (draft.value.attachments ?? []).filter(a => a.id !== id)
  emitUpdate()
}

// ── Material helpers (matching RecipeModal.vue Zutaten UX) ──
const activeMaterialRow = computed(() =>
  (draft.value?.materials ?? []).find(m => m.id === activeMaterialRowId.value) ?? null,
)

const filteredCatalog = computed(() => {
  const q = (activeMaterialRow.value?.name ?? '').trim().toLowerCase()
  if (!q) return materialCatalog
  return materialCatalog.filter(item =>
    item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q),
  )
})

function openMaterialSuggestions(rowId: string) {
  activeMaterialRowId.value = rowId
  highlightedMaterialIndex.value = -1
}

function closeMaterialSuggestions() {
  activeMaterialRowId.value = null
  highlightedMaterialIndex.value = -1
}

function focusMaterialAmount(rowId: string) {
  nextTick(() => {
    const input = materialAmountInputRefs.get(rowId)
    input?.focus()
    input?.select()
  })
}

function focusMaterialName(rowId: string) {
  nextTick(() => {
    materialNameInputRefs.get(rowId)?.focus()
  })
}

function selectCatalogMaterialForRow(row: PlanerBlockMaterial, item: MaterialCatalogItem) {
  if (item.blocked) return
  row.name = item.name
  row.category = item.category
  row.catalogId = item.id
  row.maxAvailable = item.available
  row.amount = Math.min(Math.max(1, row.amount || 1), item.available)
  closeMaterialSuggestions()
  emitUpdate()
  focusMaterialAmount(row.id)
}

function handleMaterialNameInput(row: PlanerBlockMaterial) {
  if (row.catalogId) {
    const cat = materialCatalog.find(c => c.id === row.catalogId)
    if (!cat || cat.name !== row.name) {
      row.catalogId = undefined
      row.maxAvailable = undefined
    }
  }
  openMaterialSuggestions(row.id)
  scheduleEmitUpdate()
}

function getMaterialCompletionSuffix(row: PlanerBlockMaterial): string {
  if (activeMaterialRowId.value !== row.id || isDraggingMaterial.value) return ''
  const typed = row.name
  if (!typed.trim()) return ''
  const top = filteredCatalog.value.find(
    item => !item.blocked && item.name.toLowerCase().startsWith(typed.toLowerCase()),
  )
  if (!top) return ''
  return top.name.slice(typed.length)
}

function handleMaterialNameKeydown(row: PlanerBlockMaterial, event: KeyboardEvent) {
  const list = filteredCatalog.value

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (activeMaterialRowId.value !== row.id) openMaterialSuggestions(row.id)
    if (list.length === 0) return
    let idx = highlightedMaterialIndex.value
    for (let step = 0; step < list.length; step++) {
      idx = (idx + 1) % list.length
      if (!list[idx]?.blocked) {
        highlightedMaterialIndex.value = idx
        break
      }
    }
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (list.length === 0) return
    let idx = highlightedMaterialIndex.value <= 0 ? list.length : highlightedMaterialIndex.value
    for (let step = 0; step < list.length; step++) {
      idx = (idx - 1 + list.length) % list.length
      if (!list[idx]?.blocked) {
        highlightedMaterialIndex.value = idx
        break
      }
    }
    return
  }

  if (event.key === 'Escape' && activeMaterialRowId.value === row.id) {
    event.preventDefault()
    event.stopPropagation()
    closeMaterialSuggestions()
    return
  }

  if (event.key === 'Tab' && getMaterialCompletionSuffix(row)) {
    const top = list.find(
      item => !item.blocked && item.name.toLowerCase().startsWith(row.name.toLowerCase()),
    )
    if (top) {
      event.preventDefault()
      selectCatalogMaterialForRow(row, top)
    }
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    const highlighted = highlightedMaterialIndex.value >= 0 ? list[highlightedMaterialIndex.value] : undefined
    if (highlighted && !highlighted.blocked) {
      selectCatalogMaterialForRow(row, highlighted)
      return
    }
    const inlineMatch = row.name.trim()
      ? list.find(item => !item.blocked && item.name.toLowerCase().startsWith(row.name.toLowerCase()))
      : undefined
    if (inlineMatch) {
      selectCatalogMaterialForRow(row, inlineMatch)
      return
    }
    closeMaterialSuggestions()
    focusMaterialAmount(row.id)
  }
}

function addMaterialRow() {
  if (!draft.value) return
  const next = createEmptyMaterial()
  draft.value.materials = [...(draft.value.materials ?? []), next]
  emitUpdate()
  focusMaterialName(next.id)
}

function handleMaterialAmountEnter(index: number) {
  if (!draft.value?.materials) return
  const nextRow = draft.value.materials[index + 1]
  if (nextRow) {
    focusMaterialName(nextRow.id)
    return
  }
  addMaterialRow()
}

function removeMaterial(id: string) {
  if (!draft.value) return
  const remaining = (draft.value.materials ?? []).filter(m => m.id !== id)
  draft.value.materials = remaining.length > 0 ? remaining : [createEmptyMaterial()]
  emitUpdate()
}

function updateMaterialAmount(item: PlanerBlockMaterial, raw: string | number) {
  const num = Math.max(1, Number.parseInt(String(raw), 10) || 1)
  item.amount = item.maxAvailable !== undefined ? Math.min(num, item.maxAvailable) : num
  emitUpdate()
}

function setMaterialCategory(item: PlanerBlockMaterial, category: string) {
  item.category = category
  emitUpdate()
}

function moveMaterial(fromIndex: number, toIndex: number) {
  if (!draft.value?.materials) return
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return
  if (fromIndex >= draft.value.materials.length || toIndex >= draft.value.materials.length) return
  const next = [...draft.value.materials]
  const [moved] = next.splice(fromIndex, 1)
  if (!moved) return
  next.splice(toIndex, 0, moved)
  draft.value.materials = next
  emitUpdate()
}

// ── Recipe helpers ──────────────────────────────────────
const draftRecipeIds = computed<string[]>(() => {
  if (!draft.value) return []
  if (draft.value.recipeIds?.length) return draft.value.recipeIds
  return draft.value.recipeId ? [draft.value.recipeId] : []
})

const selectedRecipes = computed<RecipeOption[]>(() =>
  draftRecipeIds.value
    .map(id => availableRecipes.value.find(r => r.id === id))
    .filter((r): r is RecipeOption => Boolean(r)),
)

const targetPortions = computed(() => props.participantCount ?? 42)

function getRecipeTags(recipe: RecipeOption): string[] {
  return (recipe.diet ?? '')
    .split('·')
    .map(tag => tag.trim())
    .filter(Boolean)
}

function getScaledRecipeIngredients(recipe: RecipeOption) {
  const base = recipe.portions
  if (!base || base <= 0 || base === targetPortions.value) return recipe.ingredients
  const factor = targetPortions.value / base
  return recipe.ingredients.map(item => ({
    ...item,
    amount: scaleIngredientAmount(item.amount, factor),
  }))
}

function getRecipeScalingTitle(recipe: RecipeOption): string | undefined {
  const base = recipe.portions
  if (!base || base <= 0) return undefined
  const factor = targetPortions.value / base
  const formatted = factor.toLocaleString('de-DE', {
    minimumFractionDigits: factor % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  })
  return `Hochgerechnet von ${base} auf ${targetPortions.value} Portionen (${formatted}×)`
}

function syncDraftRecipes(nextIds: string[]) {
  if (!draft.value) return
  const uniqueIds = Array.from(new Set(nextIds))
  const resolved = uniqueIds
    .map(id => availableRecipes.value.find(r => r.id === id))
    .filter((r): r is RecipeOption => Boolean(r))
  draft.value.recipeIds = uniqueIds
  draft.value.recipeId = uniqueIds[0]
  draft.value.recipeName = resolved.length > 0
    ? resolved.map(r => r.name).join(', ')
    : undefined
  emitUpdate()
}

function toggleRecipe(recipe: RecipeOption) {
  const current = draftRecipeIds.value
  if (current.includes(recipe.id)) {
    syncDraftRecipes(current.filter(id => id !== recipe.id))
  }
  else {
    syncDraftRecipes([...current, recipe.id])
  }
}

function removeRecipe(recipeId: string) {
  const blockId = draft.value?.id
  const current = draftRecipeIds.value
  const removedIndex = current.indexOf(recipeId)
  const removedRecipe = availableRecipes.value.find(r => r.id === recipeId)

  delete expandedRecipeIds[recipeId]
  syncDraftRecipes(current.filter(id => id !== recipeId))

  if (blockId && removedRecipe) {
    toast(`${removedRecipe.name} wurde vom Termin entfernt.`, {
      action: {
        label: 'Rückgängig',
        onClick: () => {
          if (draft.value?.id !== blockId) return
          const existing = draftRecipeIds.value
          if (existing.includes(recipeId)) return
          const next = [...existing]
          const insertAt = removedIndex >= 0 ? Math.min(removedIndex, next.length) : next.length
          next.splice(insertAt, 0, recipeId)
          syncDraftRecipes(next)
        },
      },
    })
  }
}

function handleEyeTooltipOpenChange(recipeId: string, isOpen: boolean) {
  if (isOpen && suppressEyeTooltip.value) return
  if (isOpen) {
    openEyeTooltipId.value = recipeId
  }
  else if (openEyeTooltipId.value === recipeId) {
    openEyeTooltipId.value = null
  }
}

function openRecipeDetail(recipe: RecipeOption) {
  if (suppressEyeTooltipTimer) {
    clearTimeout(suppressEyeTooltipTimer)
    suppressEyeTooltipTimer = null
  }
  openEyeTooltipId.value = null
  suppressEyeTooltip.value = true
  detailRecipe.value = recipe
  recipeDetailModalOpen.value = true
}

watch(recipeDetailModalOpen, (isOpen, wasOpen) => {
  if (wasOpen && !isOpen) {
    openEyeTooltipId.value = null
    suppressEyeTooltip.value = true
    if (suppressEyeTooltipTimer) clearTimeout(suppressEyeTooltipTimer)
    suppressEyeTooltipTimer = setTimeout(() => {
      suppressEyeTooltip.value = false
      suppressEyeTooltipTimer = null
    }, 250)
  }
})

function setRecipeExpanded(recipeId: string, value: boolean) {
  expandedRecipeIds[recipeId] = value
}

function formatRecipeAmount(amount: number | undefined, unit: string): string {
  const num = Number.isFinite(amount) ? Number(amount) : 0
  const formatted = num % 1 === 0
    ? String(num)
    : num.toLocaleString('de-DE', { maximumFractionDigits: 2 })
  return [formatted, unit.trim()].filter(Boolean).join(' ')
}

function handleRecipeCreated(data: {
  name: string
  portions?: number
  tags: string[]
  image?: File | null
  ingredients?: Array<{
    name: string
    amount: number
    unit: string
    category: string
  }>
  steps?: Array<{
    id: string
    title: string
    segments: Array<
      | { id: string; type: 'text'; text: string }
      | { id: string; type: 'ingredient'; ingredientIndex: number; amount: number }
    >
  }>
}) {
  const created = createRecipeFromModalData(data)
  addRecipe(created)
  syncDraftRecipes([...draftRecipeIds.value, created.id])
  recipeModalOpen.value = false
}

// ── Actions ─────────────────────────────────────────────
function handleCopyLink() {
  if (!draft.value) return
  navigator.clipboard?.writeText(`${window.location.href}#block-${draft.value.id}`).catch(() => {})
  copyFeedback.value = true
  window.setTimeout(() => {
    copyFeedback.value = false
  }, 1500)
}

function handleDuplicate() {
  if (!draft.value) return
  emit('duplicate', draft.value.id)
  open.value = false
}

function confirmDelete() {
  clearEmitUpdateTimer()
  if (!draft.value) return
  emit('delete', draft.value.id)
  deleteDialogOpen.value = false
  open.value = false
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      variant="floating"
      :show-close-button="false"
      class="flex w-full max-w-none flex-col gap-0 overflow-hidden p-0 md:w-[640px] md:max-w-[640px]"
    >
      <template v-if="draft">
        <SheetTitle class="sr-only">
          {{ draft.title || 'Blockdetails' }}
        </SheetTitle>
        <SheetDescription class="sr-only">
          Bearbeite Blocktitel, Verantwortliche, Zeitraum, Notizen, Anhänge und Material.
        </SheetDescription>

        <!-- Top Action Bar (Asana-style: Type Left | Title Center (on scroll) | More | Close Right, tinted by block type) -->
        <div
          :class="cn(
            'relative flex shrink-0 items-center justify-between gap-2 px-5 py-3 transition-colors md:px-6',
            currentTypeMeta.headerClass,
          )"
        >
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                aria-label="Blocktyp ändern"
                :class="cn(
                  '-ml-2 inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:-ml-2.5 sm:gap-1.5 sm:px-2.5',
                  currentTypeMeta.actionButtonClass,
                )"
              >
                <component
                  :is="currentTypeMeta.icon"
                  class="size-4 shrink-0 sm:size-3.5"
                />
                <span class="hidden sm:inline">{{ currentTypeMeta.label }}</span>
                <ChevronDown class="size-3.5 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              class="w-44"
            >
              <DropdownMenuItem
                class="focus:bg-brand-indigo focus:text-brand-indigo-foreground"
                @select="setBlockType('Programm')"
              >
                <Rocket class="size-4 text-brand-indigo-foreground" />
                <span class="flex-1">Programm</span>
                <Check
                  v-if="draft.type === 'Programm'"
                  class="size-3.5 opacity-70"
                />
              </DropdownMenuItem>
              <DropdownMenuItem
                class="focus:bg-brand-mint focus:text-brand-mint-foreground"
                @select="setBlockType('Essen')"
              >
                <Utensils class="size-4 text-brand-mint-foreground" />
                <span class="flex-1">Essen</span>
                <Check
                  v-if="draft.type === 'Essen'"
                  class="size-3.5 opacity-70"
                />
              </DropdownMenuItem>
              <DropdownMenuItem
                class="focus:bg-brand-amber focus:text-brand-amber-foreground"
                @select="setBlockType('Neutral')"
              >
                <Flag class="size-4 text-brand-amber-foreground" />
                <span class="flex-1">Sonstiges</span>
                <Check
                  v-if="draft.type === 'Neutral'"
                  class="size-3.5 opacity-70"
                />
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <span
            :aria-hidden="!isTitleHidden"
            :class="cn(
              'pointer-events-none absolute left-1/2 -translate-x-1/2 truncate text-center text-sm font-semibold transition-all duration-200',
              saveState !== 'idle'
                ? 'max-w-[calc(100%-12rem)] sm:max-w-[calc(100%-22rem)]'
                : 'max-w-[calc(100%-10rem)] sm:max-w-[calc(100%-17rem)]',
              isTitleHidden
                ? 'translate-y-0 opacity-100'
                : 'translate-y-1 opacity-0',
            )"
          >
            {{ draft.title || 'Neuer Block' }}
          </span>

          <div class="flex shrink-0 items-center gap-1.5">
            <span
              v-if="saveState !== 'idle'"
              role="status"
              aria-live="polite"
              :title="saveState === 'saving' ? 'Speichert …' : 'Gespeichert'"
              class="mr-0.5 inline-flex items-center gap-1.5 text-xs font-medium opacity-75 sm:mr-1"
            >
              <LoaderCircle
                v-if="saveState === 'saving'"
                class="size-4 animate-spin sm:size-3.5"
                aria-hidden="true"
              />
              <Check
                v-else
                class="size-4 sm:size-3.5"
                aria-hidden="true"
              />
              <span class="sr-only sm:not-sr-only">{{ saveState === 'saving' ? 'Speichert …' : 'Gespeichert' }}</span>
            </span>

            <DropdownMenu v-model:open="moreMenuOpen">
              <DropdownMenuTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Weitere Aktionen"
                  :class="currentTypeMeta.actionButtonClass"
                >
                  <Ellipsis class="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                class="w-48"
              >
                <DropdownMenuItem @select="handleDuplicate">
                  <Copy class="size-4" />
                  Block duplizieren
                </DropdownMenuItem>
                <DropdownMenuItem @select="handleCopyLink">
                  <Link2 class="size-4" />
                  {{ copyFeedback ? 'Link kopiert' : 'Link kopieren' }}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  @select="deleteDialogOpen = true"
                >
                  <Trash2 class="size-4" />
                  Block löschen
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <span
              aria-hidden="true"
              :class="cn('h-4.5 w-px transition-colors', currentTypeMeta.dividerClass)"
            />

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Schließen"
              :class="currentTypeMeta.actionButtonClass"
              @click="open = false"
            >
              <ArrowRightToLine class="size-4" />
            </Button>
          </div>
        </div>

        <!-- Scrollable Drawer Body (Header, Meta, Sticky Tabnav & Tab Content) -->
        <ScrollArea
          ref="scrollAreaRef"
          class="min-h-0 flex-1 overflow-hidden"
        >
          <div ref="drawerHeaderRef">
            <!-- Header (Title left | subtle Date/Time ghost button right) -->
            <div class="flex items-center justify-between gap-4 px-5 pt-4 pb-2 md:px-6">
              <div
                ref="titleAnchorRef"
                class="min-w-0 flex-1"
              >
                <Input
                  :model-value="draft.title"
                  aria-label="Blockname"
                  placeholder="Blockname …"
                  class="-ml-3 h-auto w-[calc(100%+0.75rem)] border-transparent bg-transparent px-3 py-1 font-sans text-xl leading-7 font-semibold tracking-normal shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:border-ring focus-visible:bg-background focus-visible:shadow-xs md:text-xl dark:bg-transparent dark:focus-visible:bg-input/30"
                  @input="handleTitleInput"
                />
              </div>

              <ResponsivePopover
                v-model:open="dateTimePopoverOpen"
                title="Zeitraum"
                align="end"
                :side-offset="6"
                content-class="w-[296px] p-3"
              >
                <template #trigger>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    :title="fullDateTimeTitle"
                    aria-label="Zeitraum ändern"
                    class="-mr-2 shrink-0 gap-1.5 px-2 text-xs font-medium text-muted-foreground tabular-nums hover:text-foreground"
                  >
                    <Calendar class="size-3.5 shrink-0" />
                    <span>{{ formattedDateTimeSummary }}</span>
                  </Button>
                </template>

                <div class="flex flex-col gap-2.5">
                  <span class="hidden text-xs font-medium text-muted-foreground md:inline">
                    Zeitraum
                  </span>
                  <PlanerDateTimeRange
                    v-model:day-id="draft.dayId"
                    v-model:start-minutes="draft.startMinutes"
                    v-model:end-minutes="draft.endMinutes"
                    v-model:day-picker-open="dayPickerOpen"
                    :days="props.days"
                    stacked
                    @change="emitUpdate"
                  />
                </div>
              </ResponsivePopover>
            </div>

            <!-- Meta (Verantwortliche) -->
            <div class="flex flex-wrap items-center gap-2 px-5 pb-2 md:px-6">
              <PersonTag
                v-for="label in draft.people"
                :key="label"
                :name="label"
                :avatar="resolvePlanerPerson(label)?.avatar"
                :initials="resolvePlanerPerson(label)?.initials"
                :avatar-class="resolvePlanerPerson(label)?.avatarClass"
                variant="outline"
                removable
                @remove="removePerson(label)"
              />

              <ResponsivePopover
                v-model:open="peopleOpen"
                title="Verantwortliche hinzufügen"
                align="start"
                :side-offset="6"
                content-class="w-76 overflow-hidden p-0"
              >
                <template #trigger>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    roundness="rounded"
                    aria-label="Verantwortliche hinzufügen"
                  >
                    <Plus class="size-4" />
                  </Button>
                </template>

                <div class="flex flex-col">
                  <div class="border-b border-border pb-2 md:p-1.5">
                    <SearchInput
                      v-model="personQuery"
                      variant="subtle"
                      placeholder="Person suchen …"
                      aria-label="Person suchen"
                    />
                  </div>
                  <PlanerPeopleList
                    :people="filteredPeople"
                    :selected="draft.people"
                    max-height="220px"
                    @toggle="togglePerson"
                  />
                </div>
              </ResponsivePopover>
            </div>
          </div>

          <!-- Tabs (website variant="nav", sticky while scrolling) -->
          <Tabs
            v-model="activeTab"
            class="flex flex-col gap-0"
          >
            <div
              ref="tabNavRef"
              class="sticky top-0 z-10 border-b border-border bg-background px-5 pt-3 pb-3 md:px-6"
            >
              <TabsList variant="nav">
                <TabsTrigger
                  v-if="draft.type === 'Essen'"
                  value="recipe"
                  variant="nav"
                  :tone="currentTypeMeta.tabTone"
                >
                  <CookingPot />
                  Rezept
                </TabsTrigger>
                <TabsTrigger
                  value="overview"
                  variant="nav"
                  :tone="currentTypeMeta.tabTone"
                >
                  <FileText />
                  Notizen & Anhänge
                </TabsTrigger>
                <TabsTrigger
                  value="material"
                  variant="nav"
                  :tone="currentTypeMeta.tabTone"
                >
                  <Package />
                  Material
                  <span
                    v-if="filledMaterialsCount > 0"
                    class="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground in-data-[state=active]:bg-background/80 in-data-[state=active]:text-foreground"
                  >
                    {{ filledMaterialsCount }}
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>

            <div
              class="px-5 py-6 md:p-6"
              :style="tabContentStyle"
            >
            <!-- TAB 1: Übersicht (Notizen + Anhänge) -->
            <TabsContent
              value="overview"
              class="m-0 flex flex-col gap-7"
            >
              <!-- Notizen (auto-hugging Rich Text Box with bottom Ghost Toolbar) -->
              <section class="flex flex-col gap-3">
                <h3 class="text-base font-semibold leading-6 text-foreground">
                  Notizen
                </h3>
                <div class="group flex flex-col gap-4 rounded-lg border border-border bg-background px-4 pt-3.5 pb-3 transition-shadow focus-within:border-foreground/30 focus-within:ring-2 focus-within:ring-ring/20">
                  <div class="relative min-h-40">
                    <span
                      v-if="isNotesEmpty"
                      class="pointer-events-none absolute inset-0 text-sm leading-6 text-muted-foreground"
                    >
                      Notizen oder Ablauf hinzufügen …
                    </span>
                    <div
                      ref="notesEditorRef"
                      contenteditable="true"
                      role="textbox"
                      aria-multiline="true"
                      aria-label="Notizen"
                      class="min-h-40 w-full text-sm leading-6 text-foreground outline-none [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline"
                      @input="handleNotesInput"
                      @keydown="handleNotesKeydown"
                      @keyup="syncNoteFormats"
                      @mouseup="syncNoteFormats"
                      @focus="syncNoteFormats"
                    />
                  </div>

                  <div
                    :class="cn(
                      'flex items-center gap-0.5 transition-opacity duration-150',
                      noteLinkPopoverOpen
                        ? 'opacity-100 pointer-events-auto'
                        : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto',
                    )"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Fett"
                      :aria-pressed="noteFormats.bold"
                      :class="noteFormats.bold && 'bg-secondary text-foreground'"
                      @mousedown.prevent="execFormat('bold')"
                    >
                      <Bold class="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Kursiv"
                      :aria-pressed="noteFormats.italic"
                      :class="noteFormats.italic && 'bg-secondary text-foreground'"
                      @mousedown.prevent="execFormat('italic')"
                    >
                      <Italic class="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Unterstrichen"
                      :aria-pressed="noteFormats.underline"
                      :class="noteFormats.underline && 'bg-secondary text-foreground'"
                      @mousedown.prevent="execFormat('underline')"
                    >
                      <Underline class="size-3.5" />
                    </Button>
                    <span class="mx-1 h-3.5 w-px bg-border" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Aufzählungsliste"
                      :aria-pressed="noteFormats.unorderedList"
                      :class="noteFormats.unorderedList && 'bg-secondary text-foreground'"
                      @mousedown.prevent="execFormat('insertUnorderedList')"
                    >
                      <List class="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Nummerierte Liste"
                      :aria-pressed="noteFormats.orderedList"
                      :class="noteFormats.orderedList && 'bg-secondary text-foreground'"
                      @mousedown.prevent="execFormat('insertOrderedList')"
                    >
                      <ListOrdered class="size-3.5" />
                    </Button>
                    <span class="mx-1 h-3.5 w-px bg-border" />
                    <Popover
                      v-model:open="noteLinkPopoverOpen"
                      @update:open="handleNoteLinkOpenChange"
                    >
                      <PopoverTrigger as-child>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Link einfügen"
                          :aria-pressed="noteFormats.link"
                          :class="noteFormats.link && 'bg-secondary text-foreground'"
                          @mousedown="captureNoteSelection"
                        >
                          <Link2 class="size-3.5" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="start"
                        :side-offset="6"
                        class="w-80 p-3"
                      >
                        <form
                          class="flex flex-col gap-2.5"
                          @submit.prevent="submitNoteLink"
                        >
                          <span class="text-sm font-medium text-foreground">
                            Link einfügen
                          </span>

                          <Input
                            v-model="noteLinkUrl"
                            placeholder="https://…"
                            aria-label="Link-URL"
                            @input="noteLinkError = ''"
                          />

                          <Input
                            v-model="noteLinkText"
                            placeholder="Anzeigetext (optional)"
                            aria-label="Anzeigetext"
                          />

                          <p
                            v-if="noteLinkError"
                            class="text-xs text-destructive"
                          >
                            {{ noteLinkError }}
                          </p>

                          <div class="flex items-center justify-end gap-1.5 pt-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              @click="noteLinkPopoverOpen = false"
                            >
                              Abbrechen
                            </Button>
                            <Button
                              type="submit"
                              size="sm"
                            >
                              Einfügen
                            </Button>
                          </div>
                        </form>
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
              </section>

              <!-- Anhänge (Google Drive-style preview cards + Drive link support) -->
              <PlanerAttachments
                :attachments="draft.attachments ?? []"
                :accepted-files="ACCEPTED_FILES"
                :max-file-size-bytes="MAX_FILE_SIZE_BYTES"
                @add-files="addFiles"
                @add-link="addLinkAttachment"
                @remove="removeAttachment"
              />
            </TabsContent>

            <!-- TAB 2: Material (exact RecipeModal Zutaten UX: Drag&Drop, Enter->Menge->Next Row, no unit dropdown) -->
            <TabsContent
              value="material"
              class="m-0 flex flex-col gap-2 md:pr-2"
            >
              <!-- Column headers -->
              <div class="grid grid-cols-[minmax(0,1fr)_80px_76px] items-center gap-2.5 text-sm font-medium text-muted-foreground">
                <span>Material</span>
                <span>Menge</span>
                <span>Kategorie</span>
              </div>

              <!-- Draggable Material Rows (shared DraggableRowList component) -->
              <DraggableRowList
                ref="materialListRef"
                :items="draft.materials ?? []"
                grid-class="grid grid-cols-[minmax(0,1fr)_80px_76px] items-center gap-2.5"
                row-label="Material verschieben"
                @move="moveMaterial"
                @drag-start="() => { isDraggingMaterial = true; closeMaterialSuggestions() }"
                @drag-end="isDraggingMaterial = false"
              >
                <template #row="{ item, index }">

                  <!-- Material Name Input + Autocomplete Popover -->
                  <Popover
                    :open="activeMaterialRowId === item.id"
                    @update:open="(val) => { if (!val && activeMaterialRowId === item.id) closeMaterialSuggestions() }"
                  >
                    <PopoverAnchor as-child>
                      <div
                        :ref="(el) => setMaterialAnchorRef(item.id, el)"
                        class="relative min-w-0"
                      >
                        <div
                          v-if="getMaterialCompletionSuffix(item)"
                          aria-hidden="true"
                          class="pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent px-3 text-sm whitespace-pre"
                        >
                          <span class="invisible">{{ item.name }}</span>
                          <span class="text-muted-foreground">{{ getMaterialCompletionSuffix(item) }}</span>
                        </div>
                        <Input
                          :ref="(el) => setMaterialNameRef(item.id, el)"
                          v-model="item.name"
                          placeholder="Material"
                          aria-label="Material"
                          @focus="openMaterialSuggestions(item.id)"
                          @input="handleMaterialNameInput(item)"
                          @keydown="handleMaterialNameKeydown(item, $event)"
                        />
                      </div>
                    </PopoverAnchor>

                    <PopoverContent
                      align="start"
                      :side-offset="6"
                      class="w-(--reka-popover-trigger-width) min-w-[280px] overflow-hidden p-0"
                      @open-auto-focus.prevent
                      @interact-outside="(e) => { if (materialAnchorRefs.get(item.id)?.contains(e.target as Node)) e.preventDefault() }"
                    >
                      <MenuScrollContainer max-height="240px">
                        <button
                          v-for="(catItem, cIdx) in filteredCatalog"
                          :key="catItem.id"
                          type="button"
                          :disabled="catItem.blocked"
                          :class="cn(
                            'flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left transition-colors',
                            catItem.blocked
                              ? 'cursor-not-allowed opacity-65'
                              : highlightedMaterialIndex === cIdx
                                ? 'bg-accent text-accent-foreground'
                                : 'hover:bg-accent hover:text-accent-foreground',
                          )"
                          @mouseenter="() => { if (!catItem.blocked) highlightedMaterialIndex = cIdx }"
                          @click="selectCatalogMaterialForRow(item, catItem)"
                        >
                          <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                            <component
                              :is="getMaterialCategoryIcon(catItem.category)"
                              class="size-3.5"
                            />
                          </span>
                          <span
                            :class="cn(
                              'min-w-0 flex-1 truncate text-sm font-medium',
                              catItem.blocked ? 'text-muted-foreground' : 'text-foreground',
                            )"
                          >
                            {{ catItem.name }}
                          </span>
                          <span
                            v-if="catItem.blocked"
                            class="shrink-0 rounded-full bg-status-defect px-2 py-0.5 text-xs font-medium text-status-defect-foreground"
                          >
                            Belegt
                          </span>
                          <span
                            v-else
                            class="shrink-0 text-xs text-muted-foreground"
                          >
                            {{ catItem.available }} frei
                          </span>
                        </button>
                      </MenuScrollContainer>
                    </PopoverContent>
                  </Popover>

                  <!-- Menge (no unit dropdown, Enter -> next row) -->
                  <Input
                    :ref="(el) => setMaterialAmountRef(item.id, el)"
                    :model-value="item.amount"
                    type="number"
                    min="1"
                    :max="item.maxAvailable"
                    aria-label="Menge"
                    class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    @update:model-value="(val) => updateMaterialAmount(item, val)"
                    @keydown.enter.prevent="handleMaterialAmountEnter(index)"
                  />

                  <!-- Real Kategorie DropdownMenu (monochrome pill style) -->
                  <DropdownMenu>
                    <DropdownMenuTrigger as-child>
                      <button
                        type="button"
                        aria-label="Kategorie wählen"
                        :class="cn(
                          'flex h-11 w-full items-center justify-between rounded-xl border border-input bg-transparent text-sm shadow-xs transition-colors outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:h-9 md:rounded-md dark:bg-input/30 dark:hover:bg-input/50',
                          item.category ? 'p-1' : 'px-2.5 text-muted-foreground',
                        )"
                      >
                        <template v-if="item.category">
                          <span class="flex h-full w-full items-center justify-between rounded-md bg-secondary px-2 text-foreground">
                            <component
                              :is="getMaterialCategoryIcon(item.category)"
                              class="size-3.5 shrink-0"
                            />
                            <ChevronDown class="size-3 text-muted-foreground" />
                          </span>
                        </template>
                        <template v-else>
                          <Tag class="size-3.5 shrink-0" />
                          <ChevronDown class="size-3 shrink-0 opacity-60" />
                        </template>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      class="w-48"
                    >
                      <DropdownMenuItem
                        v-for="cat in materialCategories"
                        :key="cat.label"
                        class="gap-2.5 px-2 py-1.5"
                        @select="setMaterialCategory(item, cat.label)"
                      >
                        <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                          <component
                            :is="cat.icon"
                            class="size-3.5"
                          />
                        </span>
                        <span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                          {{ cat.label }}
                        </span>
                        <Check
                          v-if="item.category === cat.label"
                          class="size-3.5 shrink-0 text-muted-foreground"
                        />
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <!-- Remove button (absolutely positioned in right margin with 4px gap on each side) -->
                  <RowRemoveButton
                    :label="`${item.name || 'Zeile'} entfernen`"
                    :hidden="(draft.materials?.length ?? 0) <= 1 && !item.name"
                    class="absolute top-1/2 -right-7 -translate-y-1/2"
                    @click="removeMaterial(item.id)"
                  />
                </template>

                <template #ghost="{ item }">
                  <Input
                    :model-value="item.name"
                    placeholder="Material"
                    readonly
                    tabindex="-1"
                  />
                  <Input
                    :model-value="item.amount"
                    type="number"
                    placeholder="1"
                    readonly
                    tabindex="-1"
                    class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <div
                    :class="cn(
                      'flex h-11 w-full items-center justify-between rounded-xl border border-input bg-transparent text-sm shadow-xs md:h-9 md:rounded-md dark:bg-input/30',
                      item.category ? 'p-1' : 'px-2.5 text-muted-foreground',
                    )"
                  >
                    <template v-if="item.category">
                      <span class="flex h-full w-full items-center justify-between rounded-md bg-secondary px-2 text-foreground">
                        <component
                          :is="getMaterialCategoryIcon(item.category)"
                          class="size-3.5 shrink-0"
                        />
                        <ChevronDown class="size-3 text-muted-foreground" />
                      </span>
                    </template>
                    <template v-else>
                      <Tag class="size-3.5 shrink-0" />
                      <ChevronDown class="size-3 shrink-0 opacity-60" />
                    </template>
                  </div>
                </template>

                <template #footer>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    class="w-fit"
                    @click="addMaterialRow"
                  >
                    <Plus class="size-4" />
                    Material hinzufügen
                  </Button>
                </template>
              </DraggableRowList>
            </TabsContent>

            <!-- TAB 3: Rezept (only for Essen blocks) -->
            <TabsContent
              v-if="draft.type === 'Essen'"
              value="recipe"
              class="m-0 flex flex-col gap-4"
            >
              <!-- Picker Toolbar (always visible, multi-select checkboxes) -->
              <div class="flex items-center gap-2.5">
                <PlanerRecipePicker
                  v-model:open="recipeOpen"
                  v-model:query="recipeQuery"
                  :recipes="availableRecipes"
                  :selected-ids="draftRecipeIds"
                  multiple
                  :placeholder="selectedRecipes.length > 0 ? 'Weiteres Rezept hinzufügen …' : 'Rezept suchen …'"
                  @toggle="toggleRecipe"
                />
                <Button
                  type="button"
                  variant="outline"
                  class="shrink-0"
                  @click="recipeModalOpen = true"
                >
                  <Plus class="size-4" />
                  Neues Rezept
                </Button>
              </div>

              <!-- Unified compact recipe cards (collapsed ingredients by default) -->
              <div
                v-if="selectedRecipes.length > 0"
                class="flex flex-col gap-3"
              >
                <div
                  v-for="recipe in selectedRecipes"
                  :key="recipe.id"
                  class="overflow-hidden rounded-xl border border-border bg-card"
                >
                  <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3.5 p-3.5">
                    <button
                      type="button"
                      class="group flex size-28 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg bg-secondary text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      :aria-label="`${recipe.name} ansehen`"
                      @click="openRecipeDetail(recipe)"
                    >
                      <img
                        v-if="recipe.imageUrl"
                        :src="recipe.imageUrl"
                        :alt="recipe.name"
                        class="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                      >
                      <UtensilsCrossed v-else class="size-7" />
                    </button>

                    <div class="flex min-w-0 flex-col gap-2 py-0.5">
                      <span class="truncate text-base font-semibold leading-6 text-foreground">
                        {{ recipe.name }}
                      </span>

                      <div
                        v-if="getRecipeTags(recipe).length"
                        class="flex flex-wrap items-center gap-1.5"
                      >
                        <Badge
                          v-for="tag in getRecipeTags(recipe)"
                          :key="tag"
                          variant="secondary"
                        >
                          {{ tag }}
                        </Badge>
                      </div>
                    </div>

                    <div class="flex shrink-0 items-center gap-0.5">
                      <Tooltip
                        :open="openEyeTooltipId === recipe.id"
                        @update:open="(val) => handleEyeTooltipOpenChange(recipe.id, val)"
                      >
                        <TooltipTrigger as-child>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Rezept ansehen"
                            @click="openRecipeDetail(recipe)"
                          >
                            <Eye class="size-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                          Rezept ansehen
                        </TooltipContent>
                      </Tooltip>

                      <Tooltip>
                        <TooltipTrigger as-child>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Aus Termin entfernen"
                            @click="removeRecipe(recipe.id)"
                          >
                            <X class="size-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                          Aus Termin entfernen
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  </div>

                  <!-- Collapsible ingredients -->
                  <Collapsible
                    v-if="recipe.ingredients.length"
                    :open="Boolean(expandedRecipeIds[recipe.id])"
                    class="border-t border-border"
                    @update:open="(val) => setRecipeExpanded(recipe.id, val)"
                  >
                    <CollapsibleTrigger as-child>
                      <button
                        type="button"
                        class="group flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span class="flex items-center gap-1.5">
                          <ChevronDown
                            class="size-3.5 shrink-0 transition-transform duration-200"
                            :class="!expandedRecipeIds[recipe.id] && '-rotate-90'"
                          />
                          <span>
                            Zutaten ({{ recipe.ingredients.length }})
                          </span>
                        </span>

                        <Tooltip>
                          <TooltipTrigger as-child>
                            <span
                              class="flex shrink-0 items-center gap-1 tabular-nums text-muted-foreground"
                              @click.stop
                            >
                              <Users class="size-3.5 shrink-0" />
                              <span>für {{ targetPortions }} Portionen</span>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="left">
                            {{ getRecipeScalingTitle(recipe) ?? `Hochgerechnet auf ${targetPortions} Teilnehmende` }}
                          </TooltipContent>
                        </Tooltip>
                      </button>
                    </CollapsibleTrigger>

                    <CollapsibleContent class="pb-1">
                      <RecipeIngredientsList
                        :ingredients="getScaledRecipeIngredients(recipe)"
                        :bordered="false"
                      />
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              </div>
            </TabsContent>
            </div>
          </Tabs>
        </ScrollArea>

        <!-- Delete Confirmation Dialog (lazy mounted to keep drawer open silky smooth) -->
        <ConfirmDialog
          v-if="deleteDialogOpen"
          v-model:open="deleteDialogOpen"
          title="Block wirklich löschen?"
          :description="`Der Block „${draft.title || 'Neuer Block'}“ wird inkl. aller Notizen, Anhänge und Material-Zuordnungen entfernt.`"
          confirm-label="Block löschen"
          @confirm="confirmDelete"
        />

        <!-- Neues Rezept Modal -->
        <RecipeModal
          v-if="recipeModalOpen"
          v-model:open="recipeModalOpen"
          @save="handleRecipeCreated"
        />

        <!-- Rezept-Vollansicht Modal -->
        <RecipeDetailModal
          v-if="recipeDetailModalOpen"
          v-model:open="recipeDetailModalOpen"
          :recipe="detailRecipe"
          :initial-portions="targetPortions"
          :show-edit="false"
        />
      </template>
    </SheetContent>
  </Sheet>
</template>
