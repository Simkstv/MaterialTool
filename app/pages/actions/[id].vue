<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import {
  CalendarDays,
  CheckCircle2,
  Eye,
  LayoutGrid,
  MoreHorizontal,
  Package,
  Plus,
  Settings,
  Share2,
  ShoppingCart,
  Star,
  Trash2,
  UsersRound,
} from '@lucide/vue'
import { toast } from 'vue-sonner'

import ActionAppearancePicker from '@/components/aktionen/ActionAppearancePicker.vue'
import ActionFormModal, { type ActionFormInitialValues, type ActionFormSubmitPayload } from '@/components/aktionen/ActionFormModal.vue'
import ActionReadyCelebration from '@/components/aktionen/ActionReadyCelebration.vue'
import ActionJoinModal from '@/components/aktionen/ActionJoinModal.vue'
import ActionReadBar from '@/components/aktionen/ActionReadBar.vue'
import ActionShareModal from '@/components/aktionen/ActionShareModal.vue'
import ActionStickerModal from '@/components/aktionen/ActionStickerModal.vue'
import ActionTasksDrawer from '@/components/aktionen/ActionTasksDrawer.vue'
import { getAkIcon, type AkIconKey, type WorkgroupDraft } from '@/components/aktionen/ActionWorkgroupForm.vue'
import ActionWorkgroupModal from '@/components/aktionen/ActionWorkgroupModal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MobileMenu from '@/components/common/MobileMenu.vue'
import MobileMenuItem from '@/components/common/MobileMenuItem.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useActionPlaner } from '@/composables/useActionPlaner'
import { provideActionReading } from '@/composables/useActionReading'
import { provideActionTaskList, TASK_TARGET_DELAY_MS } from '@/composables/useActionTaskList'
import { useActionStickers } from '@/composables/useActionStickers'
import { memberToPersonOption, useActionWorkgroups } from '@/composables/useActionWorkgroups'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useDemoActionModules } from '@/composables/useDemoActionModules'
import { useDemoInbox } from '@/composables/useDemoInbox'
import { useMaterialGroups } from '@/composables/useMaterialGroups'
import { useMaterialInventory } from '@/composables/useMaterialInventory'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRecentActions } from '@/composables/useRecentActions'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { useScopedFeatureStorage } from '@/composables/useScopedFeatureState'
import { actionApi } from '@/services/actionApi'
import {
  ACTION_API_MODULES,
  createActionDetailReadSession,
  emptyActionDetailState,
  formatActionApiError,
  inferAttachmentContentType,
  isPositiveBigIntId,
  MAX_ACTION_ATTACHMENT_BYTES,
  normalizeActionStickersForApi,
  validateActionAttachmentFile,
  validateActionWritePayload,
  type ActionDetailApiDto,
  type ActionMaterialItemApiDto,
  type ActionModuleKey,
  type ActionParticipantMemberApiDto,
  type ActionWorkgroupApiDto,
} from '@/lib/actionsApiModel'
import {
  ACTION_SCOPES,
  formatDateRange,
  getActionYear,
  type ActionItem,
  type ActionScope,
} from '@/lib/actionsData'
import {
  DEFAULT_ACTION_APPEARANCE,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import type { ActionSticker } from '@/lib/actionStickers'
import { defaultActionModules, moduleKeysToTabValues, tabValueToModuleKey } from '@/lib/actionModules'
import type { ActionTask } from '@/lib/actionTasks'
import { formatFileSize } from '@/lib/format'
import type { Material } from '@/components/material/materialConfig'
import { cn } from '@/lib/utils'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { TabsContent } from '@/components/ui/tabs'
import type { PlanerAttachment } from '@/components/aktionen/PlanerAttachments.vue'

// Lazy-load heavy tab bodies so opening /actions/[id] starts the hero card expand instantly
const ActionOverview = defineAsyncComponent(() => import('@/components/aktionen/ActionOverview.vue'))
const ActionPlaner = defineAsyncComponent(() => import('@/components/aktionen/ActionPlaner.vue'))
const ActionRecipesPrintModal = defineAsyncComponent(() => import('@/components/aktionen/ActionRecipesPrintModal.vue'))
const ActionShoppingList = defineAsyncComponent(() => import('@/components/aktionen/ActionShoppingList.vue'))
const ActionMaterialList = defineAsyncComponent(() => import('@/components/aktionen/ActionMaterialList.vue'))

definePageMeta({
  hideMobileBottomNav: true,
  fixedMobileLayout: true,
})

const route = useRoute()
const router = useRouter()
const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { isModuleEnabled } = useOrganizationModules()
const {
  recordActionVisit,
  isFavoriteAction,
  toggleFavoriteAction,
  updateRecentActionAppearance,
  updateRecentActionTitle,
} = useRecentActions()
const demoModules = useDemoActionModules()
const demoInbox = useDemoInbox()
const { syncRemoteWorkgroups } = useActionWorkgroups()
const { getStickers, setStickers, getAppearance, setAppearance } = useActionStickers()
const {
  reloadPlanner,
  loadPeople: loadPlannerPeople,
  mappedPeopleOptions: plannerPeopleOptions,
  refreshAvailability,
  setLocalDateRange,
  isLiveMode: isPlannerLive,
  contextKey: plannerContextKey,
  plannerState,
} = useActionPlaner()

// Optional catalogs for action-linked material list (self-guarded by permissions & modules)
const materialInventory = useMaterialInventory()
const materialGroups = useMaterialGroups()

const demoActions = ref<ActionItem[]>([])
if (import.meta.dev && frontendOnly) {
  void import('@/mocks/actions').then(({ MOCK_ACTIONS }) => {
    demoActions.value = MOCK_ACTIONS
  })
}
const actionId = computed(() => String(route.params.id || ''))
const matchedMockAction = computed(() =>
  import.meta.dev && frontendOnly
    ? demoActions.value.find(action => action.id === actionId.value)
    : undefined,
)

// ---------------------------------------------------------------------------
// Live detail read session
// ---------------------------------------------------------------------------
const liveDetailState = ref(emptyActionDetailState())
const isLiveLoading = computed(() => !frontendOnly && (liveDetailState.value.status === 'idle' || liveDetailState.value.status === 'loading'))
const isLiveError = computed(() => !frontendOnly && liveDetailState.value.status === 'error')
const joinModalOpen = ref(false)
const shareModalOpen = ref(false)
const detail = computed<ActionDetailApiDto | null>(() => (!frontendOnly ? liveDetailState.value.item : null))
const isReadOnly = computed(() => !frontendOnly && (detail.value ?? knownAction)?.canAccess === false)
const isSavingAction = ref(false)
const isMutatingChild = ref(false)
let isApplyingRemote = false
let mounted = false

const detailContext = computed(() => {
  const organizationId = activeOrganization.value?.id
  if (frontendOnly || !user.value.id || !organizationId || !isModuleEnabled('actions') || !isPositiveBigIntId(actionId.value)) {
    return null
  }
  return {
    userId: user.value.id,
    organizationId,
    actionId: actionId.value,
  }
})

const detailContextKey = computed(() => (detailContext.value ? JSON.stringify(detailContext.value) : null))

const detailSession = createActionDetailReadSession(
  () => detailContext.value,
  actionApi.getById,
  (next) => {
    liveDetailState.value = next
    if (next.status === 'ready' && next.item) {
      hydrateFromDetail(next.item)
    }
  },
)

const detailRealtimeTarget = computed(() => {
  const ctx = detailContext.value
  if (!ctx) return null
  return { organizationId: ctx.organizationId }
})

const { hasJoinRequest, isSaving: isSavingRequest, requestJoin, withdrawRequest } = provideActionReading({
  isReadOnly,
  hasJoinRequest: computed(() => detail.value?.hasJoinRequest === true),
  context: detailContext,
  reload: () => detailSession.load({ silent: true }),
})

function hasDirtyHeaderOrSettings(): boolean {
  return settingsOpen.value || titleDraft.value.trim() !== actionTitle.value.trim()
}

function hasDirtyParticipants(): boolean {
  const current = detail.value
  if (!current) return false
  const countStr = current.participantsCount != null ? String(current.participantsCount) : ''
  const helpersStr = current.helpersCount != null ? String(current.helpersCount) : ''
  if (participantsDraft.participantsCount !== countStr) return true
  if (participantsDraft.helpersCount !== helpersStr) return true
  if (participantsDraft.participantsLabel !== current.participantsLabel) return true
  if (participantsDraft.members.length !== current.participantMembers.length) return true
  return participantsDraft.members.some((m, i) => {
    const orig = current.participantMembers[i]
    return !orig || m.name !== orig.name || (m.role ?? '') !== (orig.role ?? '')
  })
}

/** Merkt sich ungespeicherte Eingaben, bevor ein neuer Stand vom Server sie überschreibt. */
function captureDrafts(): () => void {
  const keepHeaderDraft = hasDirtyHeaderOrSettings()
  const keepParticipantsDraft = hasDirtyParticipants()
  const prevTitleDraft = titleDraft.value
  const prevParticipants = {
    participantsCount: participantsDraft.participantsCount,
    helpersCount: participantsDraft.helpersCount,
    participantsLabel: participantsDraft.participantsLabel,
    members: participantsDraft.members.map(m => ({ ...m })),
  }
  return () => {
    if (keepHeaderDraft) titleDraft.value = prevTitleDraft
    if (keepParticipantsDraft) Object.assign(participantsDraft, prevParticipants)
  }
}

useRealtimeEvents({
  target: detailRealtimeTarget,
  onEvent(event) {
    const ctx = detailContext.value
    if (!ctx || !mounted) return

    if (event.type === 'action.archived' && event.actionId === ctx.actionId) {
      toast.info('Diese Aktion wurde von einem anderen Mitglied archiviert.')
      void router.push('/actions')
      return
    }

    const isSameAction = event.actionId === ctx.actionId
    const shouldRefresh = (
      (isSameAction && (
        event.type === 'action.updated'
        || event.type === 'action.workgroup.changed'
        || event.type === 'action.task.changed'
        || event.type === 'action.note.changed'
        || event.type === 'action.attachment.changed'
        || event.type === 'action.material.changed'
      ))
      || event.type === 'material.changed'
      || event.type === 'material.group.changed'
    )
    if (!shouldRefresh) return

    const restoreDrafts = captureDrafts()
    void detailSession.load({ silent: true }).then(() => {
      if (mounted) restoreDrafts()
    })
  },
  onReconnect() {
    if (!mounted || !detailContext.value || hasDirtyHeaderOrSettings() || hasDirtyParticipants()) return
    void detailSession.load({ silent: true })
  },
})

// ---------------------------------------------------------------------------
// Header state (title, icon, color)
// ---------------------------------------------------------------------------
// Aus der Übersicht übernommen, bis die Details geladen sind
const knownAction = matchedMockAction.value ?? useCachedActionSummary()(actionId.value)
const actionTitle = ref(knownAction?.title ?? '')
const titleDraft = ref(actionTitle.value)
const titleBeforeEdit = ref(actionTitle.value)
const actionIcon = ref<ActionIconKey>(knownAction?.icon ?? DEFAULT_ACTION_APPEARANCE.icon)
const actionColor = ref<ActionColorKey>(knownAction?.color ?? DEFAULT_ACTION_APPEARANCE.color)
const demoStartDate = ref(matchedMockAction.value?.startDate ?? '')
const demoEndDate = ref(matchedMockAction.value?.endDate ?? '')

watch(
  [actionId, () => matchedMockAction.value?.id],
  () => {
    if (!import.meta.dev || !frontendOnly) return
    const saved = getAppearance(actionId.value)
    if (saved?.icon) actionIcon.value = saved.icon
    if (saved?.color) actionColor.value = saved.color
    const nextStart = matchedMockAction.value?.startDate ?? ''
    const nextEnd = matchedMockAction.value?.endDate ?? ''
    demoStartDate.value = nextStart
    demoEndDate.value = nextEnd
    if (nextStart && nextEnd) {
      setLocalDateRange(nextStart, nextEnd)
    }
    if (matchedMockAction.value && !actionTitle.value) {
      actionTitle.value = matchedMockAction.value.title
      titleDraft.value = matchedMockAction.value.title
      titleBeforeEdit.value = matchedMockAction.value.title
    }
  },
  { immediate: true },
)

const actionDateRange = computed(() => {
  if (detail.value) {
    const pseudo = {
      id: detail.value.id,
      title: detail.value.title,
      startDate: detail.value.startDate,
      endDate: detail.value.endDate,
      location: detail.value.locationName,
      scope: detail.value.scope,
      participantsLabel: detail.value.participantsLabel,
      icon: detail.value.icon,
      color: detail.value.color,
      hasContent: detail.value.hasContent,
    }
    return `${formatDateRange(pseudo)} ${getActionYear(pseudo)}`
  }
  if (!import.meta.dev || !frontendOnly || !demoStartDate.value || !demoEndDate.value) {
    return ''
  }
  const pseudoDemo = {
    id: actionId.value,
    title: actionTitle.value || matchedMockAction.value?.title || '',
    startDate: demoStartDate.value,
    endDate: demoEndDate.value,
    location: matchedMockAction.value?.location ?? '',
    scope: matchedMockAction.value?.scope ?? 'Stamm',
    participantsLabel: matchedMockAction.value?.participantsLabel ?? '',
    icon: actionIcon.value,
    color: actionColor.value,
    hasContent: matchedMockAction.value?.hasContent ?? false,
  }
  return `${formatDateRange(pseudoDemo)} ${getActionYear(pseudoDemo)}`
})

function hydrateFromDetail(next: ActionDetailApiDto) {
  isApplyingRemote = true
  actionTitle.value = next.title
  titleDraft.value = next.title
  titleBeforeEdit.value = next.title
  actionIcon.value = next.icon
  actionColor.value = next.color
  syncRemoteWorkgroups(next.workgroups, next.organizationMembers)
  participantsDraft.participantsCount = next.participantsCount != null ? String(next.participantsCount) : ''
  participantsDraft.helpersCount = next.helpersCount != null ? String(next.helpersCount) : ''
  participantsDraft.participantsLabel = next.participantsLabel
  participantsDraft.members = next.participantMembers.map(member => ({ ...member }))
  isApplyingRemote = false
  trackCurrentAction()
}

function buildUpdatePayload(current: ActionDetailApiDto, overrides: Partial<{
  title: string
  startDate: string
  endDate: string
  scope: ActionScope
  icon: ActionIconKey
  color: ActionColorKey
  stickers: ActionSticker[]
  locationName: string
  locationAddress: string
  locationLat: number | null
  locationLon: number | null
  participantsCount: number | null
  helpersCount: number | null
  participantsLabel: string
  participantMembers: ActionParticipantMemberApiDto[]
  modules: ActionModuleKey[]
}>) {
  return {
    title: overrides.title ?? current.title,
    startDate: overrides.startDate ?? current.startDate,
    endDate: overrides.endDate ?? current.endDate,
    scope: overrides.scope ?? current.scope,
    icon: overrides.icon ?? current.icon,
    color: overrides.color ?? current.color,
    stickers: overrides.stickers ?? current.stickers,
    locationName: overrides.locationName ?? current.locationName,
    locationAddress: overrides.locationAddress ?? current.locationAddress,
    locationLat: overrides.locationLat !== undefined ? overrides.locationLat : current.locationLat,
    locationLon: overrides.locationLon !== undefined ? overrides.locationLon : current.locationLon,
    participantsCount: overrides.participantsCount !== undefined ? overrides.participantsCount : current.participantsCount,
    helpersCount: overrides.helpersCount !== undefined ? overrides.helpersCount : current.helpersCount,
    participantsLabel: overrides.participantsLabel ?? current.participantsLabel,
    participantMembers: overrides.participantMembers ?? current.participantMembers,
    modules: overrides.modules,
    revision: current.revision,
  }
}

async function persistActionPatch(
  overrides: Parameters<typeof buildUpdatePayload>[1],
  successMessage?: string,
): Promise<boolean> {
  const ctx = detailContext.value
  const current = detail.value
  if (frontendOnly || !ctx || !current) return false

  const payload = buildUpdatePayload(current, overrides)
  const validationError = validateActionWritePayload(payload, true)
  if (validationError) {
    toast.error(validationError)
    return false
  }

  const capturedKey = detailContextKey.value
  isSavingAction.value = true
  try {
    const updated = await actionApi.update(ctx.organizationId, ctx.actionId, payload)
    if (!mounted || detailContextKey.value !== capturedKey) return false
    liveDetailState.value = { status: 'ready', item: updated, error: '' }
    hydrateFromDetail(updated)
    if (successMessage) toast.success(successMessage)
    return true
  }
  catch (error) {
    if (mounted && detailContextKey.value === capturedKey) {
      toast.error(formatActionApiError(error, 'Die Aktion konnte nicht gespeichert werden.'))
    }
    return false
  }
  finally {
    if (detailContextKey.value === capturedKey) isSavingAction.value = false
  }
}

const currentActionShortcut = computed(() => ({
  id: actionId.value,
  title: actionTitle.value || 'Aktion',
  url: `/actions/${actionId.value}`,
  dateRange: actionDateRange.value,
  icon: actionIcon.value,
  color: actionColor.value,
}))

const isCurrentFavorite = computed(() => isFavoriteAction(actionId.value))
const recipesPrintOpen = ref(false)
const recipesPrintMounted = ref(false)

watch(recipesPrintOpen, (open) => {
  if (open) recipesPrintMounted.value = true
})

/** Nebenbei gemerkt: Ein Fehler darf das Drucken nicht stören, die Aufgabe bleibt dann offen. */
function markRecipesPrinted() {
  if (isReadOnly.value) return
  const ctx = detailContext.value
  if (ctx) void actionApi.setAutoTaskStatus(ctx.organizationId, ctx.actionId, 'print', 'done').catch(() => {})
  else if (import.meta.dev && frontendOnly) demoInbox.setTaskDone(`auto:${actionId.value}:print`, true)
}

function handleTitleFocus() {
  titleBeforeEdit.value = actionTitle.value
}

async function handleTitleBlur() {
  const trimmed = titleDraft.value.trim()
  if (!trimmed) {
    titleDraft.value = titleBeforeEdit.value || actionTitle.value
    return
  }
  if (trimmed === actionTitle.value) {
    titleDraft.value = trimmed
    return
  }
  if (frontendOnly) {
    actionTitle.value = trimmed
    updateRecentActionTitle(actionId.value, trimmed)
    titleDraft.value = trimmed
    return
  }
  const ok = await persistActionPatch({ title: trimmed }, 'Aktionsname gespeichert')
  if (!ok) {
    titleDraft.value = titleBeforeEdit.value
  }
}

function handleTitleEnter(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLInputElement) target.blur()
}

function handleTitleEscape(event: KeyboardEvent) {
  titleDraft.value = titleBeforeEdit.value
  const target = event.target
  if (target instanceof HTMLInputElement) target.blur()
}

watch([actionIcon, actionColor], ([nextIcon, nextColor], [prevIcon, prevColor]) => {
  if (isApplyingRemote) return
  updateRecentActionAppearance(actionId.value, { icon: nextIcon, color: nextColor })
  if (frontendOnly && actionId.value && (nextIcon !== prevIcon || nextColor !== prevColor)) {
    setAppearance(actionId.value, { icon: nextIcon, color: nextColor })
  }
  if (!frontendOnly && detail.value && (nextIcon !== prevIcon || nextColor !== prevColor)) {
    void persistActionPatch({ icon: nextIcon, color: nextColor })
  }
})

function trackCurrentAction() {
  if (!actionId.value || !actionTitle.value) return
  recordActionVisit(currentActionShortcut.value)
}

watch(detailContextKey, () => {
  detailSession.invalidate()
  if (mounted && detailContext.value) {
    void detailSession.load()
  }
}, { flush: 'sync' })

watch(actionId, (nextId, prevId) => {
  if (!import.meta.dev || !frontendOnly || nextId === prevId) return
  const nextAction = demoActions.value.find(action => action.id === nextId)
  const nextTitle = nextAction?.title ?? ''
  actionTitle.value = nextTitle
  titleDraft.value = nextTitle
  titleBeforeEdit.value = nextTitle
  actionIcon.value = nextAction?.icon ?? DEFAULT_ACTION_APPEARANCE.icon
  actionColor.value = nextAction?.color ?? DEFAULT_ACTION_APPEARANCE.color
  trackCurrentAction()
})

// ---------------------------------------------------------------------------
// Card design modal (stickers, icon, color)
// ---------------------------------------------------------------------------
const stickerModalOpen = ref(false)

watch(stickerModalOpen, (isOpen) => {
  if (isOpen || !frontendOnly) return
  const saved = getAppearance(actionId.value)
  if (saved?.icon) actionIcon.value = saved.icon
  if (saved?.color) actionColor.value = saved.color
})

async function handleSaveCardStickers(
  _actionId: string,
  stickers: ActionSticker[],
  appearance?: { icon?: ActionIconKey, color?: ActionColorKey },
): Promise<{ status: 'success' | 'error' | 'stale', error?: string }> {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return { status: 'stale' }

  const payload = buildUpdatePayload(current, {
    stickers,
    ...(appearance?.icon ? { icon: appearance.icon } : {}),
    ...(appearance?.color ? { color: appearance.color } : {}),
  })
  const validationError = validateActionWritePayload(payload, true)
  if (validationError) {
    return { status: 'error', error: validationError }
  }

  const capturedKey = detailContextKey.value
  isSavingAction.value = true
  try {
    const updated = await actionApi.update(ctx.organizationId, ctx.actionId, payload)
    if (!mounted || detailContextKey.value !== capturedKey) return { status: 'stale' }
    liveDetailState.value = { status: 'ready', item: updated, error: '' }
    hydrateFromDetail(updated)
    return { status: 'success' }
  }
  catch (error) {
    if (!mounted || detailContextKey.value !== capturedKey) return { status: 'stale' }
    return {
      status: 'error',
      error: formatActionApiError(error, 'Die Karte konnte nicht gespeichert werden.'),
    }
  }
  finally {
    if (detailContextKey.value === capturedKey) isSavingAction.value = false
  }
}

// ---------------------------------------------------------------------------
// Settings & Archive modal
// ---------------------------------------------------------------------------
const settingsOpen = ref(false)
const confirmArchive = ref(false)
const settingsError = ref('')
const settingsInitialValues = ref<ActionFormInitialValues>({
  title: '',
  startDate: '',
  endDate: '',
  scope: 'Stamm',
  icon: DEFAULT_ACTION_APPEARANCE.icon,
  color: DEFAULT_ACTION_APPEARANCE.color,
  locationName: '',
  stickers: [],
  modules: defaultActionModules(),
})

/** Beim Öffnen über die Aufgabe „Ort festlegen“ ist das Ortsfeld gleich aktiv. */
const settingsFocus = ref<'location'>()
watch(settingsOpen, (open) => {
  if (!open) settingsFocus.value = undefined
})

function openSettingsModal() {
  if (detail.value) {
    settingsInitialValues.value = {
      id: detail.value.id,
      title: detail.value.title,
      startDate: detail.value.startDate,
      endDate: detail.value.endDate,
      scope: detail.value.scope,
      icon: detail.value.icon,
      color: detail.value.color,
      locationName: detail.value.locationName,
      locationAddress: detail.value.locationAddress,
      locationLat: detail.value.locationLat,
      locationLon: detail.value.locationLon,
      stickers: detail.value.stickers.map(s => ({ ...s })),
      modules: [...enabledModules.value],
    }
  }
  else if (import.meta.dev && frontendOnly) {
    const mock = matchedMockAction.value
    const savedAppearance = getAppearance(actionId.value)
    settingsInitialValues.value = {
      id: actionId.value,
      title: actionTitle.value || mock?.title || '',
      startDate: demoStartDate.value,
      endDate: demoEndDate.value,
      scope: mock?.scope ?? 'Stamm',
      icon: savedAppearance?.icon ?? actionIcon.value,
      color: savedAppearance?.color ?? actionColor.value,
      locationName: mock?.location === 'Ort offen' ? '' : (mock?.location ?? ''),
      stickers: getStickers(actionId.value).map(s => ({ ...s })),
      modules: [...enabledModules.value],
    }
  }
  else {
    return
  }
  settingsError.value = ''
  confirmArchive.value = false
  settingsOpen.value = true
}

async function handleSaveSettings(formPayload: ActionFormSubmitPayload) {
  settingsError.value = ''
  if (frontendOnly) {
    const normalizedStickers = normalizeActionStickersForApi(formPayload.stickers)
    actionTitle.value = formPayload.title
    titleDraft.value = formPayload.title
    titleBeforeEdit.value = formPayload.title
    actionIcon.value = formPayload.icon
    actionColor.value = formPayload.color
    demoStartDate.value = formPayload.startDate
    demoEndDate.value = formPayload.endDate
    setLocalDateRange(formPayload.startDate, formPayload.endDate)
    setStickers(actionId.value, normalizedStickers)
    setAppearance(actionId.value, {
      icon: formPayload.icon,
      color: formPayload.color,
    })
    demoModules.setModules(actionId.value, formPayload.modules)
    updateRecentActionTitle(actionId.value, formPayload.title)
    updateRecentActionAppearance(actionId.value, {
      icon: formPayload.icon,
      color: formPayload.color,
    })
    settingsOpen.value = false
    toast.success('Einstellungen gespeichert (Demo-Modus)')
    return
  }
  const current = detail.value
  const dateRangeChanged = current !== null
    && (formPayload.startDate !== current.startDate || formPayload.endDate !== current.endDate)
  const nextLocationName = formPayload.locationName.trim()
  const locationChanged = current !== null && nextLocationName !== current.locationName.trim()
  const hasPickedCoords = formPayload.locationLat !== null && formPayload.locationLon !== null
  const ok = await persistActionPatch({
    title: formPayload.title,
    startDate: formPayload.startDate,
    endDate: formPayload.endDate,
    scope: formPayload.scope,
    icon: formPayload.icon,
    color: formPayload.color,
    stickers: normalizeActionStickersForApi(formPayload.stickers),
    modules: formPayload.modules,
    locationName: nextLocationName,
    ...(hasPickedCoords
      ? {
          locationAddress: formPayload.locationAddress,
          locationLat: formPayload.locationLat,
          locationLon: formPayload.locationLon,
        }
      : locationChanged
        ? { locationAddress: '', locationLat: null, locationLon: null }
        : {}),
  }, 'Einstellungen gespeichert')
  if (ok) {
    if (dateRangeChanged) {
      void reloadPlanner()
      void refreshAvailability()
    }
    settingsOpen.value = false
  }
}

async function handleArchiveAction() {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isSavingAction.value = true
  try {
    await actionApi.archive(ctx.organizationId, ctx.actionId, current.revision)
    settingsOpen.value = false
    toast.success(`„${current.title}“ wurde archiviert`)
    await router.push('/actions')
  }
  catch (error) {
    settingsError.value = formatActionApiError(error, 'Die Aktion konnte nicht archiviert werden.')
  }
  finally {
    isSavingAction.value = false
  }
}

// ---------------------------------------------------------------------------
// Overview live mappings & CRUD handlers
// ---------------------------------------------------------------------------
const ACTION_ATTACHMENT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp'

const overviewActionCard = computed<ActionItem | undefined>(() => {
  if (detail.value) {
    return {
      id: detail.value.id,
      title: actionTitle.value || detail.value.title,
      startDate: detail.value.startDate,
      endDate: detail.value.endDate,
      location: detail.value.locationName,
      scope: detail.value.scope,
      participantsLabel: detail.value.participantsLabel,
      icon: actionIcon.value,
      color: actionColor.value,
      hasContent: detail.value.hasContent,
      isReady: isActionReady.value ?? detail.value.isReady,
      stickers: detail.value.stickers,
    }
  }
  if (import.meta.dev && frontendOnly) {
    const mock = matchedMockAction.value
    const savedAppearance = getAppearance(actionId.value)
    return {
      id: actionId.value,
      title: actionTitle.value || mock?.title || '',
      startDate: mock?.startDate ?? '',
      endDate: mock?.endDate ?? '',
      location: mock?.location ?? '',
      scope: mock?.scope ?? 'Stamm',
      participantsLabel: mock?.participantsLabel ?? '',
      icon: savedAppearance?.icon ?? actionIcon.value,
      color: savedAppearance?.color ?? actionColor.value,
      hasContent: mock?.hasContent ?? true,
      isReady: isActionReady.value ?? false,
      stickers: getStickers(actionId.value),
    }
  }
  return undefined
})

const overviewAttachments = computed<PlanerAttachment[]>(() => {
  const current = detail.value
  if (!current) return []
  return current.attachments.map((att) => {
    if (att.kind === 'link' && att.externalUrl) {
      const isGoogle = att.externalUrl.includes('docs.google.com') || att.externalUrl.includes('drive.google.com')
      return {
        id: att.id,
        name: att.fileName,
        ext: 'link',
        sizeLabel: isGoogle ? 'Google Drive' : 'Link',
        uploadedBy: att.uploadedByName,
        url: att.externalUrl,
        thumbnailUrl: att.thumbnailUrl ?? undefined,
      }
    }
    const ext = att.fileName.split('.').pop()?.toLowerCase() || 'file'
    return {
      id: att.id,
      name: att.fileName,
      ext,
      sizeLabel: att.byteSize != null ? formatFileSize(att.byteSize) : '',
      uploadedBy: att.uploadedByName,
      url: getAttachmentDownloadUrl(att.id),
    }
  })
})

// ---------------------------------------------------------------------------
// Attachments upload / link / download / delete (strict 5 MB limit + allowlist)
// ---------------------------------------------------------------------------
const isUploadingAttachment = ref(false)

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(new Error('Die Datei konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })
}

async function handleUploadAttachments(files: File[]) {
  const ctx = detailContext.value
  if (!ctx || !detail.value || files.length === 0) return

  isUploadingAttachment.value = true
  try {
    for (const file of files) {
      const current = detail.value
      if (!current) break
      const validationError = validateActionAttachmentFile({ name: file.name, type: file.type, size: file.size })
      if (validationError) {
        toast.error(validationError)
        continue
      }
      const contentType = inferAttachmentContentType({ name: file.name, type: file.type })
      const contentBase64 = await readFileAsBase64(file)
      const created = await actionApi.uploadAttachment(ctx.organizationId, ctx.actionId, {
        fileName: file.name,
        contentType,
        contentBase64,
      })
      liveDetailState.value = {
        status: 'ready',
        item: { ...current, hasContent: true, attachments: [created, ...current.attachments] },
        error: '',
      }
      toast.success(`„${created.fileName}“ hochgeladen`)
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Der Anhang konnte nicht hochgeladen werden.'))
  }
  finally {
    isUploadingAttachment.value = false
  }
}

async function handleAddLinkAttachment(attachment: PlanerAttachment) {
  const ctx = detailContext.value
  const current = detail.value
  const url = attachment.url?.trim()
  if (!ctx || !current || !url) return
  isMutatingChild.value = true
  try {
    const created = await actionApi.createLinkAttachment(ctx.organizationId, ctx.actionId, {
      name: attachment.name.trim(),
      url,
      thumbnailUrl: attachment.thumbnailUrl ?? null,
    })
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, hasContent: true, attachments: [created, ...current.attachments] },
      error: '',
    }
    toast.success(`Link „${created.fileName}“ hinzugefügt`)
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Der Link konnte nicht gespeichert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

function handleOverviewFilesRejected(files: File[]) {
  const first = files[0]
  if (!first) return
  toast.error(`„${first.name}“ überschreitet das Limit von ${formatFileSize(MAX_ACTION_ATTACHMENT_BYTES)}.`)
}

async function handleDeleteAttachment(attachmentId: string, revision: number) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    await actionApi.archiveAttachment(ctx.organizationId, ctx.actionId, attachmentId, revision)
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, attachments: current.attachments.filter(a => a.id !== attachmentId) },
      error: '',
    }
    toast.success('Anhang entfernt')
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Der Anhang konnte nicht gelöscht werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleRemoveAttachmentById(attachmentId: string) {
  const att = detail.value?.attachments.find(a => a.id === attachmentId)
  if (!att) return
  await handleDeleteAttachment(att.id, att.revision)
}

function getAttachmentDownloadUrl(attachmentId: string): string {
  const ctx = detailContext.value
  if (!ctx) return '#'
  return actionApi.attachmentDownloadUrl(ctx.organizationId, ctx.actionId, attachmentId)
}

// ---------------------------------------------------------------------------
// Action material list (link action <-> material_id / group_id)
// ---------------------------------------------------------------------------
function flattenMaterials(items: Material[]): Array<{ id: number, name: string, category: string }> {
  const out: Array<{ id: number, name: string, category: string }> = []
  for (const item of items) {
    out.push({ id: item.id, name: item.name, category: item.category })
    if (item.children?.length) out.push(...flattenMaterials(item.children))
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

const availableMaterials = computed(() =>
  materialInventory.state.value.status === 'ready' ? flattenMaterials(materialInventory.state.value.items) : [],
)
const availableGroups = computed(() =>
  materialGroups.state.value.status === 'ready'
    ? (materialGroups.state.value.snapshot?.groups ?? [])
    : [],
)

const actionMaterialCatalogOptions = computed(() => [
  ...availableGroups.value.map(g => ({
    key: `group:${g.id}`,
    kind: 'group' as const,
    refId: g.id,
    name: g.name,
    subtitle: 'Komplette Gruppe',
  })),
  ...availableMaterials.value.map(m => ({
    key: `material:${m.id}`,
    kind: 'material' as const,
    refId: m.id,
    name: m.name,
    category: m.category,
    subtitle: m.category || 'Einzelmaterial',
  })),
])

async function handleCreateMaterialItemPayload(payload: {
  materialId: number | null
  groupId: number | null
  quantity: number
  note?: string
}) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    const created = await actionApi.createMaterialItem(ctx.organizationId, ctx.actionId, {
      materialId: payload.materialId,
      groupId: payload.groupId,
      quantity: payload.quantity,
      note: payload.note ?? '',
    })
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, hasContent: true, materialItems: [...current.materialItems, created] },
      error: '',
    }
    toast.success('Material hinzugefügt')
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Materialeintrag konnte nicht gespeichert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleUpdateMaterialItemQuantity(item: ActionMaterialItemApiDto, quantity: number, position?: number) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    const updated = await actionApi.updateMaterialItem(ctx.organizationId, ctx.actionId, item.id, {
      materialId: item.materialId,
      groupId: item.groupId,
      quantity,
      note: item.note,
      position: position ?? item.position,
      revision: item.revision,
    })
    liveDetailState.value = {
      status: 'ready',
      item: {
        ...current,
        materialItems: current.materialItems.map(i => (i.id === item.id ? updated : i)),
      },
      error: '',
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Menge konnte nicht aktualisiert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

function handleOpenPlanerBlock(blockId: string) {
  if (isReadOnly.value) {
    activeTab.value = 'calendar'
    return
  }
  router.replace({
    query: {
      ...route.query,
      tab: 'calendar',
      block: blockId,
      drawerTab: 'material',
    },
  })
}

async function handleDeleteMaterialItem(item: ActionMaterialItemApiDto) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    await actionApi.archiveMaterialItem(ctx.organizationId, ctx.actionId, item.id, item.revision)
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, materialItems: current.materialItems.filter(i => i.id !== item.id) },
      error: '',
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Materialeintrag konnte nicht entfernt werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

// ---------------------------------------------------------------------------
// Participants, helpers & workgroups CRUD (live mode)
// ---------------------------------------------------------------------------
const participantsDraft = reactive({
  participantsCount: '',
  helpersCount: '',
  participantsLabel: '',
  members: [] as ActionParticipantMemberApiDto[],
})
const canManagePeople = computed(() => frontendOnly || detail.value?.canManagePeople === true)
const canShare = computed(() => detail.value?.canManagePeople === true)

const joinRequests = computed(() => (detail.value?.joinRequestUserIds ?? [])
  .flatMap(id => detail.value?.organizationMembers.find(member => member.id === id) ?? [])
  .map(memberToPersonOption))

async function answerJoinRequest(operation: (organizationId: string, actionId: string) => Promise<void>, message: string) {
  const ctx = detailContext.value
  if (!ctx || isMutatingChild.value) return
  isMutatingChild.value = true
  try {
    await operation(ctx.organizationId, ctx.actionId)
    toast.success(message)
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Die Anfrage konnte nicht beantwortet werden.'))
  }
  finally {
    await detailSession.load({ silent: true })
    isMutatingChild.value = false
  }
}

function requesterName(personId: string) {
  return joinRequests.value.find(person => person.id === personId)?.name ?? 'Die Person'
}

function handleAcceptRequest({ personId, workgroupId }: { personId: string, workgroupId: string | null }) {
  void answerJoinRequest(
    (organizationId, id) => actionApi.acceptJoinRequest(organizationId, id, personId, workgroupId),
    `${requesterName(personId)} ist jetzt dabei`,
  )
}

function handleDeclineRequest(personId: string) {
  void answerJoinRequest(
    (organizationId, id) => actionApi.declineJoinRequest(organizationId, id, personId),
    `Anfrage von ${requesterName(personId)} abgelehnt`,
  )
}

/** Änderungen an der AK-Leitung können die eigenen Rechte ändern: Stand vom Server neu laden */
function refreshAfterLeadChange(...groups: ActionWorkgroupApiDto[]) {
  if (groups.some(group => group.kind === 'lead')) void detailSession.load({ silent: true })
}

const newMemberName = ref('')
const newMemberRole = ref('Teilnehmende')

function addParticipantMemberEntry() {
  const name = newMemberName.value.trim()
  if (!name) return
  participantsDraft.members.push({
    userId: null,
    name,
    role: newMemberRole.value.trim() || 'Teilnehmende',
  })
  newMemberName.value = ''
}

function removeParticipantMemberEntry(index: number) {
  participantsDraft.members.splice(index, 1)
}

// Leer = keine Angabe, NaN = ungültige Eingabe. Zahlenfelder können String oder Zahl liefern.
function parseOptionalCount(raw: string | number): number | null {
  const value = String(raw).trim()
  if (!value) return null
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100_000 ? parsed : Number.NaN
}

async function handleSaveParticipants() {
  const participantsCount = parseOptionalCount(participantsDraft.participantsCount)
  const helpersCount = parseOptionalCount(participantsDraft.helpersCount)
  if (Number.isNaN(participantsCount) || Number.isNaN(helpersCount)) {
    toast.error('Bitte gib gültige ganze Zahlen ein.')
    return
  }
  await persistActionPatch({
    participantsCount,
    helpersCount,
    participantsLabel: participantsDraft.participantsLabel.trim(),
    participantMembers: participantsDraft.members,
  }, 'Teilnehmende gespeichert')
}

const workgroupModalOpen = ref(false)

/** Liefert die ID des neuen AKs, `null` bei einem Fehler. */
async function handleCreateWorkgroup(payload: WorkgroupDraft): Promise<string | null> {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return null
  isMutatingChild.value = true
  try {
    const created = await actionApi.createWorkgroup(ctx.organizationId, ctx.actionId, {
      ...payload,
      kind: 'custom',
      memberIds: [],
    })
    const nextWorkgroups = [...current.workgroups, created]
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, hasContent: true, workgroups: nextWorkgroups },
      error: '',
    }
    syncRemoteWorkgroups(nextWorkgroups, current.organizationMembers)
    void reloadTasks()
    return created.id
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Arbeitskreis konnte nicht erstellt werden.'))
    return null
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleToggleWorkgroupMember(workgroup: ActionWorkgroupApiDto, userId: string) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  const exists = workgroup.memberIds.includes(userId)
  const nextMemberIds = exists
    ? workgroup.memberIds.filter(id => id !== userId)
    : [...workgroup.memberIds, userId]
  isMutatingChild.value = true
  try {
    const updated = await actionApi.replaceWorkgroupMembers(
      ctx.organizationId,
      ctx.actionId,
      workgroup.id,
      nextMemberIds,
      workgroup.revision,
    )
    const nextWorkgroups = current.workgroups.map(wg => (wg.id === workgroup.id ? updated : wg))
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, workgroups: nextWorkgroups },
      error: '',
    }
    syncRemoteWorkgroups(nextWorkgroups, current.organizationMembers)
    refreshAfterLeadChange(updated)
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Mitglieder konnten nicht aktualisiert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleUpdateWorkgroup({ groupId, ...payload }: WorkgroupDraft & { groupId: string }) {
  const ctx = detailContext.value
  const current = detail.value
  const target = current?.workgroups.find(wg => wg.id === groupId)
  if (!ctx || !current || !target) return
  isMutatingChild.value = true
  try {
    const updated = await actionApi.updateWorkgroup(ctx.organizationId, ctx.actionId, target.id, {
      ...payload,
      position: target.position,
      revision: target.revision,
    })
    const nextWorkgroups = current.workgroups.map(wg => (wg.id === target.id ? updated : wg))
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, workgroups: nextWorkgroups },
      error: '',
    }
    syncRemoteWorkgroups(nextWorkgroups, current.organizationMembers)
    void reloadTasks()
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Arbeitskreis konnte nicht aktualisiert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

/** Mehrere Personen schnell nacheinander: jede Änderung braucht die Versionsnummer der vorigen. */
let memberChanges: Promise<unknown> = Promise.resolve()

function handleToggleWorkgroupMemberById(payload: { groupId: string, personId: string }) {
  memberChanges = memberChanges.then(async () => {
    const workgroup = detail.value?.workgroups.find(wg => wg.id === payload.groupId)
    if (!workgroup) return
    await handleToggleWorkgroupMember(workgroup, payload.personId)
    // Mit einem AK ist die Person nicht mehr „Nicht zugeteilt“.
    const groups = detail.value?.workgroups ?? []
    const open = groups.find(wg => wg.kind === 'other' && wg.memberIds.includes(payload.personId))
    const isAdded = groups.some(wg => wg.id === payload.groupId && wg.memberIds.includes(payload.personId))
    if (open && open.id !== payload.groupId && isAdded) await handleToggleWorkgroupMember(open, payload.personId)
  })
}

async function handleRemovePersonFromWorkgroupById(payload: { groupId: string, personId: string }) {
  const workgroup = detail.value?.workgroups.find(wg => wg.id === payload.groupId)
  if (!workgroup || !workgroup.memberIds.includes(payload.personId)) return
  await handleToggleWorkgroupMember(workgroup, payload.personId)
}

async function handleRemovePersonFromActionById(personId: string) {
  const ctx = detailContext.value
  if (!ctx || !detail.value) return
  const memberName = detail.value.organizationMembers.find(m => m.id === personId)?.displayName || 'Person'
  isMutatingChild.value = true
  try {
    await actionApi.removePerson(ctx.organizationId, ctx.actionId, personId)
    await detailSession.load({ silent: true })
    toast.success(`${memberName} wurde aus der Aktion entfernt`)
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Person konnte nicht entfernt werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleDeleteWorkgroupById(groupId: string) {
  const workgroup = detail.value?.workgroups.find(wg => wg.id === groupId)
  if (!workgroup) return
  await handleDeleteWorkgroup(workgroup)
}

async function handleDeleteWorkgroup(workgroup: ActionWorkgroupApiDto) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current || workgroup.isProtected) return
  isMutatingChild.value = true
  try {
    await actionApi.archiveWorkgroup(ctx.organizationId, ctx.actionId, workgroup.id, workgroup.revision)
    const nextWorkgroups = current.workgroups.filter(wg => wg.id !== workgroup.id)
    const orphanIds = workgroup.memberIds.filter(id => !nextWorkgroups.some(wg => wg.memberIds.includes(id)))
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, workgroups: nextWorkgroups },
      error: '',
    }
    syncRemoteWorkgroups(nextWorkgroups, current.organizationMembers)
    toast.success(`${workgroup.name} gelöscht`)
    void reloadTasks()
    // Wer in keinem anderen AK ist, bleibt als „Nicht zugeteilt“ in der Aktion.
    if (orphanIds.length > 0) {
      try {
        for (const id of orphanIds) await actionApi.setPerson(ctx.organizationId, ctx.actionId, id, false)
      }
      finally {
        void detailSession.load({ silent: true })
      }
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Arbeitskreis konnte nicht gelöscht werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

// ---------------------------------------------------------------------------
// Tabs & lifecycle
// ---------------------------------------------------------------------------
const ALL_TABS = [
  { label: 'Übersicht', value: 'overview', icon: LayoutGrid, removable: false },
  { label: 'Planer', value: 'calendar', icon: CalendarDays, removable: true },
  { label: 'Einkaufsliste', value: 'shoppinglist', icon: ShoppingCart, removable: true },
  { label: 'Materialliste', value: 'materiallist', icon: Package, removable: true },
  { label: 'Teilnehmende', value: 'teilnehmer', icon: UsersRound, removable: true },
] as const

const validTabValues = new Set<string>(ALL_TABS.map(tab => tab.value))

const PARTICIPANTS_TAB = 'teilnehmer'

/** Auswahl, die gerade gespeichert wird */
const pendingModules = shallowRef<ActionModuleKey[] | null>(null)
const enabledModules = computed<ActionModuleKey[]>(() => {
  if (frontendOnly) return demoModules.getModules(actionId.value)
  // Bis die Aktion geladen ist, bleiben alle Tabs stehen, damit Links auf einen Tab nicht ins Leere laufen
  return pendingModules.value ?? detail.value?.modules ?? [...ACTION_API_MODULES]
})

// „Teilnehmende“ ist kein Modul der Aktion: Wer den Tab entfernt, blendet ihn nur für sich aus.
const hiddenParticipantsTabs = useScopedFeatureStorage<string[]>('action-participants-tab-hidden', () => [])

const enabledTabs = computed(() => [
  ...moduleKeysToTabValues(enabledModules.value),
  ...(isReadOnly.value || hiddenParticipantsTabs.value.includes(actionId.value) ? [] : [PARTICIPANTS_TAB]),
])

const tabs = computed(() =>
  ALL_TABS
    .filter(tab => !tab.removable || enabledTabs.value.includes(tab.value))
    .map(tab => ({ ...tab, removable: tab.removable && !isReadOnly.value })),
)

const availableModuleTabs = computed(() =>
  ALL_TABS.filter(tab => tab.removable && !enabledTabs.value.includes(tab.value)),
)

let moduleSaveQueue: Promise<unknown> = Promise.resolve()

/** Zeigt die Auswahl sofort; schlägt das Speichern fehl, gilt wieder der Stand des Servers. */
async function saveModules(modules: ActionModuleKey[]): Promise<boolean> {
  if (frontendOnly) {
    demoModules.setModules(actionId.value, modules)
    return true
  }
  if (!detail.value) return false
  const startedFor = detailContextKey.value
  pendingModules.value = modules
  // Nacheinander, weil jedes Speichern die Version des vorherigen braucht
  const save = moduleSaveQueue.then(async () => {
    if (detailContextKey.value !== startedFor) return false
    const restoreDrafts = captureDrafts()
    const saved = await persistActionPatch({ modules })
    if (saved) restoreDrafts()
    return saved
  })
  moduleSaveQueue = save
  const saved = await save
  if (pendingModules.value === modules) pendingModules.value = null
  return saved
}

/** Blendet einen Tab ein oder aus; `false`, wenn das nicht gespeichert werden konnte. */
async function setTabEnabled(value: string, enabled: boolean): Promise<boolean> {
  const module = tabValueToModuleKey(value)
  if (module) {
    const others = enabledModules.value.filter(key => key !== module)
    return await saveModules(enabled ? [...others, module] : others)
  }
  const others = hiddenParticipantsTabs.value.filter(id => id !== actionId.value)
  hiddenParticipantsTabs.value = enabled ? others : [...others, actionId.value]
  return true
}

async function handleRemoveTab(value: string) {
  const target = ALL_TABS.find(tab => tab.value === value)
  if (!target || !target.removable) return
  if (await setTabEnabled(value, false)) toast.success(`Tab „${target.label}“ entfernt`)
}

function handleAddTab(value: string) {
  const target = ALL_TABS.find(tab => tab.value === value)
  if (!target || !target.removable || (!frontendOnly && !detail.value)) return
  void setTabEnabled(value, true)
  activeTab.value = value
}

function resolveTabFromQuery(value: unknown): string | null {
  return typeof value === 'string' && validTabValues.has(value) ? value : null
}

const activeTab = ref(resolveTabFromQuery(route.query.tab) ?? 'overview')

// Einkaufsliste, Materialliste und Rezeptdruck brauchen die Planerdaten auch ohne Umweg über den Planer.
// Der Planer selbst lädt sie beim Öffnen.
watch([plannerContextKey, activeTab], () => {
  if (!import.meta.client || !isPlannerLive.value || activeTab.value === 'calendar') return
  if (plannerState.value.status === 'idle') void reloadPlanner()
}, { immediate: true })

// Die Personenauswahl bei den AKs und im Teilen-Fenster zeigt dieselben Rollen wie im Planer.
watch([plannerContextKey, activeTab, canManagePeople, shareModalOpen], () => {
  if (!import.meta.client || !isPlannerLive.value || !canManagePeople.value || (activeTab.value !== 'overview' && !shareModalOpen.value)) return
  if (plannerPeopleOptions.value.length === 0) void loadPlannerPeople()
}, { immediate: true })

function openTask(task: ActionTask) {
  openTaskPlace(task.taskKey, new URLSearchParams(task.link.split('?')[1]).get('tab'), task.status === 'done')
}

/** Bringt genau dorthin, wo sich die Aufgabe erledigen lässt. Erledigtes öffnet nur den Tab. */
function openTaskPlace(taskKey: string | null, linkTab: string | null, isDone = false) {
  if (isReadOnly.value) {
    if (linkTab && enabledTabs.value.includes(linkTab)) activeTab.value = linkTab
    return
  }
  if (taskKey === 'location') {
    settingsFocus.value = 'location'
    openSettingsModal()
    return
  }
  if (taskKey === 'print') {
    recipesPrintOpen.value = true
    return
  }
  const tab = taskKey === 'participants' ? PARTICIPANTS_TAB : taskKey === 'team' ? 'overview' : linkTab
  if (!tab || !validTabValues.has(tab)) return
  // Der Tab „Teilnehmende“ kann ausgeblendet sein
  if (enabledTabs.value.includes(tab)) activeTab.value = tab
  else handleAddTab(tab)
  if (isDone) return
  if (taskKey === 'participants') {
    setTimeout(() => document.getElementById('part-count')?.focus(), TASK_TARGET_DELAY_MS)
  }
  else {
    taskTarget.value = taskKey
  }
}

const { taskTarget, readyCelebration, isActionReady, reload: reloadTasks } = provideActionTaskList({
  actionId,
  actionTitle,
  dates: computed(() => {
    const { startDate, endDate } = detail.value ?? { startDate: demoStartDate.value, endDate: demoEndDate.value }
    return startDate && endDate ? { startDate, endDate } : null
  }),
  context: detailContext,
  isReadOnly,
  openTask,
  onTaskCreated() {
    const { item } = liveDetailState.value
    if (item && !item.hasContent) liveDetailState.value = { ...liveDetailState.value, item: { ...item, hasContent: true } }
  },
})

const isBodyMounted = ref(false)
const isBodyVisible = ref(false)

// Verschwindet der offene Tab, auch durch andere Mitglieder, geht es auf der Übersicht weiter
watch(() => tabs.value.map(tab => tab.value).join(), () => {
  if (!tabs.value.some(tab => tab.value === activeTab.value)) activeTab.value = 'overview'
}, { immediate: true })

watch(detailContextKey, () => { pendingModules.value = null })

onMounted(() => {
  mounted = true
  isBodyMounted.value = true
  requestAnimationFrame(() => {
    isBodyVisible.value = true
  })
  if (frontendOnly) {
    trackCurrentAction()
  }
  else {
    void detailSession.load()
  }
})

onBeforeUnmount(() => {
  mounted = false
})

onScopeDispose(() => {
  detailSession.invalidate()
})

// Links aus der Aufgabenliste nennen die Aufgabe; geöffnet wird sie, sobald die Aktion geladen ist.
watch(
  () => isBodyMounted.value && (frontendOnly || detail.value) ? route.query.task : undefined,
  async (taskKey) => {
    if (typeof taskKey !== 'string') return
    const { task: _task, ...query } = route.query
    await router.replace({ query })
    openTaskPlace(taskKey, resolveTabFromQuery(query.tab))
  },
)

watch(
  () => route.query.tab,
  (tabQuery) => {
    const resolved = resolveTabFromQuery(tabQuery)
    if (resolved && resolved !== activeTab.value) activeTab.value = resolved
  },
)

watch(activeTab, (tab) => {
  const current = typeof route.query.tab === 'string' ? route.query.tab : undefined
  if (tab === 'overview' && !current) return
  if (current === tab) return

  const nextQuery = { ...route.query }
  if (tab !== 'shoppinglist') delete nextQuery.list
  if (tab === 'overview') delete nextQuery.tab
  else nextQuery.tab = tab
  router.replace({ query: nextQuery })
})
</script>

<template>
  <div
    class="relative flex min-h-0 flex-1 flex-col bg-background"
    style="view-transition-name: action-hero-card"
  >
    <PageHeader
      v-model="activeTab"
      :title="actionTitle || 'Aktion'"
      :tabs="tabs"
      show-back
      sticky-tab-nav
      back-label="Zurück zu allen Aktionen"
      parent-label="Alle Aktionen"
      parent-to="/actions"
      title-transition-name="action-hero-title"
      mobile-title-align="start"
      @back="router.push('/actions')"
      @remove-tab="handleRemoveTab"
    >
      <template v-if="!isReadOnly" #tabs-append>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="size-8 shrink-0 text-muted-foreground hover:text-foreground"
              aria-label="Modul hinzufügen"
              title="Modul hinzufügen"
            >
              <Plus class="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" class="w-48">
            <DropdownMenuLabel>Module</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              v-for="mod in availableModuleTabs"
              :key="mod.value"
              @select="handleAddTab(mod.value)"
            >
              <component :is="mod.icon" class="size-4 shrink-0" />
              {{ mod.label }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="availableModuleTabs.length === 0"
              disabled
            >
              Alle Module aktiv
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </template>
      <template #title-prefix>
        <ActionAppearancePicker
          v-model:icon="actionIcon"
          v-model:color="actionColor"
          trigger-transition-name="action-hero-icon"
          :readonly="isReadOnly"
        />
      </template>

      <template #title>
        <div class="inline-grid max-w-full min-w-0 items-center">
          <h1 class="sr-only">
            {{ actionTitle || 'Aktion' }}
          </h1>
          <span
            aria-hidden="true"
            :class="cn('col-start-1 row-start-1 truncate pr-1.5 text-base font-semibold leading-6 whitespace-pre md:text-2xl md:leading-8', !isReadOnly && 'invisible')"
            :style="isReadOnly ? { viewTransitionName: 'action-hero-title' } : undefined"
          >{{ titleDraft || 'Aktionsname …' }}</span>
          <Input
            v-if="!isReadOnly"
            id="action-title-input"
            v-model="titleDraft"
            name="action-title"
            size="1"
            aria-label="Aktionsname"
            placeholder="Aktionsname …"
            :disabled="!frontendOnly && !detail"
            class="col-start-1 row-start-1 -ml-1.5 h-8 w-[calc(100%+0.875rem)] min-w-0 text-ellipsis rounded-md border-transparent bg-transparent px-1.5 py-0 font-sans text-base font-semibold leading-6 tracking-normal text-foreground shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:bg-background focus-visible:shadow-xs md:h-9 md:text-2xl md:leading-8 dark:bg-transparent dark:focus-visible:bg-input/30"
            style="view-transition-name: action-hero-title"
            @focus="handleTitleFocus"
            @blur="handleTitleBlur"
            @keydown.enter.prevent="handleTitleEnter"
            @keydown.esc.prevent="handleTitleEscape"
          />
        </div>
      </template>

      <template #title-suffix>
        <Button
          variant="ghost"
          size="icon-sm"
          class="hidden -ml-0.5 shrink-0 text-muted-foreground hover:text-foreground md:inline-flex"
          :title="isCurrentFavorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'"
          :aria-label="isCurrentFavorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'"
          :aria-pressed="isCurrentFavorite"
          @click="toggleFavoriteAction(currentActionShortcut)"
        >
          <Star
            :class="cn(
              'size-4',
              isCurrentFavorite && 'fill-amber-500 text-amber-500',
            )"
          />
        </Button>
      </template>

      <template #actions>
        <ActionTasksDrawer />

        <div v-if="isReadOnly" class="hidden items-center gap-2 md:flex">
          <span class="mr-1 flex items-center gap-1.5 text-sm leading-5 text-muted-foreground" role="status">
            <Eye class="size-4" aria-hidden="true" />
            {{ hasJoinRequest ? 'Anfrage gesendet' : 'Nur lesen' }}
          </span>
          <Button v-if="hasJoinRequest" variant="outline" size="sm" :disabled="isSavingRequest" @click="withdrawRequest">
            Zurückziehen
          </Button>
          <template v-else>
            <Button variant="outline" size="sm" @click="joinModalOpen = true">
              Mit Code beitreten
            </Button>
            <Button size="sm" :disabled="isSavingRequest || !detail" @click="requestJoin">
              Beitritt anfragen
            </Button>
          </template>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="icon-sm"
              class="md:hidden"
              aria-label="Weitere Optionen"
            >
              <MoreHorizontal class="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <MobileMenu>
            <MobileMenuItem v-if="canShare" @select="shareModalOpen = true">
              Aktion teilen
            </MobileMenuItem>
            <MobileMenuItem v-if="isReadOnly" @select="joinModalOpen = true">
              Mit Code beitreten
            </MobileMenuItem>
            <MobileMenuItem @select="recipesPrintOpen = true">
              Rezepte drucken
            </MobileMenuItem>
            <MobileMenuItem @select="toggleFavoriteAction(currentActionShortcut)">
              {{ isCurrentFavorite ? 'Aus Favoriten entfernen' : 'Als Favorit merken' }}
            </MobileMenuItem>
            <MobileMenuItem v-if="!isReadOnly" :disabled="!frontendOnly && !detail" @select="openSettingsModal">
              Einstellungen
            </MobileMenuItem>
          </MobileMenu>
        </DropdownMenu>

        <Button
          v-if="canShare"
          variant="outline"
          size="sm"
          class="hidden md:inline-flex"
          @click="shareModalOpen = true"
        >
          <Share2 class="size-4" />
          Teilen
        </Button>

        <Button
          v-if="!isReadOnly"
          variant="outline"
          size="icon-sm"
          class="hidden md:inline-flex"
          aria-label="Einstellungen"
          title="Einstellungen"
          :disabled="!frontendOnly && !detail"
          @click="openSettingsModal"
        >
          <Settings class="size-4" />
        </Button>
      </template>

      <!-- Live loading / error guard -->
      <div
        v-if="isLiveLoading"
        class="grid grid-cols-1 gap-4 py-6 lg:grid-cols-2"
        aria-busy="true"
        aria-label="Aktion wird geladen"
      >
        <Skeleton class="h-40 w-full rounded-xl" />
        <Skeleton class="h-40 w-full rounded-xl" />
        <Skeleton class="h-56 w-full rounded-xl lg:col-span-2" />
      </div>

      <EmptyState
        v-else-if="isLiveError"
        title="Aktion konnte nicht geladen werden"
        :description="liveDetailState.error || 'Die Aktion wurde nicht gefunden oder du hast keinen Zugriff.'"
        action-label="Erneut versuchen"
        @action="detailSession.load()"
      />

      <template v-else>
        <!-- Übersicht -->
        <TabsContent value="overview" class="m-0 flex min-h-0 flex-1 flex-col max-md:-mx-5 overflow-hidden md:-mx-4 md:-mb-4">
          <div
            :class="cn(
              'flex min-h-0 flex-1 origin-center flex-col transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
              isBodyVisible ? 'scale-100 opacity-100' : 'scale-[0.94] opacity-0',
            )"
          >
            <ActionOverview
              v-if="isBodyMounted && (frontendOnly || detail)"
              :action-title="actionTitle"
              :action-card="overviewActionCard"
              :is-editing-card="stickerModalOpen"
              :live="!frontendOnly"
              :attachments="overviewAttachments"
              :accepted-attachments="ACTION_ATTACHMENT_ACCEPT"
              :max-attachment-bytes="MAX_ACTION_ATTACHMENT_BYTES"
              :is-uploading-attachment="isUploadingAttachment"
              :can-manage-people="canManagePeople"
              :join-requests="joinRequests"
              :is-answering-request="isMutatingChild"
              :create-live-workgroup="handleCreateWorkgroup"
              @accept-request="handleAcceptRequest"
              @decline-request="handleDeclineRequest"
              @edit-card="stickerModalOpen = true"
              @update-workgroup="handleUpdateWorkgroup"
              @delete-workgroup="handleDeleteWorkgroupById"
              @toggle-workgroup-member="handleToggleWorkgroupMemberById"
              @remove-person-from-workgroup="handleRemovePersonFromWorkgroupById"
              @remove-person-from-action="handleRemovePersonFromActionById"
              @upload-files="handleUploadAttachments"
              @files-rejected="handleOverviewFilesRejected"
              @add-link="handleAddLinkAttachment"
              @remove-attachment="handleRemoveAttachmentById"
            />
          </div>
        </TabsContent>

        <!-- Planer -->
        <TabsContent value="calendar" class="m-0 flex min-h-0 flex-1 flex-col pt-0 md:pt-4">
          <ActionPlaner @print-recipes="recipesPrintOpen = true" />
        </TabsContent>

        <!-- Einkaufsliste -->
        <TabsContent value="shoppinglist" class="m-0 -mx-5 flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+5.25rem)] md:mx-0 md:overflow-visible md:px-0 md:pt-4 md:pb-0">
          <ActionShoppingList
            :action-title="actionTitle"
            @open-planer="activeTab = 'calendar'"
          />
        </TabsContent>

        <!-- Materialliste -->
        <TabsContent value="materiallist" class="m-0 -mx-5 min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:-mx-4 md:-mb-4 md:px-4 md:pb-4">
          <ActionMaterialList
            :action-id="actionId"
            :action-title="actionTitle"
            :action-date-range="actionDateRange"
            :live="!frontendOnly"
            :remote-items="detail?.materialItems ?? []"
            :catalog-options="actionMaterialCatalogOptions"
            :busy="isMutatingChild"
            @open-planer-block="handleOpenPlanerBlock"
            @create-remote-item="handleCreateMaterialItemPayload"
            @update-remote-item="handleUpdateMaterialItemQuantity"
            @delete-remote-item="handleDeleteMaterialItem"
          />
        </TabsContent>

        <!-- Teilnehmende & Arbeitskreise -->
        <TabsContent value="teilnehmer" class="m-0 -mx-5 min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:-mx-4 md:-mb-4 md:px-4 md:pt-4 md:pb-4">
          <div v-if="frontendOnly">
            Teilnehmer
          </div>
          <div v-else-if="detail" class="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <!-- Counts & optional member list -->
            <Card class="flex flex-col gap-4 p-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-semibold text-foreground">
                  Teilnehmende & Helfende
                </h2>
                <Button v-if="canManagePeople" size="sm" :disabled="isSavingAction" @click="handleSaveParticipants">
                  <CheckCircle2 class="size-3.5" />
                  Speichern
                </Button>
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div class="flex flex-col gap-1.5">
                  <Label for="part-count">Teilnehmende</Label>
                  <Input id="part-count" v-model="participantsDraft.participantsCount" type="number" min="0" max="100000" :disabled="!canManagePeople" />
                </div>
                <div class="flex flex-col gap-1.5">
                  <Label for="helper-count">Helfende</Label>
                  <Input id="helper-count" v-model="participantsDraft.helpersCount" type="number" min="0" max="100000" :disabled="!canManagePeople" />
                </div>
                <div class="flex flex-col gap-1.5">
                  <Label for="part-label">Kurzlabel</Label>
                  <Input id="part-label" v-model="participantsDraft.participantsLabel" placeholder="z. B. ca. 40 TN" maxlength="80" :disabled="!canManagePeople" />
                </div>
              </div>
              <Separator />
              <div class="flex flex-col gap-2">
                <h3 class="text-xs font-medium text-muted-foreground">
                  Optionale Mitgliederliste
                </h3>
                <p v-if="!canManagePeople" class="text-xs text-muted-foreground">
                  Du siehst nur die Namen. Die vollständige Liste sieht und bearbeitet die AK-Leitung.
                </p>
                <div v-else class="flex flex-col gap-2 sm:flex-row">
                  <Input v-model="newMemberName" placeholder="Name hinzufügen …" aria-label="Name" class="flex-1" />
                  <Input v-model="newMemberRole" placeholder="Rolle" aria-label="Rolle" class="sm:w-36" />
                  <Button type="button" variant="outline" size="sm" :disabled="!newMemberName.trim()" @click="addParticipantMemberEntry">
                    <Plus class="size-4" />
                    Hinzufügen
                  </Button>
                </div>
                <ul v-if="participantsDraft.members.length > 0" class="flex flex-col gap-1.5">
                  <li
                    v-for="(member, idx) in participantsDraft.members"
                    :key="`${member.name}-${idx}`"
                    class="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-1.5 text-sm"
                  >
                    <span class="truncate">{{ member.name }} <span v-if="member.role" class="text-xs text-muted-foreground">· {{ member.role }}</span></span>
                    <Button v-if="canManagePeople" variant="ghost" size="icon-xs" aria-label="Eintrag entfernen" @click="removeParticipantMemberEntry(idx)">
                      <Trash2 class="size-3.5" />
                    </Button>
                  </li>
                </ul>
              </div>
            </Card>

            <!-- Workgroups -->
            <Card class="flex flex-col gap-3 p-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-semibold text-foreground">
                  Arbeitskreise (AKs)
                </h2>
                <Button v-if="canManagePeople" size="sm" variant="outline" @click="workgroupModalOpen = true">
                  <Plus class="size-3.5" />
                  Neuer AK
                </Button>
              </div>
              <div v-if="detail.workgroups.length === 0" class="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                Noch keine Arbeitskreise angelegt.
              </div>
              <div v-else class="flex flex-col gap-3">
                <div
                  v-for="wg in detail.workgroups"
                  :key="wg.id"
                  class="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <component :is="getAkIcon(wg.icon as AkIconKey)" class="size-4 text-foreground" />
                      <span class="text-sm font-medium text-foreground">{{ wg.name }}</span>
                      <Badge variant="secondary" size="sm" class="tabular-nums">
                        {{ wg.memberIds.length }}
                      </Badge>
                    </div>
                    <Button
                      v-if="canManagePeople && !wg.isProtected"
                      variant="ghost"
                      size="icon-xs"
                      class="text-muted-foreground hover:text-destructive"
                      :aria-label="`${wg.name} löschen`"
                      @click="handleDeleteWorkgroup(wg)"
                    >
                      <Trash2 class="size-3.5" />
                    </Button>
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="orgMember in detail.organizationMembers.filter(m => canManagePeople || wg.memberIds.includes(m.id))"
                      :key="orgMember.id"
                      type="button"
                      :class="cn(
                        'rounded-md border px-2 py-0.5 text-xs transition-colors',
                        wg.memberIds.includes(orgMember.id)
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted',
                      )"
                      :disabled="isMutatingChild || !canManagePeople"
                      @click="handleToggleWorkgroupMember(wg, orgMember.id)"
                    >
                      {{ orgMember.displayName }}
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </TabsContent>
      </template>
    </PageHeader>

    <div
      v-if="isReadOnly && detail"
      class="-mx-5 flex shrink-0 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <ActionReadBar />
    </div>

    <!-- Action Card Design Modal (stickers, icon, color) -->
    <ActionStickerModal
      v-if="overviewActionCard"
      v-model:open="stickerModalOpen"
      :action="overviewActionCard"
      :save-stickers="handleSaveCardStickers"
    />

    <!-- Alle Aufgaben vor dem Beginn sind erledigt -->
    <ActionReadyCelebration
      v-if="overviewActionCard"
      :open="readyCelebration !== null"
      :action="overviewActionCard"
      :title="readyCelebration ?? ''"
      @update:open="(open: boolean) => { if (!open) readyCelebration = null }"
    />

    <!-- Action Settings & Archive Modal -->
    <ActionFormModal
      v-if="detail || frontendOnly"
      v-model:open="settingsOpen"
      mode="edit"
      :initial-values="settingsInitialValues"
      :can-archive="frontendOnly || detail?.canArchive === true"
      :loading="isSavingAction"
      :error="settingsError"
      :initial-focus="settingsFocus"
      @submit="handleSaveSettings"
      @archive="handleArchiveAction"
    />

    <ActionShareModal
      v-if="canShare && detail"
      v-model:open="shareModalOpen"
      :detail="detail"
      @changed="detailSession.load({ silent: true })"
    />

    <ActionJoinModal
      v-model:open="joinModalOpen"
      :action-id="actionId"
      @joined="detailSession.load()"
    />

    <ActionWorkgroupModal v-model:open="workgroupModalOpen" @create="handleCreateWorkgroup" />

    <ActionRecipesPrintModal
      v-if="recipesPrintMounted"
      v-model:open="recipesPrintOpen"
      :action-title="actionTitle"
      @open-planer="activeTab = 'calendar'"
      @printed="markRecipesPrinted"
    />
  </div>
</template>
