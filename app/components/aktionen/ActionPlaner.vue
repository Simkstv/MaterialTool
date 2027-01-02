<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Copy, LoaderCircle, Pencil, Plus, Printer, Redo2, RefreshCw, Trash2, Undo2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { ScrollAreaRoot, ScrollAreaViewport } from 'reka-ui'
import { ScrollBar } from '@/components/ui/scroll-area'
import { useActionReading } from '@/composables/useActionReading'
import { useTaskTarget } from '@/composables/useActionTaskList'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { getEventRecipeIds, useActionPlaner, type PlanerEvent } from '@/composables/useActionPlaner'
import { useDragWiggle } from '@/composables/useDragWiggle'
import {
  fileToBase64,
  inferAttachmentMimeType,
  isUnsignedBigIntId,
  type PlannerBlockWritePayload,
  type PlannerCustomMaterialWriteItem,
} from '@/lib/actionPlannerModel'
import { formatMinutes } from '@/lib/format'
import { addOwnRevision, releaseAttachmentUrls, uploadPendingAttachments } from '@/lib/plannerPendingAttachments'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import EmptyState from '@/components/common/EmptyState.vue'
import MobileFab from '@/components/common/MobileFab.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import { PLANER_TIME_BOUNDS, resolvePeopleUserIds } from './planerConfig'
import PlanerDayStatus from './PlanerDayStatus.vue'
import PlanerBlock, {
  type PlanerBlockIndicatorTab,
  type PlanerBlockSize,
  type PlanerBlockType,
} from './PlanerBlock.vue'
import PlanerBlockModal, {
  type PlanerAnchorRect,
  type PlanerModalBlock,
} from './PlanerBlockModal.vue'
import PlanerBlockDrawer, {
  type PlanerBlockAttachment,
  type PlanerBlockMaterial,
  type PlanerDrawerBlock,
  type PlanerMaterialCatalogItem,
} from './PlanerBlockDrawer.vue'

interface PositionedEvent extends PlanerEvent {
  topPx: number
  heightPx: number
  colIndex: number
  colCount: number
  compact: boolean
  size: PlanerBlockSize
  timeLabel: string
  canRollTop: boolean
  canRollBottom: boolean
  seamTop: boolean
  seamBottom: boolean
  isPlaceholder: boolean
}

const VISIBLE_DAYS = 4
const TIME_AXIS_WIDTH_PX = 68
const MIN_DAY_COLUMN_WIDTH_PX = 220
const DAY_START_MINUTES = PLANER_TIME_BOUNDS.dayStartMinutes
const DAY_END_MINUTES = PLANER_TIME_BOUNDS.dayEndMinutes
const DEFAULT_SCROLL_START_MINUTES = 6 * 60
const SNAP_MINUTES = PLANER_TIME_BOUNDS.stepMinutes
const PIXELS_PER_HOUR = 84
// PlanerBlock adds 4px top/bottom padding (py-1), so 8px + 4px = 12px visual padding matching px-3.
const TIMELINE_PADDING_Y = 8

const timeTicks = [
  '00:00',
  '02:00',
  '04:00',
  '06:00',
  '08:00',
  '10:00',
  '12:00',
  '14:00',
  '16:00',
  '18:00',
  '20:00',
  '22:00',
  '24:00',
]

const route = useRoute()
const router = useRouter()
const emit = defineEmits<{
  printRecipes: []
}>()

const { user } = useCurrentUser()
const {
  days,
  events,
  defaultPortions,
  isLiveMode,
  liveContext,
  contextKey,
  plannerState,
  actionDateRange,
  mappedPeopleOptions,
  availability,
  availabilityExcludeBlockId,
  remoteConflict,
  setActiveEdit,
  dismissRemoteConflict,
  acceptRemoteConflictUpdate,
  reloadPlanner,
  loadPeople,
  loadAvailability,
  refreshAvailability,
  createBlock,
  updateBlock,
  moveBlock,
  archiveBlock,
  restoreBlock,
  uploadBlockAttachment,
  createBlockLinkAttachment,
  archiveBlockAttachment,
  finishedDays,
  setDayDone,
} = useActionPlaner()
const { isReadOnly } = useActionReading()

async function handleDayDone(dayId: string, done: boolean) {
  const outcome = await setDayDone(dayId, done)
  if (outcome.status === 'error') toast.error(outcome.error ?? 'Der Tag konnte nicht gespeichert werden.')
}

const currentUserName = computed(() =>
  [user.value.firstName, user.value.lastName].filter(Boolean).join(' ').trim() || user.value.email || '',
)

const isPlannerLoading = computed(() =>
  isLiveMode.value && (plannerState.value.status === 'idle' || plannerState.value.status === 'loading'),
)
const isPlannerError = computed(() =>
  isLiveMode.value && plannerState.value.status === 'error',
)

const materialCatalog = computed<PlanerMaterialCatalogItem[]>(() =>
  (availability.value?.materials ?? []).map(item => ({
    id: String(item.materialId),
    name: item.name,
    unit: 'Stk.',
    category: item.category,
    available: item.availableQuantity,
    blocked: item.isArchived || item.availableQuantity <= 0,
  })),
)

const drawerActionDateRange = computed(() => {
  const range = actionDateRange.value
  if (!range) return undefined
  return { start: range.startDate, end: range.endDate }
})

function buildWritePayload(
  source: {
    dayId: string
    startMinutes: number
    endMinutes: number
    title: string
    type: PlanerBlockType
    workgroupId?: string | null
    recipeId?: string
    recipeIds?: string[]
    noRecipe?: boolean
    notesHtml?: string
    preferredCol?: number
    revision?: number
    people: string[]
    peopleUserIds?: string[]
    materials?: PlanerBlockMaterial[]
  },
  options: { includeRevision?: boolean } = {},
): PlannerBlockWritePayload {
  const candidateRecipeIds = source.recipeIds?.length
    ? source.recipeIds
    : (source.recipeId ? [source.recipeId] : [])
  const recipeIds = Array.from(new Set(candidateRecipeIds.filter(id => isUnsignedBigIntId(id))))
  const recipeId = recipeIds[0] ?? null
  const peopleUserIds = resolvePeopleUserIds(source.people, mappedPeopleOptions.value, source.peopleUserIds)

  const seenMaterialIds = new Set<number>()
  const materials: Array<{ materialId: number; quantity: number }> = []
  const customMaterials: PlannerCustomMaterialWriteItem[] = []

  for (const row of source.materials ?? []) {
    const trimmedName = row.name.trim()
    if (!trimmedName) continue
    const quantity = Math.max(1, Math.round(row.amount || 1))
    const catalogId = row.catalogId?.trim() ?? ''
    const materialId = /^\d+$/.test(catalogId) ? Number(catalogId) : 0
    if (!Number.isInteger(materialId) || materialId <= 0 || materialId > 4294967295) {
      customMaterials.push({ name: trimmedName.slice(0, 160), quantity })
      continue
    }
    if (seenMaterialIds.has(materialId)) continue
    seenMaterialIds.add(materialId)
    materials.push({ materialId, quantity })
  }

  return {
    blockDate: source.dayId,
    startMinutes: source.startMinutes,
    endMinutes: source.endMinutes,
    title: source.title.trim() || 'Neuer Block',
    blockType: source.type,
    workgroupId: source.workgroupId && isUnsignedBigIntId(source.workgroupId) ? source.workgroupId : null,
    recipeId,
    recipeIds,
    noRecipe: source.noRecipe === true,
    notesHtml: source.notesHtml ?? null,
    preferredCol: source.preferredCol ?? null,
    revision: options.includeRevision ? source.revision : undefined,
    peopleUserIds,
    materials,
    customMaterials,
  }
}

const pendingDrawerUpdates = new Map<string, PlanerDrawerBlock>()
const activeDrawerUpdateIds = new Set<string>()
const drawerReloadKey = ref(0)
const drawerSaveStatus = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const drawerSaveError = ref('')
let drawerSaveFeedbackTimer: ReturnType<typeof setTimeout> | null = null

function clearDrawerSaveFeedbackTimer() {
  if (drawerSaveFeedbackTimer) {
    clearTimeout(drawerSaveFeedbackTimer)
    drawerSaveFeedbackTimer = null
  }
}

async function flushDrawerUpdateQueue(blockId: string) {
  if (activeDrawerUpdateIds.has(blockId)) return
  activeDrawerUpdateIds.add(blockId)
  clearDrawerSaveFeedbackTimer()
  drawerSaveStatus.value = 'saving'
  drawerSaveError.value = ''
  let didSaveAny = false
  try {
    while (pendingDrawerUpdates.has(blockId)) {
      const nextPayload = pendingDrawerUpdates.get(blockId)!
      pendingDrawerUpdates.delete(blockId)
      const current = events.value.find(ev => ev.id === blockId)
      if (!current?.revision) continue

      const beforeSnapshot = buildWritePayload(current, { includeRevision: false })
      const beforeRevision = current.revision

      const payload = buildWritePayload(
        {
          ...nextPayload,
          workgroupId: nextPayload.workgroupId ?? current.workgroupId,
          preferredCol: nextPayload.preferredCol ?? current.preferredCol,
          revision: current.revision,
        },
        { includeRevision: true },
      )

      const outcome = await updateBlock(blockId, payload)
      if (outcome.status === 'error') {
        drawerSaveStatus.value = 'error'
        drawerSaveError.value = outcome.error ?? 'Block konnte nicht gespeichert werden.'
        toast.error(drawerSaveError.value)
        pendingDrawerUpdates.delete(blockId)
        break
      }
      if (outcome.status === 'success' && outcome.data) {
        didSaveAny = true
        const afterSnapshot = buildWritePayload(outcome.data, { includeRevision: false })
        recordDrawerEditUndo(blockId, beforeSnapshot, afterSnapshot, beforeRevision, outcome.data.revision ?? (beforeRevision + 1))
        void refreshAvailability()
      }
    }

    if (drawerSaveStatus.value !== 'error' && !pendingDrawerUpdates.has(blockId)) {
      if (didSaveAny) {
        drawerSaveStatus.value = 'saved'
        drawerBlockDirty.value = false
        clearDrawerSaveFeedbackTimer()
        drawerSaveFeedbackTimer = setTimeout(() => {
          drawerSaveFeedbackTimer = null
          if (drawerSaveStatus.value === 'saved') {
            drawerSaveStatus.value = 'idle'
          }
        }, 1800)
      }
      else {
        drawerSaveStatus.value = 'idle'
      }
    }
  }
  finally {
    activeDrawerUpdateIds.delete(blockId)
  }
}

function loadLivePlannerData() {
  if (!isLiveMode.value) return
  void reloadPlanner()
  // Auswahl für die Bearbeitung
  if (isReadOnly.value) return
  void loadPeople()
  void loadAvailability()
}

watch([contextKey, isReadOnly], () => {
  loadLivePlannerData()
}, { immediate: true })

watch(
  [() => days.value.length, () => isPlannerLoading.value],
  async ([count, loading]) => {
    if (visibleStartIndex.value > maxStartIndex.value) {
      visibleStartIndex.value = maxStartIndex.value
    }
    if (count > 0 && !loading) {
      await nextTick()
      if (isMobileViewport.value) {
        scrollMobileToFirstBlock()
      }
      else {
        handleBodyResize()
        setupDesktopObserver()
      }
    }
  },
)

const effectiveDayStartMinutes = computed(() => DAY_START_MINUTES)
const totalMinutes = computed(() => DAY_END_MINUTES - effectiveDayStartMinutes.value)
const timelineHeightPx = computed(() => (totalMinutes.value / 60) * PIXELS_PER_HOUR)
const visibleTimeTicks = computed(() => timeTicks)

function formatTimeRange(startMinutes: number, endMinutes: number): string {
  return `${formatMinutes(startMinutes)}–${formatMinutes(endMinutes)}`
}

function hasPlainNotes(html?: string): boolean {
  if (!html) return false
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0
}

function countFilledMaterials(materials?: PlanerBlockMaterial[]): number {
  if (!materials?.length) return 0
  return materials.filter(m => m.name.trim().length > 0).length
}

function snapMinutes(minutes: number): number {
  return Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES
}

function resolveBlockSize(heightPx: number): PlanerBlockSize {
  if (heightPx >= 80) return 'Default'
  if (heightPx >= 56) return 'Small'
  return 'Tiny'
}

// Drag & Resize state

interface DragItemOrigin {
  id: string
  dayId: string
  dayIndex: number
  startMinutes: number
  endMinutes: number
  rect: { left: number; top: number; width: number; height: number }
}

interface DragState {
  mode: 'move' | 'resize-top' | 'resize-bottom'
  eventId: string
  originDayId: string
  originDayIndex: number
  originStart: number
  originEnd: number
  previewDayId: string
  previewStart: number
  previewEnd: number
  previewDeltaDay: number
  previewDeltaMinutes: number
  minDeltaDay: number
  maxDeltaDay: number
  minDeltaMinutes: number
  maxDeltaMinutes: number
  multiOrigins: DragItemOrigin[]
  originBoundary: number
  previewBoundary: number
  minBoundary: number
  maxBoundary: number
  upperIds: string[]
  lowerIds: string[]
  shiftActive: boolean
  pointerOffsetX: number
  pointerOffsetY: number
  floatingWidth: number
  floatingHeight: number
  dayInnerWidthByDayId: Record<string, number>
  hasMoved: boolean
  duplicateOnDrop: boolean
  startClientX: number
  startClientY: number
}

interface MarqueeState {
  startX: number
  startY: number
  currentX: number
  currentY: number
  hasMoved: boolean
  additive: boolean
  initialSelectedIds: string[]
}

const bodyScrollRef = ref<HTMLElement | null>(null)
const dayColumnWidthPx = ref<number | null>(null)
const visibleStartIndex = ref(0)
let resizeObserver: ResizeObserver | null = null
let wasTimelineVisible = false

const hasOverflowDays = computed(() => days.value.length > VISIBLE_DAYS)
const maxStartIndex = computed(() => Math.max(0, days.value.length - VISIBLE_DAYS))

const dayJumpPopoverOpen = ref(false)

function isDayVisible(index: number) {
  return index >= visibleStartIndex.value && index < visibleStartIndex.value + VISIBLE_DAYS
}

const visibleRangeLabel = computed(() => {
  if (!days.value.length) return ''
  const first = days.value[visibleStartIndex.value] ?? days.value[0]!
  const endIndex = Math.min(days.value.length - 1, visibleStartIndex.value + VISIBLE_DAYS - 1)
  const last = days.value[endIndex] ?? first

  return first.dayNumber === last.dayNumber
    ? `Tag ${first.dayNumber}`
    : `Tag ${first.dayNumber}–${last.dayNumber}`
})

function selectDayFromPopover(index: number) {
  scrollToDayIndex(index)
  dayJumpPopoverOpen.value = false
}

const dayColumnStyle = computed<Record<string, string> | undefined>(() => {
  if (!hasOverflowDays.value || !dayColumnWidthPx.value) return undefined
  return {
    width: `${dayColumnWidthPx.value}px`,
    flex: '0 0 auto',
  }
})

let programmaticScrollTargetLeft: number | null = null
let programmaticScrollTimer: ReturnType<typeof setTimeout> | null = null

function clearProgrammaticScrollLock() {
  programmaticScrollTargetLeft = null
  if (programmaticScrollTimer) {
    clearTimeout(programmaticScrollTimer)
    programmaticScrollTimer = null
  }
}

function scrollToDayIndex(index: number, behavior: ScrollBehavior = 'smooth') {
  const body = bodyScrollRef.value
  const clamped = Math.max(0, Math.min(maxStartIndex.value, index))
  visibleStartIndex.value = clamped

  if (!body || !hasOverflowDays.value) return
  const colWidth = dayColumnWidthPx.value ?? MIN_DAY_COLUMN_WIDTH_PX
  const targetLeft = clamped * colWidth

  clearProgrammaticScrollLock()
  if (behavior === 'smooth' && Math.abs(body.scrollLeft - targetLeft) > 2) {
    programmaticScrollTargetLeft = targetLeft
    // Safety fallback if smooth scroll is interrupted by user/resize
    programmaticScrollTimer = setTimeout(clearProgrammaticScrollLock, 700)
  }

  body.scrollTo({
    left: targetLeft,
    behavior,
  })
}

function stepDays(delta: number) {
  scrollToDayIndex(visibleStartIndex.value + delta)
}

function scrollToFirstBlock() {
  const body = bodyScrollRef.value
  if (!body) return

  const targetMinutes = events.value.length > 0
    ? Math.min(...events.value.map(ev => ev.startMinutes))
    : DEFAULT_SCROLL_START_MINUTES
  // Colored card starts 4px below block top (py-1), so -8px yields 12px visual top padding matching px-3.
  const targetTop = Math.max(
    0,
    ((targetMinutes - effectiveDayStartMinutes.value) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y - 8,
  )
  body.scrollTop = targetTop
}

function handleBodyResize() {
  const body = bodyScrollRef.value
  if (!body) return

  if (hasOverflowDays.value && body.clientWidth > 0) {
    const available = Math.max(0, body.clientWidth - TIME_AXIS_WIDTH_PX)
    dayColumnWidthPx.value = Math.max(
      MIN_DAY_COLUMN_WIDTH_PX,
      available / VISIBLE_DAYS,
    )
    // Keep current day pinned after resize
    const targetLeft = visibleStartIndex.value * dayColumnWidthPx.value
    if (Math.abs(body.scrollLeft - targetLeft) > 1) {
      body.scrollLeft = targetLeft
    }
  }
  else {
    dayColumnWidthPx.value = null
  }

  const isVisible = body.clientHeight > 0
  if (isVisible && !wasTimelineVisible) {
    wasTimelineVisible = true
    scrollToFirstBlock()
  }
  else if (!isVisible) {
    wasTimelineVisible = false
  }

  if (activeDrag.value?.mode === 'move' && activeDrag.value.hasMoved) {
    refreshCachedDayRects()
  }
}

function handleBodyScroll() {
  const body = bodyScrollRef.value
  if (!body) return

  if (hasOverflowDays.value) {
    if (programmaticScrollTargetLeft !== null) {
      if (Math.abs(body.scrollLeft - programmaticScrollTargetLeft) <= 2) {
        clearProgrammaticScrollLock()
      }
    }
    else {
      const colWidth = dayColumnWidthPx.value ?? MIN_DAY_COLUMN_WIDTH_PX
      const nextStart = Math.max(0, Math.min(maxStartIndex.value, Math.round(body.scrollLeft / colWidth)))
      if (nextStart !== visibleStartIndex.value) {
        visibleStartIndex.value = nextStart
      }
    }
  }

  const drag = activeDrag.value
  if (drag && drag.mode === 'move' && drag.hasMoved) {
    refreshCachedDayRects()
    const { x, y } = dragWiggle.getPointer()
    updateMovePreview(x, y)
  }
}

const dayColumnRefs = new Map<string, HTMLElement>()
const activeDrag = ref<DragState | null>(null)
let floatingX = 0
let floatingY = 0
const floatingContainerRef = ref<HTMLElement | null>(null)
const floatingWiggleRef = ref<HTMLElement | null>(null)
const floatingItemEls = new Map<string, HTMLElement>()
const cachedDayRects = new Map<string, { left: number; right: number; top: number }>()
let cachedBodyRect: { left: number; right: number; top: number; bottom: number } | null = null
let cachedMarqueeRects: Array<{ id: string; left: number; right: number; top: number; bottom: number }> = []
let moveRafId: number | null = null
let pendingPointerX = 0
let pendingPointerY = 0
let pendingAltKey = false

function setFloatingItemRef(id: string, el: HTMLElement | null) {
  if (el) {
    floatingItemEls.set(id, el)
  }
  else {
    floatingItemEls.delete(id)
  }
}

function applyFloatingWiggleStyle() {
  const wiggleEl = floatingWiggleRef.value
  const bounds = activeFloatingBounds.value
  if (!wiggleEl || !bounds) return
  const style = dragWiggle.getWiggleStyle(
    floatingX + bounds.minRelLeft,
    floatingY + bounds.minRelTop,
    bounds.height,
    bounds.width,
  )
  wiggleEl.style.transformOrigin = style.transformOrigin ?? ''
  wiggleEl.style.transform = style.transform ?? ''
}

function applyFloatingStyles() {
  const container = floatingContainerRef.value
  const bounds = activeFloatingBounds.value
  if (!container || !bounds) return

  const left = floatingX + bounds.minRelLeft
  const top = floatingY + bounds.minRelTop
  container.style.transform = `translate3d(${left}px, ${top}px, 0)`
  applyFloatingWiggleStyle()

  const px = dragWiggle.getPointer().x
  for (const item of activeFloatingLayout.value) {
    const el = floatingItemEls.get(item.id)
    if (!el) continue
    const baseLeft = floatingX + item.relLeft
    const widthDiff = item.baseWidth - item.width
    const grabRatioX = item.baseWidth > 0
      ? Math.max(0, Math.min(1, (px - baseLeft) / item.baseWidth))
      : 0.5
    const offsetLeft = widthDiff * grabRatioX
    el.style.left = `${baseLeft - left + offsetLeft}px`
  }
}

const dragWiggle = useDragWiggle({
  reactive: false,
  onUpdate: applyFloatingWiggleStyle,
})

function refreshCachedDayRects() {
  const body = bodyScrollRef.value
  if (body) {
    const rect = body.getBoundingClientRect()
    cachedBodyRect = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
  }
  else {
    cachedBodyRect = null
  }
  cachedDayRects.clear()
  for (const day of days.value) {
    const el = dayColumnRefs.get(day.id)
    if (!el) continue
    const rect = el.getBoundingClientRect()
    cachedDayRects.set(day.id, { left: rect.left, right: rect.right, top: rect.top })
  }
}
const marquee = ref<MarqueeState | null>(null)
const selectedIds = ref<string[]>([])
const isShiftPressed = ref(false)
const editModalOpen = ref(false)
const editModalBlock = ref<PlanerModalBlock | null>(null)
const editAnchorRect = ref<PlanerAnchorRect | null>(null)
const draftCreateBlock = ref<PlanerEvent | null>(null)

const MAX_HISTORY = 50
const undoStack = ref<PlanerEvent[][]>([])
const redoStack = ref<PlanerEvent[][]>([])

interface PlannerMoveSnapshot {
  blockDate: string
  startMinutes: number
  endMinutes: number
  preferredCol: number | null
}

type LiveUndoCommand =
  | { kind: 'create'; blockId: string; revision: number }
  | { kind: 'archive'; blockId: string; revision: number }
  | { kind: 'update'; blockId: string; before: PlannerBlockWritePayload; after: PlannerBlockWritePayload; revision: number }
  | { kind: 'move'; blockId: string; before: PlannerMoveSnapshot; after: PlannerMoveSnapshot; revision: number }
  | { kind: 'batch'; items: LiveUndoCommand[] }

const liveUndoStack = ref<LiveUndoCommand[]>([])
const liveRedoStack = ref<LiveUndoCommand[]>([])
const isApplyingHistory = ref(false)
let activeDrawerEditBurst: { blockId: string; command: Extract<LiveUndoCommand, { kind: 'update' }> } | null = null

const canUndo = computed(() =>
  isLiveMode.value ? liveUndoStack.value.length > 0 && !isApplyingHistory.value : undoStack.value.length > 0,
)
const canRedo = computed(() =>
  isLiveMode.value ? liveRedoStack.value.length > 0 && !isApplyingHistory.value : redoStack.value.length > 0,
)

function cloneWritePayload(p: PlannerBlockWritePayload): PlannerBlockWritePayload {
  return {
    ...p,
    recipeIds: p.recipeIds ? [...p.recipeIds] : undefined,
    peopleUserIds: [...p.peopleUserIds],
    materials: p.materials.map(m => ({ ...m })),
    customMaterials: p.customMaterials ? p.customMaterials.map(cm => ({ ...cm })) : undefined,
  }
}

function pushLiveUndo(command: LiveUndoCommand) {
  liveUndoStack.value = [...liveUndoStack.value.slice(-(MAX_HISTORY - 1)), command]
  liveRedoStack.value = []
}

function clearLiveHistory() {
  liveUndoStack.value = []
  liveRedoStack.value = []
  activeDrawerEditBurst = null
}

function recordDrawerEditUndo(
  blockId: string,
  before: PlannerBlockWritePayload,
  after: PlannerBlockWritePayload,
  _beforeRevision: number,
  afterRevision: number,
) {
  const top = liveUndoStack.value[liveUndoStack.value.length - 1]
  if (
    activeDrawerEditBurst
    && activeDrawerEditBurst.blockId === blockId
    && top === activeDrawerEditBurst.command
  ) {
    activeDrawerEditBurst.command.after = cloneWritePayload(after)
    activeDrawerEditBurst.command.revision = afterRevision
    liveRedoStack.value = []
    return
  }

  const command: Extract<LiveUndoCommand, { kind: 'update' }> = {
    kind: 'update',
    blockId,
    before: cloneWritePayload(before),
    after: cloneWritePayload(after),
    revision: afterRevision,
  }
  activeDrawerEditBurst = { blockId, command }
  pushLiveUndo(command)
}

watch(contextKey, () => {
  clearLiveHistory()
  undoStack.value = []
  redoStack.value = []
})

function cloneEvents(list: PlanerEvent[]): PlanerEvent[] {
  return list.map(ev => ({
    ...ev,
    people: [...ev.people],
    peopleUserIds: ev.peopleUserIds ? [...ev.peopleUserIds] : undefined,
    recipeIds: ev.recipeIds ? [...ev.recipeIds] : undefined,
    noRecipe: ev.noRecipe,
    attachments: ev.attachments ? ev.attachments.map(a => ({ ...a })) : undefined,
    materials: ev.materials ? ev.materials.map(m => ({ ...m })) : undefined,
  }))
}

function commitEvents(nextEvents: PlanerEvent[]) {
  undoStack.value = [...undoStack.value.slice(-(MAX_HISTORY - 1)), cloneEvents(events.value)]
  redoStack.value = []
  events.value = nextEvents
}

function validateCommandRevision(cmd: LiveUndoCommand, direction: 'undo' | 'redo'): string | null {
  if (cmd.kind === 'batch') {
    for (const item of cmd.items) {
      const err = validateCommandRevision(item, direction)
      if (err) return err
    }
    return null
  }
  // archive-on-undo / restore-on-redo:
  const needsExistingActive =
    (direction === 'undo' && (cmd.kind === 'create' || cmd.kind === 'update' || cmd.kind === 'move'))
    || (direction === 'redo' && (cmd.kind === 'archive' || cmd.kind === 'update' || cmd.kind === 'move'))
  if (!needsExistingActive) return null

  const current = events.value.find(ev => ev.id === cmd.blockId)
  if (!current || current.revision !== cmd.revision) {
    return direction === 'undo'
      ? 'Rückgängig nicht möglich: Der Block wurde zwischenzeitlich von jemand anderem geändert oder gelöscht.'
      : 'Wiederholen nicht möglich: Der Block wurde zwischenzeitlich von jemand anderem geändert oder gelöscht.'
  }
  return null
}

async function applyLiveCommand(cmd: LiveUndoCommand, direction: 'undo' | 'redo'): Promise<{ ok: boolean; error?: string }> {
  if (cmd.kind === 'batch') {
    const list = direction === 'undo' ? [...cmd.items].reverse() : cmd.items
    for (const item of list) {
      const res = await applyLiveCommand(item, direction)
      if (!res.ok) return res
    }
    return { ok: true }
  }

  if (cmd.kind === 'create' || cmd.kind === 'archive') {
    const shouldArchive = (direction === 'undo' && cmd.kind === 'create') || (direction === 'redo' && cmd.kind === 'archive')
    if (shouldArchive) {
      const outcome = await archiveBlock(cmd.blockId, cmd.revision)
      if (outcome.status === 'error') {
        return { ok: false, error: outcome.error }
      }
      if (outcome.status === 'success' && outcome.data) {
        cmd.revision = outcome.data.revision
      }
      return { ok: true }
    }
    const outcome = await restoreBlock(cmd.blockId, cmd.revision)
    if (outcome.status === 'error') {
      return { ok: false, error: outcome.error }
    }
    if (outcome.status === 'success' && outcome.data?.revision) {
      cmd.revision = outcome.data.revision
    }
    return { ok: true }
  }

  if (cmd.kind === 'update') {
    const targetPayload = direction === 'undo' ? cmd.before : cmd.after
    const outcome = await updateBlock(cmd.blockId, { ...cloneWritePayload(targetPayload), revision: cmd.revision })
    if (outcome.status === 'error') {
      return { ok: false, error: outcome.error }
    }
    if (outcome.status === 'success' && outcome.data?.revision) {
      cmd.revision = outcome.data.revision
    }
    return { ok: true }
  }

  if (cmd.kind === 'move') {
    const target = direction === 'undo' ? cmd.before : cmd.after
    const outcome = await moveBlock(cmd.blockId, { ...target, revision: cmd.revision })
    if (outcome.status === 'error') {
      return { ok: false, error: outcome.error }
    }
    if (outcome.status === 'success' && outcome.data?.revision) {
      cmd.revision = outcome.data.revision
    }
    return { ok: true }
  }

  return { ok: false }
}

async function undo() {
  if (isLiveMode.value) {
    if (isApplyingHistory.value) return
    const cmd = liveUndoStack.value[liveUndoStack.value.length - 1]
    if (!cmd) return

    const revisionError = validateCommandRevision(cmd, 'undo')
    if (revisionError) {
      toast.error(revisionError)
      return
    }

    isApplyingHistory.value = true
    activeDrawerEditBurst = null
    try {
      const result = await applyLiveCommand(cmd, 'undo')
      if (!result.ok) {
        toast.error(result.error ?? 'Rückgängig konnte nicht ausgeführt werden.')
        return
      }
      liveUndoStack.value = liveUndoStack.value.slice(0, -1)
      liveRedoStack.value = [...liveRedoStack.value.slice(-(MAX_HISTORY - 1)), cmd]
      const validIds = new Set(events.value.map(ev => ev.id))
      selectedIds.value = selectedIds.value.filter(id => validIds.has(id))
      void refreshAvailability()
    }
    finally {
      isApplyingHistory.value = false
    }
    return
  }

  const prev = undoStack.value[undoStack.value.length - 1]
  if (!prev) return
  undoStack.value = undoStack.value.slice(0, -1)
  redoStack.value = [...redoStack.value.slice(-(MAX_HISTORY - 1)), cloneEvents(events.value)]
  events.value = prev
  const validIds = new Set(prev.map(ev => ev.id))
  selectedIds.value = selectedIds.value.filter(id => validIds.has(id))
}

async function redo() {
  if (isLiveMode.value) {
    if (isApplyingHistory.value) return
    const cmd = liveRedoStack.value[liveRedoStack.value.length - 1]
    if (!cmd) return

    const revisionError = validateCommandRevision(cmd, 'redo')
    if (revisionError) {
      toast.error(revisionError)
      return
    }

    isApplyingHistory.value = true
    activeDrawerEditBurst = null
    try {
      const result = await applyLiveCommand(cmd, 'redo')
      if (!result.ok) {
        toast.error(result.error ?? 'Wiederholen konnte nicht ausgeführt werden.')
        return
      }
      liveRedoStack.value = liveRedoStack.value.slice(0, -1)
      liveUndoStack.value = [...liveUndoStack.value.slice(-(MAX_HISTORY - 1)), cmd]
      const validIds = new Set(events.value.map(ev => ev.id))
      selectedIds.value = selectedIds.value.filter(id => validIds.has(id))
      void refreshAvailability()
    }
    finally {
      isApplyingHistory.value = false
    }
    return
  }

  const next = redoStack.value[redoStack.value.length - 1]
  if (!next) return
  redoStack.value = redoStack.value.slice(0, -1)
  undoStack.value = [...undoStack.value.slice(-(MAX_HISTORY - 1)), cloneEvents(events.value)]
  events.value = next
  const validIds = new Set(next.map(ev => ev.id))
  selectedIds.value = selectedIds.value.filter(id => validIds.has(id))
}

watch(editModalOpen, (isOpen) => {
  if (!isOpen) {
    draftCreateBlock.value = null
    selectedIds.value = []
  }
})

function toAnchorRect(rect?: DOMRect | null): PlanerAnchorRect | null {
  if (!rect) return null
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  }
}

const editDrawerOpen = ref(false)
const editDrawerInitialTab = ref<PlanerBlockIndicatorTab | 'recipe' | undefined>(undefined)
const editDrawerBlockId = ref<string | null>(null)
const editDrawerCreateBlock = ref<PlanerDrawerBlock | null>(null)
const isDrawerCreateMode = computed(() => editDrawerCreateBlock.value !== null)
const drawerBlockDirty = ref(false)
const deletedDrawerFallback = ref<PlanerDrawerBlock | null>(null)
const lastDrawerSnapshot = ref<PlanerDrawerBlock | null>(null)

function cloneDrawerBlock(block: PlanerDrawerBlock): PlanerDrawerBlock {
  return {
    ...block,
    people: [...block.people],
    peopleUserIds: block.peopleUserIds ? [...block.peopleUserIds] : [],
    recipeIds: block.recipeIds ? [...block.recipeIds] : undefined,
    attachments: block.attachments ? block.attachments.map(a => ({ ...a })) : [],
    materials: block.materials ? block.materials.map(m => ({ ...m })) : [],
  }
}

const editDrawerBlock = computed<PlanerDrawerBlock | null>(() => {
  if (editDrawerCreateBlock.value) return editDrawerCreateBlock.value
  if (!editDrawerBlockId.value) return null
  const ev = events.value.find(item => item.id === editDrawerBlockId.value)
  if (!ev) return deletedDrawerFallback.value

  const availForBlock = availabilityExcludeBlockId.value === ev.id
    ? availability.value?.materials
    : undefined
  const availById = availForBlock
    ? new Map(availForBlock.map(item => [String(item.materialId), item.availableQuantity]))
    : null

  return {
    id: ev.id,
    dayId: ev.dayId,
    title: ev.title,
    startMinutes: ev.startMinutes,
    endMinutes: ev.endMinutes,
    type: ev.type,
    people: [...ev.people],
    peopleUserIds: ev.peopleUserIds ? [...ev.peopleUserIds] : [],
    workgroupId: ev.workgroupId,
    recipeId: ev.recipeId,
    recipeName: ev.recipeName,
    recipeIds: ev.recipeIds ? [...ev.recipeIds] : (ev.recipeId ? [ev.recipeId] : undefined),
    noRecipe: ev.noRecipe,
    notesHtml: ev.notesHtml ?? '',
    attachments: ev.attachments ? ev.attachments.map(a => ({ ...a })) : [],
    materials: ev.materials
      ? ev.materials.map(m => ({
          ...m,
          maxAvailable: m.catalogId && availById?.has(m.catalogId)
            ? availById.get(m.catalogId)
            : m.maxAvailable,
        }))
      : [],
    preferredCol: ev.preferredCol,
    revision: ev.revision,
  }
})

watch(editDrawerBlock, (block) => {
  if (block && !isDrawerCreateMode.value) {
    lastDrawerSnapshot.value = cloneDrawerBlock(block)
  }
}, { immediate: true })

watch(
  [editDrawerOpen, editDrawerBlockId, drawerBlockDirty, isDrawerCreateMode],
  ([isOpen, blockId, isDirty, isCreate]) => {
    if (!isOpen || isCreate || !blockId) {
      setActiveEdit(null, false)
      return
    }
    setActiveEdit(blockId, isDirty)
  },
)

watch(remoteConflict, (conflict) => {
  if (conflict?.kind === 'deleted' && editDrawerBlockId.value === conflict.blockId) {
    if (lastDrawerSnapshot.value && lastDrawerSnapshot.value.id === conflict.blockId) {
      deletedDrawerFallback.value = cloneDrawerBlock(lastDrawerSnapshot.value)
    }
  }
})

watch(editDrawerOpen, (isOpen) => {
  if (!isOpen) {
    editDrawerBlockId.value = null
    editDrawerInitialTab.value = undefined
    editDrawerCreateBlock.value = null
    draftCreateBlock.value = null
    deletedDrawerFallback.value = null
    lastDrawerSnapshot.value = null
    drawerBlockDirty.value = false
    drawerSaveStatus.value = 'idle'
    drawerSaveError.value = ''
    clearDrawerSaveFeedbackTimer()
    activeDrawerEditBurst = null
    setActiveEdit(null, false)
    selectedIds.value = []
  }
})

function handleDrawerDirtyChange(isDirty: boolean) {
  drawerBlockDirty.value = isDirty
}

function handleReloadRemoteBlock() {
  const blockId = editDrawerBlockId.value
  if (blockId) {
    pendingDrawerUpdates.delete(blockId)
  }
  activeDrawerEditBurst = null
  acceptRemoteConflictUpdate()
  drawerBlockDirty.value = false
  drawerSaveStatus.value = 'idle'
  drawerSaveError.value = ''
  clearDrawerSaveFeedbackTimer()
  drawerReloadKey.value++
}

function syncDrawerBurstRevision(blockId: string, nextRevision: number) {
  if (
    activeDrawerEditBurst
    && activeDrawerEditBurst.blockId === blockId
    && nextRevision > activeDrawerEditBurst.command.revision
  ) {
    activeDrawerEditBurst.command.revision = nextRevision
  }
}

async function handleUploadBlockFileAttachment(
  blockId: string,
  payload: { fileName: string; contentType: string; contentBase64: string },
): Promise<PlanerBlockAttachment | null> {
  const outcome = await uploadBlockAttachment(blockId, payload)
  if (outcome.status === 'error') {
    toast.error(outcome.error ?? 'Die Datei konnte nicht hochgeladen werden.')
    return null
  }
  if (outcome.status === 'success' && outcome.data) {
    syncDrawerBurstRevision(blockId, outcome.data.blockRevision)
    return outcome.data.attachment
  }
  return null
}

async function handleCreateBlockLinkAttachment(
  blockId: string,
  payload: { url: string; title?: string; thumbnailUrl?: string | null },
): Promise<PlanerBlockAttachment | null> {
  const outcome = await createBlockLinkAttachment(blockId, payload)
  if (outcome.status === 'error') {
    toast.error(outcome.error ?? 'Der Link konnte nicht gespeichert werden.')
    return null
  }
  if (outcome.status === 'success' && outcome.data) {
    syncDrawerBurstRevision(blockId, outcome.data.blockRevision)
    return outcome.data.attachment
  }
  return null
}

async function handleDeleteBlockAttachment(
  blockId: string,
  attachment: PlanerBlockAttachment,
): Promise<boolean> {
  const revision = attachment.revision ?? 1
  const outcome = await archiveBlockAttachment(blockId, attachment.id, revision)
  if (outcome.status === 'error') {
    toast.error(outcome.error ?? 'Der Anhang konnte nicht gelöscht werden.')
    return false
  }
  if (outcome.status === 'success' && outcome.data) {
    syncDrawerBurstRevision(blockId, outcome.data.revision)
    return true
  }
  return false
}

function handleKeepLocalBlock() {
  dismissRemoteConflict()
}

function handleRecreateFromDeletedBlock(payload: PlanerDrawerBlock) {
  deletedDrawerFallback.value = null
  dismissRemoteConflict()
  handleCreateDrawerBlock(payload)
}

function openEditModal(ev: PlanerEvent, _anchorEl?: HTMLElement | null, initialTab?: PlanerBlockIndicatorTab | 'recipe') {
  if (isReadOnly.value) return
  editDrawerInitialTab.value = initialTab
  editDrawerBlockId.value = ev.id
  editDrawerOpen.value = true
  if (isLiveMode.value && isUnsignedBigIntId(ev.id)) {
    void loadAvailability({ excludeBlockId: ev.id })
  }
}

function handleActivateBlock(ev: PlanerEvent, initialTab?: PlanerBlockIndicatorTab) {
  if (isReadOnly.value) return
  selectedIds.value = [ev.id]
  openEditModal(ev, undefined, initialTab)
}

let deepLinkDrawerTimer: ReturnType<typeof setTimeout> | null = null

watch(
  [() => route.query.block, () => route.query.drawerTab, () => events.value.length],
  () => {
    const rawBlockId = route.query.block
    if (typeof rawBlockId !== 'string' || !rawBlockId.trim()) return
    const target = events.value.find(ev => ev.id === rawBlockId)
    if (!target) return
    const rawTab = route.query.drawerTab
    const validTab: PlanerBlockIndicatorTab | 'recipe' | undefined
      = rawTab === 'material' || rawTab === 'overview' || rawTab === 'recipe'
        ? rawTab
        : undefined
    if (deepLinkDrawerTimer) clearTimeout(deepLinkDrawerTimer)
    const nextQuery = { ...route.query }
    delete nextQuery.block
    delete nextQuery.drawerTab
    router.replace({ query: nextQuery })
    deepLinkDrawerTimer = setTimeout(() => {
      deepLinkDrawerTimer = null
      openEditModal(target, undefined, validTab)
    }, 220)
  },
  { immediate: true, flush: 'post' },
)

function handleUpdateDrawerBlock(payload: PlanerDrawerBlock) {
  if (isLiveMode.value) {
    pendingDrawerUpdates.set(payload.id, payload)
    void flushDrawerUpdateQueue(payload.id)
    return
  }

  events.value = events.value.map(ev => (
    ev.id === payload.id
      ? {
          ...ev,
          dayId: payload.dayId,
          title: payload.title,
          startMinutes: payload.startMinutes,
          endMinutes: payload.endMinutes,
          type: payload.type,
          people: [...payload.people],
          peopleUserIds: payload.peopleUserIds ? [...payload.peopleUserIds] : undefined,
          recipeId: payload.recipeId,
          recipeName: payload.recipeName,
          recipeIds: payload.recipeIds ? [...payload.recipeIds] : undefined,
          noRecipe: payload.noRecipe,
          notesHtml: payload.notesHtml,
          attachments: payload.attachments?.map(a => ({ ...a })),
          materials: payload.materials?.map(m => ({ ...m })),
        }
      : ev
  ))
}

function openCreateDrawer(dayId: string, startMinutes: number, endMinutes: number) {
  editDrawerBlockId.value = null
  editDrawerCreateBlock.value = {
    id: '__create_drawer__',
    dayId,
    title: '',
    startMinutes,
    endMinutes,
    type: 'Programm',
    people: [],
    peopleUserIds: [],
    notesHtml: '',
    attachments: [],
    materials: [],
  }
  editDrawerOpen.value = true
  if (isLiveMode.value) {
    void loadAvailability()
  }
}

/** Lädt Anhänge an einen schon gespeicherten Block. Ein neuer Versuch betrifft nur die fehlgeschlagenen. */
async function uploadPendingToBlock(blockId: string, attachments: PlanerBlockAttachment[], contextAtCreate: string | null) {
  const toastId = toast.loading(attachments.length === 1 ? 'Anhang wird hochgeladen …' : 'Anhänge werden hochgeladen …')
  const result = await uploadPendingAttachments(attachments, async (attachment) => {
    if (contextKey.value !== contextAtCreate) return { status: 'stale' }
    const file = attachment.file
    const outcome = file
      ? await uploadBlockAttachment(blockId, {
          fileName: file.name,
          contentType: inferAttachmentMimeType(file),
          contentBase64: await fileToBase64(file),
        })
      : await createBlockLinkAttachment(blockId, {
          url: attachment.url ?? '',
          title: attachment.name,
          thumbnailUrl: attachment.thumbnailUrl ?? null,
        })
    if (outcome.status === 'success' && outcome.data) {
      addOwnRevision(liveUndoStack.value, blockId, outcome.data.blockRevision)
    }
    return outcome
  })
  toast.dismiss(toastId)

  const names = (list: PlanerBlockAttachment[]) => list.map(item => `„${item.name}“`).join(', ')
  if (result.aborted.length > 0) {
    toast.error('Der Block ist gespeichert, der Upload wurde aber durch den Wechsel der Ansicht abgebrochen.', {
      description: `Bitte prüfe im Block: ${names([...result.failed, ...result.aborted])}`,
      duration: Infinity,
      closeButton: true,
    })
    return
  }
  if (result.failed.length === 0) return
  toast.error('Der Block ist gespeichert, aber nicht alle Anhänge.', {
    description: [`Nicht hochgeladen: ${names(result.failed)}.`, result.error].filter(Boolean).join(' '),
    duration: Infinity,
    closeButton: true,
    action: {
      label: 'Erneut versuchen',
      onClick: () => void uploadPendingToBlock(blockId, result.failed, contextAtCreate),
    },
  })
}

function openCreateDraft(draft: PlanerDrawerBlock) {
  editDrawerBlockId.value = null
  editDrawerCreateBlock.value = draft
  editDrawerOpen.value = true
  void loadAvailability()
}

/** Einziger Weg, im Live-Modus einen Block aus Modal oder Drawer anzulegen. Anhänge kommen nur aus dem Drawer. */
async function createLiveBlock(draft: PlanerDrawerBlock) {
  const contextAtCreate = contextKey.value
  const pending = (draft.attachments ?? []).filter(attachment => attachment.pending)
  const outcome = await createBlock(buildWritePayload(draft))
  if (outcome.status === 'error') {
    const message = outcome.error ?? 'Block konnte nicht erstellt werden.'
    await nextTick()
    if (pending.length === 0) {
      toast.error(message)
    }
    else if (editDrawerOpen.value || editModalOpen.value) {
      toast.error(message, {
        duration: Infinity,
        closeButton: true,
        action: { label: 'Eingaben öffnen', onClick: () => openCreateDraft(draft) },
      })
    }
    else {
      toast.error(message)
      openCreateDraft(draft)
    }
    return
  }
  // Ab hier zählen nur noch die Dateien selbst, die Vorschau ist geschlossen.
  releaseAttachmentUrls(pending)
  if (outcome.status === 'success' && outcome.data) {
    pushLiveUndo({ kind: 'create', blockId: outcome.data.id, revision: outcome.data.revision ?? 1 })
    void refreshAvailability()
    if (pending.length > 0) await uploadPendingToBlock(outcome.data.id, pending, contextAtCreate)
  }
}

async function handleCreateDrawerBlock(payload: PlanerDrawerBlock) {
  if (isLiveMode.value) {
    await createLiveBlock(payload)
    return
  }

  commitEvents([
    ...events.value,
    {
      id: `block-${Date.now()}`,
      dayId: payload.dayId,
      title: payload.title.trim() || 'Neuer Block',
      startMinutes: payload.startMinutes,
      endMinutes: payload.endMinutes,
      type: payload.type,
      people: [...payload.people],
      peopleUserIds: payload.peopleUserIds ? [...payload.peopleUserIds] : undefined,
      recipeId: payload.recipeId,
      recipeName: payload.recipeName,
      recipeIds: payload.recipeIds ? [...payload.recipeIds] : undefined,
      noRecipe: payload.noRecipe,
      notesHtml: payload.notesHtml,
      attachments: payload.attachments?.map(a => ({ ...a })),
      materials: payload.materials?.map(m => ({ ...m })),
    },
  ])
}

function openCreateModal(event?: MouseEvent) {
  const defaultDayId = days.value[visibleStartIndex.value]?.id ?? days.value[0]?.id
  if (!defaultDayId) return
  if (isMobileViewport.value) {
    openCreateDrawer(defaultDayId, 10 * 60, 11 * 60 + 30)
    return
  }
  editAnchorRect.value = toAnchorRect((event?.currentTarget as HTMLElement | null | undefined)?.getBoundingClientRect())
  editModalBlock.value = {
    dayId: defaultDayId,
    title: '',
    startMinutes: 10 * 60,
    endMinutes: 11 * 60 + 30,
    type: 'Programm',
    people: [],
    peopleUserIds: [],
  }
  editModalOpen.value = true
}

function openCreateModalAt(
  dayId: string,
  startMinutes: number,
  endMinutes: number,
  anchorEl?: HTMLElement | null,
) {
  if (isMobileViewport.value) {
    openCreateDrawer(dayId, startMinutes, endMinutes)
    return
  }
  editAnchorRect.value = toAnchorRect(anchorEl?.getBoundingClientRect())
  editModalBlock.value = {
    dayId,
    title: '',
    startMinutes,
    endMinutes,
    type: 'Programm',
    people: [],
    peopleUserIds: [],
  }
  editModalOpen.value = true
}

async function handleDayDoubleClick(dayId: string, event: MouseEvent) {
  if (isReadOnly.value || editModalOpen.value || editDrawerOpen.value) return

  const target = event.target as HTMLElement | null
  if (target?.closest('[data-planer-block-id]')) return

  const dayEl = dayColumnRefs.get(dayId)
  if (!dayEl) return

  const dayRect = dayEl.getBoundingClientRect()
  const yInTimeline = event.clientY - dayRect.top - TIMELINE_PADDING_Y
  if (yInTimeline < 0 || yInTimeline > timelineHeightPx.value) return

  const rawMinutes = effectiveDayStartMinutes.value + (yInTimeline / PIXELS_PER_HOUR) * 60
  const slotStart = Math.max(
    effectiveDayStartMinutes.value,
    Math.min(
      DAY_END_MINUTES - SNAP_MINUTES,
      Math.floor(rawMinutes / SNAP_MINUTES) * SNAP_MINUTES,
    ),
  )

  const dayEvents = events.value.filter(ev => ev.dayId === dayId)
  const isSlotOccupied = dayEvents.some(
    ev => ev.startMinutes < slotStart + SNAP_MINUTES && ev.endMinutes > slotStart,
  )

  let startMinutes = slotStart
  let endMinutes = Math.min(DAY_END_MINUTES, slotStart + 60)

  if (!isSlotOccupied) {
    let gapStart: number = effectiveDayStartMinutes.value
    let gapEnd: number = DAY_END_MINUTES
    for (const ev of dayEvents) {
      if (ev.endMinutes <= slotStart && ev.endMinutes > gapStart) {
        gapStart = ev.endMinutes
      }
      if (ev.startMinutes >= slotStart + SNAP_MINUTES && ev.startMinutes < gapEnd) {
        gapEnd = ev.startMinutes
      }
    }
    const gapDuration = gapEnd - gapStart
    if (gapDuration >= SNAP_MINUTES) {
      const duration = Math.min(60, gapDuration)
      startMinutes = Math.max(gapStart, Math.min(gapEnd - duration, slotStart))
      endMinutes = startMinutes + duration
    }
  }

  draftCreateBlock.value = {
    id: '__draft__',
    dayId,
    title: '(Kein Titel)',
    startMinutes,
    endMinutes,
    type: 'Programm',
    people: [],
  }

  await nextTick()
  const draftEl = dayEl.querySelector<HTMLElement>('[data-planer-block-id="__draft__"]')
  openCreateModalAt(dayId, startMinutes, endMinutes, draftEl)
}

async function handleSaveModalBlock(payload: PlanerModalBlock) {
  const modalRecipeIds = payload.recipeIds?.length
    ? payload.recipeIds
    : (payload.recipeId ? [payload.recipeId] : [])

  if (isLiveMode.value) {
    if (payload.id) {
      const current = events.value.find(ev => ev.id === payload.id)
      if (!current?.revision) return
      const beforeSnapshot = buildWritePayload(current, { includeRevision: false })
      const writePayload = buildWritePayload(
        {
          ...current,
          dayId: payload.dayId,
          title: payload.title,
          startMinutes: payload.startMinutes,
          endMinutes: payload.endMinutes,
          type: payload.type,
          people: payload.people,
          peopleUserIds: payload.peopleUserIds,
          recipeId: modalRecipeIds[0],
          recipeIds: modalRecipeIds,
          noRecipe: payload.noRecipe,
        },
        { includeRevision: true },
      )
      const outcome = await updateBlock(payload.id, writePayload)
      if (outcome.status === 'error') {
        toast.error(outcome.error ?? 'Block konnte nicht gespeichert werden.')
        return
      }
      if (outcome.status === 'success' && outcome.data) {
        const afterSnapshot = buildWritePayload(outcome.data, { includeRevision: false })
        pushLiveUndo({
          kind: 'update',
          blockId: outcome.data.id,
          before: beforeSnapshot,
          after: afterSnapshot,
          revision: outcome.data.revision ?? (current.revision + 1),
        })
        void refreshAvailability()
      }
      return
    }

    await createLiveBlock({
      ...payload,
      id: '__create_drawer__',
      recipeId: modalRecipeIds[0],
      recipeIds: modalRecipeIds,
    })
    return
  }

  if (payload.id) {
    commitEvents(events.value.map(ev => (
      ev.id === payload.id
        ? {
            ...ev,
            dayId: payload.dayId,
            title: payload.title,
            startMinutes: payload.startMinutes,
            endMinutes: payload.endMinutes,
            type: payload.type,
            people: [...payload.people],
            peopleUserIds: payload.peopleUserIds ? [...payload.peopleUserIds] : undefined,
            recipeId: modalRecipeIds[0],
            recipeName: payload.recipeName,
            recipeIds: modalRecipeIds.length > 0 ? [...modalRecipeIds] : undefined,
            noRecipe: payload.noRecipe,
          }
        : ev
    )))
    return
  }

  commitEvents([
    ...events.value,
    {
      id: `block-${Date.now()}`,
      dayId: payload.dayId,
      title: payload.title,
      startMinutes: payload.startMinutes,
      endMinutes: payload.endMinutes,
      type: payload.type,
      people: [...payload.people],
      peopleUserIds: payload.peopleUserIds ? [...payload.peopleUserIds] : undefined,
      recipeId: modalRecipeIds[0],
      recipeName: payload.recipeName,
      recipeIds: modalRecipeIds.length > 0 ? [...modalRecipeIds] : undefined,
      noRecipe: payload.noRecipe,
    },
  ])
}

async function handleMoreOptionsFromModal(payload: PlanerModalBlock) {
  const modalRecipeIds = payload.recipeIds?.length
    ? payload.recipeIds
    : (payload.recipeId ? [payload.recipeId] : [])

  if (isLiveMode.value) {
    draftCreateBlock.value = null
    if (payload.id) {
      await handleSaveModalBlock(payload)
      editDrawerBlockId.value = payload.id
      editDrawerOpen.value = true
      if (isUnsignedBigIntId(payload.id)) {
        void loadAvailability({ excludeBlockId: payload.id })
      }
      return
    }
    editDrawerBlockId.value = null
    editDrawerCreateBlock.value = {
      id: '__create_drawer__',
      dayId: payload.dayId,
      title: payload.title,
      startMinutes: payload.startMinutes,
      endMinutes: payload.endMinutes,
      type: payload.type,
      people: [...payload.people],
      peopleUserIds: payload.peopleUserIds ? [...payload.peopleUserIds] : [],
      recipeId: modalRecipeIds[0],
      recipeName: payload.recipeName,
      recipeIds: modalRecipeIds.length > 0 ? [...modalRecipeIds] : [],
      noRecipe: payload.noRecipe,
      notesHtml: '',
      attachments: [],
      materials: [],
    }
    editDrawerOpen.value = true
    void loadAvailability()
    return
  }

  let targetId = payload.id
  if (targetId) {
    commitEvents(events.value.map(ev => (
      ev.id === targetId
        ? {
            ...ev,
            dayId: payload.dayId,
            title: payload.title,
            startMinutes: payload.startMinutes,
            endMinutes: payload.endMinutes,
            type: payload.type,
            people: [...payload.people],
            peopleUserIds: payload.peopleUserIds ? [...payload.peopleUserIds] : undefined,
            recipeId: modalRecipeIds[0],
            recipeName: payload.recipeName,
            recipeIds: modalRecipeIds.length > 0 ? [...modalRecipeIds] : undefined,
            noRecipe: payload.noRecipe,
          }
        : ev
    )))
  }
  else {
    targetId = `block-${Date.now()}`
    commitEvents([
      ...events.value,
      {
        id: targetId,
        dayId: payload.dayId,
        title: payload.title,
        startMinutes: payload.startMinutes,
        endMinutes: payload.endMinutes,
        type: payload.type,
        people: [...payload.people],
        peopleUserIds: payload.peopleUserIds ? [...payload.peopleUserIds] : undefined,
        recipeId: modalRecipeIds[0],
        recipeName: payload.recipeName,
        recipeIds: modalRecipeIds.length > 0 ? [...modalRecipeIds] : undefined,
        noRecipe: payload.noRecipe,
      },
    ])
  }

  draftCreateBlock.value = null
  editDrawerBlockId.value = targetId
  editDrawerOpen.value = true
}

async function deleteEventsByIds(ids: string[]) {
  const idSet = new Set(ids)
  if (idSet.size === 0) return

  if (isLiveMode.value) {
    const targets = events.value.filter(ev => idSet.has(ev.id))
    const archivedCommands: LiveUndoCommand[] = []
    let failed = false
    for (const target of targets) {
      if (!target.revision) continue
      const outcome = await archiveBlock(target.id, target.revision)
      if (outcome.status === 'error') {
        failed = true
        toast.error(outcome.error ?? 'Block konnte nicht gelöscht werden.')
      }
      else if (outcome.status === 'success' && outcome.data) {
        archivedCommands.push({
          kind: 'archive',
          blockId: target.id,
          revision: outcome.data.revision,
        })
      }
    }
    if (archivedCommands.length === 1) {
      pushLiveUndo(archivedCommands[0]!)
    }
    else if (archivedCommands.length > 1) {
      pushLiveUndo({ kind: 'batch', items: archivedCommands })
    }
    if (failed) {
      await reloadPlanner()
    }
    void refreshAvailability()
    selectedIds.value = selectedIds.value.filter(id => !idSet.has(id))
    return
  }

  commitEvents(events.value.filter(ev => !idSet.has(ev.id)))
  selectedIds.value = selectedIds.value.filter(id => !idSet.has(id))
}

function handleDeleteModalBlock(id: string) {
  void deleteEventsByIds([id])
}

async function duplicateEventsByIds(ids: string[]) {
  const idSet = new Set(ids)
  const sources = events.value.filter(ev => idSet.has(ev.id))
  if (sources.length === 0) return

  if (isLiveMode.value) {
    const createdIds: string[] = []
    const createdCommands: LiveUndoCommand[] = []
    for (const ev of sources) {
      const payload = buildWritePayload({ ...ev, preferredCol: undefined })
      const outcome = await createBlock(payload)
      if (outcome.status === 'success' && outcome.data) {
        createdIds.push(outcome.data.id)
        createdCommands.push({
          kind: 'create',
          blockId: outcome.data.id,
          revision: outcome.data.revision ?? 1,
        })
      }
      else if (outcome.status === 'error') {
        toast.error(outcome.error ?? 'Block konnte nicht dupliziert werden.')
      }
    }
    if (createdCommands.length === 1) {
      pushLiveUndo(createdCommands[0]!)
    }
    else if (createdCommands.length > 1) {
      pushLiveUndo({ kind: 'batch', items: createdCommands })
    }
    if (createdIds.length > 0) {
      selectedIds.value = createdIds
      void refreshAvailability()
    }
    return
  }

  const baseTs = Date.now()
  const copies: PlanerEvent[] = sources.map((ev, index) => ({
    ...ev,
    id: `block-${baseTs}-${index}`,
    people: [...ev.people],
    peopleUserIds: ev.peopleUserIds ? [...ev.peopleUserIds] : undefined,
    recipeIds: ev.recipeIds ? [...ev.recipeIds] : undefined,
    noRecipe: ev.noRecipe,
    attachments: ev.attachments ? ev.attachments.map(a => ({ ...a })) : undefined,
    materials: ev.materials ? ev.materials.map(m => ({ ...m })) : undefined,
    preferredCol: undefined,
  }))

  commitEvents([...events.value, ...copies])
  selectedIds.value = copies.map(c => c.id)
}

function resolveContextIds(itemId: string): string[] {
  return selectedIds.value.includes(itemId) && selectedIds.value.length > 1
    ? [...selectedIds.value]
    : [itemId]
}

const suppressContextMenuAutoFocus = ref(false)

function openEditModalFromMenu(ev: PlanerEvent) {
  suppressContextMenuAutoFocus.value = true
  window.setTimeout(() => {
    suppressContextMenuAutoFocus.value = false
    openEditModal(ev)
  }, 180)
}

function handleContextDelete(itemId: string) {
  void deleteEventsByIds(resolveContextIds(itemId))
}

function handleKeyChange(event: KeyboardEvent) {
  isShiftPressed.value = event.shiftKey
  if (event.type !== 'keydown') return

  if (event.key === 'Escape') {
    if (!editDrawerOpen.value) {
      selectedIds.value = []
    }
    return
  }

  if (isReadOnly.value || editModalOpen.value || editDrawerOpen.value || activeDrag.value) return

  const target = event.target as HTMLElement | null
  const isTypingTarget = Boolean(
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable),
  )
  if (isTypingTarget) return

  const isMod = event.metaKey || event.ctrlKey
  const key = event.key.toLowerCase()

  if (isMod && key === 'z') {
    event.preventDefault()
    if (event.shiftKey) {
      redo()
    }
    else {
      undo()
    }
    return
  }

  if (isMod && key === 'y') {
    event.preventDefault()
    redo()
    return
  }

  if (isMod && key === 'd' && selectedIds.value.length > 0) {
    event.preventDefault()
    duplicateEventsByIds(selectedIds.value)
    return
  }

  if ((event.key === 'Backspace' || event.key === 'Delete') && selectedIds.value.length > 0) {
    event.preventDefault()
    void deleteEventsByIds([...selectedIds.value])
  }
}

function handleWindowBlur() {
  isShiftPressed.value = false
}

function handleGlobalPointerDown(event: PointerEvent) {
  if (selectedIds.value.length === 0) return
  const target = event.target as HTMLElement | null
  if (!target) return
  if (bodyScrollRef.value?.contains(target)) return
  if (target.closest('[data-slot="context-menu-content"], [data-slot="popover-content"], [data-slot="dialog-content"], [data-slot="sheet-content"]')) return
  selectedIds.value = []
}

const isMobileViewport = useMediaQuery('(max-width: 767px)')
const mobileVerticalScrollRef = ref<HTMLElement | null>(null)
const mobileDayPagerRef = ref<HTMLElement | null>(null)
const mobilePaginationRef = ref<HTMLElement | null>(null)
const mobileDayIndex = ref(0)
const mobileDayPickerOpen = ref(false)
const mobilePaginationRefs = new Map<number, HTMLElement>()
let mobileScrollRafId: number | null = null

const activeMobileDay = computed(() => days.value[mobileDayIndex.value] ?? days.value[0] ?? null)

function selectMobileDayFromPicker(index: number) {
  mobileDayPickerOpen.value = false
  scrollToMobileDay(index)
}

function setMobilePaginationRef(index: number, el: HTMLElement | null) {
  if (el) {
    mobilePaginationRefs.set(index, el)
  }
  else {
    mobilePaginationRefs.delete(index)
  }
}

function centerMobilePaginationPill(index: number) {
  const pill = mobilePaginationRefs.get(index)
  const container = mobilePaginationRef.value
  if (!pill || !container) return

  const targetLeft = pill.offsetLeft - container.clientWidth / 2 + pill.clientWidth / 2
  container.scrollTo({
    left: Math.max(0, targetLeft),
    behavior: 'smooth',
  })
}

function handleMobileDayScroll() {
  if (mobileScrollRafId !== null) return
  mobileScrollRafId = requestAnimationFrame(() => {
    mobileScrollRafId = null
    const pager = mobileDayPagerRef.value
    if (!pager || pager.clientWidth <= 0) return

    const nextIndex = Math.max(0, Math.min(days.value.length - 1, Math.round(pager.scrollLeft / pager.clientWidth)))
    if (nextIndex !== mobileDayIndex.value) {
      mobileDayIndex.value = nextIndex
      nextTick(() => centerMobilePaginationPill(nextIndex))
    }
  })
}

function scrollToMobileDay(index: number, behavior: ScrollBehavior = 'smooth') {
  const clamped = Math.max(0, Math.min(days.value.length - 1, index))
  mobileDayIndex.value = clamped

  const pager = mobileDayPagerRef.value
  if (pager && pager.clientWidth > 0) {
    pager.scrollTo({
      left: clamped * pager.clientWidth,
      behavior,
    })
  }
  nextTick(() => centerMobilePaginationPill(clamped))
}

function scrollMobileToFirstBlock(dayIndex = mobileDayIndex.value, behavior: ScrollBehavior = 'auto') {
  const container = mobileVerticalScrollRef.value
  if (!container) return

  const day = days.value[dayIndex]
  const dayEvents = day ? events.value.filter(ev => ev.dayId === day.id) : []
  const sourceEvents = dayEvents.length > 0 ? dayEvents : events.value
  const targetMinutes = sourceEvents.length > 0
    ? Math.min(...sourceEvents.map(ev => ev.startMinutes))
    : DEFAULT_SCROLL_START_MINUTES
  const targetTop = Math.max(
    0,
    ((targetMinutes - effectiveDayStartMinutes.value) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y - 12,
  )
  if (behavior === 'smooth') {
    container.scrollTo({ top: targetTop, behavior: 'smooth' })
  }
  else {
    container.scrollTop = targetTop
  }
}

watch(mobileDayIndex, (nextIndex) => {
  if (!isMobileViewport.value) return
  nextTick(() => scrollMobileToFirstBlock(nextIndex, 'smooth'))
})

function setupDesktopObserver() {
  resizeObserver?.disconnect()
  resizeObserver = null
  handleBodyResize()
  if (bodyScrollRef.value) {
    resizeObserver = new ResizeObserver(handleBodyResize)
    resizeObserver.observe(bodyScrollRef.value)
  }
}

watch(isMobileViewport, async (isMobile) => {
  await nextTick()
  if (isMobile) {
    resizeObserver?.disconnect()
    resizeObserver = null
    scrollMobileToFirstBlock()
  }
  else {
    setupDesktopObserver()
  }
})

onMounted(async () => {
  window.addEventListener('keydown', handleKeyChange)
  window.addEventListener('keyup', handleKeyChange)
  window.addEventListener('blur', handleWindowBlur)
  window.addEventListener('pointerdown', handleGlobalPointerDown)

  await nextTick()
  if (isMobileViewport.value) {
    scrollMobileToFirstBlock()
  }
  else {
    setupDesktopObserver()
  }
})

function showDay(index: number) {
  if (isMobileViewport.value) scrollToMobileDay(index)
  else scrollToDayIndex(index)
}

// Aufgaben führen zum ersten Essen ohne Rezept oder zum ersten Tag, der noch nicht fertig ist.
useTaskTarget(
  ['schedule', 'recipes'],
  () => days.value.length > 0 && (!isLiveMode.value || plannerState.value.status === 'ready'),
  (taskKey) => {
    const meal = taskKey === 'recipes'
      ? days.value
          .flatMap(day => events.value
            .filter(event => event.dayId === day.id)
            .sort((a, b) => a.startMinutes - b.startMinutes))
          .find(event => event.type === 'Essen' && !event.noRecipe && getEventRecipeIds(event).length === 0)
      : undefined
    const index = days.value.findIndex(day => meal ? day.id === meal.dayId : !finishedDays.value.has(day.id))
    if (index !== -1) showDay(index)
    if (meal) openEditModal(meal, undefined, 'recipe')
  },
)

function setDayColumnRef(dayId: string, el: HTMLElement | null) {
  if (el) {
    dayColumnRefs.set(dayId, el)
  }
  else {
    dayColumnRefs.delete(dayId)
  }
}

const activeFloatingLayout = computed(() => {
  const drag = activeDrag.value
  if (!drag || drag.mode !== 'move' || !drag.hasMoved) return []

  const anchorOrigin = drag.multiOrigins.find(o => o.id === drag.eventId)
  const anchorLeft = anchorOrigin?.rect.left ?? 0
  const anchorTop = anchorOrigin?.rect.top ?? 0

  return drag.multiOrigins
    .map((origin) => {
      const found = events.value.find(ev => ev.id === origin.id)
      if (!found) return null
      const nextStart = origin.startMinutes + drag.previewDeltaMinutes
      const nextEnd = origin.endMinutes + drag.previewDeltaMinutes
      const nextDay = days.value[origin.dayIndex + drag.previewDeltaDay]
      const lookupId = drag.duplicateOnDrop ? `__dup_preview_${origin.id}` : origin.id
      const targetPos = nextDay
        ? positionedByDay.value[nextDay.id]?.find(p => p.id === lookupId)
        : undefined
      const innerWidth = (nextDay ? drag.dayInnerWidthByDayId[nextDay.id] : undefined) ?? origin.rect.width
      const colCount = targetPos?.colCount ?? 1
      const gapPx = 8
      const targetWidth = colCount === 1 ? innerWidth : (innerWidth - (colCount - 1) * gapPx) / colCount

      return {
        ...found,
        timeLabel: formatTimeRange(nextStart, nextEnd),
        size: targetPos?.size ?? resolveBlockSize(origin.rect.height),
        compact: targetPos?.compact ?? (found.people.length > 1 && colCount > 1),
        relLeft: origin.rect.left - anchorLeft,
        relTop: origin.rect.top - anchorTop,
        baseWidth: origin.rect.width,
        width: targetWidth,
        height: origin.rect.height,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
})

const activeFloatingBounds = computed(() => {
  const items = activeFloatingLayout.value
  if (items.length === 0) return null
  const minRelLeft = Math.min(...items.map(i => i.relLeft))
  const minRelTop = Math.min(...items.map(i => i.relTop))
  const maxRelRight = Math.max(...items.map(i => i.relLeft + i.baseWidth))
  const maxRelBottom = Math.max(...items.map(i => i.relTop + i.height))
  return {
    minRelLeft,
    minRelTop,
    width: maxRelRight - minRelLeft,
    height: maxRelBottom - minRelTop,
  }
})

watch(floatingContainerRef, (el) => {
  if (el) {
    applyFloatingStyles()
  }
})

const marqueeBox = computed(() => {
  const m = marquee.value
  if (!m || !m.hasMoved) return null
  const left = Math.min(m.startX, m.currentX)
  const top = Math.min(m.startY, m.currentY)
  const width = Math.abs(m.currentX - m.startX)
  const height = Math.abs(m.currentY - m.startY)
  return { left, top, width, height }
})

// Compute side-by-side column layout per day (Google Calendar overlap clustering)

function isMovingPlaceholderId(evId: string, drag: DragState | null): boolean {
  if (!drag || drag.mode !== 'move' || !drag.hasMoved) return false
  return drag.duplicateOnDrop
    ? evId.startsWith('__dup_preview_')
    : drag.multiOrigins.some(o => o.id === evId)
}

function layoutDayEvents(dayId: string): PositionedEvent[] {
  const drag = activeDrag.value
  const duplicatePreviews: PlanerEvent[] = []
  if (drag && drag.hasMoved && drag.mode === 'move' && drag.duplicateOnDrop) {
    for (const origin of drag.multiOrigins) {
      const original = events.value.find(ev => ev.id === origin.id)
      const nextDay = days.value[origin.dayIndex + drag.previewDeltaDay]
      if (!original || !nextDay || nextDay.id !== dayId) continue
      duplicatePreviews.push({
        ...original,
        id: `__dup_preview_${origin.id}`,
        dayId: nextDay.id,
        startMinutes: origin.startMinutes + drag.previewDeltaMinutes,
        endMinutes: origin.endMinutes + drag.previewDeltaMinutes,
        preferredCol: undefined,
      })
    }
  }

  const baseEvents = draftCreateBlock.value ? [...events.value, draftCreateBlock.value] : events.value
  const sourceEvents = duplicatePreviews.length > 0 ? [...baseEvents, ...duplicatePreviews] : baseEvents
  const orderById = new Map(sourceEvents.map((ev, index) => [ev.id, index]))

  const dayEvents = sourceEvents
    .map((ev) => {
      if (drag && drag.hasMoved) {
        if (drag.mode === 'move') {
          if (!drag.duplicateOnDrop) {
            const origin = drag.multiOrigins.find(o => o.id === ev.id)
            if (origin) {
              const nextDay = days.value[origin.dayIndex + drag.previewDeltaDay]
              return {
                ...ev,
                dayId: nextDay?.id ?? ev.dayId,
                startMinutes: origin.startMinutes + drag.previewDeltaMinutes,
                endMinutes: origin.endMinutes + drag.previewDeltaMinutes,
              }
            }
          }
        }
        else if (drag.shiftActive) {
          const isUpper = drag.upperIds.includes(ev.id)
          const isLower = drag.lowerIds.includes(ev.id)
          if (isUpper || isLower) {
            return {
              ...ev,
              startMinutes: isLower ? drag.previewBoundary : ev.startMinutes,
              endMinutes: isUpper ? drag.previewBoundary : ev.endMinutes,
            }
          }
        }
        else {
          const origin = drag.multiOrigins.find(o => o.id === ev.id)
          if (origin) {
            return {
              ...ev,
              startMinutes: drag.mode === 'resize-top'
                ? origin.startMinutes + drag.previewDeltaMinutes
                : origin.startMinutes,
              endMinutes: drag.mode === 'resize-bottom'
                ? origin.endMinutes + drag.previewDeltaMinutes
                : origin.endMinutes,
            }
          }
        }
      }
      return ev
    })
    .filter(ev => ev.dayId === dayId)
    .sort((a, b) =>
      a.startMinutes - b.startMinutes ||
      (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0),
    )

  const startMinutesSet = new Set<number>()
  const endMinutesSet = new Set<number>()
  for (const ev of dayEvents) {
    startMinutesSet.add(ev.startMinutes)
    endMinutesSet.add(ev.endMinutes)
  }

  // Group into overlap clusters
  const clusters: PlanerEvent[][] = []
  let currentCluster: PlanerEvent[] = []
  let clusterMaxEnd = -1

  for (const ev of dayEvents) {
    if (currentCluster.length === 0 || ev.startMinutes < clusterMaxEnd) {
      currentCluster.push(ev)
      clusterMaxEnd = Math.max(clusterMaxEnd, ev.endMinutes)
    }
    else {
      clusters.push(currentCluster)
      currentCluster = [ev]
      clusterMaxEnd = ev.endMinutes
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster)
  }

  const positioned: PositionedEvent[] = []

  for (const cluster of clusters) {
    if (cluster.length === 1) {
      const ev = cluster[0]!
      const duration = ev.endMinutes - ev.startMinutes
      const topPx = ((ev.startMinutes - effectiveDayStartMinutes.value) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y
      const heightPx = Math.max(0, (duration / 60) * PIXELS_PER_HOUR)

      const isMovingPlaceholder = isMovingPlaceholderId(ev.id, drag)

      positioned.push({
        ...ev,
        topPx,
        heightPx,
        colIndex: 0,
        colCount: 1,
        compact: false,
        size: resolveBlockSize(heightPx),
        timeLabel: formatTimeRange(ev.startMinutes, ev.endMinutes),
        canRollTop: endMinutesSet.has(ev.startMinutes),
        canRollBottom: startMinutesSet.has(ev.endMinutes),
        seamTop: false,
        seamBottom: false,
        isPlaceholder: isMovingPlaceholder,
      })
      continue
    }

    // Keep stable column order within an overlap cluster so resizing top/bottom never swaps left/right.
    const orderedCluster = [...cluster].sort((a, b) =>
      (a.preferredCol ?? Number.MAX_SAFE_INTEGER) - (b.preferredCol ?? Number.MAX_SAFE_INTEGER) ||
      (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0),
    )

    const colIntervals: Array<Array<{ start: number; end: number }>> = []
    const assignments: Array<{ ev: PlanerEvent; colIndex: number }> = []

    const fitsInCol = (col: number, ev: PlanerEvent) =>
      !(colIntervals[col] ?? []).some(
        other => ev.startMinutes < other.end && ev.endMinutes > other.start,
      )

    for (const ev of orderedCluster) {
      let assignedCol = -1
      if (ev.preferredCol !== undefined && fitsInCol(ev.preferredCol, ev)) {
        assignedCol = ev.preferredCol
      }
      else {
        assignedCol = colIntervals.findIndex((_, col) => fitsInCol(col, ev))
      }

      if (assignedCol === -1) {
        assignedCol = colIntervals.length
      }

      while (colIntervals.length <= assignedCol) {
        colIntervals.push([])
      }
      colIntervals[assignedCol]!.push({ start: ev.startMinutes, end: ev.endMinutes })
      assignments.push({ ev, colIndex: assignedCol })
    }

    // Compact out any empty columns so blocks always span the full available width.
    const usedCols = Array.from(new Set(assignments.map(a => a.colIndex))).sort((a, b) => a - b)
    const compactedColMap = new Map(usedCols.map((col, idx) => [col, idx]))
    const colCount = Math.max(1, usedCols.length)

    for (const { ev, colIndex } of assignments) {
      const duration = ev.endMinutes - ev.startMinutes
      const topPx = ((ev.startMinutes - effectiveDayStartMinutes.value) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y
      const heightPx = Math.max(0, (duration / 60) * PIXELS_PER_HOUR)
      const normalizedCol = compactedColMap.get(colIndex) ?? 0

      const isMovingPlaceholder = isMovingPlaceholderId(ev.id, drag)

      positioned.push({
        ...ev,
        topPx,
        heightPx,
        colIndex: normalizedCol,
        colCount,
        compact: colCount > 1,
        size: resolveBlockSize(heightPx),
        timeLabel: formatTimeRange(ev.startMinutes, ev.endMinutes),
        canRollTop: endMinutesSet.has(ev.startMinutes),
        canRollBottom: startMinutesSet.has(ev.endMinutes),
        seamTop: false,
        seamBottom: false,
        isPlaceholder: isMovingPlaceholder,
      })
    }
  }

  // Assign each Shift seam handle to the full-width block at that boundary when possible.
  for (const item of positioned) {
    if (item.canRollBottom) {
      const upperHasFull = positioned.some(p => p.endMinutes === item.endMinutes && p.colCount === 1)
      const lowerHasFull = positioned.some(p => p.startMinutes === item.endMinutes && p.colCount === 1)
      item.seamBottom = upperHasFull || !lowerHasFull
    }
    if (item.canRollTop) {
      const upperHasFull = positioned.some(p => p.endMinutes === item.startMinutes && p.colCount === 1)
      item.seamTop = !upperHasFull && item.colCount === 1
    }
  }

  return positioned
}

let prevPositionedByDay: Record<string, PositionedEvent[]> | null = null
let prevLayoutEventsRef: PlanerEvent[] | null = null
let prevLayoutDraftRef: PlanerEvent | null = null
let prevLayoutDayStart: number | null = null
let prevDragDirtyDayIds = new Set<string>()
let prevDragMode: DragState['mode'] | null = null
let prevDragHasMoved = false
let prevDragDuplicate = false

const positionedByDay = computed<Record<string, PositionedEvent[]>>(() => {
  const drag = activeDrag.value
  const currentEvents = events.value
  const currentDraft = draftCreateBlock.value
  const currentDayStart = effectiveDayStartMinutes.value
  const dragMode = drag?.mode ?? null
  const dragHasMoved = Boolean(drag?.hasMoved)
  const dragDuplicate = Boolean(drag?.duplicateOnDrop)

  const affectedDayIds = new Set<string>()
  if (drag && dragHasMoved) {
    if (drag.mode === 'move') {
      for (const origin of drag.multiOrigins) {
        if (!drag.duplicateOnDrop) {
          affectedDayIds.add(origin.dayId)
        }
        const nextDay = days.value[origin.dayIndex + drag.previewDeltaDay]
        if (nextDay) {
          affectedDayIds.add(nextDay.id)
        }
      }
    }
    else {
      affectedDayIds.add(drag.originDayId)
    }
  }

  const canReuseCache =
    prevPositionedByDay !== null
    && prevLayoutEventsRef === currentEvents
    && prevLayoutDraftRef === currentDraft
    && prevLayoutDayStart === currentDayStart
    && prevDragMode === dragMode
    && prevDragHasMoved === dragHasMoved
    && prevDragDuplicate === dragDuplicate

  const result: Record<string, PositionedEvent[]> = {}
  for (const day of days.value) {
    const shouldRecompute =
      !canReuseCache
      || affectedDayIds.has(day.id)
      || prevDragDirtyDayIds.has(day.id)

    result[day.id] = shouldRecompute
      ? layoutDayEvents(day.id)
      : (prevPositionedByDay?.[day.id] ?? layoutDayEvents(day.id))
  }

  prevPositionedByDay = result
  prevLayoutEventsRef = currentEvents
  prevLayoutDraftRef = currentDraft
  prevLayoutDayStart = currentDayStart
  prevDragDirtyDayIds = affectedDayIds
  prevDragMode = dragMode
  prevDragHasMoved = dragHasMoved
  prevDragDuplicate = dragDuplicate

  return result
})

const PLANER_BLOCK_MOTION = {
  resize: '85ms cubic-bezier(0.22, 1.2, 0.36, 1)',
  layout: '120ms cubic-bezier(0.22, 1, 0.36, 1)',
} as const

const BLOCK_TRANSITION = [
  `top ${PLANER_BLOCK_MOTION.resize}`,
  `height ${PLANER_BLOCK_MOTION.resize}`,
  `left ${PLANER_BLOCK_MOTION.layout}`,
  `width ${PLANER_BLOCK_MOTION.layout}`,
].join(', ')

const FLOATING_ITEM_TRANSITION = `width ${PLANER_BLOCK_MOTION.layout}, left ${PLANER_BLOCK_MOTION.layout}`

function blockStyle(item: PositionedEvent) {
  const gapPx = 8
  const colWidthExpr = item.colCount === 1
    ? '100%'
    : `calc((100% - ${(item.colCount - 1) * gapPx}px) / ${item.colCount})`
  const leftExpr = item.colIndex === 0
    ? '0px'
    : `calc(${item.colIndex} * ((100% - ${(item.colCount - 1) * gapPx}px) / ${item.colCount} + ${gapPx}px))`

  return {
    top: `${item.topPx}px`,
    height: `${item.heightPx}px`,
    left: leftExpr,
    width: colWidthExpr,
    transition: item.isPlaceholder || dragWiggle.isReducedMotion.value ? 'none' : BLOCK_TRANSITION,
  }
}

function getDayAtClientX(clientX: number, fallbackDayId: string): string {
  let effectiveX = clientX
  if (cachedBodyRect) {
    effectiveX = Math.max(
      cachedBodyRect.left + TIME_AXIS_WIDTH_PX + 1,
      Math.min(cachedBodyRect.right - 1, clientX),
    )
  }

  for (const day of days.value) {
    const rect = cachedDayRects.get(day.id)
    if (!rect) continue
    if (effectiveX >= rect.left && effectiveX <= rect.right) {
      return day.id
    }
  }
  return fallbackDayId
}

function getDayIndex(dayId: string): number {
  return Math.max(0, days.value.findIndex(d => d.id === dayId))
}

function buildOriginsForIds(ids: string[]): DragItemOrigin[] {
  const bodyEl = bodyScrollRef.value
  return ids
    .map((id) => {
      const ev = events.value.find(item => item.id === id)
      if (!ev) return null
      const blockEl = bodyEl?.querySelector<HTMLElement>(`[data-planer-block-id="${id}"]`)
      const rect = blockEl?.getBoundingClientRect()
      return {
        id: ev.id,
        dayId: ev.dayId,
        dayIndex: getDayIndex(ev.dayId),
        startMinutes: ev.startMinutes,
        endMinutes: ev.endMinutes,
        rect: rect
          ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
          : { left: 0, top: 0, width: 220, height: 84 },
      }
    })
    .filter((item): item is DragItemOrigin => item !== null)
}

function startMove(ev: PositionedEvent, pointerEvent: PointerEvent) {
  if (pointerEvent.button !== 0 || ev.id === '__draft__') return

  const blockEl = (pointerEvent.currentTarget as HTMLElement)?.closest('[data-planer-block-id]') as HTMLElement | null
  const rect = blockEl?.getBoundingClientRect()
  if (!rect) return

  const activeIds = selectedIds.value.includes(ev.id) && selectedIds.value.length > 1
    ? [...selectedIds.value]
    : [ev.id]
  const multiOrigins = buildOriginsForIds(activeIds)
  const minDayIndex = Math.min(...multiOrigins.map(o => o.dayIndex))
  const maxDayIndex = Math.max(...multiOrigins.map(o => o.dayIndex))
  const minStart = Math.min(...multiOrigins.map(o => o.startMinutes))
  const maxEnd = Math.max(...multiOrigins.map(o => o.endMinutes))

  const dayInnerWidthByDayId: Record<string, number> = {}
  for (const day of days.value) {
    const el = dayColumnRefs.get(day.id)
    if (el) {
      dayInnerWidthByDayId[day.id] = Math.max(80, el.clientWidth - 24)
    }
  }

  refreshCachedDayRects()

  floatingX = rect.left
  floatingY = rect.top

  activeDrag.value = {
    mode: 'move',
    eventId: ev.id,
    originDayId: ev.dayId,
    originDayIndex: getDayIndex(ev.dayId),
    originStart: ev.startMinutes,
    originEnd: ev.endMinutes,
    previewDayId: ev.dayId,
    previewStart: ev.startMinutes,
    previewEnd: ev.endMinutes,
    previewDeltaDay: 0,
    previewDeltaMinutes: 0,
    minDeltaDay: -minDayIndex,
    maxDeltaDay: Math.max(0, days.value.length - 1) - maxDayIndex,
    minDeltaMinutes: effectiveDayStartMinutes.value - minStart,
    maxDeltaMinutes: DAY_END_MINUTES - maxEnd,
    multiOrigins,
    originBoundary: 0,
    previewBoundary: 0,
    minBoundary: effectiveDayStartMinutes.value,
    maxBoundary: DAY_END_MINUTES,
    upperIds: [],
    lowerIds: [],
    shiftActive: false,
    pointerOffsetX: pointerEvent.clientX - rect.left,
    pointerOffsetY: pointerEvent.clientY - rect.top,
    floatingWidth: rect.width,
    floatingHeight: rect.height,
    dayInnerWidthByDayId,
    hasMoved: false,
    duplicateOnDrop: pointerEvent.altKey,
    startClientX: pointerEvent.clientX,
    startClientY: pointerEvent.clientY,
  }

  attachWindowDragListeners()
  dragWiggle.start(pointerEvent.clientX, pointerEvent.clientY)
}

function startResize(ev: PositionedEvent, edge: 'top' | 'bottom', pointerEvent: PointerEvent) {
  if (pointerEvent.button !== 0 || ev.id === '__draft__') return

  // Freeze current column positions for overlapping blocks on this day during resize.
  const currentDayLayout = positionedByDay.value[ev.dayId] ?? []
  const colById = new Map(
    currentDayLayout
      .filter(item => item.colCount > 1)
      .map(item => [item.id, item.colIndex]),
  )
  events.value = events.value.map(item => (
    item.dayId === ev.dayId
      ? { ...item, preferredCol: colById.get(item.id) }
      : item
  ))

  const blockEl = (pointerEvent.currentTarget as HTMLElement)?.parentElement
  const rect = blockEl?.getBoundingClientRect()

  const activeIds = selectedIds.value.includes(ev.id) && selectedIds.value.length > 1
    ? [...selectedIds.value]
    : [ev.id]
  const multiOrigins = buildOriginsForIds(activeIds)
  const minDeltaMinutes = edge === 'top'
    ? Math.max(...multiOrigins.map(o => effectiveDayStartMinutes.value - o.startMinutes))
    : Math.max(...multiOrigins.map(o => (o.startMinutes + SNAP_MINUTES) - o.endMinutes))
  const maxDeltaMinutes = edge === 'top'
    ? Math.min(...multiOrigins.map(o => (o.endMinutes - SNAP_MINUTES) - o.startMinutes))
    : Math.min(...multiOrigins.map(o => DAY_END_MINUTES - o.endMinutes))

  const boundary = edge === 'top' ? ev.startMinutes : ev.endMinutes
  const sameDayEvents = events.value.filter(item => item.dayId === ev.dayId)
  const upperBlocks = sameDayEvents.filter(item => item.endMinutes === boundary)
  const lowerBlocks = sameDayEvents.filter(item => item.startMinutes === boundary)
  const canRoll = activeIds.length === 1 && upperBlocks.length > 0 && lowerBlocks.length > 0

  floatingX = rect?.left ?? 0
  floatingY = rect?.top ?? 0

  activeDrag.value = {
    mode: edge === 'top' ? 'resize-top' : 'resize-bottom',
    eventId: ev.id,
    originDayId: ev.dayId,
    originDayIndex: getDayIndex(ev.dayId),
    originStart: ev.startMinutes,
    originEnd: ev.endMinutes,
    previewDayId: ev.dayId,
    previewStart: ev.startMinutes,
    previewEnd: ev.endMinutes,
    previewDeltaDay: 0,
    previewDeltaMinutes: 0,
    minDeltaDay: 0,
    maxDeltaDay: 0,
    minDeltaMinutes,
    maxDeltaMinutes,
    multiOrigins,
    originBoundary: boundary,
    previewBoundary: boundary,
    minBoundary: canRoll ? Math.max(...upperBlocks.map(b => b.startMinutes + SNAP_MINUTES)) : effectiveDayStartMinutes.value,
    maxBoundary: canRoll ? Math.min(...lowerBlocks.map(b => b.endMinutes - SNAP_MINUTES)) : DAY_END_MINUTES,
    upperIds: canRoll ? upperBlocks.map(b => b.id) : [],
    lowerIds: canRoll ? lowerBlocks.map(b => b.id) : [],
    shiftActive: pointerEvent.shiftKey && canRoll,
    pointerOffsetX: 0,
    pointerOffsetY: 0,
    floatingWidth: rect?.width ?? 220,
    floatingHeight: rect?.height ?? ev.heightPx,
    dayInnerWidthByDayId: {},
    hasMoved: false,
    duplicateOnDrop: false,
    startClientX: pointerEvent.clientX,
    startClientY: pointerEvent.clientY,
  }

  attachWindowDragListeners()
  dragWiggle.start(pointerEvent.clientX, pointerEvent.clientY)
}

const EDGE_SCROLL_THRESHOLD_PX = 48
const EDGE_SCROLL_MAX_SPEED = 14
let autoScrollRaf: number | null = null

function stopAutoScroll() {
  if (autoScrollRaf !== null) {
    cancelAnimationFrame(autoScrollRaf)
    autoScrollRaf = null
  }
}

function getEdgeScrollDelta(): { dx: number, dy: number } {
  const drag = activeDrag.value
  const body = bodyScrollRef.value
  if (!drag || drag.mode !== 'move' || !drag.hasMoved || !body) return { dx: 0, dy: 0 }

  const rect = cachedBodyRect
  if (!rect) return { dx: 0, dy: 0 }
  const { x: px, y: py } = dragWiggle.getPointer()
  let dx = 0
  let dy = 0

  if (py < rect.top + EDGE_SCROLL_THRESHOLD_PX && body.scrollTop > 0) {
    const intensity = Math.min(1, (rect.top + EDGE_SCROLL_THRESHOLD_PX - py) / EDGE_SCROLL_THRESHOLD_PX)
    dy = -Math.max(2, Math.round(intensity * EDGE_SCROLL_MAX_SPEED))
  }
  else if (py > rect.bottom - EDGE_SCROLL_THRESHOLD_PX && body.scrollTop + body.clientHeight < body.scrollHeight) {
    const intensity = Math.min(1, (py - (rect.bottom - EDGE_SCROLL_THRESHOLD_PX)) / EDGE_SCROLL_THRESHOLD_PX)
    dy = Math.max(2, Math.round(intensity * EDGE_SCROLL_MAX_SPEED))
  }

  if (hasOverflowDays.value) {
    const leftEdge = rect.left + TIME_AXIS_WIDTH_PX
    if (px < leftEdge + EDGE_SCROLL_THRESHOLD_PX && body.scrollLeft > 0) {
      const intensity = Math.min(1, (leftEdge + EDGE_SCROLL_THRESHOLD_PX - px) / EDGE_SCROLL_THRESHOLD_PX)
      dx = -Math.max(3, Math.round(intensity * EDGE_SCROLL_MAX_SPEED))
    }
    else if (px > rect.right - EDGE_SCROLL_THRESHOLD_PX && body.scrollLeft + body.clientWidth < body.scrollWidth) {
      const intensity = Math.min(1, (px - (rect.right - EDGE_SCROLL_THRESHOLD_PX)) / EDGE_SCROLL_THRESHOLD_PX)
      dx = Math.max(3, Math.round(intensity * EDGE_SCROLL_MAX_SPEED))
    }
  }

  return { dx, dy }
}

function stepAutoScroll() {
  const { dx, dy } = getEdgeScrollDelta()
  const body = bodyScrollRef.value
  if ((dx === 0 && dy === 0) || !body) {
    autoScrollRaf = null
    return
  }

  if (dx !== 0) {
    body.scrollLeft += dx
  }
  if (dy !== 0) {
    body.scrollTop += dy
  }
  autoScrollRaf = requestAnimationFrame(stepAutoScroll)
}

function updateEdgeAutoScroll() {
  const { dx, dy } = getEdgeScrollDelta()
  if (dx !== 0 || dy !== 0) {
    if (autoScrollRaf === null) {
      autoScrollRaf = requestAnimationFrame(stepAutoScroll)
    }
  }
  else {
    stopAutoScroll()
  }
}

let dragTabHoverTimer: ReturnType<typeof setTimeout> | null = null

function clearDragTabHoverTimer() {
  if (dragTabHoverTimer) {
    clearTimeout(dragTabHoverTimer)
    dragTabHoverTimer = null
  }
}

function handlePaginationDragEnter(startIndex: number) {
  const drag = activeDrag.value
  if (!drag || drag.mode !== 'move' || !drag.hasMoved) return
  if (startIndex === visibleStartIndex.value) return

  clearDragTabHoverTimer()
  dragTabHoverTimer = setTimeout(() => {
    dragTabHoverTimer = null
    if (activeDrag.value?.mode === 'move' && activeDrag.value.hasMoved) {
      scrollToDayIndex(startIndex)
    }
  }, 350)
}

function updateMovePreview(clientX: number, clientY: number) {
  const drag = activeDrag.value
  if (!drag || drag.mode !== 'move') return

  const targetDayId = getDayAtClientX(clientX, drag.previewDayId)
  const dayRect = cachedDayRects.get(targetDayId)
  if (!dayRect) return

  const blockTopInTimeline = floatingY - dayRect.top - TIMELINE_PADDING_Y
  const rawStart = effectiveDayStartMinutes.value + (blockTopInTimeline / PIXELS_PER_HOUR) * 60
  const rawDeltaMinutes = snapMinutes(rawStart - drag.originStart)
  const rawDeltaDay = getDayIndex(targetDayId) - drag.originDayIndex

  const nextDeltaDay = Math.max(drag.minDeltaDay, Math.min(drag.maxDeltaDay, rawDeltaDay))
  const nextDeltaMinutes = Math.max(drag.minDeltaMinutes, Math.min(drag.maxDeltaMinutes, rawDeltaMinutes))
  if (nextDeltaDay === drag.previewDeltaDay && nextDeltaMinutes === drag.previewDeltaMinutes) {
    return
  }

  drag.previewDeltaDay = nextDeltaDay
  drag.previewDeltaMinutes = nextDeltaMinutes
  drag.previewDayId = days.value[drag.originDayIndex + drag.previewDeltaDay]?.id ?? targetDayId
  drag.previewStart = drag.originStart + drag.previewDeltaMinutes
  drag.previewEnd = drag.originEnd + drag.previewDeltaMinutes
}

function flushMoveFrame() {
  moveRafId = null
  const drag = activeDrag.value
  if (!drag || drag.mode !== 'move') return

  dragWiggle.updateSync(pendingPointerX, pendingPointerY)
  if (drag.duplicateOnDrop !== pendingAltKey) {
    drag.duplicateOnDrop = pendingAltKey
    document.body.style.cursor = drag.duplicateOnDrop ? 'copy' : 'grabbing'
  }
  floatingX = pendingPointerX - drag.pointerOffsetX
  floatingY = pendingPointerY - drag.pointerOffsetY
  updateMovePreview(pendingPointerX, pendingPointerY)
  applyFloatingStyles()
  updateEdgeAutoScroll()
}

function handlePointerMove(pointerEvent: PointerEvent) {
  const drag = activeDrag.value
  if (!drag) return

  const dx = pointerEvent.clientX - drag.startClientX
  const dy = pointerEvent.clientY - drag.startClientY

  if (!drag.hasMoved && Math.hypot(dx, dy) < 4) {
    return
  }

  if (!drag.hasMoved) {
    drag.hasMoved = true
    document.body.style.userSelect = 'none'
    document.body.style.cursor = drag.mode === 'move' ? 'grabbing' : 'ns-resize'
  }

  if (drag.mode === 'move') {
    pendingPointerX = pointerEvent.clientX
    pendingPointerY = pointerEvent.clientY
    pendingAltKey = pointerEvent.altKey
    if (moveRafId === null) {
      moveRafId = requestAnimationFrame(flushMoveFrame)
    }
    return
  }

  const deltaMinutes = snapMinutes((dy / PIXELS_PER_HOUR) * 60)
  const useRolling =
    pointerEvent.shiftKey &&
    drag.upperIds.length > 0 &&
    drag.lowerIds.length > 0

  drag.shiftActive = useRolling

  if (useRolling) {
    drag.previewBoundary = Math.max(
      drag.minBoundary,
      Math.min(drag.maxBoundary, drag.originBoundary + deltaMinutes),
    )
    return
  }

  drag.previewDeltaMinutes = Math.max(
    drag.minDeltaMinutes,
    Math.min(drag.maxDeltaMinutes, deltaMinutes),
  )
  if (drag.mode === 'resize-top') {
    drag.previewStart = drag.originStart + drag.previewDeltaMinutes
  }
  else if (drag.mode === 'resize-bottom') {
    drag.previewEnd = drag.originEnd + drag.previewDeltaMinutes
  }
}

async function handlePointerUp(pointerEvent: PointerEvent) {
  if (moveRafId !== null) {
    cancelAnimationFrame(moveRafId)
    flushMoveFrame()
  }
  const drag = activeDrag.value
  cleanupDragListeners()

  if (drag && !drag.hasMoved && drag.mode === 'move') {
    const isMultiToggle = pointerEvent.shiftKey || pointerEvent.metaKey || pointerEvent.ctrlKey
    if (isMultiToggle) {
      if (selectedIds.value.includes(drag.eventId)) {
        selectedIds.value = selectedIds.value.filter(id => id !== drag.eventId)
      }
      else {
        selectedIds.value = [...selectedIds.value, drag.eventId]
      }
    }
    else {
      selectedIds.value = [drag.eventId]
      const clickedEvent = events.value.find(ev => ev.id === drag.eventId)
      if (clickedEvent) {
        openEditModal(clickedEvent)
      }
    }
    activeDrag.value = null
    return
  }

  if (drag && drag.hasMoved) {
    if (drag.mode === 'move' && drag.duplicateOnDrop) {
      if (isLiveMode.value) {
        const createdIds: string[] = []
        const createdCommands: LiveUndoCommand[] = []
        for (const origin of drag.multiOrigins) {
          const source = events.value.find(ev => ev.id === origin.id)
          if (!source) continue
          const nextDay = days.value[origin.dayIndex + drag.previewDeltaDay]
          const payload = buildWritePayload({
            ...source,
            dayId: nextDay?.id ?? source.dayId,
            startMinutes: origin.startMinutes + drag.previewDeltaMinutes,
            endMinutes: origin.endMinutes + drag.previewDeltaMinutes,
            preferredCol: undefined,
          })
          const outcome = await createBlock(payload)
          if (outcome.status === 'success' && outcome.data) {
            createdIds.push(outcome.data.id)
            createdCommands.push({
              kind: 'create',
              blockId: outcome.data.id,
              revision: outcome.data.revision ?? 1,
            })
          }
          else if (outcome.status === 'error') {
            toast.error(outcome.error ?? 'Block konnte nicht dupliziert werden.')
          }
        }
        if (createdCommands.length === 1) {
          pushLiveUndo(createdCommands[0]!)
        }
        else if (createdCommands.length > 1) {
          pushLiveUndo({ kind: 'batch', items: createdCommands })
        }
        if (createdIds.length > 0) {
          selectedIds.value = createdIds
          void refreshAvailability()
        }
        activeDrag.value = null
        return
      }

      const baseTs = Date.now()
      const newCopies: PlanerEvent[] = []
      drag.multiOrigins.forEach((origin, index) => {
        const source = events.value.find(ev => ev.id === origin.id)
        if (!source) return
        const nextDay = days.value[origin.dayIndex + drag.previewDeltaDay]
        newCopies.push({
          ...source,
          id: `block-${baseTs}-${index}`,
          dayId: nextDay?.id ?? source.dayId,
          startMinutes: origin.startMinutes + drag.previewDeltaMinutes,
          endMinutes: origin.endMinutes + drag.previewDeltaMinutes,
          people: [...source.people],
          peopleUserIds: source.peopleUserIds ? [...source.peopleUserIds] : undefined,
          recipeIds: source.recipeIds ? [...source.recipeIds] : undefined,
          attachments: source.attachments ? source.attachments.map(a => ({ ...a })) : undefined,
          materials: source.materials ? source.materials.map(m => ({ ...m })) : undefined,
          preferredCol: undefined,
        })
      })
      if (newCopies.length > 0) {
        commitEvents([...events.value, ...newCopies])
        selectedIds.value = newCopies.map(c => c.id)
      }
      activeDrag.value = null
      return
    }

    const didChange = drag.mode === 'move'
      ? (drag.previewDeltaDay !== 0 || drag.previewDeltaMinutes !== 0)
      : drag.shiftActive
        ? (drag.previewBoundary !== drag.originBoundary)
        : (drag.previewDeltaMinutes !== 0)

    if (didChange) {
      const nextEvents = events.value.map((ev) => {
        if (drag.mode === 'move') {
          const origin = drag.multiOrigins.find(o => o.id === ev.id)
          if (origin) {
            const nextDay = days.value[origin.dayIndex + drag.previewDeltaDay]
            return {
              ...ev,
              dayId: nextDay?.id ?? ev.dayId,
              startMinutes: origin.startMinutes + drag.previewDeltaMinutes,
              endMinutes: origin.endMinutes + drag.previewDeltaMinutes,
              preferredCol: undefined,
            }
          }
        }
        else if (drag.shiftActive) {
          const isUpper = drag.upperIds.includes(ev.id)
          const isLower = drag.lowerIds.includes(ev.id)
          if (isUpper || isLower) {
            return {
              ...ev,
              startMinutes: isLower ? drag.previewBoundary : ev.startMinutes,
              endMinutes: isUpper ? drag.previewBoundary : ev.endMinutes,
            }
          }
        }
        else {
          const origin = drag.multiOrigins.find(o => o.id === ev.id)
          if (origin) {
            return {
              ...ev,
              startMinutes: drag.mode === 'resize-top'
                ? origin.startMinutes + drag.previewDeltaMinutes
                : origin.startMinutes,
              endMinutes: drag.mode === 'resize-bottom'
                ? origin.endMinutes + drag.previewDeltaMinutes
                : origin.endMinutes,
            }
          }
        }
        return ev
      })

      if (isLiveMode.value) {
        const previousById = new Map(events.value.map(ev => [ev.id, ev]))
        const changedEvents = nextEvents.filter((ev) => {
          const prev = previousById.get(ev.id)
          return prev && (
            prev.dayId !== ev.dayId
            || prev.startMinutes !== ev.startMinutes
            || prev.endMinutes !== ev.endMinutes
          )
        })
        events.value = nextEvents
        activeDrag.value = null

        const moveCommands: LiveUndoCommand[] = []
        let failed = false
        for (const ev of changedEvents) {
          if (!ev.revision) continue
          const prev = previousById.get(ev.id)!
          const afterSnap: PlannerMoveSnapshot = {
            blockDate: ev.dayId,
            startMinutes: ev.startMinutes,
            endMinutes: ev.endMinutes,
            preferredCol: ev.preferredCol ?? null,
          }
          const outcome = await moveBlock(ev.id, {
            ...afterSnap,
            revision: ev.revision,
          })
          if (outcome.status === 'error') {
            failed = true
            toast.error(outcome.error ?? 'Block konnte nicht verschoben werden.')
          }
          else if (outcome.status === 'success' && outcome.data) {
            moveCommands.push({
              kind: 'move',
              blockId: ev.id,
              before: {
                blockDate: prev.dayId,
                startMinutes: prev.startMinutes,
                endMinutes: prev.endMinutes,
                preferredCol: prev.preferredCol ?? null,
              },
              after: afterSnap,
              revision: outcome.data.revision ?? (ev.revision + 1),
            })
          }
        }
        if (moveCommands.length === 1) {
          pushLiveUndo(moveCommands[0]!)
        }
        else if (moveCommands.length > 1) {
          pushLiveUndo({ kind: 'batch', items: moveCommands })
        }
        if (failed) {
          await reloadPlanner()
        }
        void refreshAvailability()
        return
      }

      commitEvents(nextEvents)
    }
  }

  activeDrag.value = null
}

// Marquee (frame) selection

function startMarquee(pointerEvent: PointerEvent) {
  if (isReadOnly.value || pointerEvent.button !== 0 || editModalOpen.value) return

  const additive = pointerEvent.shiftKey || pointerEvent.metaKey || pointerEvent.ctrlKey
  marquee.value = {
    startX: pointerEvent.clientX,
    startY: pointerEvent.clientY,
    currentX: pointerEvent.clientX,
    currentY: pointerEvent.clientY,
    hasMoved: false,
    additive,
    initialSelectedIds: [...selectedIds.value],
  }

  cachedMarqueeRects = []
  if (bodyScrollRef.value) {
    const blockEls = bodyScrollRef.value.querySelectorAll<HTMLElement>('[data-planer-block-id]')
    blockEls.forEach((el) => {
      const id = el.dataset.planerBlockId
      if (!id) return
      const rect = el.getBoundingClientRect()
      cachedMarqueeRects.push({
        id,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      })
    })
  }

  window.addEventListener('pointermove', handleMarqueeMove)
  window.addEventListener('pointerup', handleMarqueeUp)
  window.addEventListener('pointercancel', handleMarqueeUp)
}

function handleMarqueeMove(pointerEvent: PointerEvent) {
  const m = marquee.value
  if (!m) return

  m.currentX = pointerEvent.clientX
  m.currentY = pointerEvent.clientY

  if (!m.hasMoved && Math.hypot(m.currentX - m.startX, m.currentY - m.startY) >= 4) {
    m.hasMoved = true
    document.body.style.userSelect = 'none'
  }

  if (!m.hasMoved) return

  const left = Math.min(m.startX, m.currentX)
  const right = Math.max(m.startX, m.currentX)
  const top = Math.min(m.startY, m.currentY)
  const bottom = Math.max(m.startY, m.currentY)

  const hitIds: string[] = []
  for (const rect of cachedMarqueeRects) {
    if (rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top) {
      hitIds.push(rect.id)
    }
  }

  selectedIds.value = m.additive
    ? Array.from(new Set([...m.initialSelectedIds, ...hitIds]))
    : hitIds
}

function handleMarqueeUp() {
  const m = marquee.value
  cleanupMarqueeListeners()

  if (m && !m.hasMoved && !m.additive) {
    selectedIds.value = []
  }
  cachedMarqueeRects = []
  marquee.value = null
}

function cleanupMarqueeListeners() {
  window.removeEventListener('pointermove', handleMarqueeMove)
  window.removeEventListener('pointerup', handleMarqueeUp)
  window.removeEventListener('pointercancel', handleMarqueeUp)
  document.body.style.userSelect = ''
}

function attachWindowDragListeners() {
  window.addEventListener('pointermove', handlePointerMove)
  window.addEventListener('pointerup', handlePointerUp)
  window.addEventListener('pointercancel', handlePointerUp)
}

function cleanupDragListeners() {
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerup', handlePointerUp)
  window.removeEventListener('pointercancel', handlePointerUp)
  if (moveRafId !== null) {
    cancelAnimationFrame(moveRafId)
    moveRafId = null
  }
  stopAutoScroll()
  clearDragTabHoverTimer()
  dragWiggle.reset()
  floatingItemEls.clear()
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}

onBeforeUnmount(() => {
  if (deepLinkDrawerTimer) {
    clearTimeout(deepLinkDrawerTimer)
    deepLinkDrawerTimer = null
  }
  clearDrawerSaveFeedbackTimer()
  cleanupDragListeners()
  cleanupMarqueeListeners()
  resizeObserver?.disconnect()
  if (mobileScrollRafId !== null) {
    cancelAnimationFrame(mobileScrollRafId)
    mobileScrollRafId = null
  }
  clearProgrammaticScrollLock()
  clearDragTabHoverTimer()
  window.removeEventListener('keydown', handleKeyChange)
  window.removeEventListener('keyup', handleKeyChange)
  window.removeEventListener('blur', handleWindowBlur)
  window.removeEventListener('pointerdown', handleGlobalPointerDown)
})
</script>

<template>
  <div
    v-if="isPlannerLoading"
    class="flex min-h-[260px] flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
    role="status"
    aria-live="polite"
  >
    <LoaderCircle class="size-5 animate-spin" aria-hidden="true" />
    <span>Planer wird geladen …</span>
  </div>

  <div
    v-else-if="isPlannerError"
    class="flex min-h-[260px] flex-1 items-center justify-center py-8"
  >
    <EmptyState
      title="Planer konnte nicht geladen werden"
      :description="plannerState.error || 'Bitte versuche es erneut.'"
    >
      <template #actions>
        <Button variant="outline" size="sm" @click="loadLivePlannerData">
          <RefreshCw class="size-4" />
          Erneut laden
        </Button>
      </template>
    </EmptyState>
  </div>

  <div
    v-else-if="days.length === 0"
    class="flex min-h-[260px] flex-1 items-center justify-center py-8"
  >
    <EmptyState
      title="Kein Aktionszeitraum hinterlegt"
      description="Lege zuerst ein Start- und Enddatum für diese Aktion fest, um Blöcke im Planer anzulegen."
    />
  </div>

  <div
    v-else
    class="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-0 md:gap-4"
  >
    <!-- Kopf der Wochenplanung (Desktop) -->
    <div
      class="hidden shrink-0 flex-wrap items-center justify-between gap-4 md:flex"
    >
      <div class="flex items-center gap-2">
        <Button
          v-if="!isReadOnly"
          variant="outline"
          size="sm"
          @click="openCreateModal"
        >
          <Plus class="size-4" />
          Block hinzufügen
        </Button>

        <Button
          variant="outline"
          size="sm"
          @click="emit('printRecipes')"
        >
          <Printer class="size-4" />
          Rezepte drucken
        </Button>

        <TooltipProvider v-if="!isReadOnly" :delay-duration="300">
          <div class="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Rückgängig"
                  :disabled="!canUndo"
                  @click="undo"
                >
                  <Undo2 class="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Rückgängig (⌘Z)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Wiederholen"
                  :disabled="!canRedo"
                  @click="redo"
                >
                  <Redo2 class="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Wiederholen (⇧⌘Z)</TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
      </div>

      <!-- Kompakte ButtonGroup für Zeitraum-Switch mit Popover-Übersicht (nur bei mehr als 4 Tagen) -->
      <nav
        v-if="hasOverflowDays"
        aria-label="Lagertage-Navigation"
      >
        <ButtonGroup>
          <TooltipProvider :delay-duration="300">
            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  variant="outline"
                  size="icon-sm"
                  class="shrink-0"
                  aria-label="Vorherige 4 Tage"
                  :disabled="visibleStartIndex <= 0"
                  @click="stepDays(-VISIBLE_DAYS)"
                  @pointerenter="handlePaginationDragEnter(Math.max(0, visibleStartIndex - VISIBLE_DAYS))"
                  @pointerleave="clearDragTabHoverTimer"
                >
                  <ChevronLeft class="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Vorherige 4 Tage</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <Popover v-model:open="dayJumpPopoverOpen">
            <PopoverTrigger as-child>
              <Button
                variant="outline"
                size="sm"
                class="w-28 justify-between font-medium tabular-nums text-foreground"
                aria-label="Tag auswählen"
              >
                <span class="truncate">{{ visibleRangeLabel }}</span>
                <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" class="w-auto p-2">
              <div class="grid grid-cols-7 gap-1">
                <button
                  v-for="(day, index) in days"
                  :key="day.id"
                  type="button"
                  class="flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  :class="isDayVisible(index)
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'"
                  :title="`Tag ${day.dayNumber} · ${day.label}, ${day.date}`"
                  :aria-label="`Zu Tag ${day.dayNumber} springen (${day.label}, ${day.date})`"
                  :aria-current="isDayVisible(index) ? 'true' : undefined"
                  @click="selectDayFromPopover(index)"
                >
                  <span class="text-[10px] font-medium leading-none">
                    {{ day.shortLabel }}
                  </span>
                  <span class="text-xs font-medium leading-none tabular-nums">
                    {{ day.date.split('.')[0] }}
                  </span>
                </button>
              </div>
            </PopoverContent>
          </Popover>

          <TooltipProvider :delay-duration="300">
            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  variant="outline"
                  size="icon-sm"
                  class="shrink-0"
                  aria-label="Nächste 4 Tage"
                  :disabled="visibleStartIndex >= maxStartIndex"
                  @click="stepDays(VISIBLE_DAYS)"
                  @pointerenter="handlePaginationDragEnter(Math.min(maxStartIndex, visibleStartIndex + VISIBLE_DAYS))"
                  @pointerleave="clearDragTabHoverTimer"
                >
                  <ChevronRight class="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Nächste 4 Tage</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </ButtonGroup>
      </nav>
    </div>

    <!-- Mobile: Einzel-Tag mit horizontalem Scroll-Snap -->
    <div
      class="-mx-5 flex min-h-0 flex-1 flex-col bg-background md:hidden"
    >
      <!-- Gepinnter Tageskopf (kompakt direkt unter der fixierten TabNav) -->
      <div
        v-if="activeMobileDay"
        class="flex h-12 shrink-0 items-center justify-between border-b border-border bg-background pr-1 pl-2"
      >
        <Button
          type="button"
          variant="ghost"
          class="min-w-0 shrink gap-1 font-semibold"
          :aria-label="`Lagertag wählen, aktuell ${activeMobileDay.label}, ${activeMobileDay.date}`"
          aria-haspopup="dialog"
          :aria-expanded="mobileDayPickerOpen"
          @click="mobileDayPickerOpen = true"
        >
          <span class="truncate">{{ activeMobileDay.label }}, {{ activeMobileDay.date }}</span>
          <ChevronDown />
        </Button>
        <div class="flex shrink-0 items-center">
          <span :class="['text-xs leading-4 text-muted-foreground', isReadOnly && 'pr-3']">
            Tag {{ activeMobileDay.dayNumber }}
          </span>
          <PlanerDayStatus
            v-if="!isReadOnly"
            :day-label="`${activeMobileDay.label}, ${activeMobileDay.date}`"
            :done="finishedDays.has(activeMobileDay.id)"
            show-label
            @update:done="handleDayDone(activeMobileDay.id, $event)"
          />
        </div>
      </div>

      <!-- Vertikal scrollbare Timeline (unten bleibt Platz für den Plus-Knopf) -->
      <div
        ref="mobileVerticalScrollRef"
        class="min-h-0 flex-1 overflow-y-auto scrollbar-hidden"
      >
        <div
          ref="mobileDayPagerRef"
          class="flex snap-x snap-mandatory overflow-x-auto scrollbar-hidden"
          @scroll.passive="handleMobileDayScroll"
        >
          <div
            v-for="day in days"
            :key="day.id"
            class="flex w-full shrink-0 snap-center snap-always items-stretch pb-28"
            :style="{ height: `${timelineHeightPx + TIMELINE_PADDING_Y * 2 + 112}px` }"
          >
            <!-- Zeitachse -->
            <div
              class="relative w-14 shrink-0 border-r border-border bg-background"
              :style="{ height: `${timelineHeightPx + TIMELINE_PADDING_Y * 2}px` }"
            >
              <div
                v-for="(tick, idx) in visibleTimeTicks"
                :key="tick"
                class="absolute right-0 flex -translate-y-1/2 items-center gap-1"
                :style="{ top: `${idx * 2 * PIXELS_PER_HOUR + TIMELINE_PADDING_Y}px` }"
              >
                <span class="font-mono text-[11px] font-medium leading-4 text-muted-foreground">
                  {{ tick }}
                </span>
                <span class="h-px w-1 bg-border" aria-hidden="true" />
              </div>
            </div>

            <!-- Tages-Spalte (100% der restlichen Breite) -->
            <div
              class="relative min-w-0 flex-1 px-3"
              :style="{ height: `${timelineHeightPx + TIMELINE_PADDING_Y * 2}px` }"
            >
              <!-- Horizontale Zeitlinien -->
              <div
                aria-hidden="true"
                class="pointer-events-none absolute inset-0"
              >
                <div
                  v-for="(tick, idx) in visibleTimeTicks"
                  :key="tick"
                  class="absolute inset-x-0 h-px -translate-y-1/2 bg-border"
                  :style="{ top: `${idx * 2 * PIXELS_PER_HOUR + TIMELINE_PADDING_Y}px` }"
                />
              </div>

              <div class="relative h-full w-full">
                <div
                  v-for="item in positionedByDay[day.id]"
                  :key="item.id"
                  :data-planer-block-id="item.id"
                  class="absolute"
                  :style="blockStyle(item)"
                >
                  <PlanerBlock
                    :title="item.title || 'Neuer Block'"
                    :recipe-name="item.recipeName"
                    :time="item.timeLabel"
                    :day-label="day.label"
                    :type="item.type"
                    :size="item.size"
                    :compact="item.compact"
                    :people="item.people"
                    :height-px="item.heightPx"
                    :can-roll-top="false"
                    :can-roll-bottom="false"
                    :seam-top="item.seamTop"
                    :seam-bottom="item.seamBottom"
                    :shift-pressed="false"
                    :is-selected="selectedIds.includes(item.id)"
                    :is-placeholder="item.isPlaceholder"
                    :has-notes="hasPlainNotes(item.notesHtml)"
                    :attachments-count="item.attachments?.length ?? 0"
                    :materials-count="countFilledMaterials(item.materials)"
                    :interactive="!isReadOnly"
                    class="h-full"
                    @click="handleActivateBlock(item)"
                    @activate="handleActivateBlock(item)"
                    @open-tab="(tab) => handleActivateBlock(item, tab)"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <MobileFab
        v-if="!isReadOnly"
        label="Block hinzufügen"
        class="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 md:hidden"
        @click="openCreateModal"
      >
        <Plus />
      </MobileFab>

      <MobileModal
        v-model:open="mobileDayPickerOpen"
        title="Lagertag wählen"
        :description="`${days.length} Tage insgesamt`"
      >
        <div class="-mx-2 flex flex-col gap-1">
          <button
            v-for="(day, index) in days"
            :key="day.id"
            type="button"
            :aria-current="mobileDayIndex === index ? 'date' : undefined"
            class="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            :class="mobileDayIndex === index
              ? 'bg-secondary text-foreground'
              : 'text-foreground hover:bg-muted/70 active:bg-muted'"
            @click="selectMobileDayFromPicker(index)"
          >
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums"
                :class="mobileDayIndex === index
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground'"
              >
                {{ day.dayNumber }}
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <p class="truncate text-sm font-medium leading-5">
                    {{ day.label }}
                  </p>
                  <PlanerDayStatus
                    v-if="finishedDays.has(day.id)"
                    :day-label="`${day.label}, ${day.date}`"
                    done
                    readonly
                  />
                </div>
                <p class="text-xs leading-4 text-muted-foreground">
                  {{ day.date }}
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <span class="text-xs text-muted-foreground tabular-nums">
                {{ positionedByDay[day.id]?.length ?? 0 }} {{ (positionedByDay[day.id]?.length ?? 0) === 1 ? 'Block' : 'Blöcke' }}
              </span>
              <Check
                v-if="mobileDayIndex === index"
                class="size-4 shrink-0 text-foreground"
              />
            </div>
          </button>
        </div>
      </MobileModal>
    </div>

    <!-- Desktop: Zeitachse und Lagertage -->
    <div
      class="hidden min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-background md:flex"
    >
      <!-- Scrollable Timeline (overlay scrollbar, sticky header & time axis in one scroll container) -->
      <ScrollAreaRoot
        type="hover"
        class="relative min-h-0 flex-1 overflow-hidden"
      >
        <ScrollAreaViewport
          :ref="(el) => { bodyScrollRef = el && 'viewportElement' in el ? (el.viewportElement as HTMLElement | null) : null }"
          class="size-full outline-none select-none"
          @scroll="handleBodyScroll"
        >
        <div
          class="flex flex-col"
          :class="hasOverflowDays ? 'w-max' : 'min-w-[948px]'"
        >
          <!-- Sticky Header -->
          <div class="sticky top-0 z-30 flex shrink-0 border-b border-border bg-background">
            <div class="sticky left-0 z-40 flex h-[38px] w-[68px] shrink-0 items-center border-r border-border bg-background px-2">
              <span class="text-sm font-semibold leading-5 text-foreground">
                Zeit
              </span>
            </div>

            <div
              v-for="day in days"
              :key="day.id"
              class="flex h-[38px] min-w-[220px] flex-1 items-center justify-between border-r border-border bg-background px-5 last:border-r-0"
              :style="dayColumnStyle"
            >
              <div class="flex items-center gap-1">
                <span class="text-sm font-semibold leading-5 text-foreground">
                  {{ day.label }}
                </span>
                <PlanerDayStatus
                  :day-label="`${day.label}, ${day.date}`"
                  :done="finishedDays.has(day.id)"
                  :readonly="isReadOnly"
                  @update:done="handleDayDone(day.id, $event)"
                />
              </div>
              <span class="text-xs font-normal leading-4 text-muted-foreground">
                <template v-if="hasOverflowDays">
                  Tag {{ day.dayNumber }} · {{ day.date }}
                </template>
                <template v-else>
                  {{ day.date }}
                </template>
              </span>
            </div>
          </div>

          <div
            class="flex items-stretch"
            :style="{ height: `${timelineHeightPx + TIMELINE_PADDING_Y * 2}px` }"
            @pointerdown="startMarquee"
          >
          <!-- Zeitachse -->
          <div class="sticky left-0 z-20 w-[68px] shrink-0 border-r border-border bg-background">
            <div
              v-for="(tick, idx) in visibleTimeTicks"
              :key="tick"
              class="absolute right-0 flex -translate-y-1/2 items-center gap-1.5"
              :style="{ top: `${idx * 2 * PIXELS_PER_HOUR + TIMELINE_PADDING_Y}px` }"
            >
              <span class="font-mono text-xs font-medium leading-4 text-muted-foreground">
                {{ tick }}
              </span>
              <span class="h-px w-1.5 bg-border" aria-hidden="true" />
            </div>
          </div>

          <!-- Lagertage -->
          <div
            v-for="day in days"
            :key="day.id"
            :ref="el => setDayColumnRef(day.id, el as HTMLElement | null)"
            class="relative min-w-[220px] flex-1 border-r border-border px-3 last:border-r-0"
            :style="dayColumnStyle"
            @dblclick="handleDayDoubleClick(day.id, $event)"
          >
            <!-- Horizontale Zeitlinien -->
            <div
              aria-hidden="true"
              class="pointer-events-none absolute inset-0"
            >
              <div
                v-for="(tick, idx) in visibleTimeTicks"
                :key="tick"
                class="absolute inset-x-0 h-px -translate-y-1/2 bg-border"
                :style="{ top: `${idx * 2 * PIXELS_PER_HOUR + TIMELINE_PADDING_Y}px` }"
              />
            </div>

            <div
              class="relative h-full w-full"
              :class="{ 'pointer-events-none': activeDrag?.hasMoved }"
            >
              <div
                v-for="item in positionedByDay[day.id]"
                :key="item.id"
                :data-planer-block-id="item.id"
                class="absolute"
                :class="item.id === '__draft__' ? 'pointer-events-none opacity-85' : ''"
                :style="blockStyle(item)"
              >
                <PlanerBlock
                  v-if="item.id === '__draft__'"
                  :title="item.title"
                  :time="item.timeLabel"
                  :type="item.type"
                  :size="item.size"
                  :compact="item.compact"
                  :people="item.people"
                  :height-px="item.heightPx"
                  :can-roll-top="false"
                  :can-roll-bottom="false"
                  :shift-pressed="false"
                  :is-selected="false"
                  :is-placeholder="false"
                  class="h-full"
                />
                <ContextMenu v-else>
                  <ContextMenuTrigger as-child :disabled="isReadOnly">
                    <PlanerBlock
                      :title="item.title || 'Neuer Block'"
                      :recipe-name="item.recipeName"
                      :time="item.timeLabel"
                      :day-label="day.label"
                      :type="item.type"
                      :size="item.size"
                      :compact="item.compact"
                      :people="item.people"
                      :height-px="item.heightPx"
                      :can-roll-top="item.canRollTop"
                      :can-roll-bottom="item.canRollBottom"
                      :seam-top="item.seamTop"
                      :seam-bottom="item.seamBottom"
                      :shift-pressed="isShiftPressed"
                      :is-selected="selectedIds.includes(item.id)"
                      :is-placeholder="item.isPlaceholder"
                      :has-notes="hasPlainNotes(item.notesHtml)"
                      :attachments-count="item.attachments?.length ?? 0"
                      :materials-count="countFilledMaterials(item.materials)"
                      :interactive="!isReadOnly"
                      class="h-full"
                      @start-move="startMove(item, $event)"
                      @start-resize="(edge, e) => startResize(item, edge, e)"
                      @activate="handleActivateBlock(item)"
                      @open-tab="(tab) => handleActivateBlock(item, tab)"
                    />
                  </ContextMenuTrigger>
                  <ContextMenuContent
                    @close-auto-focus="(e) => { if (editModalOpen || suppressContextMenuAutoFocus) e.preventDefault() }"
                  >
                    <ContextMenuItem @select="openEditModalFromMenu(item)">
                      <Pencil />
                      Bearbeiten
                    </ContextMenuItem>
                    <ContextMenuItem @select="duplicateEventsByIds(resolveContextIds(item.id))">
                      <Copy />
                      Duplizieren
                      <ContextMenuShortcut>⌘D</ContextMenuShortcut>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      variant="destructive"
                      @select="handleContextDelete(item.id)"
                    >
                      <Trash2 />
                      Löschen
                      <ContextMenuShortcut>⌫</ContextMenuShortcut>
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              </div>
            </div>
          </div>
        </div>
        </div>
        </ScrollAreaViewport>
        <ScrollBar orientation="vertical" />
        <ScrollBar
          orientation="horizontal"
          class="pointer-events-none invisible h-0"
        />
      </ScrollAreaRoot>
    </div>

    <!-- Floating Drag & Marquee Overlays -->
    <Teleport to="body">
      <div
        v-if="marqueeBox"
        aria-hidden="true"
        class="pointer-events-none fixed z-[95] rounded-xs border border-primary/70 bg-primary/10"
        :style="{
          left: `${marqueeBox.left}px`,
          top: `${marqueeBox.top}px`,
          width: `${marqueeBox.width}px`,
          height: `${marqueeBox.height}px`,
        }"
      />
      <div
        v-if="activeDrag && activeDrag.hasMoved"
        aria-hidden="true"
        class="fixed inset-0 z-[99] select-none"
        :class="activeDrag.mode === 'move'
          ? (activeDrag.duplicateOnDrop ? 'pointer-events-none cursor-copy' : 'pointer-events-none cursor-grabbing')
          : 'pointer-events-auto cursor-ns-resize'"
      />
      <div
        v-if="activeFloatingBounds && activeFloatingLayout.length"
        ref="floatingContainerRef"
        aria-hidden="true"
        class="pointer-events-none fixed left-0 top-0 z-[100] will-change-transform"
        :style="{
          width: `${activeFloatingBounds.width}px`,
          height: `${activeFloatingBounds.height}px`,
        }"
      >
        <div
          ref="floatingWiggleRef"
          class="relative size-full"
          :class="dragWiggle.transitionClass.value"
        >
          <div
            v-for="floatingItem in activeFloatingLayout"
            :key="floatingItem.id"
            :ref="el => setFloatingItemRef(floatingItem.id, el as HTMLElement | null)"
            class="absolute"
            :style="{
              top: `${floatingItem.relTop - activeFloatingBounds.minRelTop}px`,
              left: `${floatingItem.relLeft - activeFloatingBounds.minRelLeft}px`,
              width: `${floatingItem.width}px`,
              height: `${floatingItem.height}px`,
              transition: dragWiggle.isReducedMotion.value ? 'none' : FLOATING_ITEM_TRANSITION,
            }"
          >
            <PlanerBlock
              :title="floatingItem.title || 'Neuer Block'"
              :recipe-name="floatingItem.recipeName"
              :time="floatingItem.timeLabel"
              :type="floatingItem.type"
              :size="floatingItem.size"
              :compact="floatingItem.compact"
              :people="floatingItem.people"
              :height-px="floatingItem.height"
              is-floating
              class="h-full"
            />
          </div>
        </div>
      </div>
    </Teleport>

    <PlanerBlockModal
      v-model:open="editModalOpen"
      :block="editModalBlock"
      :anchor-rect="editAnchorRect"
      :days="days"
      :people="mappedPeopleOptions"
      @save="handleSaveModalBlock"
      @delete="handleDeleteModalBlock"
      @more-options="handleMoreOptionsFromModal"
    />

    <PlanerBlockDrawer
      v-model:open="editDrawerOpen"
      :block="editDrawerBlock"
      :days="days"
      :people="mappedPeopleOptions"
      :material-catalog="materialCatalog"
      :current-user-name="currentUserName"
      :live="isLiveMode"
      :attachment-context="liveContext"
      :action-date-range="drawerActionDateRange"
      :participant-count="defaultPortions"
      :mode="isDrawerCreateMode ? 'create' : 'edit'"
      :initial-tab="editDrawerInitialTab"
      :remote-conflict="!isDrawerCreateMode && remoteConflict?.blockId === editDrawerBlockId ? { kind: remoteConflict.kind } : null"
      :reload-key="drawerReloadKey"
      :save-status="drawerSaveStatus"
      :save-error="drawerSaveError"
      :upload-file-attachment="handleUploadBlockFileAttachment"
      :create-link-attachment="handleCreateBlockLinkAttachment"
      :delete-attachment="handleDeleteBlockAttachment"
      @create="handleCreateDrawerBlock"
      @update="handleUpdateDrawerBlock"
      @delete="handleDeleteModalBlock"
      @duplicate="(id) => duplicateEventsByIds([id])"
      @dirty-change="handleDrawerDirtyChange"
      @reload-remote="handleReloadRemoteBlock"
      @keep-local="handleKeepLocalBlock"
      @recreate-from-deleted="handleRecreateFromDeletedBlock"
    />
  </div>
</template>
