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
import { mapPlannerPersonOption, type PersonOption } from '@/components/aktionen/planerConfig'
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

export function getEventRecipeIds(event: Pick<PlanerEvent, 'recipeId' | 'recipeIds'>): string[] {
  const ids = event.recipeIds?.length
    ? event.recipeIds
    : (event.recipeId ? [event.recipeId] : [])
  return Array.from(new Set(ids.filter(Boolean)))
}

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

  const events = useScopedFeatureState<PlanerEvent[]>('planer-events', () => [], { action: true, actionId: explicitActionId })
  const defaultPortions = useScopedFeatureState<number>('planer-portions', () => 0, { action: true, actionId: explicitActionId })
  const plannerState = useScopedFeatureState('planer-read-state', emptyPlannerReadState, { action: true, actionId: explicitActionId })
  const peopleOptions = useScopedFeatureState<PlannerPersonOptionDto[]>('planer-people', () => [], { action: true, actionId: explicitActionId })
  const availability = useScopedFeatureState<PlannerAvailabilityResponse | null>('planer-availability', () => null, { action: true, actionId: explicitActionId })
  const participantSummary = useScopedFeatureState<PlannerParticipantSummary | null>('planer-participants', () => null, { action: true, actionId: explicitActionId })
  const liveDays = useScopedFeatureState<PlanerDay[]>('planer-days', () => [], { action: true, actionId: explicitActionId })

  const saving = ref(false)
  const activeEdit = ref<ActiveBlockEdit | null>(null)
  const remoteConflict = ref<PlannerRemoteConflict<PlanerEvent> | null>(null)

  const days = computed<PlanerDay[]>(() => liveDays.value)
  const mappedPeopleOptions = computed<PersonOption[]>(() =>
    peopleOptions.value.map(mapPlannerPersonOption),
  )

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

  const orgRealtimeTarget = computed(() => {
    const ctx = liveContext.value
    if (!ctx) return null
    return { organizationId: ctx.organizationId }
  })

  useRealtimeEvents({
    target: orgRealtimeTarget,
    onEvent(event) {
      const ctx = liveContext.value
      if (!ctx) return
      if (
        (event.type === 'action.workgroup.changed' && event.actionId === ctx.actionId)
        || event.type === 'user.changed'
      ) {
        void loadPeople()
      }
      if (
        (event.type === 'cookbook.recipe.changed' || event.type === 'material.changed')
        && !activeEdit.value?.isDirty
        && !remoteConflict.value
      ) {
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
    days,
    liveDays,
    events,
    defaultPortions,
    getEventRecipeIds,
    // Live-mode state & helpers
    frontendOnly,
    isLiveMode,
    liveContext,
    contextKey,
    plannerState,
    actionDateRange,
    participantSummary,
    peopleOptions,
    mappedPeopleOptions,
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
