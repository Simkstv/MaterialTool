<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { CalendarDate } from '@internationalized/date'
import { ChevronLeft, ChevronRight, Copy, Pencil, Plus, Redo2, Trash2, Undo2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { ScrollAreaRoot, ScrollAreaViewport } from 'reka-ui'
import { ScrollBar } from '@/components/ui/scroll-area'
import { useDragWiggle } from '@/composables/useDragWiggle'
import { formatMinutes } from '@/lib/format'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import { PLANER_TIME_BOUNDS } from './planerConfig'
import PlanerBlock, {
  type PlanerBlockSize,
  type PlanerBlockType,
} from './PlanerBlock.vue'
import PlanerBlockModal, {
  type PlanerAnchorRect,
  type PlanerModalBlock,
} from './PlanerBlockModal.vue'
import PlanerBlockDrawer, {
  type PlanerAttachment,
  type PlanerBlockMaterial,
  type PlanerDrawerBlock,
} from './PlanerBlockDrawer.vue'

interface PlanerEvent {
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
  preferredCol?: number
}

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
const TOTAL_MINUTES = DAY_END_MINUTES - DAY_START_MINUTES
const SNAP_MINUTES = PLANER_TIME_BOUNDS.stepMinutes
const PIXELS_PER_HOUR = 84
const TIMELINE_HEIGHT_PX = (TOTAL_MINUTES / 60) * PIXELS_PER_HOUR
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

// TODO(backend): Platzhalter-Tage und -Blöcke später durch Aktions-/Planer-API ersetzen
const days = [
  { id: 'd1', label: 'Freitag', shortLabel: 'Fr', date: '14. Mai', dayNumber: 1, iso: new CalendarDate(2027, 5, 14) },
  { id: 'd2', label: 'Samstag', shortLabel: 'Sa', date: '15. Mai', dayNumber: 2, iso: new CalendarDate(2027, 5, 15) },
  { id: 'd3', label: 'Sonntag', shortLabel: 'So', date: '16. Mai', dayNumber: 3, iso: new CalendarDate(2027, 5, 16) },
  { id: 'd4', label: 'Montag', shortLabel: 'Mo', date: '17. Mai', dayNumber: 4, iso: new CalendarDate(2027, 5, 17) },
  { id: 'd5', label: 'Dienstag', shortLabel: 'Di', date: '18. Mai', dayNumber: 5, iso: new CalendarDate(2027, 5, 18) },
  { id: 'd6', label: 'Mittwoch', shortLabel: 'Mi', date: '19. Mai', dayNumber: 6, iso: new CalendarDate(2027, 5, 19) },
  { id: 'd7', label: 'Donnerstag', shortLabel: 'Do', date: '20. Mai', dayNumber: 7, iso: new CalendarDate(2027, 5, 20) },
  { id: 'd8', label: 'Freitag', shortLabel: 'Fr', date: '21. Mai', dayNumber: 8, iso: new CalendarDate(2027, 5, 21) },
  { id: 'd9', label: 'Samstag', shortLabel: 'Sa', date: '22. Mai', dayNumber: 9, iso: new CalendarDate(2027, 5, 22) },
  { id: 'd10', label: 'Sonntag', shortLabel: 'So', date: '23. Mai', dayNumber: 10, iso: new CalendarDate(2027, 5, 23) },
  { id: 'd11', label: 'Montag', shortLabel: 'Mo', date: '24. Mai', dayNumber: 11, iso: new CalendarDate(2027, 5, 24) },
  { id: 'd12', label: 'Dienstag', shortLabel: 'Di', date: '25. Mai', dayNumber: 12, iso: new CalendarDate(2027, 5, 25) },
  { id: 'd13', label: 'Mittwoch', shortLabel: 'Mi', date: '26. Mai', dayNumber: 13, iso: new CalendarDate(2027, 5, 26) },
  { id: 'd14', label: 'Donnerstag', shortLabel: 'Do', date: '27. Mai', dayNumber: 14, iso: new CalendarDate(2027, 5, 27) },
]

const events = ref<PlanerEvent[]>([
  // Tag 1 – Freitag
  {
    id: 'anreise',
    dayId: 'd1',
    title: 'Anreise',
    startMinutes: 14 * 60,
    endMinutes: 15 * 60 + 30,
    type: 'Neutral',
    people: ['Jacob'],
  },
  {
    id: 'zelte',
    dayId: 'd1',
    title: 'Zelte aufbauen',
    startMinutes: 16 * 60,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'abendessen-d1',
    dayId: 'd1',
    title: 'Abendessen',
    startMinutes: 18 * 60 + 30,
    endMinutes: 19 * 60 + 30,
    type: 'Essen',
    people: ['Jacob'],
  },

  // Tag 2 – Samstag
  {
    id: 'fruehstueck-d2',
    dayId: 'd2',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 30,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'workshops',
    dayId: 'd2',
    title: 'Workshops & Spiele',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },
  {
    id: 'werkstatt',
    dayId: 'd2',
    title: 'Werkstatt',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Jacob', 'Noah Bauer'],
  },
  {
    id: 'mittagessen-d2',
    dayId: 'd2',
    title: 'Mittagessen',
    startMinutes: 12 * 60 + 30,
    endMinutes: 13 * 60 + 30,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'lagerolympiade',
    dayId: 'd2',
    title: 'Lagerolympiade',
    startMinutes: 14 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },
  {
    id: 'lagerfeuer',
    dayId: 'd2',
    title: 'Lagerfeuer',
    startMinutes: 18 * 60,
    endMinutes: 19 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },

  // Tag 3 – Sonntag
  {
    id: 'fruehstueck-d3',
    dayId: 'd3',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'gottesdienst',
    dayId: 'd3',
    title: 'Pfingstgottesdienst',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'mittagessen-d3',
    dayId: 'd3',
    title: 'Mittagessen',
    startMinutes: 12 * 60 + 30,
    endMinutes: 13 * 60 + 45,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'gelaendespiel',
    dayId: 'd3',
    title: 'Geländespiel',
    startMinutes: 14 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'abendessen-d3',
    dayId: 'd3',
    title: 'Abendessen',
    startMinutes: 18 * 60,
    endMinutes: 19 * 60 + 15,
    type: 'Essen',
    people: ['Jacob', 'Lea Hoffmann'],
  },

  // Tag 4 – Montag
  {
    id: 'fruehstueck-d4',
    dayId: 'd4',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'bauten-d4',
    dayId: 'd4',
    title: 'Lagerbauten',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Noah Bauer'],
  },
  {
    id: 'mittagessen-d4',
    dayId: 'd4',
    title: 'Mittagessen',
    startMinutes: 12 * 60 + 30,
    endMinutes: 13 * 60 + 30,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'badetag-d4',
    dayId: 'd4',
    title: 'Badetag am See',
    startMinutes: 14 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob', 'Maya Weber'],
  },

  // Tag 5 – Dienstag (Hajk Start)
  {
    id: 'fruehstueck-d5',
    dayId: 'd5',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'hajk-packen-d5',
    dayId: 'd5',
    title: 'Rucksäcke packen',
    startMinutes: 9 * 60 + 30,
    endMinutes: 10 * 60 + 30,
    type: 'Neutral',
    people: ['Jacob'],
  },
  {
    id: 'hajk-d5',
    dayId: 'd5',
    title: 'Hajk · Etappe 1',
    startMinutes: 11 * 60,
    endMinutes: 17 * 60,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },

  // Tag 6 – Mittwoch (Hajk Rückkehr)
  {
    id: 'hajk-d6',
    dayId: 'd6',
    title: 'Hajk · Rückweg',
    startMinutes: 9 * 60,
    endMinutes: 13 * 60,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },
  {
    id: 'mittagessen-d6',
    dayId: 'd6',
    title: 'Spätes Mittagessen',
    startMinutes: 13 * 60 + 30,
    endMinutes: 14 * 60 + 45,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'relax-d6',
    dayId: 'd6',
    title: 'Freizeit & Wäsche',
    startMinutes: 15 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Neutral',
    people: ['Simon Ocker'],
  },

  // Tag 7 – Donnerstag
  {
    id: 'fruehstueck-d7',
    dayId: 'd7',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'stadtspiel-d7',
    dayId: 'd7',
    title: 'Stadtspiel',
    startMinutes: 10 * 60,
    endMinutes: 14 * 60,
    type: 'Programm',
    people: ['Maya Weber', 'Benjamin Kaczynski'],
  },
  {
    id: 'abendessen-d7',
    dayId: 'd7',
    title: 'Grillen',
    startMinutes: 18 * 60,
    endMinutes: 20 * 60,
    type: 'Essen',
    people: ['Theresa Brandt', 'Simon Ocker'],
  },

  // Tag 8 – Freitag
  {
    id: 'fruehstueck-d8',
    dayId: 'd8',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'bergfest-vorb-d8',
    dayId: 'd8',
    title: 'Bergfest vorbereiten',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Neutral',
    people: ['Simon Ocker', 'Lea Hoffmann'],
  },
  {
    id: 'bergfest-d8',
    dayId: 'd8',
    title: 'Bergfest',
    startMinutes: 17 * 60,
    endMinutes: 21 * 60,
    type: 'Programm',
    people: ['Jacob', 'Maya Weber'],
  },

  // Tag 9 – Samstag
  {
    id: 'fruehstueck-d9',
    dayId: 'd9',
    title: 'Langschläfer-Brunch',
    startMinutes: 9 * 60,
    endMinutes: 11 * 60,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'turnier-d9',
    dayId: 'd9',
    title: 'Völkerball-Turnier',
    startMinutes: 14 * 60,
    endMinutes: 16 * 60 + 30,
    type: 'Programm',
    people: ['Benjamin Kaczynski'],
  },

  // Tag 10 – Sonntag
  {
    id: 'fruehstueck-d10',
    dayId: 'd10',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'gottesdienst-d10',
    dayId: 'd10',
    title: 'Lagergottesdienst',
    startMinutes: 10 * 60,
    endMinutes: 11 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'besuchertag-d10',
    dayId: 'd10',
    title: 'Eltern- & Besuchertag',
    startMinutes: 13 * 60,
    endMinutes: 17 * 60,
    type: 'Neutral',
    people: ['Jacob', 'Simon Ocker'],
  },

  // Tag 11 – Montag
  {
    id: 'fruehstueck-d11',
    dayId: 'd11',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'workshop-d11',
    dayId: 'd11',
    title: 'Kreativ-Workshops',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60 + 30,
    type: 'Programm',
    people: ['Maya Weber', 'Lea Hoffmann'],
  },
  {
    id: 'nachtwanderung-d11',
    dayId: 'd11',
    title: 'Nachtwanderung',
    startMinutes: 21 * 60,
    endMinutes: 22 * 60 + 30,
    type: 'Programm',
    people: ['Noah Bauer'],
  },

  // Tag 12 – Dienstag
  {
    id: 'fruehstueck-d12',
    dayId: 'd12',
    title: 'Frühstück',
    startMinutes: 8 * 60 + 30,
    endMinutes: 9 * 60 + 45,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'kanutour-d12',
    dayId: 'd12',
    title: 'Kanutour',
    startMinutes: 10 * 60 + 30,
    endMinutes: 16 * 60,
    type: 'Programm',
    people: ['Jacob', 'Benjamin Kaczynski'],
  },

  // Tag 13 – Mittwoch
  {
    id: 'fruehstueck-d13',
    dayId: 'd13',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'material-d13',
    dayId: 'd13',
    title: 'Material sortieren',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Neutral',
    people: ['Simon Ocker'],
  },
  {
    id: 'abschlussabend-d13',
    dayId: 'd13',
    title: 'Bunter Abschlussabend',
    startMinutes: 18 * 60 + 30,
    endMinutes: 21 * 60 + 30,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },

  // Tag 14 – Donnerstag
  {
    id: 'fruehstueck-d14',
    dayId: 'd14',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'abbau',
    dayId: 'd14',
    title: 'Lager abbauen',
    startMinutes: 10 * 60,
    endMinutes: 13 * 60,
    type: 'Neutral',
    people: ['Jacob', 'Simon Ocker'],
  },
  {
    id: 'abreise',
    dayId: 'd14',
    title: 'Abreise',
    startMinutes: 13 * 60 + 30,
    endMinutes: 14 * 60 + 45,
    type: 'Neutral',
    people: ['Jacob'],
  },
])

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

const hasOverflowDays = computed(() => days.length > VISIBLE_DAYS)
const maxStartIndex = computed(() => Math.max(0, days.length - VISIBLE_DAYS))

interface DayJumpBlock {
  startIndex: number
  endIndex: number
  label: string
  dateRange: string
  weekLabel: string
}

const dayJumpBlocks = computed<DayJumpBlock[]>(() => {
  if (!hasOverflowDays.value) return []
  const blocks: DayJumpBlock[] = []
  const seenStarts = new Set<number>()

  for (let i = 0; i < days.length; i += VISIBLE_DAYS) {
    const startIndex = Math.min(i, maxStartIndex.value)
    if (seenStarts.has(startIndex)) continue
    seenStarts.add(startIndex)

    const endIndex = Math.min(days.length - 1, startIndex + VISIBLE_DAYS - 1)
    const first = days[startIndex]!
    const last = days[endIndex]!
    const firstDayNum = first.date.split('.')[0]
    blocks.push({
      startIndex,
      endIndex,
      label: `Tag ${first.dayNumber}–${last.dayNumber}`,
      dateRange: `${first.shortLabel}, ${firstDayNum}.–${last.shortLabel}, ${last.date}`,
      weekLabel: `Woche ${Math.floor(startIndex / 7) + 1}`,
    })
  }
  return blocks
})

const activeJumpBlockStart = computed<number | null>(() => {
  if (!dayJumpBlocks.value.length) return null
  const exact = dayJumpBlocks.value.find(b => b.startIndex === visibleStartIndex.value)
  if (exact) return exact.startIndex

  // When scrolled manually between blocks, highlight the closest block
  let closest = dayJumpBlocks.value[0]!
  let minDist = Math.abs(visibleStartIndex.value - closest.startIndex)
  for (const block of dayJumpBlocks.value) {
    const dist = Math.abs(visibleStartIndex.value - block.startIndex)
    if (dist < minDist) {
      closest = block
      minDist = dist
    }
  }
  return closest.startIndex
})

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
  if (!body || events.value.length === 0) return

  const earliestStart = Math.min(...events.value.map(ev => ev.startMinutes))
  // Colored card starts 4px below block top (py-1), so -8px yields 12px visual top padding matching px-3.
  const targetTop = Math.max(
    0,
    ((earliestStart - DAY_START_MINUTES) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y - 8,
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
    updateMovePreview(dragWiggle.pointerX.value, dragWiggle.pointerY.value)
  }
}

const dayColumnRefs = new Map<string, HTMLElement>()
const activeDrag = ref<DragState | null>(null)
const floatingX = ref(0)
const floatingY = ref(0)
const cachedDayRects = new Map<string, { left: number; right: number; top: number }>()
let cachedBodyRect: { left: number; right: number; top: number; bottom: number } | null = null
let cachedMarqueeRects: Array<{ id: string; left: number; right: number; top: number; bottom: number }> = []
const dragWiggle = useDragWiggle()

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
  for (const day of days) {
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

function cloneEvents(list: PlanerEvent[]): PlanerEvent[] {
  return list.map(ev => ({
    ...ev,
    people: [...ev.people],
    attachments: ev.attachments ? ev.attachments.map(a => ({ ...a })) : undefined,
    materials: ev.materials ? ev.materials.map(m => ({ ...m })) : undefined,
  }))
}

function commitEvents(nextEvents: PlanerEvent[]) {
  undoStack.value = [...undoStack.value.slice(-(MAX_HISTORY - 1)), cloneEvents(events.value)]
  redoStack.value = []
  events.value = nextEvents
}

function undo() {
  const prev = undoStack.value[undoStack.value.length - 1]
  if (!prev) return
  undoStack.value = undoStack.value.slice(0, -1)
  redoStack.value = [...redoStack.value.slice(-(MAX_HISTORY - 1)), cloneEvents(events.value)]
  events.value = prev
  const validIds = new Set(prev.map(ev => ev.id))
  selectedIds.value = selectedIds.value.filter(id => validIds.has(id))
}

function redo() {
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
const editDrawerBlockId = ref<string | null>(null)
const editDrawerBlock = computed<PlanerDrawerBlock | null>(() => {
  if (!editDrawerBlockId.value) return null
  const ev = events.value.find(item => item.id === editDrawerBlockId.value)
  if (!ev) return null
  return {
    id: ev.id,
    dayId: ev.dayId,
    title: ev.title,
    startMinutes: ev.startMinutes,
    endMinutes: ev.endMinutes,
    type: ev.type,
    people: [...ev.people],
    recipeId: ev.recipeId,
    recipeName: ev.recipeName,
    recipeIds: ev.recipeIds ? [...ev.recipeIds] : (ev.recipeId ? [ev.recipeId] : undefined),
    notesHtml: ev.notesHtml ?? '',
    attachments: ev.attachments ? ev.attachments.map(a => ({ ...a })) : [],
    materials: ev.materials ? ev.materials.map(m => ({ ...m })) : [],
  }
})

watch(editDrawerOpen, (isOpen) => {
  if (!isOpen) {
    editDrawerBlockId.value = null
    selectedIds.value = []
  }
})

function openEditModal(ev: PlanerEvent, _anchorEl?: HTMLElement | null) {
  editDrawerBlockId.value = ev.id
  editDrawerOpen.value = true
}

function handleActivateBlock(ev: PlanerEvent) {
  selectedIds.value = [ev.id]
  openEditModal(ev)
}

function handleUpdateDrawerBlock(payload: PlanerDrawerBlock) {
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
          recipeId: payload.recipeId,
          recipeName: payload.recipeName,
          recipeIds: payload.recipeIds ? [...payload.recipeIds] : undefined,
          notesHtml: payload.notesHtml,
          attachments: payload.attachments?.map(a => ({ ...a })),
          materials: payload.materials?.map(m => ({ ...m })),
        }
      : ev
  ))
}

function openCreateModal(event: MouseEvent) {
  editAnchorRect.value = toAnchorRect((event.currentTarget as HTMLElement | null)?.getBoundingClientRect())
  editModalBlock.value = {
    dayId: days[visibleStartIndex.value]?.id ?? days[0]!.id,
    title: '',
    startMinutes: 10 * 60,
    endMinutes: 11 * 60 + 30,
    type: 'Programm',
    people: [],
  }
  editModalOpen.value = true
}

function openCreateModalAt(
  dayId: string,
  startMinutes: number,
  endMinutes: number,
  anchorEl?: HTMLElement | null,
) {
  editAnchorRect.value = toAnchorRect(anchorEl?.getBoundingClientRect())
  editModalBlock.value = {
    dayId,
    title: '',
    startMinutes,
    endMinutes,
    type: 'Programm',
    people: [],
  }
  editModalOpen.value = true
}

async function handleDayDoubleClick(dayId: string, event: MouseEvent) {
  if (editModalOpen.value) return

  const target = event.target as HTMLElement | null
  if (target?.closest('[data-planer-block-id]')) return

  const dayEl = dayColumnRefs.get(dayId)
  if (!dayEl) return

  const dayRect = dayEl.getBoundingClientRect()
  const yInTimeline = event.clientY - dayRect.top - TIMELINE_PADDING_Y
  if (yInTimeline < 0 || yInTimeline > TIMELINE_HEIGHT_PX) return

  const rawMinutes = DAY_START_MINUTES + (yInTimeline / PIXELS_PER_HOUR) * 60
  const slotStart = Math.max(
    DAY_START_MINUTES,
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
    let gapStart = DAY_START_MINUTES
    let gapEnd = DAY_END_MINUTES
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

function handleSaveModalBlock(payload: PlanerModalBlock) {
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
            people: payload.people,
            recipeId: payload.recipeId,
            recipeName: payload.recipeName,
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
      people: payload.people,
      recipeId: payload.recipeId,
      recipeName: payload.recipeName,
    },
  ])
}

function handleMoreOptionsFromModal(payload: PlanerModalBlock) {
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
            people: payload.people,
            recipeId: payload.recipeId,
            recipeName: payload.recipeName,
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
        people: payload.people,
        recipeId: payload.recipeId,
        recipeName: payload.recipeName,
      },
    ])
  }

  draftCreateBlock.value = null
  editDrawerBlockId.value = targetId
  editDrawerOpen.value = true
}

function handleDeleteModalBlock(id: string) {
  commitEvents(events.value.filter(ev => ev.id !== id))
  selectedIds.value = selectedIds.value.filter(selectedId => selectedId !== id)
}

function duplicateEventsByIds(ids: string[]) {
  const idSet = new Set(ids)
  const sources = events.value.filter(ev => idSet.has(ev.id))
  if (sources.length === 0) return

  const baseTs = Date.now()
  const copies: PlanerEvent[] = sources.map((ev, index) => ({
    ...ev,
    id: `block-${baseTs}-${index}`,
    people: [...ev.people],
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
  const deleteSet = new Set(resolveContextIds(itemId))
  commitEvents(events.value.filter(ev => !deleteSet.has(ev.id)))
  selectedIds.value = selectedIds.value.filter(id => !deleteSet.has(id))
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

  if (editModalOpen.value || editDrawerOpen.value || activeDrag.value) return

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
    const deleteSet = new Set(selectedIds.value)
    commitEvents(events.value.filter(ev => !deleteSet.has(ev.id)))
    selectedIds.value = []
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
const mobilePaginationRefs = new Map<number, HTMLElement>()
let mobileScrollRafId: number | null = null

const activeMobileDay = computed(() => days[mobileDayIndex.value] ?? days[0]!)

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

    const nextIndex = Math.max(0, Math.min(days.length - 1, Math.round(pager.scrollLeft / pager.clientWidth)))
    if (nextIndex !== mobileDayIndex.value) {
      mobileDayIndex.value = nextIndex
      nextTick(() => centerMobilePaginationPill(nextIndex))
    }
  })
}

function scrollToMobileDay(index: number, behavior: ScrollBehavior = 'smooth') {
  const clamped = Math.max(0, Math.min(days.length - 1, index))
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

function scrollMobileToFirstBlock() {
  const container = mobileVerticalScrollRef.value
  if (!container || events.value.length === 0) return

  const earliestStart = Math.min(...events.value.map(ev => ev.startMinutes))
  const targetTop = Math.max(
    0,
    ((earliestStart - DAY_START_MINUTES) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y - 12,
  )
  container.scrollTop = targetTop
}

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
      const nextDay = days[origin.dayIndex + drag.previewDeltaDay]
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

const activeFloatingEvents = computed(() => {
  const layout = activeFloatingLayout.value
  if (layout.length === 0) return []
  const fx = floatingX.value
  const fy = floatingY.value
  const px = dragWiggle.pointerX.value

  return layout.map((item) => {
    const baseLeft = fx + item.relLeft
    const widthDiff = item.baseWidth - item.width
    // Scale toward the mouse pointer so the grabbed point stays under the cursor.
    const grabRatioX = item.baseWidth > 0
      ? Math.max(0, Math.min(1, (px - baseLeft) / item.baseWidth))
      : 0.5
    const offsetLeft = widthDiff * grabRatioX

    return {
      ...item,
      baseLeft,
      offsetLeft,
      top: fy + item.relTop,
    }
  })
})

const activeFloatingBounds = computed(() => {
  const items = activeFloatingEvents.value
  if (items.length === 0) return null
  const left = Math.min(...items.map(i => i.baseLeft))
  const top = Math.min(...items.map(i => i.top))
  const right = Math.max(...items.map(i => i.baseLeft + i.baseWidth))
  const bottom = Math.max(...items.map(i => i.top + i.height))
  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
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
      const nextDay = days[origin.dayIndex + drag.previewDeltaDay]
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
              const nextDay = days[origin.dayIndex + drag.previewDeltaDay]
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
      const topPx = ((ev.startMinutes - DAY_START_MINUTES) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y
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
        canRollTop: dayEvents.some(other => other.id !== ev.id && other.endMinutes === ev.startMinutes),
        canRollBottom: dayEvents.some(other => other.id !== ev.id && other.startMinutes === ev.endMinutes),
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
      const topPx = ((ev.startMinutes - DAY_START_MINUTES) / 60) * PIXELS_PER_HOUR + TIMELINE_PADDING_Y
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
        canRollTop: dayEvents.some(other => other.id !== ev.id && other.endMinutes === ev.startMinutes),
        canRollBottom: dayEvents.some(other => other.id !== ev.id && other.startMinutes === ev.endMinutes),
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

const positionedByDay = computed<Record<string, PositionedEvent[]>>(() => {
  const result: Record<string, PositionedEvent[]> = {}
  for (const day of days) {
    result[day.id] = layoutDayEvents(day.id)
  }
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

  for (const day of days) {
    const rect = cachedDayRects.get(day.id)
    if (!rect) continue
    if (effectiveX >= rect.left && effectiveX <= rect.right) {
      return day.id
    }
  }
  return fallbackDayId
}

function getDayIndex(dayId: string): number {
  return Math.max(0, days.findIndex(d => d.id === dayId))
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
  for (const day of days) {
    const el = dayColumnRefs.get(day.id)
    if (el) {
      dayInnerWidthByDayId[day.id] = Math.max(80, el.clientWidth - 24)
    }
  }

  refreshCachedDayRects()

  floatingX.value = rect.left
  floatingY.value = rect.top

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
    maxDeltaDay: (days.length - 1) - maxDayIndex,
    minDeltaMinutes: DAY_START_MINUTES - minStart,
    maxDeltaMinutes: DAY_END_MINUTES - maxEnd,
    multiOrigins,
    originBoundary: 0,
    previewBoundary: 0,
    minBoundary: DAY_START_MINUTES,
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
    ? Math.max(...multiOrigins.map(o => DAY_START_MINUTES - o.startMinutes))
    : Math.max(...multiOrigins.map(o => (o.startMinutes + SNAP_MINUTES) - o.endMinutes))
  const maxDeltaMinutes = edge === 'top'
    ? Math.min(...multiOrigins.map(o => (o.endMinutes - SNAP_MINUTES) - o.startMinutes))
    : Math.min(...multiOrigins.map(o => DAY_END_MINUTES - o.endMinutes))

  const boundary = edge === 'top' ? ev.startMinutes : ev.endMinutes
  const sameDayEvents = events.value.filter(item => item.dayId === ev.dayId)
  const upperBlocks = sameDayEvents.filter(item => item.endMinutes === boundary)
  const lowerBlocks = sameDayEvents.filter(item => item.startMinutes === boundary)
  const canRoll = activeIds.length === 1 && upperBlocks.length > 0 && lowerBlocks.length > 0

  floatingX.value = rect?.left ?? 0
  floatingY.value = rect?.top ?? 0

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
    minBoundary: canRoll ? Math.max(...upperBlocks.map(b => b.startMinutes + SNAP_MINUTES)) : DAY_START_MINUTES,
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

  const rect = body.getBoundingClientRect()
  const px = dragWiggle.pointerX.value
  const py = dragWiggle.pointerY.value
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

  const blockTopInTimeline = floatingY.value - dayRect.top - TIMELINE_PADDING_Y
  const rawStart = DAY_START_MINUTES + (blockTopInTimeline / PIXELS_PER_HOUR) * 60
  const rawDeltaMinutes = snapMinutes(rawStart - drag.originStart)
  const rawDeltaDay = getDayIndex(targetDayId) - drag.originDayIndex

  const nextDeltaDay = Math.max(drag.minDeltaDay, Math.min(drag.maxDeltaDay, rawDeltaDay))
  const nextDeltaMinutes = Math.max(drag.minDeltaMinutes, Math.min(drag.maxDeltaMinutes, rawDeltaMinutes))
  if (nextDeltaDay === drag.previewDeltaDay && nextDeltaMinutes === drag.previewDeltaMinutes) {
    return
  }

  drag.previewDeltaDay = nextDeltaDay
  drag.previewDeltaMinutes = nextDeltaMinutes
  drag.previewDayId = days[drag.originDayIndex + drag.previewDeltaDay]?.id ?? targetDayId
  drag.previewStart = drag.originStart + drag.previewDeltaMinutes
  drag.previewEnd = drag.originEnd + drag.previewDeltaMinutes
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
    dragWiggle.update(pointerEvent.clientX, pointerEvent.clientY)
    if (drag.duplicateOnDrop !== pointerEvent.altKey) {
      drag.duplicateOnDrop = pointerEvent.altKey
      document.body.style.cursor = drag.duplicateOnDrop ? 'copy' : 'grabbing'
    }
    floatingX.value = pointerEvent.clientX - drag.pointerOffsetX
    floatingY.value = pointerEvent.clientY - drag.pointerOffsetY
    updateMovePreview(pointerEvent.clientX, pointerEvent.clientY)
    updateEdgeAutoScroll()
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

function handlePointerUp(pointerEvent: PointerEvent) {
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
      const baseTs = Date.now()
      const newCopies: PlanerEvent[] = []
      drag.multiOrigins.forEach((origin, index) => {
        const source = events.value.find(ev => ev.id === origin.id)
        if (!source) return
        const nextDay = days[origin.dayIndex + drag.previewDeltaDay]
        newCopies.push({
          ...source,
          id: `block-${baseTs}-${index}`,
          dayId: nextDay?.id ?? source.dayId,
          startMinutes: origin.startMinutes + drag.previewDeltaMinutes,
          endMinutes: origin.endMinutes + drag.previewDeltaMinutes,
          people: [...source.people],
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
      commitEvents(events.value.map((ev) => {
        if (drag.mode === 'move') {
          const origin = drag.multiOrigins.find(o => o.id === ev.id)
          if (origin) {
            const nextDay = days[origin.dayIndex + drag.previewDeltaDay]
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
      }))
    }
  }

  activeDrag.value = null
}

// Marquee (frame) selection

function startMarquee(pointerEvent: PointerEvent) {
  if (pointerEvent.button !== 0 || editModalOpen.value) return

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
  stopAutoScroll()
  clearDragTabHoverTimer()
  dragWiggle.reset()
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}

onBeforeUnmount(() => {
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
  <div class="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-0 md:gap-4">
    <!-- Kopf der Wochenplanung (Desktop) -->
    <div
      v-if="!isMobileViewport"
      class="flex shrink-0 flex-wrap items-center justify-between gap-4"
    >
      <div class="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          @click="openCreateModal"
        >
          <Plus class="size-4" />
          Block hinzufügen
        </Button>

        <TooltipProvider :delay-duration="300">
          <div class="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Rückgängig"
                  :disabled="undoStack.length === 0"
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
                  :disabled="redoStack.length === 0"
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

      <!-- Kompakte Tages-Pagination mit Standard-Tabs (nur bei mehr als 4 Tagen) -->
      <nav
        v-if="hasOverflowDays"
        aria-label="Lagertage-Seiten"
        class="flex items-center gap-1"
      >
        <TooltipProvider :delay-duration="300">
          <Tooltip>
            <TooltipTrigger as-child>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Vorherige 4 Tage"
                :disabled="visibleStartIndex <= 0"
                @click="stepDays(-VISIBLE_DAYS)"
              >
                <ChevronLeft class="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Vorherige 4 Tage</TooltipContent>
          </Tooltip>
        </TooltipProvider>

        <Tabs
          :model-value="String(activeJumpBlockStart ?? '')"
          @update:model-value="(val) => scrollToDayIndex(Number(val))"
        >
          <TabsList>
            <TabsTrigger
              v-for="block in dayJumpBlocks"
              :key="block.startIndex"
              :value="String(block.startIndex)"
              :title="`${block.label} (${block.dateRange})`"
              @pointerenter="handlePaginationDragEnter(block.startIndex)"
              @pointerleave="clearDragTabHoverTimer"
            >
              {{ block.startIndex === activeJumpBlockStart ? block.label.replace('–', ' – ') : block.label.replace('Tag ', '').replace('–', ' – ') }}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <TooltipProvider :delay-duration="300">
          <Tooltip>
            <TooltipTrigger as-child>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Nächste 4 Tage"
                :disabled="visibleStartIndex >= maxStartIndex"
                @click="stepDays(VISIBLE_DAYS)"
              >
                <ChevronRight class="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Nächste 4 Tage</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </nav>
    </div>

    <!-- Mobile: Einzel-Tag mit horizontalem Scroll-Snap (läuft unter Bottom Nav weiter) -->
    <div
      v-if="isMobileViewport"
      class="-mx-5 -mb-28 flex min-h-0 flex-1 flex-col bg-background"
    >
      <!-- Gepinnter Tageskopf -->
      <div class="flex h-10 shrink-0 items-center justify-between border-b border-border bg-background px-5">
        <span class="text-sm font-semibold leading-5 text-foreground">
          {{ activeMobileDay.label }}
        </span>
        <span class="text-xs font-normal leading-4 text-muted-foreground">
          Tag {{ activeMobileDay.dayNumber }} · {{ activeMobileDay.date }}
        </span>
      </div>

      <!-- Vertikal scrollbare Timeline (gleitet unter Pagination & Bottom Nav) -->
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
            class="flex w-full shrink-0 snap-center snap-always items-stretch pb-44"
            :style="{ height: `${TIMELINE_HEIGHT_PX + TIMELINE_PADDING_Y * 2 + 176}px` }"
          >
            <!-- Zeitachse -->
            <div
              class="relative w-14 shrink-0 border-r border-border bg-background"
              :style="{ height: `${TIMELINE_HEIGHT_PX + TIMELINE_PADDING_Y * 2}px` }"
            >
              <div
                v-for="(tick, idx) in timeTicks"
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
              :style="{ height: `${TIMELINE_HEIGHT_PX + TIMELINE_PADDING_Y * 2}px` }"
            >
              <!-- Horizontale Zeitlinien -->
              <div
                aria-hidden="true"
                class="pointer-events-none absolute inset-0"
              >
                <div
                  v-for="(tick, idx) in timeTicks"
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
                    :title="item.title"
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
                    interactive
                    class="h-full"
                    @click="handleActivateBlock(item)"
                    @activate="handleActivateBlock(item)"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Floating Tages-Pagination über der Bottom Nav -->
      <nav
        aria-label="Lagertag wählen"
        class="pointer-events-none fixed inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+4.5rem)] z-30 flex justify-center px-5"
      >
        <div
          ref="mobilePaginationRef"
          class="pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-border bg-background p-1 shadow-lg scrollbar-hidden dark:bg-card"
        >
          <button
            v-for="(day, index) in days"
            :key="day.id"
            :ref="el => setMobilePaginationRef(index, el as HTMLElement | null)"
            type="button"
            :aria-label="`Tag ${day.dayNumber}, ${day.label}, ${day.date}`"
            :aria-current="mobileDayIndex === index ? 'date' : undefined"
            class="flex h-7 shrink-0 items-center justify-center rounded-full text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="mobileDayIndex === index
              ? 'bg-secondary px-3 font-semibold text-foreground'
              : 'px-2 font-medium text-muted-foreground hover:text-foreground active:bg-secondary/80 active:text-foreground'"
            @click="scrollToMobileDay(index)"
          >
            <template v-if="mobileDayIndex === index">
              {{ day.shortLabel }} {{ day.date.split('.')[0] }}.
            </template>
            <template v-else>
              {{ day.date.split('.')[0] }}
            </template>
          </button>
        </div>
      </nav>
    </div>

    <!-- Desktop: Zeitachse und Lagertage -->
    <div
      v-else
      class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-background"
    >
      <!-- Scrollable Timeline (overlay scrollbar, sticky header & time axis in one scroll container) -->
      <ScrollAreaRoot
        type="hover"
        class="relative min-h-0 flex-1 overflow-hidden"
      >
        <ScrollAreaViewport
          :ref="(el: any) => { bodyScrollRef = el?.viewportElement ?? null }"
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
              <span class="text-sm font-semibold leading-5 text-foreground">
                {{ day.label }}
              </span>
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
            :style="{ height: `${TIMELINE_HEIGHT_PX + TIMELINE_PADDING_Y * 2}px` }"
            @pointerdown="startMarquee"
          >
          <!-- Zeitachse -->
          <div class="sticky left-0 z-20 w-[68px] shrink-0 border-r border-border bg-background">
            <div
              v-for="(tick, idx) in timeTicks"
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
                v-for="(tick, idx) in timeTicks"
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
                  <ContextMenuTrigger as-child>
                    <PlanerBlock
                      :title="item.title"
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
                      interactive
                      class="h-full"
                      @start-move="startMove(item, $event)"
                      @start-resize="(edge, e) => startResize(item, edge, e)"
                      @activate="handleActivateBlock(item)"
                    />
                  </ContextMenuTrigger>
                  <ContextMenuContent
                    class="w-48"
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
        v-if="activeFloatingBounds && activeFloatingEvents.length"
        aria-hidden="true"
        class="pointer-events-none fixed left-0 top-0 z-[100] will-change-transform"
        :style="{
          transform: `translate3d(${activeFloatingBounds.left}px, ${activeFloatingBounds.top}px, 0)`,
          width: `${activeFloatingBounds.width}px`,
          height: `${activeFloatingBounds.height}px`,
        }"
      >
        <div
          class="relative size-full"
          :class="dragWiggle.transitionClass.value"
          :style="dragWiggle.getWiggleStyle(activeFloatingBounds.left, activeFloatingBounds.top, activeFloatingBounds.height, activeFloatingBounds.width)"
        >
          <div
            v-for="floatingItem in activeFloatingEvents"
            :key="floatingItem.id"
            class="absolute"
            :style="{
              top: `${floatingItem.top - activeFloatingBounds.top}px`,
              left: `${floatingItem.baseLeft - activeFloatingBounds.left + floatingItem.offsetLeft}px`,
              width: `${floatingItem.width}px`,
              height: `${floatingItem.height}px`,
              transition: dragWiggle.isReducedMotion.value ? 'none' : FLOATING_ITEM_TRANSITION,
            }"
          >
            <PlanerBlock
              :title="floatingItem.title"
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
      @save="handleSaveModalBlock"
      @delete="handleDeleteModalBlock"
      @more-options="handleMoreOptionsFromModal"
    />

    <PlanerBlockDrawer
      v-model:open="editDrawerOpen"
      :block="editDrawerBlock"
      :days="days"
      @update="handleUpdateDrawerBlock"
      @delete="handleDeleteModalBlock"
      @duplicate="(id) => duplicateEventsByIds([id])"
    />
  </div>
</template>
