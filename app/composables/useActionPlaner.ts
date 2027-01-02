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
  isPlannerDayFilled,
  isUnsignedBigIntId,
  mapPlannerAttachmentMutationResult,
  mapPlannerAvailability,
  mapPlannerBlock,
  mapPlannerPeople,
  mapPlannerRevisionResult,
  plannerErrorMessage,
  resolvePlannerAttachmentUiMeta,
  type PlannerAttachmentLinkPayload,
  type PlannerAttachmentUploadPayload,
  type PlannerAvailabilityResponse,
  type PlannerBlockDto,
  type PlannerBlockMovePayload,
  type PlannerBlockWritePayload,
  type PlannerDateRange,
  type PlannerDayModel,
  type PlannerDayState,
  type PlannerParticipantSummary,
  type PlannerPersonOptionDto,
  type PlannerRevisionResult,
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

export interface PlanerBlockAttachment extends PlanerAttachment {
  revision?: number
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
  noRecipe?: boolean
  notesHtml?: string
  attachments?: PlanerBlockAttachment[]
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
  const catalogMaterials: PlanerBlockMaterial[] = block.materials.map(item => ({
    id: String(item.materialId),
    catalogId: String(item.materialId),
    name: item.name,
    category: item.category,
    amount: item.quantity,
    maxAvailable: item.totalStock,
  }))
  const customMaterials: PlanerBlockMaterial[] = block.customMaterials.map(item => ({
    id: `custom-${item.id}`,
    name: item.name,
    category: '',
    amount: item.quantity,
  }))
  const recipeIds = block.recipeIds.length > 0
    ? [...block.recipeIds]
    : (block.recipeId ? [block.recipeId] : [])
  const attachments: PlanerBlockAttachment[] = block.attachments.map(att =>
    resolvePlannerAttachmentUiMeta(att, block.organizationId, block.actionId, block.id),
  )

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
    recipeId: recipeIds[0] ?? undefined,
    recipeName: block.recipeName ?? undefined,
    recipeIds: recipeIds.length > 0 ? recipeIds : undefined,
    noRecipe: block.noRecipe,
    notesHtml: block.notesHtml ?? undefined,
    attachments,
    materials: [...catalogMaterials, ...customMaterials],
    preferredCol: block.preferredCol ?? undefined,
    revision: block.revision,
  }
}

function toPlanerDay(day: PlannerDayModel): PlanerDay {
  return {
    id: day.id,
    label: day.label,
    shortLabel: day.shortLabel,
    date: day.date,
    dayNumber: day.dayNumber,
    iso: new CalendarDate(day.year, day.month, day.day),
  }
}

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true
  if (error && typeof error === 'object' && 'name' in error && (error as { name?: string }).name === 'AbortError') {
    return true
  }
  return false
}

export interface PlannerWriteOutcome<T = PlanerEvent> {
  status: 'success' | 'error' | 'stale'
  data?: T
  error?: string
  statusCode?: number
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
  const availabilityExcludeBlockId = ref<string | null>(null)
  const availabilityError = ref('')
  const peopleError = ref('')
  const participantSummary = useScopedFeatureState<PlannerParticipantSummary | null>('planer-participants', () => null, { action: true, actionId: explicitActionId })
  const liveDays = useScopedFeatureState<PlannerDayModel[]>('planer-days', () => [], { action: true, actionId: explicitActionId })

  const dayStates = useScopedFeatureState<PlannerDayState[]>('planer-day-states', () => [], { action: true, actionId: explicitActionId })

  const saving = ref(false)
  const activeEdit = ref<ActiveBlockEdit | null>(null)
  const remoteConflict = ref<PlannerRemoteConflict<PlanerEvent> | null>(null)

  const days = computed<PlanerDay[]>(() => liveDays.value.map(toPlanerDay))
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
      if (event.type === 'planner.day.changed') {
        const change = event.payload as { date?: unknown, isDone?: unknown } | null
        if (typeof change?.date === 'string') {
          storeDayState(change.date, typeof change.isDone === 'boolean' ? change.isDone : null)
        }
        return
      }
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
      if (
        result.updatedBlock
        || event.type === 'planner.block.archived'
      ) {
        void refreshAvailability()
      }
    },
    onReconnect() {
      if (liveContext.value && !activeEdit.value?.isDirty && !remoteConflict.value) {
        void session.load()
        void refreshAvailability()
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
        (event.type === 'cookbook.recipe.changed'
          || event.type === 'material.changed'
          || (event.type === 'action.updated' && event.actionId === ctx.actionId))
        && !activeEdit.value?.isDirty
        && !remoteConflict.value
      ) {
        void session.load()
        if (event.type === 'material.changed' || event.type === 'action.updated') {
          void refreshAvailability()
        }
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
        dayStates.value = next.data.dayStates
        participantSummary.value = next.data.participantSummary
        if (next.data.participantSummary && next.data.participantSummary.totalPortions > 0) {
          defaultPortions.value = next.data.participantSummary.totalPortions
        }
        if (next.data.dateRange) {
          liveDays.value = generatePlannerDays(next.data.dateRange.startDate, next.data.dateRange.endDate)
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
    const expectedKey = JSON.stringify(ctx)
    peopleError.value = ''
    try {
      const payload = await actionPlannerApi.getPeople(ctx.organizationId, ctx.actionId, current.signal)
      if (current.signal.aborted || contextKey.value !== expectedKey) return []
      const mapped = mapPlannerPeople(payload)
      peopleOptions.value = mapped
      return mapped
    } catch (error) {
      if (isAbortError(error, current.signal) || contextKey.value !== expectedKey) return []
      const message = plannerErrorMessage(error)
      peopleError.value = message
      console.error('[useActionPlaner] Personenliste konnte nicht geladen werden:', error)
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
    const expectedKey = JSON.stringify(ctx)
    const nextExcludeBlockId = query?.excludeBlockId ?? null
    availabilityError.value = ''
    try {
      const payload = await actionPlannerApi.getAvailability(
        ctx.organizationId,
        ctx.actionId,
        query,
        current.signal,
      )
      if (current.signal.aborted || contextKey.value !== expectedKey) return null
      const mapped = mapPlannerAvailability(payload, ctx.organizationId, ctx.actionId)
      availability.value = mapped
      availabilityExcludeBlockId.value = nextExcludeBlockId
      return mapped
    } catch (error) {
      if (isAbortError(error, current.signal) || contextKey.value !== expectedKey) return null
      const message = plannerErrorMessage(error)
      availabilityError.value = message
      console.error('[useActionPlaner] Materialverfügbarkeit konnte nicht geladen werden:', error)
      return null
    } finally {
      if (availabilityController === current) availabilityController = undefined
    }
  }

  function refreshAvailability(): Promise<PlannerAvailabilityResponse | null> {
    const excludeId = activeEdit.value?.blockId && isUnsignedBigIntId(activeEdit.value.blockId)
      ? activeEdit.value.blockId
      : undefined
    return loadAvailability(excludeId ? { excludeBlockId: excludeId } : undefined)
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
      const failure = error as { statusCode?: number; status?: number } | null
      return {
        status: 'error',
        error: plannerErrorMessage(error),
        statusCode: failure?.statusCode ?? failure?.status,
      }
    } finally {
      if (contextKey.value === expectedKey) saving.value = false
    }
  }

  function upsertEvent(event: PlanerEvent) {
    const idx = events.value.findIndex(item => item.id === event.id)
    if (idx === -1) events.value = [...events.value, event]
    else events.value = events.value.map((item, i) => (i === idx ? event : item))
  }

  function patchBlockAttachmentsAndRevision(
    blockId: string,
    blockRevision: number,
    updater: (prev: PlanerBlockAttachment[]) => PlanerBlockAttachment[],
  ) {
    events.value = events.value.map(item => (
      item.id === blockId
        ? {
            ...item,
            revision: Math.max(item.revision ?? 0, blockRevision),
            attachments: updater(item.attachments ?? []),
          }
        : item
    ))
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

  async function archiveBlock(blockId: string, revision: number): Promise<PlannerWriteOutcome<PlannerRevisionResult>> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.archiveBlock(ctx.organizationId, ctx.actionId, blockId, revision)
      const result = raw != null
        ? mapPlannerRevisionResult(raw)
        : { blockId, revision: revision + 1 }
      events.value = events.value.filter(item => item.id !== blockId)
      return result
    })
  }

  async function restoreBlock(blockId: string, revision: number): Promise<PlannerWriteOutcome> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.restoreBlock(ctx.organizationId, ctx.actionId, blockId, revision)
      const mapped = mapDtoToPlanerEvent(mapPlannerBlock(raw, ctx.organizationId, ctx.actionId))
      upsertEvent(mapped)
      return mapped
    })
  }

  async function uploadBlockAttachment(
    blockId: string,
    payload: PlannerAttachmentUploadPayload,
  ): Promise<PlannerWriteOutcome<{ attachment: PlanerBlockAttachment; blockRevision: number }>> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.uploadAttachment(ctx.organizationId, ctx.actionId, blockId, payload)
      const result = mapPlannerAttachmentMutationResult(raw)
      const uiAttachment: PlanerBlockAttachment = resolvePlannerAttachmentUiMeta(
        result.attachment,
        ctx.organizationId,
        ctx.actionId,
        blockId,
      )
      patchBlockAttachmentsAndRevision(blockId, result.blockRevision, prev =>
        // Das Live-Ereignis zum selben Upload kann schon eingetroffen sein.
        prev.some(item => item.id === uiAttachment.id) ? prev : [...prev, uiAttachment])
      return { attachment: uiAttachment, blockRevision: result.blockRevision }
    })
  }

  async function createBlockLinkAttachment(
    blockId: string,
    payload: PlannerAttachmentLinkPayload,
  ): Promise<PlannerWriteOutcome<{ attachment: PlanerBlockAttachment; blockRevision: number }>> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.createLinkAttachment(ctx.organizationId, ctx.actionId, blockId, payload)
      const result = mapPlannerAttachmentMutationResult(raw)
      const uiAttachment: PlanerBlockAttachment = resolvePlannerAttachmentUiMeta(
        result.attachment,
        ctx.organizationId,
        ctx.actionId,
        blockId,
      )
      patchBlockAttachmentsAndRevision(blockId, result.blockRevision, prev =>
        // Das Live-Ereignis zum selben Upload kann schon eingetroffen sein.
        prev.some(item => item.id === uiAttachment.id) ? prev : [...prev, uiAttachment])
      return { attachment: uiAttachment, blockRevision: result.blockRevision }
    })
  }

  async function archiveBlockAttachment(
    blockId: string,
    attachmentId: string,
    revision: number,
  ): Promise<PlannerWriteOutcome<PlannerRevisionResult>> {
    return runWrite(async ctx => {
      const raw = await actionPlannerApi.archiveAttachment(
        ctx.organizationId,
        ctx.actionId,
        blockId,
        attachmentId,
        revision,
      )
      const result = mapPlannerRevisionResult(raw)
      patchBlockAttachmentsAndRevision(blockId, result.revision, prev => prev.filter(a => a.id !== attachmentId))
      return result
    })
  }

  watch(contextKey, () => {
    cancelAuxiliary()
    peopleOptions.value = []
    availability.value = null
    availabilityExcludeBlockId.value = null
    availabilityError.value = ''
    peopleError.value = ''
    participantSummary.value = null
    dayStates.value = []
    activeEdit.value = null
    remoteConflict.value = null
    session.invalidate()
  }, { flush: 'sync' })

  onScopeDispose(() => {
    cancelAuxiliary()
    session.invalidate()
  })

  const finishedDays = computed(() => {
    const manual = new Map(dayStates.value.map(state => [state.date, state.isDone]))
    return new Set(days.value
      .filter((day, index) => manual.get(day.id) ?? isDayFilled(day.id, index))
      .map(day => day.id))
  })

  function isDayFilled(dayId: string, index: number): boolean {
    return isPlannerDayFilled(
      events.value.filter(event => event.dayId === dayId),
      { isFirst: index === 0, isLast: index === days.value.length - 1 },
    )
  }

  function storeDayState(date: string, isDone: boolean | null) {
    const others = dayStates.value.filter(state => state.date !== date)
    dayStates.value = isDone === null ? others : [...others, { date, isDone }]
  }

  /** Entspricht der Stand den Blöcken, rechnet der Tag wieder von selbst weiter. */
  async function setDayDone(dayId: string, done: boolean): Promise<PlannerWriteOutcome<void>> {
    const index = days.value.findIndex(day => day.id === dayId)
    if (index === -1) return { status: 'stale' }
    const next = isDayFilled(dayId, index) === done ? null : done
    const previous = dayStates.value.find(state => state.date === dayId)?.isDone ?? null
    storeDayState(dayId, next)
    if (frontendOnly) return { status: 'success' }
    const outcome = await runWrite(ctx => actionPlannerApi.setDayState(ctx.organizationId, ctx.actionId, dayId, next))
    if (outcome.status === 'error') storeDayState(dayId, previous)
    return outcome
  }

  function setLocalDateRange(startDate: string, endDate: string) {
    if (!startDate || !endDate) return
    liveDays.value = generatePlannerDays(startDate, endDate)
  }

  return {
    days,
    liveDays,
    events,
    defaultPortions,
    finishedDays,
    setDayDone,
    getEventRecipeIds,
    // Live-mode state & helpers
    frontendOnly,
    isLiveMode,
    liveContext,
    contextKey,
    plannerState,
    actionDateRange,
    setLocalDateRange,
    participantSummary,
    peopleOptions,
    mappedPeopleOptions,
    peopleError,
    availability,
    availabilityExcludeBlockId,
    availabilityError,
    saving,
    realtimeStatus,
    remoteConflict,
    setActiveEdit,
    dismissRemoteConflict,
    acceptRemoteConflictUpdate,
    reloadPlanner: session.load,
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
  }
}
