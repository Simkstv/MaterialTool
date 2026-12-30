import { computed, onScopeDispose, ref, watch } from 'vue'
import { CalendarDate } from '@internationalized/date'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { actionPlannerApi, type PlannerAvailabilityQuery } from '@/services/actionPlannerApi'
import {
  resolvePlannerRealtimeEvent,
  type ActiveBlockEdit,
  type PlannerRemoteConflict,
} from '@/lib/realtimeEvents'
import {
  createPlannerReadSession,
  emptyPlannerReadState,
  generatePlannerDays,
  isUnsignedBigIntId,
  mapPlannerAvailability,
  mapPlannerBlock,
  mapPlannerPeople,
  plannerErrorMessage,
  type PlannerAvailabilityResponse,
  type PlannerBlockDto,
  type PlannerBlockMovePayload,
  type PlannerBlockWritePayload,
  type PlannerDateRange,
  type PlannerParticipantSummary,
  type PlannerPersonOptionDto,
  type PlannerScopeContext,
} from '@/lib/actionPlannerModel'
import type { PlanerBlockType } from '@/components/aktionen/PlanerBlock.vue'
import type {
  PlanerAttachment,
  PlanerBlockMaterial,
} from '@/components/aktionen/PlanerBlockDrawer.vue'

export interface PlanerDay {
  id: string
  label: string
  shortLabel: string
  date: string
  dayNumber: number
  iso: CalendarDate
}

export interface PlanerEvent {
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
  attachments?: PlanerAttachment[]
  materials?: PlanerBlockMaterial[]
  preferredCol?: number
  revision?: number
}

// Placeholder days and blocks used when running in frontendOnly mode.
export const PLANER_DAYS: PlanerDay[] = [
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

const INITIAL_EVENTS: PlanerEvent[] = [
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
    recipeId: 'bolognese',
    recipeName: 'Bolognese',
    recipeIds: ['bolognese'],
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
    recipeId: 'linsencurry',
    recipeName: 'Linsencurry',
    recipeIds: ['linsencurry'],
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
    recipeId: 'kartoffeln',
    recipeName: 'Kartoffeln mit Kräuterquark und Leinöl',
    recipeIds: ['kartoffeln'],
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
    recipeId: 'lagerdoener',
    recipeName: 'Lagerdöner',
    recipeIds: ['lagerdoener'],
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
    recipeId: 'bolognese',
    recipeName: 'Bolognese',
    recipeIds: ['bolognese'],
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
    recipeId: 'linsencurry',
    recipeName: 'Linsencurry',
    recipeIds: ['linsencurry'],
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
    recipeId: 'lagerdoener',
    recipeName: 'Lagerdöner',
    recipeIds: ['lagerdoener'],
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
]

export function getEventRecipeIds(event: Pick<PlanerEvent, 'recipeId' | 'recipeIds'>): string[] {
  const ids = event.recipeIds?.length
    ? event.recipeIds
    : (event.recipeId ? [event.recipeId] : [])
  return Array.from(new Set(ids.filter(Boolean)))
}

export const DEFAULT_ACTION_PORTIONS = 35

function mapDtoToPlanerEvent(block: PlannerBlockDto): PlanerEvent {
  return {
    id: block.id,
    dayId: block.blockDate,
    title: block.title,
    startMinutes: block.startMinutes,
    endMinutes: block.endMinutes,
    type: block.blockType,
    people: block.people.map(person => person.name),
    peopleUserIds: block.people.map(person => person.userId),
    workgroupId: block.workgroupId,
    recipeId: block.recipeId ?? undefined,
    recipeName: block.recipeName ?? undefined,
    recipeIds: block.recipeId ? [block.recipeId] : undefined,
    notesHtml: block.notesHtml ?? undefined,
    materials: block.materials.map(item => ({
      id: String(item.materialId),
      catalogId: String(item.materialId),
      name: item.name,
      category: item.category,
      amount: item.quantity,
      maxAvailable: item.totalStock,
    })),
    preferredCol: block.preferredCol ?? undefined,
    revision: block.revision,
  }
}

export interface PlannerWriteOutcome<T = PlanerEvent> {
  status: 'success' | 'error' | 'stale'
  data?: T
  error?: string
}

export function useActionPlaner(explicitActionId?: string) {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { isModuleEnabled } = useOrganizationModules()
  const route = useRoute()

  const events = useScopedFeatureState('planer-events', () => structuredClone(INITIAL_EVENTS), { action: true, actionId: explicitActionId })
  const defaultPortions = useScopedFeatureState('planer-portions', () => DEFAULT_ACTION_PORTIONS, { action: true, actionId: explicitActionId })

  const plannerState = ref(emptyPlannerReadState())
  const peopleOptions = ref<PlannerPersonOptionDto[]>([])
  const availability = ref<PlannerAvailabilityResponse | null>(null)
  const participantSummary = ref<PlannerParticipantSummary | null>(null)
  const saving = ref(false)
  const liveDays = ref<PlanerDay[]>(PLANER_DAYS.map(day => ({ ...day })))
  const activeEdit = ref<ActiveBlockEdit | null>(null)
  const remoteConflict = ref<PlannerRemoteConflict<PlanerEvent> | null>(null)

  const resolvedActionId = computed(() => {
    if (explicitActionId) return explicitActionId
    const param = route.path.startsWith('/actions/') ? route.params.id : null
    return typeof param === 'string' ? param : ''
  })

  const liveContext = computed<PlannerScopeContext | null>(() => {
    const orgId = activeOrganization.value?.id
    const actionId = resolvedActionId.value
    if (frontendOnly || !user.value.id || !orgId || !actionId) return null
    if (!isModuleEnabled('actions')) return null
    if (!isUnsignedBigIntId(orgId) || !isUnsignedBigIntId(actionId)) return null
    return {
      userId: user.value.id,
      organizationId: orgId,
      actionId,
    }
  })

  const isLiveMode = computed(() => liveContext.value !== null)
  const contextKey = computed(() => liveContext.value ? JSON.stringify(liveContext.value) : null)
  const actionDateRange = computed<PlannerDateRange | null>(() => plannerState.value.data?.dateRange ?? null)

  const realtimeTarget = computed(() => {
    const ctx = liveContext.value
    if (!ctx) return null
    return { organizationId: ctx.organizationId, actionId: ctx.actionId }
  })

  const { status: realtimeStatus } = useRealtimeEvents({
    target: realtimeTarget,
    onEvent(event) {
      if (!liveContext.value) return
      const result = resolvePlannerRealtimeEvent(
        events.value,
        event,
        activeEdit.value,
        (payload, orgId, actionId) => {
          try {
            return mapDtoToPlanerEvent(mapPlannerBlock(payload, orgId, actionId))
          }
          catch {
            return null
          }
        },
      )
      events.value = result.events
      if (result.conflict) {
        remoteConflict.value = result.conflict
      }
    },
    onReconnect() {
      if (liveContext.value && !activeEdit.value?.isDirty && !remoteConflict.value) {
        void session.load()
      }
    },
  })

  function setActiveEdit(blockId: string | null, isDirty = false) {
    if (!blockId) {
      activeEdit.value = null
      remoteConflict.value = null
      return
    }
    const prevBlockId = activeEdit.value?.blockId
    activeEdit.value = { blockId, isDirty }
    if (prevBlockId && prevBlockId !== blockId) {
      remoteConflict.value = null
    }
  }

  function dismissRemoteConflict() {
    remoteConflict.value = null
  }

  function acceptRemoteConflictUpdate(): PlanerEvent | null {
    const conflict = remoteConflict.value
    if (!conflict || conflict.kind !== 'updated' || !conflict.remoteBlock) {
      remoteConflict.value = null
      return null
    }
    const remote = conflict.remoteBlock
    upsertEvent(remote)
    remoteConflict.value = null
    if (activeEdit.value?.blockId === remote.id) {
      activeEdit.value = { blockId: remote.id, isDirty: false }
    }
    return remote
  }

  let peopleController: AbortController | undefined
  let availabilityController: AbortController | undefined

  const session = createPlannerReadSession(
    () => liveContext.value,
    (ctx, signal) => actionPlannerApi.getPlanner(ctx.organizationId, ctx.actionId, signal),
    next => {
      plannerState.value = next
      if (next.status === 'ready' && next.data) {
        events.value = next.data.blocks.map(mapDtoToPlanerEvent)
        participantSummary.value = next.data.participantSummary
        if (next.data.participantSummary && next.data.participantSummary.totalPortions > 0) {
          defaultPortions.value = next.data.participantSummary.totalPortions
        }
        if (next.data.dateRange) {
          liveDays.value = generatePlannerDays(next.data.dateRange.startDate, next.data.dateRange.endDate)
            .map(day => ({
              id: day.id,
              label: day.label,
              shortLabel: day.shortLabel,
              date: day.date,
              dayNumber: day.dayNumber,
              iso: new CalendarDate(day.year, day.month, day.day),
            }))
        }
      } else if (next.status === 'error' && liveContext.value) {
        events.value = []
      }
    },
  )

  function cancelAuxiliary() {
    peopleController?.abort()
    peopleController = undefined
    availabilityController?.abort()
    availabilityController = undefined
  }

  async function loadPeople(): Promise<PlannerPersonOptionDto[]> {
    const ctx = liveContext.value
    if (!ctx) return []
    peopleController?.abort()
    const current = new AbortController()
    peopleController = current
    try {
      const payload = await actionPlannerApi.getPeople(ctx.organizationId, ctx.actionId, current.signal)
      if (current.signal.aborted || contextKey.value !== JSON.stringify(ctx)) return []
      const mapped = mapPlannerPeople(payload)
      peopleOptions.value = mapped
      return mapped
    } catch {
      return []
    } finally {
      if (peopleController === current) peopleController = undefined
    }
  }

  async function loadAvailability(
    query?: PlannerAvailabilityQuery,
  ): Promise<PlannerAvailabilityResponse | null> {
    const ctx = liveContext.value
    if (!ctx) return null
    availabilityController?.abort()
    const current = new AbortController()
    availabilityController = current
    try {
      const payload = await actionPlannerApi.getAvailability(
        ctx.organizationId,
        ctx.actionId,
        query,
        current.signal,
      )
      if (current.signal.aborted || contextKey.value !== JSON.stringify(ctx)) return null
      const mapped = mapPlannerAvailability(payload, ctx.organizationId, ctx.actionId)
      availability.value = mapped
      return mapped
    } catch {
      return null
    } finally {
      if (availabilityController === current) availabilityController = undefined
    }
  }

  async function runWrite<T>(
    operation: (ctx: PlannerScopeContext) => Promise<T>,
  ): Promise<PlannerWriteOutcome<T>> {
    const ctx = liveContext.value
    if (!ctx) return { status: 'stale' }
    const expectedKey = JSON.stringify(ctx)
    saving.value = true
    try {
      const data = await operation(ctx)
      if (contextKey.value !== expectedKey) return { status: 'stale' }
      return { status: 'success', data }
    } catch (error) {
      if (contextKey.value !== expectedKey) return { status: 'stale' }
      return { status: 'error', error: plannerErrorMessage(error) }
    } finally {
      if (contextKey.value === expectedKey) saving.value = false
    }
  }

  function upsertEvent(event: PlanerEvent) {
    const idx = events.value.findIndex(item => item.id === event.id)
    if (idx === -1) events.value = [...events.value, event]
    else events.value = events.value.map((item, i) => (i === idx ? event : item))
  }

  async function createBlock(payload: PlannerBlockWritePayload): Promise<PlannerWriteOutcome> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.createBlock(ctx.organizationId, ctx.actionId, payload)
      const mapped = mapDtoToPlanerEvent(mapPlannerBlock(raw, ctx.organizationId, ctx.actionId))
      upsertEvent(mapped)
      return mapped
    })
  }

  async function updateBlock(blockId: string, payload: PlannerBlockWritePayload): Promise<PlannerWriteOutcome> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.updateBlock(ctx.organizationId, ctx.actionId, blockId, payload)
      const mapped = mapDtoToPlanerEvent(mapPlannerBlock(raw, ctx.organizationId, ctx.actionId))
      upsertEvent(mapped)
      return mapped
    })
  }

  async function moveBlock(blockId: string, payload: PlannerBlockMovePayload): Promise<PlannerWriteOutcome> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.moveBlock(ctx.organizationId, ctx.actionId, blockId, payload)
      const mapped = mapDtoToPlanerEvent(mapPlannerBlock(raw, ctx.organizationId, ctx.actionId))
      upsertEvent(mapped)
      return mapped
    })
  }

  async function archiveBlock(blockId: string, revision: number): Promise<PlannerWriteOutcome<void>> {
    return runWrite(async ctx => {
      await actionPlannerApi.archiveBlock(ctx.organizationId, ctx.actionId, blockId, revision)
      events.value = events.value.filter(item => item.id !== blockId)
    })
  }

  watch(contextKey, () => {
    cancelAuxiliary()
    peopleOptions.value = []
    availability.value = null
    participantSummary.value = null
    activeEdit.value = null
    remoteConflict.value = null
    session.invalidate()
  }, { flush: 'sync' })

  onScopeDispose(() => {
    cancelAuxiliary()
    session.invalidate()
  })

  return {
    days: frontendOnly ? PLANER_DAYS.map(day => ({ ...day })) : liveDays.value,
    liveDays,
    events,
    defaultPortions,
    getEventRecipeIds,
    // Live-mode state & helpers (no-op in frontendOnly mode)
    frontendOnly,
    isLiveMode,
    plannerState,
    actionDateRange,
    participantSummary,
    peopleOptions,
    availability,
    saving,
    realtimeStatus,
    remoteConflict,
    setActiveEdit,
    dismissRemoteConflict,
    acceptRemoteConflictUpdate,
    reloadPlanner: session.load,
    loadPeople,
    loadAvailability,
    createBlock,
    updateBlock,
    moveBlock,
    archiveBlock,
  }
}
