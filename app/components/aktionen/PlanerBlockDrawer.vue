<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { toast } from 'vue-sonner'
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightToLine,
  Calendar,
  Check,
  ChevronDown,
  CookingPot,
  Copy,
  Ellipsis,
  FileText,
  Flag,
  Link2,
  LoaderCircle,
  Package,
  Plus,
  RefreshCw,
  Rocket,
  Trash2,
  Users,
  Utensils,
  UtensilsCrossed,
  X,
  Pencil,
} from '@lucide/vue'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
import RecipeIngredientsList from '@/components/cookbook/RecipeIngredientsList.vue'
import RecipeDetailModal from '@/components/cookbook/modals/RecipeDetailModal.vue'
import { createRecipeFromModalData, type RecipeModalSavePayload } from '@/composables/useRecipes'
import { compressImageToWebP, IMAGE_COMPRESSION_PRESETS } from '@/lib/imageCompression'
import { actionApi } from '@/services/actionApi'
import { MAX_ACTION_ATTACHMENT_BYTES, validateActionAttachmentFile, type ActionAttachmentMetaApiDto } from '@/lib/actionsApiModel'
import { isUnsignedBigIntId, type PlannerScopeContext } from '@/lib/actionPlannerModel'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import MobileBackButton from '@/components/common/MobileBackButton.vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import RichTextEditor from '@/components/common/RichTextEditor.vue'
import RowRemoveButton from '@/components/common/RowRemoveButton.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import OverflowBadgeList from '@/components/common/OverflowBadgeList.vue'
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
import { getMaterialCategoryIcon } from '@/lib/actionMaterialList'
import { formatFileSize, formatMinutes } from '@/lib/format'
import { fileToBase64, inferAttachmentMimeType, MAX_PLANNER_ATTACHMENT_BYTES } from '@/lib/actionPlannerModel'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import { needsSpaceBeforeSegment, scaleIngredientAmount, splitStepTextMetrics } from '@/lib/recipeFormatting'
import { cn } from '@/lib/utils'
import type { PlanerBlockType } from './PlanerBlock.vue'
import PlanerAttachments, { type PlanerAttachment } from './PlanerAttachments.vue'
import PlanerDateTimeRange from './PlanerDateTimeRange.vue'
import PlanerPeopleList from './PlanerPeopleList.vue'
import PlanerRecipePicker from './PlanerRecipePicker.vue'
import { usePlanerPeoplePicker } from '@/composables/usePlanerPeoplePicker'
import {
  PLANER_BLOCK_TYPES,
  resolvePersonFromOptions,
  togglePlannedRecipe,
  toOriginalRecipeIds,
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

export interface PlanerBlockAttachment extends PlanerAttachment {
  revision?: number
}

export interface PlanerDrawerBlock {
  id: string
  dayId: string
  title: string
  startMinutes: number
  endMinutes: number
  type: PlanerBlockType
  people: string[]
  peopleUserIds?: string[]
  workgroupId?: string | null
  recipeId?: string
  recipeName?: string
  recipeIds?: string[]
  notesHtml?: string
  attachments?: PlanerBlockAttachment[]
  materials?: PlanerBlockMaterial[]
  preferredCol?: number
  revision?: number
}

export interface PlanerMaterialCatalogItem {
  id: string
  name: string
  unit: string
  category: string
  /** Freie Stückzahl im gesamten Aktionszeitraum (nicht nur am Block-Tag). */
  available: number
  /** True, wenn das Material im gesamten Aktionszeitraum anderweitig belegt ist. */
  blocked?: boolean
}

const props = withDefaults(defineProps<{
  block: PlanerDrawerBlock | null
  days: PlanerDayOption[]
  people?: PersonOption[]
  materialCatalog?: PlanerMaterialCatalogItem[]
  currentUserName?: string
  live?: boolean
  attachmentContext?: PlannerScopeContext | null
  mode?: 'edit' | 'create'
  subtitle?: string
  /**
   * Gesamter Zeitraum der Aktion (ISO-Daten `YYYY-MM-DD`).
   */
  actionDateRange?: { start: string; end: string }
  actionId?: string
  /** Teilnehmeranzahl der Aktion, auf die Rezepte automatisch skaliert werden. */
  participantCount?: number
  /** Konflikt-Hinweis bei paralleler Bearbeitung durch andere Nutzende. */
  remoteConflict?: { kind: 'updated' | 'deleted' } | null
  /** Wird erhöht, um den Entwurf explizit mit dem Remote-Stand zu überschreiben (z. B. nach „Neu laden“). */
  reloadKey?: number
  /** Optionaler Start-Tab beim Öffnen des Drawers. */
  initialTab?: 'overview' | 'material' | 'recipe'
  /** Echter Speicherstatus aus dem übergeordneten API-Call (nur im Live-Modus). */
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error'
  saveError?: string
  uploadFileAttachment?: (
    blockId: string,
    payload: { fileName: string; contentType: string; contentBase64: string },
  ) => Promise<PlanerBlockAttachment | null>
  createLinkAttachment?: (
    blockId: string,
    payload: { url: string; title?: string; thumbnailUrl?: string | null },
  ) => Promise<PlanerBlockAttachment | null>
  deleteAttachment?: (
    blockId: string,
    attachment: PlanerBlockAttachment,
  ) => Promise<boolean>
}>(), {
  people: () => [],
  materialCatalog: () => [],
  currentUserName: '',
  live: false,
  mode: 'edit',
  remoteConflict: null,
  reloadKey: 0,
  saveStatus: 'idle',
  saveError: '',
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  update: [payload: PlanerDrawerBlock]
  create: [payload: PlanerDrawerBlock]
  delete: [id: string]
  duplicate: [id: string]
  dirtyChange: [isDirty: boolean]
  reloadRemote: []
  keepLocal: []
  recreateFromDeleted: [payload: PlanerDrawerBlock]
}>()

const isCreateMode = computed(() => props.mode === 'create')

const ACCEPTED_FILES = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.gif'
const MAX_FILE_SIZE_BYTES = MAX_PLANNER_ATTACHMENT_BYTES
const NOTES_DEBOUNCE_MS = 600

const { recipes: availableRecipes, recipesBusy, addRecipe, findRecipe, customizeRecipeForPlanner } = usePlanerRecipes()
const isMobileViewport = useMediaQuery('(max-width: 767px)')

const activeTab = ref<'overview' | 'material' | 'recipe'>('overview')
const dateTimePopoverOpen = ref(false)
const dayPickerOpen = ref(false)
const peopleOpen = ref(false)
const peopleRowRef = ref<HTMLElement | null>(null)
const peopleLabelLocked = ref<boolean | null>(null)
const showAddPersonLabel = computed(() =>
  peopleLabelLocked.value ?? ((draft.value?.people.length ?? 0) === 0),
)

watch(peopleOpen, (isOpen) => {
  if (isOpen) {
    peopleLabelLocked.value = (draft.value?.people.length ?? 0) === 0
  }
  else {
    peopleLabelLocked.value = null
  }
})
const deleteDialogOpen = ref(false)
const moreMenuOpen = ref(false)
const copyFeedback = ref(false)
const recipeModalOpen = ref(false)
const recipeDetailModalOpen = ref(false)
const detailRecipe = ref<RecipeOption | null>(null)
const customizingRecipe = ref<RecipeOption | null>(null)
const customizeModalOpen = ref(false)
const recipeOpen = ref(false)
const recipeQuery = ref('')
const expandedRecipeIds = reactive<Record<string, boolean>>({})
const scrollAreaRef = ref<{ $el?: HTMLElement } | null>(null)
const titleAnchorRef = ref<HTMLElement | null>(null)
const drawerHeaderRef = ref<HTMLElement | null>(null)
const tabNavRef = ref<HTMLElement | null>(null)
const tabContentMinHeight = ref(0)
const isTitleHidden = ref(false)
let titleObserver: IntersectionObserver | null = null
let layoutObserver: ResizeObserver | null = null
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const isLocalDirty = ref(false)
const isUploadingAttachment = ref(false)
let saveFeedbackTimer: ReturnType<typeof setTimeout> | null = null

const effectiveSaveState = computed<'idle' | 'saving' | 'saved' | 'error'>(() => {
  if (!props.live) return saveState.value
  if (emitUpdateTimer !== null || props.saveStatus === 'saving') return 'saving'
  if (props.saveStatus === 'error') return 'error'
  if (props.saveStatus === 'saved' && !isLocalDirty.value) return 'saved'
  return 'idle'
})

// Local editable mirror of active block for instant live editing
const draft = ref<PlanerDrawerBlock | null>(null)
const activeMaterialRowId = ref<string | null>(null)
const isMaterialFieldFocused = ref(false)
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
  if (isCreateMode.value) return
  if (emitUpdateTimer) {
    clearEmitUpdateTimer()
    emitUpdate()
    return
  }
  if (hasMaterialChangesVsProp()) {
    emitUpdate()
  }
}

function clearSaveFeedbackTimer() {
  if (saveFeedbackTimer) {
    clearTimeout(saveFeedbackTimer)
    saveFeedbackTimer = null
  }
}

function serializeBlockForSync(block: PlanerDrawerBlock): string {
  return JSON.stringify({
    dayId: block.dayId,
    title: block.title,
    startMinutes: block.startMinutes,
    endMinutes: block.endMinutes,
    type: block.type,
    people: block.people,
    peopleUserIds: block.peopleUserIds ?? [],
    workgroupId: block.workgroupId ?? null,
    recipeId: block.recipeId ?? null,
    recipeIds: block.recipeIds ?? (block.recipeId ? [block.recipeId] : []),
    notesHtml: block.notesHtml ?? '',
    attachments: (block.attachments ?? []).map(a => ({
      id: a.id,
      name: a.name,
      url: a.url ?? '',
      kind: a.kind ?? '',
      revision: a.revision ?? 0,
    })),
    materials: (block.materials ?? [])
      .filter(m => m.name.trim().length > 0)
      .map(m => ({
        id: m.id,
        catalogId: m.catalogId ?? '',
        name: m.name,
        amount: m.amount,
        category: m.category,
      })),
    revision: block.revision ?? 0,
  })
}

function hydrateDraftFromBlock(block: PlanerDrawerBlock) {
  draft.value = {
    ...block,
    people: [...block.people],
    peopleUserIds: block.peopleUserIds ? [...block.peopleUserIds] : [],
    recipeIds: block.recipeIds?.length
      ? [...block.recipeIds]
      : (block.recipeId ? [block.recipeId] : []),
    attachments: (block.attachments ?? []).map(a => ({ ...a })),
    materials: (block.materials?.length ?? 0) > 0
      ? block.materials!.map(m => ({ ...m }))
      : [createEmptyMaterial()],
    notesHtml: block.notesHtml ?? '',
  }
}

function cloneDraftSnapshot(source: PlanerDrawerBlock, overrideTitle?: string): PlanerDrawerBlock {
  return {
    ...source,
    title: overrideTitle !== undefined ? overrideTitle : source.title,
    people: [...source.people],
    peopleUserIds: source.peopleUserIds ? [...source.peopleUserIds] : [],
    recipeIds: source.recipeIds ? [...source.recipeIds] : (source.recipeId ? [source.recipeId] : []),
    attachments: (source.attachments ?? []).map(a => ({ ...a })),
    materials: (source.materials ?? []).map(m => ({ ...m })),
  }
}

function scheduleEmitUpdate(delayMs = 150) {
  if (isCreateMode.value) return
  isLocalDirty.value = true
  emit('dirtyChange', true)
  // Auto-Save pausieren, solange ein paralleler Remote-Konflikt offen ist,
  // damit keine Änderungen stillschweigend überschrieben werden.
  if (props.remoteConflict) {
    clearEmitUpdateTimer()
    clearSaveFeedbackTimer()
    saveState.value = 'idle'
    return
  }
  clearEmitUpdateTimer()
  clearSaveFeedbackTimer()
  if (!props.live) saveState.value = 'saving'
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

onBeforeUnmount(() => {
  disconnectTitleObserver()
  disconnectLayoutObserver()
  flushEmitUpdate()
  clearSaveFeedbackTimer()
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
    hydrateDraftFromBlock(props.block)
    isLocalDirty.value = false
    const defaultTab = draft.value.type === 'Essen' ? 'recipe' : 'overview'
    activeTab.value = props.initialTab && (props.initialTab !== 'recipe' || draft.value.type === 'Essen')
      ? props.initialTab
      : defaultTab
    resetPeoplePicker()
    recipeOpen.value = false
    recipeQuery.value = ''
    detailRecipe.value = null
    customizeModalOpen.value = false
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
      requestAnimationFrame(() => {
        if (!open.value) return
        setupTitleObserver()
        setupLayoutObserver()
      })
    })
  },
  { immediate: true },
)

// Live-Sync: Remote-Änderungen (SSE) in geöffneten Drawer übernehmen, solange keine lokalen Änderungen anstehen.
watch(
  () => props.block,
  (nextBlock) => {
    if (!open.value || !nextBlock || isCreateMode.value || !draft.value) return
    if (nextBlock.id !== draft.value.id) return

    // Wenn nur die Revision oder Anhänge durch eigene Upload/Delete-Aktionen aktualisiert wurden,
    // synchronisieren wir sie auch bei laufender Bearbeitung stillschweigend mit.
    const nextAttachments = (nextBlock.attachments ?? []).map(a => ({ ...a }))
    const currentAttachments = draft.value.attachments ?? []
    const attachmentsChanged = JSON.stringify(nextAttachments.map(a => [a.id, a.revision ?? 0, a.name]))
      !== JSON.stringify(currentAttachments.map(a => [a.id, a.revision ?? 0, a.name]))
    if (isLocalDirty.value || emitUpdateTimer !== null || props.remoteConflict || props.saveStatus === 'saving' || activeMaterialRowId.value !== null || isMaterialFieldFocused.value) {
      if (attachmentsChanged && !props.remoteConflict) {
        draft.value.attachments = nextAttachments
      }
      if (typeof nextBlock.revision === 'number' && nextBlock.revision > (draft.value.revision ?? 0) && !props.remoteConflict) {
        draft.value.revision = nextBlock.revision
      }
      return
    }

    if (serializeBlockForSync(nextBlock) === serializeBlockForSync(draft.value)) return
    hydrateDraftFromBlock(nextBlock)
  },
  { deep: true },
)

// Expliziter Reset nach Klick auf „Neu laden“ im Konflikt-Banner.
watch(
  () => props.reloadKey,
  (nextKey, prevKey) => {
    if (!open.value || !props.block || isCreateMode.value || nextKey === prevKey) return
    clearEmitUpdateTimer()
    clearSaveFeedbackTimer()
    isLocalDirty.value = false
    emit('dirtyChange', false)
    hydrateDraftFromBlock(props.block)
    saveState.value = 'idle'
  },
)

// Sobald der Live-Save erfolgreich abgeschlossen wurde, lokalen Dirty-Status zurücksetzen.
watch(
  () => props.saveStatus,
  (status) => {
    if (props.live && status === 'saved' && emitUpdateTimer === null) {
      isLocalDirty.value = false
    }
  },
)

function emitUpdate() {
  clearEmitUpdateTimer()
  if (isCreateMode.value || !draft.value || props.remoteConflict) return
  isLocalDirty.value = true
  emit('dirtyChange', true)
  emit('update', cloneDraftSnapshot(draft.value))
  if (props.live) return
  isLocalDirty.value = false
  emit('dirtyChange', false)
  clearSaveFeedbackTimer()
  saveState.value = 'saved'
  saveFeedbackTimer = setTimeout(() => {
    saveFeedbackTimer = null
    saveState.value = 'idle'
  }, 1800)
}

function handleRecreateFromDeleted() {
  if (!draft.value) return
  clearEmitUpdateTimer()
  clearSaveFeedbackTimer()
  emit('recreateFromDeleted', cloneDraftSnapshot(draft.value))
}

function handleCreate() {
  if (!draft.value) return
  clearEmitUpdateTimer()
  clearSaveFeedbackTimer()
  emit('create', cloneDraftSnapshot(draft.value, draft.value.title.trim() || 'Neuer Block'))
  open.value = false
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
function isPersonSelected(person: PersonOption): boolean {
  if (!draft.value) return false
  return Boolean(draft.value.peopleUserIds?.includes(person.id))
    || draft.value.people.includes(person.shortName)
    || draft.value.people.includes(person.name)
}

function togglePerson(person: PersonOption) {
  if (!draft.value) return
  const currentIds = draft.value.peopleUserIds ?? []
  if (isPersonSelected(person)) {
    draft.value.people = draft.value.people.filter(e => e !== person.shortName && e !== person.name && e !== person.id)
    draft.value.peopleUserIds = currentIds.filter(id => id !== person.id)
  }
  else {
    draft.value.people = [...draft.value.people, person.name]
    draft.value.peopleUserIds = currentIds.includes(person.id)
      ? currentIds
      : [...currentIds, person.id]
  }
  emitUpdate()
}

function removePerson(label: string) {
  if (!draft.value) return
  const match = resolvePersonFromOptions(label, props.people)
  draft.value.people = draft.value.people.filter(e => e !== label)
  if (match && draft.value.peopleUserIds) {
    draft.value.peopleUserIds = draft.value.peopleUserIds.filter(id => id !== match.id)
  }
  emitUpdate()
}

const {
  query: personQuery,
  highlightedIndex: highlightedPersonIndex,
  filteredPeople,
  completionSuffix: personCompletionSuffix,
  handleKeydown: handlePersonSearchKeydown,
  reset: resetPeoplePicker,
} = usePlanerPeoplePicker({
  open: peopleOpen,
  people: computed(() => props.people),
  isSelected: isPersonSelected,
  onToggle: togglePerson,
  blurOnEmptyEnter: true,
})

// ── Attachments helpers ─────────────────────────────────
function handleFilesRejected(files: File[]) {
  const names = files.map(f => f.name).join(', ')
  toast.error(
    files.length === 1
      ? `„${names}“ ist größer als 5 MB und wurde nicht hochgeladen.`
      : `Diese Dateien überschreiten das Limit von 5 MB: ${names}`,
  )
}

async function addFiles(files: File[]) {
  if (!draft.value) return
  if (props.live) {
    if (isCreateMode.value) {
      toast.info('Bitte lege den Block zuerst an, um Anhänge hinzuzufügen.')
      return
    }
    if (!props.uploadFileAttachment) {
      toast.error('Anhang-Upload ist derzeit nicht verfügbar.')
      return
    }
    const blockId = draft.value.id
    isUploadingAttachment.value = true
    try {
      for (const rawFile of files) {
        const file = rawFile.type.startsWith('image/')
          ? await compressImageToWebP(rawFile, IMAGE_COMPRESSION_PRESETS.attachment)
          : rawFile
        if (file.size > MAX_FILE_SIZE_BYTES) {
          toast.error(`„${rawFile.name}“ ist größer als 5 MB und wurde nicht hochgeladen.`)
          continue
        }
        const contentBase64 = await fileToBase64(file)
        const contentType = inferAttachmentMimeType(file)
        const uploaded = await props.uploadFileAttachment(blockId, {
          fileName: file.name,
          contentType,
          contentBase64,
        })
        if (uploaded && draft.value?.id === blockId) {
          const existing = draft.value.attachments ?? []
          if (!existing.some(a => a.id === uploaded.id)) {
            draft.value.attachments = [...existing, uploaded]
          }
        }
      }
    }
    catch (error) {
      console.error('[PlanerBlockDrawer] Datei-Upload fehlgeschlagen:', error)
      toast.error('Die Datei konnte nicht hochgeladen werden.')
    }
    finally {
      isUploadingAttachment.value = false
    }
    return
  }

  const next = [...(draft.value.attachments ?? [])]
  for (const rawFile of files) {
    const file = rawFile.type.startsWith('image/')
      ? await compressImageToWebP(rawFile, IMAGE_COMPRESSION_PRESETS.attachment)
      : rawFile
    if (file.size > MAX_FILE_SIZE_BYTES) continue
    const ext = file.name.split('.').pop() ?? 'dat'
    const url = URL.createObjectURL(file)
    createdObjectUrls.add(url)
    next.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      ext,
      sizeLabel: formatFileSize(file.size),
      uploadedBy: props.currentUserName,
      url,
      isObjectUrl: true,
    })
  }
  draft.value.attachments = next
  emitUpdate()
}

async function addLinkAttachment(attachment: PlanerAttachment) {
  if (!draft.value) return
  if (props.live) {
    if (isCreateMode.value) {
      toast.info('Bitte lege den Block zuerst an, um Links hinzuzufügen.')
      return
    }
    if (!props.createLinkAttachment) {
      toast.error('Links können derzeit nicht gespeichert werden.')
      return
    }
    const blockId = draft.value.id
    isUploadingAttachment.value = true
    try {
      const created = await props.createLinkAttachment(blockId, {
        url: attachment.url ?? '',
        title: attachment.name,
        thumbnailUrl: attachment.thumbnailUrl ?? null,
      })
      if (created && draft.value?.id === blockId) {
        const existing = draft.value.attachments ?? []
        if (!existing.some(a => a.id === created.id)) {
          draft.value.attachments = [...existing, created]
        }
      }
    }
    finally {
      isUploadingAttachment.value = false
    }
    return
  }

  draft.value.attachments = [...(draft.value.attachments ?? []), attachment]
  emitUpdate()
}

async function removeAttachment(id: string) {
  if (!draft.value) return
  const target = (draft.value.attachments ?? []).find(a => a.id === id)
  if (!target) return

  if (props.live && !isCreateMode.value) {
    if (!props.deleteAttachment) return
    const ok = await props.deleteAttachment(draft.value.id, target)
    if (!ok) return
    draft.value.attachments = (draft.value.attachments ?? []).filter(a => a.id !== id)
    return
  }

  if (target.isObjectUrl && target.url) {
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
  if (!q) return props.materialCatalog
  return props.materialCatalog.filter(item =>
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

function isCatalogMaterialTaken(catalogId: string, currentRowId: string): boolean {
  return (draft.value?.materials ?? []).some(m => m.id !== currentRowId && m.catalogId === catalogId)
}

function getEffectiveMaxAvailable(item: PlanerBlockMaterial): number | undefined {
  if (!item.catalogId) return undefined
  const catalogMatch = props.materialCatalog.find(c => c.id === item.catalogId)
  if (catalogMatch) return catalogMatch.available
  return item.maxAvailable
}

function isCatalogItemDisabled(catItem: PlanerMaterialCatalogItem, rowId: string): boolean {
  return Boolean(catItem.blocked) || isCatalogMaterialTaken(catItem.id, rowId)
}

function selectCatalogMaterialForRow(row: PlanerBlockMaterial, item: PlanerMaterialCatalogItem) {
  if (isCatalogItemDisabled(item, row.id)) return
  row.name = item.name
  row.category = item.category
  row.catalogId = item.id
  row.maxAvailable = item.available
  row.amount = Math.min(Math.max(1, row.amount || 1), item.available)
  closeMaterialSuggestions()
  emitUpdate()
  focusMaterialAmount(row.id)
}

function serializeFilledMaterials(list?: PlanerBlockMaterial[]): string {
  return JSON.stringify(
    (list ?? [])
      .filter(m => m.name.trim().length > 0)
      .map(m => ({
        catalogId: m.catalogId ?? '',
        name: m.name.trim(),
        amount: Math.max(1, Math.round(m.amount || 1)),
      })),
  )
}

function hasMaterialChangesVsProp(): boolean {
  if (!draft.value || !props.block) return false
  return serializeFilledMaterials(draft.value.materials) !== serializeFilledMaterials(props.block.materials)
}

function commitMaterialChangesIfNeeded() {
  if (isCreateMode.value || !draft.value) return
  if (hasMaterialChangesVsProp()) {
    emitUpdate()
    return
  }
  if (isLocalDirty.value && emitUpdateTimer === null && props.saveStatus !== 'saving') {
    isLocalDirty.value = false
    emit('dirtyChange', false)
  }
}

function shouldShowCustomMaterialOption(row: PlanerBlockMaterial): boolean {
  const q = row.name.trim().toLowerCase()
  if (!q) return false
  return !props.materialCatalog.some(c => c.name.trim().toLowerCase() === q)
}

function selectCustomMaterialForRow(row: PlanerBlockMaterial) {
  const trimmed = row.name.trim()
  if (!trimmed) return
  row.name = trimmed
  row.catalogId = undefined
  row.maxAvailable = undefined
  row.category = ''
  closeMaterialSuggestions()
  emitUpdate()
  focusMaterialAmount(row.id)
}

function handleMaterialNameFocus(rowId: string) {
  isMaterialFieldFocused.value = true
  openMaterialSuggestions(rowId)
}

function handleMaterialNameBlur(row: PlanerBlockMaterial) {
  // Let popover option clicks run before deciding whether focus left the material editor.
  window.setTimeout(() => {
    const activeEl = document.activeElement
    const anchor = materialAnchorRefs.get(row.id)
    if (anchor && activeEl instanceof Node && anchor.contains(activeEl)) return
    const amountInput = materialAmountInputRefs.get(row.id)
    if (amountInput && activeEl === amountInput) return
    isMaterialFieldFocused.value = false
    if (activeMaterialRowId.value === row.id) {
      closeMaterialSuggestions()
    }
    commitMaterialChangesIfNeeded()
  }, 120)
}

function handleMaterialAmountFocus() {
  isMaterialFieldFocused.value = true
}

function handleMaterialAmountBlur() {
  window.setTimeout(() => {
    const activeEl = document.activeElement
    const insideMaterial = Array.from(materialNameInputRefs.values()).some(el => el === activeEl)
      || Array.from(materialAmountInputRefs.values()).some(el => el === activeEl)
    if (!insideMaterial) {
      isMaterialFieldFocused.value = false
      commitMaterialChangesIfNeeded()
    }
  }, 120)
}

function handleMaterialNameInput(row: PlanerBlockMaterial) {
  if (row.catalogId) {
    const cat = props.materialCatalog.find(c => c.id === row.catalogId)
    if (!cat || cat.name !== row.name) {
      row.catalogId = undefined
      row.maxAvailable = undefined
    }
  }
  openMaterialSuggestions(row.id)
  if (!isCreateMode.value) {
    isLocalDirty.value = true
    emit('dirtyChange', true)
  }
}

function getMaterialCompletionSuffix(row: PlanerBlockMaterial): string {
  if (activeMaterialRowId.value !== row.id || isDraggingMaterial.value) return ''
  const typed = row.name
  if (!typed.trim()) return ''
  const top = filteredCatalog.value.find(
    item => !isCatalogItemDisabled(item, row.id) && item.name.toLowerCase().startsWith(typed.toLowerCase()),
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
      if (!isCatalogItemDisabled(list[idx]!, row.id)) {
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
      if (!isCatalogItemDisabled(list[idx]!, row.id)) {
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
      item => !isCatalogItemDisabled(item, row.id) && item.name.toLowerCase().startsWith(row.name.toLowerCase()),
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
    if (highlighted && !isCatalogItemDisabled(highlighted, row.id)) {
      selectCatalogMaterialForRow(row, highlighted)
      return
    }
    const inlineMatch = row.name.trim()
      ? list.find(item => !isCatalogItemDisabled(item, row.id) && item.name.toLowerCase().startsWith(row.name.toLowerCase()))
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
  focusMaterialName(next.id)
}

function handleMaterialAmountEnter(index: number) {
  if (!draft.value?.materials) return
  const currentRow = draft.value.materials[index]
  if (currentRow?.name.trim()) {
    commitMaterialChangesIfNeeded()
  }
  const nextRow = draft.value.materials[index + 1]
  if (nextRow) {
    focusMaterialName(nextRow.id)
    return
  }
  addMaterialRow()
}

function removeMaterial(id: string) {
  if (!draft.value) return
  const removed = (draft.value.materials ?? []).find(m => m.id === id)
  const remaining = (draft.value.materials ?? []).filter(m => m.id !== id)
  draft.value.materials = remaining.length > 0 ? remaining : [createEmptyMaterial()]
  if (removed && removed.name.trim().length > 0) {
    emitUpdate()
  }
}

function updateMaterialAmount(item: PlanerBlockMaterial, raw: string | number) {
  const num = Math.max(1, Number.parseInt(String(raw), 10) || 1)
  const maxAvail = getEffectiveMaxAvailable(item)
  item.amount = maxAvail !== undefined && maxAvail > 0 ? Math.min(num, maxAvail) : num
  if (!item.name.trim()) return
  scheduleEmitUpdate(600)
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
    .map(id => findRecipe(id))
    .filter((r): r is RecipeOption => Boolean(r)),
)

const targetPortions = computed(() => (
  props.participantCount && props.participantCount > 0 ? props.participantCount : 0
))

function getRecipeTags(recipe: RecipeOption): string[] {
  return (recipe.diet ?? '')
    .split('·')
    .map(tag => tag.trim())
    .filter(Boolean)
}

function getScaledRecipeIngredients(recipe: RecipeOption) {
  const base = recipe.portions
  if (targetPortions.value <= 0 || !base || base <= 0 || base === targetPortions.value) return recipe.ingredients
  const factor = targetPortions.value / base
  return recipe.ingredients.map(item => ({
    ...item,
    amount: scaleIngredientAmount(item.amount, factor),
  }))
}

function getRecipeScalingTitle(recipe: RecipeOption): string | undefined {
  const base = recipe.portions
  if (targetPortions.value <= 0 || !base || base <= 0) return undefined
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
    .map(id => findRecipe(id))
    .filter((r): r is RecipeOption => Boolean(r))
  draft.value.recipeIds = uniqueIds
  draft.value.recipeId = uniqueIds[0]
  draft.value.recipeName = resolved.length > 0
    ? resolved.map(r => r.name).join(', ')
    : undefined
  emitUpdate()
}

function toggleRecipe(recipe: RecipeOption) {
  syncDraftRecipes(togglePlannedRecipe(draftRecipeIds.value, recipe.id, findRecipe))
}

function removeRecipe(recipeId: string) {
  const blockId = draft.value?.id
  const current = draftRecipeIds.value
  const removedIndex = current.indexOf(recipeId)
  const removedRecipe = findRecipe(recipeId)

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

function openRecipeDetail(recipe: RecipeOption) {
  detailRecipe.value = recipe
  recipeDetailModalOpen.value = true
}

function openRecipeCustomize(recipe: RecipeOption) {
  recipeDetailModalOpen.value = false
  customizingRecipe.value = recipe
  customizeModalOpen.value = true
}

async function handleRecipeCustomized(data: RecipeModalSavePayload) {
  const base = customizingRecipe.value
  const blockId = draft.value?.id
  if (!base) return
  const result = await customizeRecipeForPlanner(base, data)
  if (!result.ok || !result.recipe) return
  customizeModalOpen.value = false
  if (!draft.value || draft.value.id !== blockId) return
  const copyId = result.recipe.id
  expandedRecipeIds[copyId] = Boolean(expandedRecipeIds[base.id])
  syncDraftRecipes(draftRecipeIds.value.map(id => id === base.id ? copyId : id))
}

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

async function handleRecipeCreated(data: RecipeModalSavePayload) {
  const blockId = draft.value?.id
  // Erst speichern: Die endgültige Rezept-ID vergibt das Backend.
  const result = await addRecipe(createRecipeFromModalData(data))
  if (!result.ok || !result.recipe) return
  recipeModalOpen.value = false
  if (!draft.value || draft.value.id !== blockId) return
  syncDraftRecipes([...draftRecipeIds.value, result.recipe.id])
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

        <!-- Top Action Bar (Mobile: Back Left | Type Center | More Right; Desktop: Type Left | Title Center (on scroll) | More | Close Right) -->
        <div
          :class="cn(
            'relative grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 transition-colors md:flex md:justify-between md:px-6 md:py-3',
            currentTypeMeta.headerClass,
          )"
        >
          <MobileBackButton
            aria-label="Zurück zum Planer"
            :class="cn('justify-self-start', currentTypeMeta.actionButtonClass)"
            @click="open = false"
          />

          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                aria-label="Blocktyp ändern"
                :class="cn(
                  'inline-flex h-8 shrink-0 items-center justify-self-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:-ml-2.5 md:justify-self-auto',
                  currentTypeMeta.actionButtonClass,
                )"
              >
                <component
                  :is="currentTypeMeta.icon"
                  class="size-3.5 shrink-0"
                />
                <span>{{ currentTypeMeta.label }}</span>
                <ChevronDown class="size-3.5 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              :align="isMobileViewport ? 'center' : 'start'"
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
              'pointer-events-none absolute left-1/2 hidden -translate-x-1/2 truncate text-center text-sm font-semibold transition-all duration-200 md:block',
              effectiveSaveState !== 'idle'
                ? 'max-w-[calc(100%-22rem)]'
                : 'max-w-[calc(100%-17rem)]',
              isTitleHidden
                ? 'translate-y-0 opacity-100'
                : 'translate-y-1 opacity-0',
            )"
          >
            {{ draft.title || 'Neuer Block' }}
          </span>

          <div class="flex shrink-0 items-center justify-end gap-1.5">
            <template v-if="isCreateMode">
              <Button
                type="button"
                size="sm"
                class="hidden md:inline-flex"
                @click="handleCreate"
              >
                Erstellen
              </Button>
            </template>
            <template v-else>
              <span
                v-if="effectiveSaveState !== 'idle'"
                role="status"
                aria-live="polite"
                :title="effectiveSaveState === 'saving'
                  ? 'Speichert …'
                  : effectiveSaveState === 'error'
                    ? (props.saveError || 'Fehler beim Speichern')
                    : 'Gespeichert'"
                :class="cn(
                  'mr-0.5 inline-flex items-center gap-1.5 text-xs font-medium sm:mr-1',
                  effectiveSaveState === 'error' ? 'text-destructive opacity-100' : 'opacity-75',
                )"
              >
                <LoaderCircle
                  v-if="effectiveSaveState === 'saving'"
                  class="size-4 animate-spin sm:size-3.5"
                  aria-hidden="true"
                />
                <AlertTriangle
                  v-else-if="effectiveSaveState === 'error'"
                  class="size-4 sm:size-3.5"
                  aria-hidden="true"
                />
                <Check
                  v-else
                  class="size-4 sm:size-3.5"
                  aria-hidden="true"
                />
                <span class="sr-only sm:not-sr-only">
                  {{ effectiveSaveState === 'saving' ? 'Speichert …' : effectiveSaveState === 'error' ? 'Nicht gespeichert' : 'Gespeichert' }}
                </span>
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
            </template>

            <span
              aria-hidden="true"
              :class="cn('hidden h-4.5 w-px transition-colors md:block', currentTypeMeta.dividerClass)"
            />

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Schließen"
              :class="cn('hidden md:inline-flex', currentTypeMeta.actionButtonClass)"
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
          <div
            v-if="props.remoteConflict"
            role="alert"
            :class="cn(
              'mx-5 mt-4 flex flex-col gap-2.5 rounded-lg p-3 text-sm md:mx-6',
              props.remoteConflict.kind === 'deleted'
                ? 'bg-destructive/10 text-destructive'
                : 'bg-brand-amber text-brand-amber-foreground',
            )"
          >
            <div class="flex items-start gap-2">
              <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p class="leading-snug">
                <template v-if="props.remoteConflict.kind === 'deleted'">
                  Dieser Termin wurde von jemand anderem gelöscht. Deine Eingaben bleiben hier erhalten.
                </template>
                <template v-else>
                  Dieser Termin wurde von jemand anderem aktualisiert. Deine lokalen Änderungen wurden nicht überschrieben.
                </template>
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2 pl-6">
              <template v-if="props.remoteConflict.kind === 'deleted'">
                <Button
                  type="button"
                  size="sm"
                  @click="handleRecreateFromDeleted"
                >
                  <Plus class="size-3.5" />
                  Als neuen Termin anlegen
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  @click="open = false"
                >
                  Schließen
                </Button>
              </template>
              <template v-else>
                <Button
                  type="button"
                  size="sm"
                  @click="emit('reloadRemote')"
                >
                  <RefreshCw class="size-3.5" />
                  Neu laden
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  @click="emit('keepLocal')"
                >
                  Änderungen behalten
                </Button>
              </template>
            </div>
          </div>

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
                  placeholder="Neuer Block"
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
            <div class="px-5 pb-2 md:px-6">
              <div
                ref="peopleRowRef"
                class="flex flex-wrap items-center gap-2"
              >
                <PersonTag
                  v-for="label in draft.people"
                  :key="label"
                  :name="label"
                  :avatar="resolvePersonFromOptions(label, props.people)?.avatar"
                  :initials="resolvePersonFromOptions(label, props.people)?.initials"
                  :avatar-class="resolvePersonFromOptions(label, props.people)?.avatarClass"
                  variant="outline"
                  removable
                  @remove="removePerson(label)"
                />

                <ResponsivePopover
                  v-model:open="peopleOpen"
                  title="Verantwortliche hinzufügen"
                  description="Suche und wähle eine oder mehrere verantwortliche Personen aus."
                  align="start"
                  :anchor="peopleRowRef"
                  :side-offset="6"
                  content-class="w-76 overflow-hidden p-0"
                  drawer-content-class="h-[75dvh]"
                >
                  <template #trigger>
                    <Button
                      type="button"
                      variant="ghost"
                      :size="showAddPersonLabel ? 'sm' : 'icon-sm'"
                      roundness="rounded"
                      :aria-label="!showAddPersonLabel ? 'Verantwortliche hinzufügen' : undefined"
                      :class="showAddPersonLabel ? '-ml-2.5 text-muted-foreground hover:text-foreground' : '-ml-1'"
                    >
                      <Plus class="size-4" />
                      <span v-if="showAddPersonLabel">Verantwortliche hinzufügen</span>
                    </Button>
                  </template>

                  <template #drawer-subheader>
                    <SearchInput
                      v-model="personQuery"
                      type="search"
                      enterkeyhint="search"
                      clearable
                      placeholder="Person suchen …"
                      aria-label="Person suchen"
                      @keydown="handlePersonSearchKeydown"
                    />
                  </template>

                  <template #default="{ isMobile }">
                    <PlanerPeopleList
                      v-if="isMobile"
                      variant="sheet"
                      :people="filteredPeople"
                      :selected="draft.people"
                      @toggle="togglePerson"
                    />
                    <div
                      v-else
                      class="flex flex-col"
                    >
                      <div class="border-b border-border p-1.5">
                        <SearchInput
                          v-model="personQuery"
                          variant="subtle"
                          :completion-suffix="personCompletionSuffix"
                          :show-enter-hint="Boolean(personCompletionSuffix) || highlightedPersonIndex >= 0"
                          placeholder="Person suchen …"
                          aria-label="Person suchen"
                          @keydown="handlePersonSearchKeydown"
                        />
                      </div>
                      <PlanerPeopleList
                        :people="filteredPeople"
                        :selected="draft.people"
                        :highlighted-index="highlightedPersonIndex"
                        max-height="220px"
                        @highlight="highlightedPersonIndex = $event"
                        @toggle="togglePerson"
                      />
                    </div>
                  </template>
                </ResponsivePopover>
              </div>
            </div>
          </div>

          <!-- Tabs (website variant="nav", sticky while scrolling) -->
          <Tabs
            v-model="activeTab"
            :class="cn('flex flex-col gap-0', isCreateMode && 'pb-24 md:pb-0')"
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
                  <Badge
                    v-if="filledMaterialsCount > 0"
                    variant="secondary"
                    size="sm"
                    class="tabular-nums text-muted-foreground in-data-[state=active]:bg-background/80 in-data-[state=active]:text-foreground"
                  >
                    {{ filledMaterialsCount }}
                  </Badge>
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
              <!-- Notizen (shared RichTextEditor component) -->
              <section
                class="flex flex-col gap-3"
                @focusout="flushEmitUpdate"
              >
                <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                  Notizen
                </h3>
                <RichTextEditor
                  v-model="draft.notesHtml"
                  placeholder="Notizen oder Ablauf hinzufügen …"
                  aria-label="Notizen"
                  min-height-class="min-h-40"
                  @update:model-value="scheduleEmitUpdate(NOTES_DEBOUNCE_MS)"
                />
              </section>

              <!-- Anhänge (Google Drive-style preview cards + Drive link support) -->
              <PlanerAttachments
                :attachments="draft.attachments ?? []"
                :accepted-files="ACCEPTED_FILES"
                :max-file-size-bytes="MAX_FILE_SIZE_BYTES"
                :uploaded-by="props.currentUserName"
                :is-uploading="isUploadingAttachment"
                @add-files="addFiles"
                @files-rejected="handleFilesRejected"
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
              <div class="grid grid-cols-[minmax(0,1fr)_80px] items-center gap-2.5 text-sm font-medium text-muted-foreground">
                <span>Material</span>
                <span>Menge</span>
              </div>

              <!-- Draggable Material Rows (shared DraggableRowList component) -->
              <DraggableRowList
                ref="materialListRef"
                :items="draft.materials ?? []"
                grid-class="grid grid-cols-[minmax(0,1fr)_80px] items-center gap-2.5"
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
                        <span
                          v-if="item.name.trim()"
                          aria-hidden="true"
                          class="pointer-events-none absolute top-1/2 left-1.5 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-md bg-secondary text-foreground"
                        >
                          <component
                            :is="getMaterialCategoryIcon(item.category)"
                            class="size-3.5"
                          />
                        </span>
                        <div
                          v-if="getMaterialCompletionSuffix(item)"
                          aria-hidden="true"
                          :class="cn(
                            'pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent pr-3 text-sm whitespace-pre',
                            item.name.trim() ? 'pl-9.5' : 'pl-3',
                          )"
                        >
                          <span class="invisible">{{ item.name }}</span>
                          <span class="text-muted-foreground">{{ getMaterialCompletionSuffix(item) }}</span>
                        </div>
                        <Input
                          :ref="(el) => setMaterialNameRef(item.id, el)"
                          v-model="item.name"
                          placeholder="Material"
                          aria-label="Material"
                          :class="item.name.trim() ? 'pl-9.5' : undefined"
                          @focus="handleMaterialNameFocus(item.id)"
                          @blur="handleMaterialNameBlur(item)"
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
                          :disabled="isCatalogItemDisabled(catItem, item.id)"
                          :class="cn(
                            'flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left transition-colors',
                            isCatalogItemDisabled(catItem, item.id)
                              ? 'cursor-not-allowed opacity-65'
                              : highlightedMaterialIndex === cIdx
                                ? 'bg-accent text-accent-foreground'
                                : 'hover:bg-accent hover:text-accent-foreground',
                          )"
                          @mouseenter="() => { if (!isCatalogItemDisabled(catItem, item.id)) highlightedMaterialIndex = cIdx }"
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
                              isCatalogItemDisabled(catItem, item.id) ? 'text-muted-foreground' : 'text-foreground',
                            )"
                          >
                            {{ catItem.name }}
                          </span>
                          <Badge
                            v-if="isCatalogMaterialTaken(catItem.id, item.id)"
                            variant="secondary"
                            class="shrink-0"
                          >
                            Bereits gewählt
                          </Badge>
                          <Badge
                            v-else-if="catItem.blocked"
                            class="shrink-0 border-transparent bg-status-defect text-status-defect-foreground"
                          >
                            Belegt
                          </Badge>
                          <span
                            v-else
                            class="shrink-0 text-xs text-muted-foreground"
                          >
                            {{ catItem.available }} frei
                          </span>
                        </button>
                        <p
                          v-if="filteredCatalog.length === 0 && !shouldShowCustomMaterialOption(item)"
                          class="px-2 py-3 text-center text-xs text-muted-foreground"
                        >
                          {{ props.materialCatalog.length === 0 ? 'Kein Material verfügbar' : 'Kein Material gefunden' }}
                        </p>
                        <button
                          v-if="shouldShowCustomMaterialOption(item)"
                          type="button"
                          class="flex w-full items-center gap-2.5 border-t border-border px-2 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
                          @mousedown.prevent
                          @click="selectCustomMaterialForRow(item)"
                        >
                          <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                            <Plus class="size-3.5" />
                          </span>
                          <span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                            „{{ item.name.trim() }}“ als eigenes Material hinzufügen
                          </span>
                        </button>
                      </MenuScrollContainer>
                    </PopoverContent>
                  </Popover>

                  <!-- Menge (no unit dropdown, Enter -> next row) -->
                  <Input
                    :ref="(el) => setMaterialAmountRef(item.id, el)"
                    :model-value="!item.name.trim() && item.amount === 1 ? '' : item.amount"
                    type="number"
                    min="1"
                    :max="getEffectiveMaxAvailable(item)"
                    placeholder="1"
                    aria-label="Menge"
                    class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    @focus="handleMaterialAmountFocus"
                    @blur="handleMaterialAmountBlur"
                    @update:model-value="(val) => updateMaterialAmount(item, val)"
                    @keydown.enter.prevent="handleMaterialAmountEnter(index)"
                  />

                  <!-- Remove button (absolutely positioned in right margin with 4px gap on each side) -->
                  <RowRemoveButton
                    :label="`${item.name || 'Zeile'} entfernen`"
                    :hidden="(draft.materials?.length ?? 0) <= 1 && !item.name"
                    class="absolute top-1/2 -right-7 -translate-y-1/2"
                    @click="removeMaterial(item.id)"
                  />
                </template>

                <template #ghost="{ item }">
                  <div class="relative min-w-0">
                    <span
                      v-if="item.name.trim()"
                      aria-hidden="true"
                      class="pointer-events-none absolute top-1/2 left-1.5 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-md bg-secondary text-foreground"
                    >
                      <component
                        :is="getMaterialCategoryIcon(item.category)"
                        class="size-3.5"
                      />
                    </span>
                    <Input
                      :model-value="item.name"
                      placeholder="Material"
                      readonly
                      tabindex="-1"
                      :class="item.name.trim() ? 'pl-9.5' : undefined"
                    />
                  </div>
                  <Input
                    :model-value="!item.name.trim() && item.amount === 1 ? '' : item.amount"
                    type="number"
                    placeholder="1"
                    readonly
                    tabindex="-1"
                    class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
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
                  :selected-ids="toOriginalRecipeIds(draftRecipeIds, findRecipe)"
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
                  <div class="flex items-stretch gap-3.5 p-3.5">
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

                    <div class="flex min-w-0 flex-1 flex-col gap-2">
                      <div class="flex items-start justify-between gap-2">
                        <div class="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
                          <span class="truncate text-base font-semibold leading-6 text-foreground">
                            {{ recipe.name }}
                          </span>

                          <Badge
                            v-if="recipe.plannerSourceId"
                            variant="outline"
                          >
                            Angepasst
                          </Badge>

                          <OverflowBadgeList
                            v-if="getRecipeTags(recipe).length"
                            :items="getRecipeTags(recipe)"
                            variant="secondary"
                          />
                        </div>

                        <Tooltip>
                          <TooltipTrigger as-child>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              class="shrink-0"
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

                      <div class="mt-auto flex flex-wrap items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          @click="openRecipeCustomize(recipe)"
                        >
                          <Pencil class="size-4" />
                          Anpassen
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          @click="openRecipeDetail(recipe)"
                        >
                          Rezept ansehen
                          <ArrowRight class="size-4" />
                        </Button>
                      </div>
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

                        <Tooltip v-if="targetPortions > 0">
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

        <!-- Mobile Create FAB -->
        <div
          v-if="isCreateMode"
          class="pointer-events-none absolute right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 md:hidden"
        >
          <Button
            type="button"
            class="pointer-events-auto h-14 gap-2 rounded-2xl px-5 shadow-[0_10px_28px_-4px_rgb(0_0_0/0.22),0_2px_10px_-2px_rgb(0_0_0/0.1)] transition-all duration-200 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
            @click="handleCreate"
          >
            <Check class="size-5 shrink-0" />
            <span>Erstellen</span>
          </Button>
        </div>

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
          :loading="recipesBusy"
          @save="handleRecipeCreated"
        />

        <!-- Rezept-Vollansicht Modal -->
        <RecipeDetailModal
          v-if="recipeDetailModalOpen"
          v-model:open="recipeDetailModalOpen"
          :recipe="detailRecipe"
          :initial-portions="targetPortions > 0 ? targetPortions : undefined"
          planner
          @edit="openRecipeCustomize"
        />

        <!-- Rezept nur für diesen Termin anpassen -->
        <RecipeModal
          v-if="customizeModalOpen"
          v-model:open="customizeModalOpen"
          :recipe="customizingRecipe"
          :loading="recipesBusy"
          planner
          @save="handleRecipeCustomized"
        />
      </template>
    </SheetContent>
  </Sheet>
</template>
