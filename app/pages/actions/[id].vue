<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, onScopeDispose, reactive, ref, watch } from 'vue'
import {
  CalendarDays,
  CheckCircle2,
  Download,
  File as FileIcon,
  LayoutGrid,
  Loader2,
  MapPin,
  Package,
  Pin,
  Plus,
  Printer,
  Settings,
  ShoppingCart,
  Star,
  Trash2,
  Upload,
  UsersRound,
} from '@lucide/vue'
import { toast } from 'vue-sonner'

import ActionAppearancePicker from '@/components/aktionen/ActionAppearancePicker.vue'
import ActionWorkgroupForm, { getAkIcon, type AkIconKey } from '@/components/aktionen/ActionWorkgroupForm.vue'
import AppModal from '@/components/common/AppModal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useActionWorkgroups } from '@/composables/useActionWorkgroups'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useMaterialGroups } from '@/composables/useMaterialGroups'
import { useMaterialInventory } from '@/composables/useMaterialInventory'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRecentActions } from '@/composables/useRecentActions'
import { actionApi } from '@/services/actionApi'
import {
  createActionDetailReadSession,
  emptyActionDetailState,
  formatActionApiError,
  formatParticipantsLabel,
  isPositiveBigIntId,
  MAX_ACTION_ATTACHMENT_BYTES,
  validateActionAttachmentFile,
  validateActionWritePayload,
  type ActionDetailApiDto,
  type ActionMaterialItemApiDto,
  type ActionNoteApiDto,
  type ActionParticipantMemberApiDto,
  type ActionTaskApiDto,
  type ActionWorkgroupApiDto,
} from '@/lib/actionsApiModel'
import {
  ACTION_SCOPES,
  formatDateRange,
  getActionYear,
  MOCK_ACTIONS,
  type ActionScope,
} from '@/lib/actionsData'
import {
  DEFAULT_ACTION_APPEARANCE,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import { formatFileSize } from '@/lib/format'
import type { Material } from '@/components/material/materialConfig'
import { cn } from '@/lib/utils'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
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
import { Textarea } from '@/components/ui/textarea'

// Lazy-load heavy tab bodies so opening /actions/[id] starts the hero card expand instantly
const ActionOverview = defineAsyncComponent(() => import('@/components/aktionen/ActionOverview.vue'))
const ActionPlaner = defineAsyncComponent(() => import('@/components/aktionen/ActionPlaner.vue'))
const ActionRecipesPrintModal = defineAsyncComponent(() => import('@/components/aktionen/ActionRecipesPrintModal.vue'))
const ActionShoppingList = defineAsyncComponent(() => import('@/components/aktionen/ActionShoppingList.vue'))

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
const { syncRemoteWorkgroups } = useActionWorkgroups()

// Optional catalogs for action-linked material list (self-guarded by permissions & modules)
const materialInventory = useMaterialInventory()
const materialGroups = useMaterialGroups()

const actionId = computed(() => String(route.params.id || (frontendOnly ? 'sommerlager-2027' : '')))
const matchedMockAction = computed(() =>
  frontendOnly ? MOCK_ACTIONS.find(action => action.id === actionId.value) : undefined,
)

// ---------------------------------------------------------------------------
// Live detail read session
// ---------------------------------------------------------------------------
const liveDetailState = ref(emptyActionDetailState())
const isLiveLoading = computed(() => !frontendOnly && (liveDetailState.value.status === 'idle' || liveDetailState.value.status === 'loading'))
const isLiveError = computed(() => !frontendOnly && liveDetailState.value.status === 'error')
const detail = computed<ActionDetailApiDto | null>(() => (!frontendOnly ? liveDetailState.value.item : null))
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

// ---------------------------------------------------------------------------
// Header state (title, icon, color)
// ---------------------------------------------------------------------------
const actionTitle = ref(matchedMockAction.value?.title ?? (frontendOnly ? 'Sommerlager' : ''))
const titleDraft = ref(actionTitle.value)
const titleBeforeEdit = ref(actionTitle.value)
const actionIcon = ref<ActionIconKey>(matchedMockAction.value?.icon ?? DEFAULT_ACTION_APPEARANCE.icon)
const actionColor = ref<ActionColorKey>(matchedMockAction.value?.color ?? DEFAULT_ACTION_APPEARANCE.color)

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
  return matchedMockAction.value
    ? `${formatDateRange(matchedMockAction.value)} ${getActionYear(matchedMockAction.value)}`
    : '14.–27. Mai 2027'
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
  locationName: string
  locationAddress: string
  participantsCount: number | null
  helpersCount: number | null
  participantsLabel: string
  participantMembers: ActionParticipantMemberApiDto[]
}>) {
  return {
    title: overrides.title ?? current.title,
    startDate: overrides.startDate ?? current.startDate,
    endDate: overrides.endDate ?? current.endDate,
    scope: overrides.scope ?? current.scope,
    icon: overrides.icon ?? current.icon,
    color: overrides.color ?? current.color,
    stickers: current.stickers,
    locationName: overrides.locationName ?? current.locationName,
    locationAddress: overrides.locationAddress ?? current.locationAddress,
    locationLat: current.locationLat,
    locationLon: current.locationLon,
    participantsCount: overrides.participantsCount !== undefined ? overrides.participantsCount : current.participantsCount,
    helpersCount: overrides.helpersCount !== undefined ? overrides.helpersCount : current.helpersCount,
    participantsLabel: overrides.participantsLabel ?? current.participantsLabel,
    participantMembers: overrides.participantMembers ?? current.participantMembers,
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
  if (!frontendOnly || nextId === prevId) return
  const nextAction = MOCK_ACTIONS.find(action => action.id === nextId)
  const nextTitle = nextAction?.title ?? 'Sommerlager'
  actionTitle.value = nextTitle
  titleDraft.value = nextTitle
  titleBeforeEdit.value = nextTitle
  actionIcon.value = nextAction?.icon ?? DEFAULT_ACTION_APPEARANCE.icon
  actionColor.value = nextAction?.color ?? DEFAULT_ACTION_APPEARANCE.color
  trackCurrentAction()
})

// ---------------------------------------------------------------------------
// Settings & Archive modal
// ---------------------------------------------------------------------------
const settingsOpen = ref(false)
const confirmArchive = ref(false)
const settingsError = ref('')
const settingsForm = reactive({
  title: '',
  startDate: '',
  endDate: '',
  scope: 'Stamm' as ActionScope,
  icon: DEFAULT_ACTION_APPEARANCE.icon as ActionIconKey,
  color: DEFAULT_ACTION_APPEARANCE.color as ActionColorKey,
  locationName: '',
  locationAddress: '',
  participantsCount: '',
  helpersCount: '',
  participantsLabel: '',
})

function openSettingsModal() {
  if (!detail.value) return
  settingsForm.title = detail.value.title
  settingsForm.startDate = detail.value.startDate
  settingsForm.endDate = detail.value.endDate
  settingsForm.scope = detail.value.scope
  settingsForm.icon = detail.value.icon
  settingsForm.color = detail.value.color
  settingsForm.locationName = detail.value.locationName
  settingsForm.locationAddress = detail.value.locationAddress
  settingsForm.participantsCount = detail.value.participantsCount != null ? String(detail.value.participantsCount) : ''
  settingsForm.helpersCount = detail.value.helpersCount != null ? String(detail.value.helpersCount) : ''
  settingsForm.participantsLabel = detail.value.participantsLabel
  settingsError.value = ''
  confirmArchive.value = false
  settingsOpen.value = true
}

function parseOptionalCount(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  return Number.isInteger(num) && num >= 0 ? num : Number.NaN
}

async function handleSaveSettings() {
  settingsError.value = ''
  const participantsCount = parseOptionalCount(settingsForm.participantsCount)
  const helpersCount = parseOptionalCount(settingsForm.helpersCount)
  if (Number.isNaN(participantsCount) || Number.isNaN(helpersCount)) {
    settingsError.value = 'Bitte gib gültige ganze Zahlen für Teilnehmende und Helfende ein.'
    return
  }
  const ok = await persistActionPatch({
    title: settingsForm.title.trim(),
    startDate: settingsForm.startDate,
    endDate: settingsForm.endDate,
    scope: settingsForm.scope,
    icon: settingsForm.icon,
    color: settingsForm.color,
    locationName: settingsForm.locationName.trim(),
    locationAddress: settingsForm.locationAddress.trim(),
    participantsCount,
    helpersCount,
    participantsLabel: settingsForm.participantsLabel.trim(),
  }, 'Einstellungen gespeichert')
  if (ok) settingsOpen.value = false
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
// Tasks / ToDos CRUD (live mode)
// ---------------------------------------------------------------------------
const newTaskTitle = ref('')
const newTaskDueDate = ref('')

async function handleCreateTask() {
  const ctx = detailContext.value
  const current = detail.value
  const title = newTaskTitle.value.trim()
  if (!ctx || !current || !title) return
  isMutatingChild.value = true
  try {
    const created = await actionApi.createTask(ctx.organizationId, ctx.actionId, {
      title,
      isDone: false,
      dueDate: newTaskDueDate.value || null,
    })
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, hasContent: true, tasks: [...current.tasks, created] },
      error: '',
    }
    newTaskTitle.value = ''
    newTaskDueDate.value = ''
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Aufgabe konnte nicht erstellt werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleToggleTask(task: ActionTaskApiDto, done: boolean) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    const updated = await actionApi.updateTask(ctx.organizationId, ctx.actionId, task.id, {
      title: task.title,
      isDone: done,
      dueDate: task.dueDate,
      assignedUserId: task.assignedUserId,
      position: task.position,
      revision: task.revision,
    })
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, tasks: current.tasks.map(t => (t.id === task.id ? updated : t)) },
      error: '',
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Aufgabe konnte nicht aktualisiert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleDeleteTask(task: ActionTaskApiDto) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    await actionApi.archiveTask(ctx.organizationId, ctx.actionId, task.id, task.revision)
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, tasks: current.tasks.filter(t => t.id !== task.id) },
      error: '',
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Aufgabe konnte nicht gelöscht werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

// ---------------------------------------------------------------------------
// Notes CRUD (live mode)
// ---------------------------------------------------------------------------
const newNoteTitle = ref('')
const newNoteBody = ref('')

async function handleCreateNote() {
  const ctx = detailContext.value
  const current = detail.value
  const body = newNoteBody.value.trim()
  if (!ctx || !current || !body) return
  isMutatingChild.value = true
  try {
    const created = await actionApi.createNote(ctx.organizationId, ctx.actionId, {
      title: newNoteTitle.value.trim(),
      body,
      isPinned: false,
    })
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, hasContent: true, notes: [created, ...current.notes] },
      error: '',
    }
    newNoteTitle.value = ''
    newNoteBody.value = ''
    toast.success('Notiz gespeichert')
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Notiz konnte nicht gespeichert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleTogglePinNote(note: ActionNoteApiDto) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    const updated = await actionApi.updateNote(ctx.organizationId, ctx.actionId, note.id, {
      title: note.title,
      body: note.body,
      isPinned: !note.isPinned,
      revision: note.revision,
    })
    const nextNotes = current.notes
      .map(n => (n.id === note.id ? updated : n))
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || (BigInt(b.id) > BigInt(a.id) ? 1 : -1))
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, notes: nextNotes },
      error: '',
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Notiz konnte nicht aktualisiert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleDeleteNote(note: ActionNoteApiDto) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    await actionApi.archiveNote(ctx.organizationId, ctx.actionId, note.id, note.revision)
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, notes: current.notes.filter(n => n.id !== note.id) },
      error: '',
    }
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Notiz konnte nicht gelöscht werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

// ---------------------------------------------------------------------------
// Attachments upload / download / delete (strict 5 MB limit + allowlist)
// ---------------------------------------------------------------------------
const attachmentInputRef = ref<HTMLInputElement | null>(null)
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

async function handleAttachmentSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return

  const validationError = validateActionAttachmentFile({ name: file.name, type: file.type, size: file.size })
  if (validationError) {
    toast.error(validationError)
    return
  }

  isUploadingAttachment.value = true
  try {
    const contentBase64 = await readFileAsBase64(file)
    const created = await actionApi.uploadAttachment(ctx.organizationId, ctx.actionId, {
      fileName: file.name,
      contentType: file.type,
      contentBase64,
    })
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, hasContent: true, attachments: [created, ...current.attachments] },
      error: '',
    }
    toast.success(`„${created.fileName}“ hochgeladen`)
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Der Anhang konnte nicht hochgeladen werden.'))
  }
  finally {
    isUploadingAttachment.value = false
  }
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
  materialGroups.state.value.status === 'ready' ? materialGroups.state.value.groups : [],
)

const materialKind = ref<'material' | 'group'>('material')
const selectedMaterialRef = ref('')
const materialQuantity = ref('1')
const materialNote = ref('')

async function handleAddMaterialItem() {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  const refId = Number(selectedMaterialRef.value)
  const quantity = Number(materialQuantity.value)
  if (!Number.isInteger(refId) || refId <= 0) {
    toast.error(materialKind.value === 'material' ? 'Bitte wähle ein Material.' : 'Bitte wähle eine Materialgruppe.')
    return
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    toast.error('Bitte gib eine gültige Menge (mind. 1) ein.')
    return
  }
  isMutatingChild.value = true
  try {
    const created = await actionApi.createMaterialItem(ctx.organizationId, ctx.actionId, {
      materialId: materialKind.value === 'material' ? refId : null,
      groupId: materialKind.value === 'group' ? refId : null,
      quantity,
      note: materialNote.value.trim(),
    })
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, hasContent: true, materialItems: [...current.materialItems, created] },
      error: '',
    }
    selectedMaterialRef.value = ''
    materialQuantity.value = '1'
    materialNote.value = ''
    toast.success('Material hinzugefügt')
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Materialeintrag konnte nicht gespeichert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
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

async function handleCreateWorkgroup(payload: { name: string, icon: AkIconKey }) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current) return
  isMutatingChild.value = true
  try {
    const created = await actionApi.createWorkgroup(ctx.organizationId, ctx.actionId, {
      name: payload.name,
      icon: payload.icon,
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
    workgroupModalOpen.value = false
    toast.success(`Arbeitskreis „${created.name}“ erstellt`)
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Arbeitskreis konnte nicht erstellt werden.'))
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
  }
  catch (error) {
    toast.error(formatActionApiError(error, 'Mitglieder konnten nicht aktualisiert werden.'))
  }
  finally {
    isMutatingChild.value = false
  }
}

async function handleDeleteWorkgroup(workgroup: ActionWorkgroupApiDto) {
  const ctx = detailContext.value
  const current = detail.value
  if (!ctx || !current || workgroup.isProtected) return
  isMutatingChild.value = true
  try {
    await actionApi.archiveWorkgroup(ctx.organizationId, ctx.actionId, workgroup.id, workgroup.revision)
    const nextWorkgroups = current.workgroups.filter(wg => wg.id !== workgroup.id)
    liveDetailState.value = {
      status: 'ready',
      item: { ...current, workgroups: nextWorkgroups },
      error: '',
    }
    syncRemoteWorkgroups(nextWorkgroups, current.organizationMembers)
    toast.success(`Arbeitskreis „${workgroup.name}“ gelöscht`)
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
const tabs = [
  { label: 'Übersicht', value: 'overview', icon: LayoutGrid },
  { label: 'Planer', value: 'calendar', icon: CalendarDays },
  { label: 'Einkaufsliste', value: 'shoppinglist', icon: ShoppingCart },
  { label: 'Materialliste', value: 'materiallist', icon: Package },
  { label: 'Teilnehmende', value: 'teilnehmer', icon: UsersRound },
]

const validTabValues = new Set(tabs.map(tab => tab.value))

function resolveTabFromQuery(value: unknown): string | null {
  return typeof value === 'string' && validTabValues.has(value) ? value : null
}

const activeTab = ref(resolveTabFromQuery(route.query.tab) ?? 'overview')
const isBodyMounted = ref(false)
const isBodyVisible = ref(false)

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
      @back="router.push('/actions')"
    >
      <template #title-prefix>
        <ActionAppearancePicker
          v-model:icon="actionIcon"
          v-model:color="actionColor"
          trigger-transition-name="action-hero-icon"
        />
      </template>

      <template #title>
        <div class="inline-grid max-w-full min-w-0 items-center">
          <h1 class="sr-only">
            {{ actionTitle || 'Aktion' }}
          </h1>
          <span
            aria-hidden="true"
            class="invisible col-start-1 row-start-1 truncate pr-1.5 text-base font-semibold leading-6 whitespace-pre md:text-2xl md:leading-8"
          >{{ titleDraft || 'Aktionsname …' }}</span>
          <Input
            id="action-title-input"
            v-model="titleDraft"
            name="action-title"
            size="1"
            aria-label="Aktionsname"
            placeholder="Aktionsname …"
            :disabled="!frontendOnly && !detail"
            class="col-start-1 row-start-1 -ml-1.5 h-8 w-[calc(100%+0.875rem)] min-w-0 rounded-md border-transparent bg-transparent px-1.5 py-0 font-sans text-base font-semibold leading-6 tracking-normal text-foreground shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:border-ring focus-visible:bg-background focus-visible:shadow-xs md:h-9 md:text-2xl md:leading-8 dark:bg-transparent dark:focus-visible:bg-input/30"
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
        <Button
          variant="ghost"
          size="icon-sm"
          class="md:hidden"
          aria-label="Alle Rezepte drucken"
          @click="recipesPrintOpen = true"
        >
          <Printer class="size-4" />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          class="md:hidden"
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

        <Button
          variant="ghost"
          size="icon-sm"
          class="md:hidden"
          aria-label="Einstellungen"
          :disabled="!frontendOnly && !detail"
          @click="openSettingsModal"
        >
          <Settings class="size-4" />
        </Button>

        <Button
          variant="outline"
          size="sm"
          class="hidden md:inline-flex"
          @click="recipesPrintOpen = true"
        >
          <Printer class="size-4" />
          Rezepte drucken
        </Button>

        <Button
          variant="outline"
          size="sm"
          class="hidden md:inline-flex"
          :disabled="!frontendOnly && !detail"
          @click="openSettingsModal"
        >
          <Settings class="size-4" />
          Einstellungen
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
        <TabsContent value="overview" class="m-0 flex min-h-0 flex-1 flex-col overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] lg:-mb-4 lg:pt-4 lg:pb-4">
          <div
            v-if="frontendOnly"
            :class="cn(
              'flex min-h-0 flex-1 origin-center flex-col transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
              isBodyVisible ? 'scale-100 opacity-100' : 'scale-[0.94] opacity-0',
            )"
          >
            <ActionOverview
              v-if="isBodyMounted"
              :action-title="actionTitle"
              :initial-location="matchedMockAction?.location"
              @navigate-tab="activeTab = $event"
            />
          </div>

          <div
            v-else-if="detail"
            class="grid grid-cols-1 gap-4 lg:grid-cols-2"
          >
            <!-- Summary & location -->
            <Card class="flex flex-col gap-4 p-4">
              <div class="flex items-start justify-between gap-2">
                <div class="flex flex-col gap-1">
                  <h2 class="text-sm font-semibold text-foreground">
                    Eckdaten & Ort
                  </h2>
                  <p class="text-xs text-muted-foreground">
                    {{ actionDateRange }} · {{ detail.scope }}
                  </p>
                </div>
                <Button variant="outline" size="sm" @click="openSettingsModal">
                  Bearbeiten
                </Button>
              </div>
              <div class="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div class="flex items-start gap-2 rounded-lg bg-muted/50 p-3">
                  <MapPin class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div class="min-w-0">
                    <p class="font-medium text-foreground">
                      {{ detail.locationName || 'Ort offen' }}
                    </p>
                    <p v-if="detail.locationAddress" class="text-xs text-muted-foreground">
                      {{ detail.locationAddress }}
                    </p>
                  </div>
                </div>
                <div class="flex items-start gap-2 rounded-lg bg-muted/50 p-3">
                  <UsersRound class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div class="min-w-0">
                    <p class="font-medium text-foreground">
                      {{ formatParticipantsLabel(detail) }}
                    </p>
                    <p class="text-xs text-muted-foreground">
                      {{ detail.workgroups.length }} Arbeitskreise
                    </p>
                  </div>
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" @click="activeTab = 'materiallist'">
                  <Package class="size-3.5" />
                  Materialliste ({{ detail.materialItems.length }})
                </Button>
                <Button variant="secondary" size="sm" @click="activeTab = 'teilnehmer'">
                  <UsersRound class="size-3.5" />
                  Teilnehmende & AKs
                </Button>
              </div>
            </Card>

            <!-- Tasks / ToDos -->
            <Card class="flex flex-col gap-3 p-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-semibold text-foreground">
                  Aufgaben & ToDos
                </h2>
                <Badge variant="secondary" class="tabular-nums">
                  {{ detail.tasks.filter(t => t.isDone).length }} / {{ detail.tasks.length }}
                </Badge>
              </div>
              <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="handleCreateTask">
                <Input
                  v-model="newTaskTitle"
                  placeholder="Neue Aufgabe …"
                  aria-label="Neue Aufgabe"
                  maxlength="200"
                  class="flex-1"
                />
                <Input
                  v-model="newTaskDueDate"
                  type="date"
                  aria-label="Fälligkeitsdatum"
                  class="sm:w-40"
                />
                <Button type="submit" size="sm" :disabled="!newTaskTitle.trim() || isMutatingChild">
                  <Plus class="size-4" />
                  Hinzufügen
                </Button>
              </form>
              <div v-if="detail.tasks.length === 0" class="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                Noch keine Aufgaben angelegt.
              </div>
              <ul v-else class="flex flex-col gap-1.5">
                <li
                  v-for="task in detail.tasks"
                  :key="task.id"
                  class="flex items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2"
                >
                  <Checkbox
                    :model-value="task.isDone"
                    :aria-label="`${task.title} als erledigt markieren`"
                    @update:model-value="(checked) => handleToggleTask(task, checked === true)"
                  />
                  <div class="min-w-0 flex-1">
                    <p :class="cn('truncate text-sm', task.isDone && 'text-muted-foreground line-through')">
                      {{ task.title }}
                    </p>
                    <p v-if="task.dueDate" class="text-xs text-muted-foreground">
                      Fällig: {{ task.dueDate }}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    class="text-muted-foreground hover:text-destructive"
                    :aria-label="`${task.title} löschen`"
                    @click="handleDeleteTask(task)"
                  >
                    <Trash2 class="size-3.5" />
                  </Button>
                </li>
              </ul>
            </Card>

            <!-- Notes -->
            <Card class="flex flex-col gap-3 p-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-semibold text-foreground">
                  Notizen
                </h2>
                <Badge variant="secondary" class="tabular-nums">
                  {{ detail.notes.length }}
                </Badge>
              </div>
              <form class="flex flex-col gap-2" @submit.prevent="handleCreateNote">
                <Input
                  v-model="newNoteTitle"
                  placeholder="Titel (optional)"
                  aria-label="Notiztitel"
                  maxlength="150"
                />
                <Textarea
                  v-model="newNoteBody"
                  placeholder="Wichtige Infos, Absprachen oder Hinweise …"
                  aria-label="Notiztext"
                  rows="3"
                />
                <div class="flex justify-end">
                  <Button type="submit" size="sm" :disabled="!newNoteBody.trim() || isMutatingChild">
                    <Plus class="size-4" />
                    Notiz speichern
                  </Button>
                </div>
              </form>
              <div v-if="detail.notes.length === 0" class="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                Noch keine Notizen vorhanden.
              </div>
              <ul v-else class="flex flex-col gap-2">
                <li
                  v-for="note in detail.notes"
                  :key="note.id"
                  class="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/30 p-3"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <p v-if="note.title" class="truncate text-sm font-medium text-foreground">
                        {{ note.title }}
                      </p>
                      <p class="text-xs text-muted-foreground">
                        {{ note.authorName }}
                      </p>
                    </div>
                    <div class="flex shrink-0 items-center gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        :aria-label="note.isPinned ? 'Notiz lösen' : 'Notiz anheften'"
                        @click="handleTogglePinNote(note)"
                      >
                        <Pin :class="cn('size-3.5', note.isPinned ? 'text-primary' : 'text-muted-foreground')" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        class="text-muted-foreground hover:text-destructive"
                        aria-label="Notiz löschen"
                        @click="handleDeleteNote(note)"
                      >
                        <Trash2 class="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  <p class="whitespace-pre-wrap text-sm text-foreground">
                    {{ note.body }}
                  </p>
                </li>
              </ul>
            </Card>

            <!-- Attachments -->
            <Card class="flex flex-col gap-3 p-4">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <h2 class="text-sm font-semibold text-foreground">
                    Dateianhänge
                  </h2>
                  <Badge variant="secondary" class="tabular-nums">
                    {{ detail.attachments.length }}
                  </Badge>
                </div>
                <input
                  ref="attachmentInputRef"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp"
                  class="hidden"
                  @change="handleAttachmentSelect"
                >
                <Button
                  variant="outline"
                  size="sm"
                  :disabled="isUploadingAttachment"
                  @click="attachmentInputRef?.click()"
                >
                  <Loader2 v-if="isUploadingAttachment" class="size-3.5 animate-spin" />
                  <Upload v-else class="size-3.5" />
                  Hochladen
                </Button>
              </div>
              <p class="text-xs text-muted-foreground">
                Max. {{ formatFileSize(MAX_ACTION_ATTACHMENT_BYTES) }} pro Datei (PDF, Bilder, Office, Text).
              </p>
              <div v-if="detail.attachments.length === 0" class="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                Noch keine Dateianhänge hochgeladen.
              </div>
              <ul v-else class="flex flex-col gap-1.5">
                <li
                  v-for="att in detail.attachments"
                  :key="att.id"
                  class="flex items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2"
                >
                  <FileIcon class="size-4 shrink-0 text-muted-foreground" />
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium text-foreground">
                      {{ att.fileName }}
                    </p>
                    <p class="text-xs text-muted-foreground">
                      {{ formatFileSize(att.byteSize) }} · {{ att.uploadedByName }}
                    </p>
                  </div>
                  <Button
                    as="a"
                    :href="getAttachmentDownloadUrl(att.id)"
                    :download="att.fileName"
                    variant="ghost"
                    size="icon-xs"
                    :aria-label="`${att.fileName} herunterladen`"
                  >
                    <Download class="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    class="text-muted-foreground hover:text-destructive"
                    :aria-label="`${att.fileName} löschen`"
                    @click="handleDeleteAttachment(att.id, att.revision)"
                  >
                    <Trash2 class="size-3.5" />
                  </Button>
                </li>
              </ul>
            </Card>
          </div>
        </TabsContent>

        <!-- Planer -->
        <TabsContent value="calendar" class="m-0 flex min-h-0 flex-1 flex-col pt-0 md:pt-4">
          <ActionPlaner />
        </TabsContent>

        <!-- Einkaufsliste -->
        <TabsContent value="shoppinglist" class="m-0 flex min-h-0 flex-1 flex-col overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+5.25rem)] md:overflow-visible md:pt-4 md:pb-0">
          <ActionShoppingList
            :action-title="actionTitle"
            @open-planer="activeTab = 'calendar'"
          />
        </TabsContent>

        <!-- Materialliste -->
        <TabsContent value="materiallist" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-4">
          <div v-if="frontendOnly">
            Materialliste
          </div>
          <div v-else-if="detail" class="flex flex-col gap-4">
            <Card class="flex flex-col gap-3 p-4">
              <h2 class="text-sm font-semibold text-foreground">
                Material oder Materialgruppe zuordnen
              </h2>
              <form class="grid grid-cols-1 gap-2 sm:grid-cols-12" @submit.prevent="handleAddMaterialItem">
                <Select v-model="materialKind">
                  <SelectTrigger class="sm:col-span-2" aria-label="Art wählen">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="material">Material</SelectItem>
                    <SelectItem value="group">Gruppe</SelectItem>
                  </SelectContent>
                </Select>
                <Select v-model="selectedMaterialRef">
                  <SelectTrigger class="sm:col-span-4" aria-label="Material oder Gruppe wählen">
                    <SelectValue :placeholder="materialKind === 'material' ? 'Material wählen …' : 'Gruppe wählen …'" />
                  </SelectTrigger>
                  <SelectContent>
                    <template v-if="materialKind === 'material'">
                      <SelectItem v-for="m in availableMaterials" :key="m.id" :value="String(m.id)">
                        {{ m.name }}
                      </SelectItem>
                    </template>
                    <template v-else>
                      <SelectItem v-for="g in availableGroups" :key="g.id" :value="String(g.id)">
                        {{ g.name }}
                      </SelectItem>
                    </template>
                  </SelectContent>
                </Select>
                <Input
                  v-model="materialQuantity"
                  type="number"
                  min="1"
                  max="100000"
                  aria-label="Menge"
                  class="sm:col-span-2"
                />
                <Input
                  v-model="materialNote"
                  placeholder="Notiz (optional)"
                  aria-label="Notiz"
                  maxlength="500"
                  class="sm:col-span-2"
                />
                <Button type="submit" size="sm" class="sm:col-span-2" :disabled="!selectedMaterialRef || isMutatingChild">
                  <Plus class="size-4" />
                  Hinzufügen
                </Button>
              </form>
            </Card>

            <Card class="flex flex-col gap-3 p-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-semibold text-foreground">
                  Zugeordnetes Material
                </h2>
                <Badge variant="secondary" class="tabular-nums">
                  {{ detail.materialItems.length }}
                </Badge>
              </div>
              <div v-if="detail.materialItems.length === 0" class="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Noch kein Material mit dieser Aktion verknüpft.
              </div>
              <ul v-else class="flex flex-col gap-2">
                <li
                  v-for="item in detail.materialItems"
                  :key="item.id"
                  class="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5"
                >
                  <Package class="size-4 shrink-0 text-muted-foreground" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <span class="truncate text-sm font-medium text-foreground">{{ item.name }}</span>
                      <Badge variant="outline" size="sm">
                        {{ item.kind === 'group' ? 'Gruppe' : 'Material' }}
                      </Badge>
                      <Badge v-if="item.isArchived" variant="destructive" size="sm">
                        Archiviert
                      </Badge>
                    </div>
                    <p v-if="item.note" class="text-xs text-muted-foreground">
                      {{ item.note }}
                    </p>
                  </div>
                  <span class="text-sm font-medium tabular-nums text-foreground">
                    {{ item.quantity }}×
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    class="text-muted-foreground hover:text-destructive"
                    :aria-label="`${item.name} entfernen`"
                    @click="handleDeleteMaterialItem(item)"
                  >
                    <Trash2 class="size-3.5" />
                  </Button>
                </li>
              </ul>
            </Card>
          </div>
        </TabsContent>

        <!-- Teilnehmende & Arbeitskreise -->
        <TabsContent value="teilnehmer" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-4">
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
                <Button size="sm" :disabled="isSavingAction" @click="handleSaveParticipants">
                  <CheckCircle2 class="size-3.5" />
                  Speichern
                </Button>
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div class="flex flex-col gap-1.5">
                  <Label for="part-count">Teilnehmende</Label>
                  <Input id="part-count" v-model="participantsDraft.participantsCount" type="number" min="0" max="100000" />
                </div>
                <div class="flex flex-col gap-1.5">
                  <Label for="helper-count">Helfende</Label>
                  <Input id="helper-count" v-model="participantsDraft.helpersCount" type="number" min="0" max="100000" />
                </div>
                <div class="flex flex-col gap-1.5">
                  <Label for="part-label">Kurzlabel</Label>
                  <Input id="part-label" v-model="participantsDraft.participantsLabel" placeholder="z. B. ca. 40 TN" maxlength="80" />
                </div>
              </div>
              <Separator />
              <div class="flex flex-col gap-2">
                <h3 class="text-xs font-medium text-muted-foreground">
                  Optionale Mitgliederliste
                </h3>
                <div class="flex flex-col gap-2 sm:flex-row">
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
                    <Button variant="ghost" size="icon-xs" aria-label="Eintrag entfernen" @click="removeParticipantMemberEntry(idx)">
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
                <Button size="sm" variant="outline" @click="workgroupModalOpen = true">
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
                      v-if="!wg.isProtected"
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
                      v-for="orgMember in detail.organizationMembers"
                      :key="orgMember.id"
                      type="button"
                      :class="cn(
                        'rounded-md border px-2 py-0.5 text-xs transition-colors',
                        wg.memberIds.includes(orgMember.id)
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted',
                      )"
                      :disabled="isMutatingChild"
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

    <!-- Action Settings & Archive Modal -->
    <AppModal
      v-if="detail"
      v-model:open="settingsOpen"
      title="Aktion bearbeiten"
      description="Passe Zeitraum, Ort, Teilnehmende und Erscheinungsbild an."
      save-label="Speichern"
      :loading="isSavingAction"
      size="md"
      @save="handleSaveSettings"
    >
      <div class="flex flex-col gap-4">
        <div
          v-if="settingsError"
          role="alert"
          class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {{ settingsError }}
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="settings-title">Aktionsname</Label>
          <div class="flex items-center gap-2">
            <ActionAppearancePicker v-model:icon="settingsForm.icon" v-model:color="settingsForm.color" />
            <Input id="settings-title" v-model="settingsForm.title" maxlength="150" class="flex-1" />
          </div>
        </div>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <Label for="settings-start">Startdatum</Label>
            <Input id="settings-start" v-model="settingsForm.startDate" type="date" />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="settings-end">Enddatum</Label>
            <Input id="settings-end" v-model="settingsForm.endDate" type="date" />
          </div>
        </div>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <Label for="settings-scope">Ebene / Stufe</Label>
            <Select v-model="settingsForm.scope">
              <SelectTrigger id="settings-scope" class="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="scope in ACTION_SCOPES" :key="scope" :value="scope">
                  {{ scope }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="settings-location-name">Ortsname</Label>
            <Input id="settings-location-name" v-model="settingsForm.locationName" maxlength="200" />
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="settings-location-address">Adresse</Label>
          <Input id="settings-location-address" v-model="settingsForm.locationAddress" maxlength="300" />
        </div>
        <Separator />
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs text-muted-foreground">
            Archivierte Aktionen werden aus dem Kalender ausgeblendet.
          </p>
          <Button
            v-if="!confirmArchive"
            type="button"
            variant="destructive"
            size="sm"
            @click="confirmArchive = true"
          >
            <Trash2 class="size-3.5" />
            Archivieren
          </Button>
          <div v-else class="flex items-center gap-1.5">
            <Button type="button" variant="ghost" size="sm" @click="confirmArchive = false">
              Abbrechen
            </Button>
            <Button type="button" variant="destructive" size="sm" :disabled="isSavingAction" @click="handleArchiveAction">
              Endgültig archivieren
            </Button>
          </div>
        </div>
      </div>
    </AppModal>

    <!-- Create Workgroup Modal -->
    <AppModal
      v-model:open="workgroupModalOpen"
      title="Arbeitskreis erstellen"
      description="Erstelle einen neuen Arbeitskreis für diese Aktion."
      :show-footer="false"
      size="sm"
    >
      <ActionWorkgroupForm
        submit-label="Erstellen"
        @submit="handleCreateWorkgroup"
        @cancel="workgroupModalOpen = false"
      />
    </AppModal>

    <ActionRecipesPrintModal
      v-if="recipesPrintMounted"
      v-model:open="recipesPrintOpen"
      :action-title="actionTitle"
      @open-planer="activeTab = 'calendar'"
    />
  </div>
</template>
