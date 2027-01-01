<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  CircleAlert,
  Info,
  LoaderCircle,
  Lock,
  LockOpen,
  Package,
  Plus,
  Trash2,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import MobileFilterModal from '@/components/common/MobileFilterModal.vue'
import MobileSearchFilterBar from '@/components/common/MobileSearchFilterBar.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import RowRemoveButton from '@/components/common/RowRemoveButton.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useMaterialGroups } from '@/composables/useMaterialGroups'
import { usePermissions } from '@/composables/usePermissions'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import {
  createGroupAutosaveController,
  groupWriteFingerprint,
  type GroupAutosaveState,
} from '@/lib/materialGroupHistory'
import {
  groupDraft,
  groupItemUnavailable,
  materialGroupSummary,
  validGroupWrite,
  type GroupItem,
  type LiveMaterialGroup,
  type MaterialGroupWritePayload,
} from '@/lib/materialGroups'
import { cn } from '@/lib/utils'
import MaterialDetailsDrawer from './MaterialDetailsDrawer.vue'
import MaterialGroupBookingsPanel from './MaterialGroupBookingsPanel.vue'
import MaterialGroupLiveLogbook from './MaterialGroupLiveLogbook.vue'
import MaterialIcons from './MaterialIcons.vue'
import MaterialPinnedNotes from './MaterialPinnedNotes.vue'
import MaterialStatusBadge from './MaterialStatusBadge.vue'
import { resolveMaterialIcon, statusStyles, type Material, type MaterialLogEntry, type MaterialStatus } from './materialConfig'
import { MATERIAL_GROUP_CATEGORIES, getGroupCategoryMeta } from './materialGroupsConfig'

type GroupFilter = 'all' | 'issues' | 'locked' | 'incomplete' | 'empty'

interface DraggableGroupRow extends GroupItem {
  id: string
}

const { state, contextKey, saving, reload, create, update, archive } = useMaterialGroups()
const { hasPermission } = usePermissions()
const route = useRoute()

const canCreate = computed(() => hasPermission('Material.create'))
const canEdit = computed(() => hasPermission('Material.edit'))
const canDelete = computed(() => hasPermission('Material.delete'))

const groups = computed(() => state.value.snapshot?.groups ?? [])
const catalog = computed(() => state.value.snapshot?.catalog ?? [])
const lookup = computed(() => new Map(catalog.value.map(item => [item.id, item])))

const selectedId = ref<number | null>(null)
const activeGroup = computed(() => groups.value.find(group => group.id === selectedId.value) ?? null)
const activeCategoryMeta = computed(() => (activeGroup.value ? getGroupCategoryMeta(activeGroup.value.category) : null))

// Inline draft for the currently selected group (with live autosave)
const draftGroupId = ref<number | null>(null)
const draft = ref<MaterialGroupWritePayload>(groupDraft())
const autosaveState = ref<GroupAutosaveState>({ status: 'idle', message: '' })
const logsRefreshKey = ref(0)
const historyRefreshKey = ref(0)

function groupItemIdsKey(items: readonly GroupItem[]): string {
  return [...new Set(items.map(item => item.materialId))].sort((a, b) => a - b).join(',')
}

function groupLockStateKey(group: Pick<LiveMaterialGroup, 'isLocked' | 'lockReason'>): string {
  return `${group.isLocked ? '1' : '0'}:${(group.lockReason ?? '').trim()}`
}

// Sidebar search, filter & collapsible category sections
const search = ref('')
const statusFilter = ref<GroupFilter>('all')
const mobileSearchFocused = ref(false)
const mobileFilterOpen = ref(false)
const collapsedCategories = ref<Record<string, boolean>>({})

const filterLabels: Record<Exclude<GroupFilter, 'all'>, string> = {
  issues: 'Mit Mängeln',
  locked: 'Gesperrt',
  incomplete: 'Unvollständig',
  empty: 'Ohne Material',
}

const groupFilterMenuGroups = computed<FilterMenuGroup[]>(() => [
  {
    key: 'status',
    label: 'Filter',
    selection: 'single',
    values: statusFilter.value === 'all' ? [] : [statusFilter.value],
    options: (Object.entries(filterLabels) as Array<[Exclude<GroupFilter, 'all'>, string]>).map(
      ([value, label]) => ({ value, label }),
    ),
  },
])

function handleGroupFilterToggle({ value }: { groupKey: string; value: string }) {
  const next = value as Exclude<GroupFilter, 'all'>
  statusFilter.value = statusFilter.value === next ? 'all' : next
}

function groupSummary(group: Pick<LiveMaterialGroup, 'items' | 'isLocked'>) {
  return materialGroupSummary(group, lookup.value)
}

const activeSummary = computed(() => {
  if (!activeGroup.value) return null
  return groupSummary(draftGroupId.value === activeGroup.value.id
    ? { items: draft.value.items, isLocked: draft.value.isLocked }
    : activeGroup.value)
})

function matchesStatusFilter(group: LiveMaterialGroup, filter: GroupFilter): boolean {
  if (filter === 'issues') return groupSummary(group).issueCount > 0
  if (filter === 'locked') return group.isLocked
  if (filter === 'incomplete') return groupSummary(group).shortages > 0
  if (filter === 'empty') return group.items.length === 0
  return true
}

const searchedGroups = computed(() => {
  const q = search.value.trim()
  if (!q) return groups.value
  return groups.value.filter(group => matchesFuzzyQuery(q, [
    group.name,
    getGroupCategoryMeta(group.category).label,
    ...group.items.map(item => lookup.value.get(item.materialId)?.name ?? ''),
  ]))
})

const filteredGroups = computed(() =>
  searchedGroups.value.filter(group => matchesStatusFilter(group, statusFilter.value)),
)

/** Mobiles Filter-Sheet: dieselben Optionen, zusätzlich mit Trefferzahlen. */
const mobileFilterGroups = computed<FilterMenuGroup[]>(() => groupFilterMenuGroups.value.map(menuGroup => ({
  ...menuGroup,
  hideLabelOnMobile: true,
  options: menuGroup.options.map(option => ({
    ...option,
    count: searchedGroups.value.filter(group => matchesStatusFilter(group, option.value as GroupFilter)).length,
  })),
})))

const sections = computed(() =>
  MATERIAL_GROUP_CATEGORIES
    .map(meta => ({
      meta,
      items: filteredGroups.value.filter(group => group.category === meta.key),
    }))
    .filter(section => section.items.length > 0),
)

const hasActiveQueryOrFilter = computed(() =>
  search.value.trim().length > 0 || statusFilter.value !== 'all',
)

function isCategoryExpanded(key: string): boolean {
  if (hasActiveQueryOrFilter.value) return true
  return !collapsedCategories.value[key]
}

function setCategoryExpanded(key: string, expanded: boolean) {
  collapsedCategories.value = {
    ...collapsedCategories.value,
    [key]: !expanded,
  }
}

function getGroupMetaLine(group: LiveMaterialGroup): string {
  const count = group.items.length
  const itemLabel = count === 1 ? '1 Material' : `${count} Materialien`
  return `${itemLabel} · ${groupSummary(group).label}`
}

function primaryDotStatus(group: Pick<LiveMaterialGroup, 'items' | 'isLocked'>): MaterialStatus {
  const info = groupSummary(group)
  if (info.label === 'Außer Haus') return 'Außer Haus'
  if (info.label === 'Überprüfen') return 'Überprüfen'
  if (info.label === 'Mit Mängeln') return 'Beschädigt'
  return 'Im Lager'
}

function listBadgeSeverity(group: LiveMaterialGroup): 'defect' | 'warning' | null {
  const info = groupSummary(group)
  if (info.issueCount === 0) return null
  return info.severity === 'defect' ? 'defect' : 'warning'
}

// Pinned log entries & single-material deep link drawer
const liveLogbookRef = ref<InstanceType<typeof MaterialGroupLiveLogbook> | null>(null)
const pinnedEntries = ref<MaterialLogEntry[]>([])
const itemDrawerOpen = ref(false)
const drawerMaterialId = ref<number | null>(null)
const drawerMaterial = computed<Material | null>(() => {
  const id = drawerMaterialId.value
  if (id === null) return null
  const item = lookup.value.get(id)
  if (!item) return null
  const groupItem = draft.value.items.find(row => row.materialId === id)
  return {
    id: item.id,
    name: item.name,
    quantity: groupItem?.amount ?? item.quantity,
    targetQuantity: item.quantity,
    belongsTo: activeGroup.value?.name,
    category: item.category,
    location: item.location,
    status: item.status,
    inventoryNumber: item.inventoryNumber ?? undefined,
    isContainer: item.isContainer,
  }
})

function openCatalogMaterialById(materialId: number) {
  if (!lookup.value.has(materialId)) return
  drawerMaterialId.value = materialId
  itemDrawerOpen.value = true
}

function handleDrawerMaterialStatusChanged() {
  void reload({ silent: true })
  logsRefreshKey.value++
}

// Conflict & Autosave management for inline group editing
const conflict = computed(() =>
  draftGroupId.value !== null
  && state.value.status === 'ready'
  && activeGroup.value?.revision !== draft.value.revision,
)

let autosaveRunId = 0
const autosave = createGroupAutosaveController({
  delayMs: 700,
  getFingerprint: () => (draftGroupId.value !== null && canEdit.value ? groupWriteFingerprint(draft.value) : null),
  isValid: () => draftGroupId.value !== null && state.value.status === 'ready'
    && canEdit.value && !!activeGroup.value && validGroupWrite(draft.value, catalog.value, activeGroup.value),
  hasConflict: () => draftGroupId.value !== null && state.value.status === 'ready'
    && activeGroup.value?.revision !== draft.value.revision,
  publish: (next) => { autosaveState.value = next },
  save: async () => {
    const id = draftGroupId.value
    const sentRevision = draft.value.revision
    const runId = autosaveRunId
    const scopeKey = contextKey.value
    if (id === null || sentRevision === undefined || !scopeKey || saving.value) {
      return { status: 'stale' }
    }
    const previous = groups.value.find(group => group.id === id)
    const previousItemIds = previous ? groupItemIdsKey(previous.items) : ''
    const previousLockState = previous ? groupLockStateKey(previous) : ''
    const payload = { ...draft.value, items: draft.value.items.map(item => ({ ...item })) }
    const result = await update(id, payload)
    if (runId !== autosaveRunId || draftGroupId.value !== id || contextKey.value !== scopeKey) {
      return { status: 'stale' }
    }
    if (result.status === 'stale') return { status: 'stale' }
    if (result.status === 'error') {
      const latest = groups.value.find(group => group.id === id)
      const isConflict = (state.value.status === 'ready' && latest?.revision !== sentRevision)
        || result.message.includes('zwischenzeitlich')
      return { status: isConflict ? 'conflict' : 'error', message: result.message }
    }
    const latest = groups.value.find(group => group.id === id)
    if (!latest || latest.revision !== sentRevision + 1) {
      return { status: 'conflict', message: 'Die Gruppe wurde zwischenzeitlich geändert. Automatisches Speichern ist pausiert.' }
    }
    draft.value.revision = latest.revision
    if (selectedId.value === id) {
      if (groupItemIdsKey(latest.items) !== previousItemIds) logsRefreshKey.value++
      if (groupLockStateKey(latest) !== previousLockState) historyRefreshKey.value++
    }
    return { status: 'success' }
  },
})

function cancelAutosave() {
  autosaveRunId++
  autosave.cancel()
}

function rowMetaTitle(materialId: number): string | undefined {
  const item = lookup.value.get(materialId)
  if (!item) return undefined
  const parts = [
    item.inventoryNumber ?? 'Keine Inventarnummer',
    item.location || '—',
    `Bestand: ${availableQuantity(materialId)}`,
  ]
  return parts.join(' · ')
}

function loadDraftFromGroup(group: LiveMaterialGroup) {
  cancelAutosave()
  draftGroupId.value = group.id
  draft.value = groupDraft(group)
  if (canEdit.value) {
    autosave.start(groupWriteFingerprint(draft.value))
  }
}

function acceptCurrentRevision() {
  if (!activeGroup.value || saving.value) return
  loadDraftFromGroup(activeGroup.value)
}

onScopeDispose(cancelAutosave)

function findRequestedGroup() {
  const q = route.query.group
  if (typeof q !== 'string') return undefined
  const text = q.trim().toLocaleLowerCase('de-DE')
  return groups.value.find(group => String(group.id) === text || group.name.toLocaleLowerCase('de-DE') === text)
}

function selectGroup(id: number) {
  if (selectedId.value === id) return
  selectedId.value = id
}

watch(() => state.value.snapshot, (snapshot) => {
  if (!snapshot) return
  if (!snapshot.groups.some(group => group.id === selectedId.value)) {
    selectedId.value = findRequestedGroup()?.id ?? snapshot.groups[0]?.id ?? null
  }
})

watch(() => route.query.group, () => {
  const match = findRequestedGroup()
  if (!match) return
  selectedId.value = match.id
  setCategoryExpanded(match.category, true)
})

watch(activeGroup, (group) => {
  if (!group) {
    cancelAutosave()
    draftGroupId.value = null
    draft.value = groupDraft()
    pinnedEntries.value = []
    return
  }
  if (group.id !== draftGroupId.value) {
    pinnedEntries.value = []
    loadDraftFromGroup(group)
    setCategoryExpanded(group.category, true)
    return
  }
  // If clean and server bumped revision externally (e.g. reload), quietly sync.
  if (
    group.revision !== draft.value.revision
    && (autosaveState.value.status === 'idle' || autosaveState.value.status === 'saved')
    && groupWriteFingerprint(draft.value) === autosave.lastSavedFingerprint
  ) {
    loadDraftFromGroup(group)
  }
}, { immediate: true })

watch(
  () => [draft.value.name, draft.value.category, draft.value.notes, draft.value.isLocked, draft.value.lockReason, draft.value.items],
  () => {
    if (draftGroupId.value !== null && canEdit.value && !conflict.value) {
      autosave.notifyChange()
    }
  },
  { deep: true },
)

watch(conflict, (isConflict) => {
  if (isConflict && draftGroupId.value !== null && autosaveState.value.status !== 'saving') {
    autosave.markConflict()
  }
})

watch(contextKey, () => {
  cancelAutosave()
  createModalOpen.value = false
  lockModalOpen.value = false
  deleteOpen.value = false
  deleteTarget.value = null
  itemDrawerOpen.value = false
  drawerMaterialId.value = null
  pinnedEntries.value = []
  selectedId.value = null
  draftGroupId.value = null
  draft.value = groupDraft()
  search.value = ''
  statusFilter.value = 'all'
  addPickerOpen.value = false
  catalogSearch.value = ''
}, { flush: 'sync' })

// Inline material rows & add picker
const draggableItems = computed<DraggableGroupRow[]>(() =>
  draft.value.items.map(item => ({ id: String(item.materialId), ...item })),
)

const addPickerOpen = ref(false)
const catalogSearch = ref('')
const catalogSearchRef = ref<InstanceType<typeof SearchInput> | null>(null)
const highlightedMaterialIndex = ref(-1)
const availableMaterials = computed(() => {
  const selected = new Set(draft.value.items.map(item => item.materialId))
  return catalog.value.filter(item =>
    !item.archived
    && !selected.has(item.id)
    && (!catalogSearch.value.trim() || matchesFuzzyQuery(catalogSearch.value, [item.name, item.inventoryNumber ?? '', item.location])),
  )
})
const visibleMaterials = computed(() => availableMaterials.value.slice(0, 100))

const catalogCompletionMatch = computed(() => {
  const typed = catalogSearch.value.trim()
  if (!typed) return null
  return visibleMaterials.value.find(item =>
    item.name.toLowerCase().startsWith(typed.toLowerCase()),
  ) ?? null
})

const catalogCompletionSuffix = computed(() => {
  const match = catalogCompletionMatch.value
  const typed = catalogSearch.value
  if (!match || !typed.trim()) return ''
  return match.name.toLowerCase().startsWith(typed.toLowerCase())
    ? match.name.slice(typed.length)
    : ''
})

watch(addPickerOpen, async (open) => {
  if (!open) {
    highlightedMaterialIndex.value = -1
    catalogSearch.value = ''
    return
  }
  highlightedMaterialIndex.value = visibleMaterials.value.length > 0 ? 0 : -1
  await nextTick()
  catalogSearchRef.value?.focus()
})

watch(visibleMaterials, (list) => {
  if (!addPickerOpen.value) return
  if (list.length === 0) {
    highlightedMaterialIndex.value = -1
  } else if (highlightedMaterialIndex.value < 0 || highlightedMaterialIndex.value >= list.length) {
    highlightedMaterialIndex.value = 0
  }
})

function handleCatalogSearchKeydown(event: KeyboardEvent) {
  const list = visibleMaterials.value
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (list.length === 0) return
    highlightedMaterialIndex.value = (highlightedMaterialIndex.value + 1) % list.length
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (list.length === 0) return
    highlightedMaterialIndex.value = highlightedMaterialIndex.value <= 0
      ? list.length - 1
      : highlightedMaterialIndex.value - 1
    return
  }
  if (event.key === 'Tab' && catalogCompletionSuffix.value && catalogCompletionMatch.value) {
    event.preventDefault()
    catalogSearch.value = catalogCompletionMatch.value.name
    highlightedMaterialIndex.value = list.findIndex(item => item.id === catalogCompletionMatch.value!.id)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    const target = list[highlightedMaterialIndex.value] ?? catalogCompletionMatch.value ?? list[0]
    if (target) addMaterialById(target.id)
  }
}

function addMaterialById(materialId: number) {
  if (!canEdit.value || draft.value.items.length >= 250) return
  if (draft.value.items.some(item => item.materialId === materialId)) return
  draft.value.items.push({ materialId, amount: 1 })
  addPickerOpen.value = false
  catalogSearch.value = ''
  highlightedMaterialIndex.value = -1
}

function updateItemAmount(materialId: number, raw: string | number) {
  const target = draft.value.items.find(item => item.materialId === materialId)
  if (!target || !canEdit.value) return
  const parsed = Number.parseInt(String(raw), 10)
  target.amount = Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 4294967295) : 1
}

function removeItemById(materialId: number) {
  if (!canEdit.value) return
  draft.value.items = draft.value.items.filter(item => item.materialId !== materialId)
}

function moveItemRow(fromIndex: number, toIndex: number) {
  if (!canEdit.value || fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return
  if (fromIndex >= draft.value.items.length || toIndex >= draft.value.items.length) return
  const [moved] = draft.value.items.splice(fromIndex, 1)
  if (!moved) return
  draft.value.items.splice(toIndex, 0, moved)
}

function availableQuantity(id: number) {
  const item = lookup.value.get(id)
  return !item || item.archived ? 0 : item.quantity
}

function rowShortage(id: number, amount: number) {
  return groupItemUnavailable({ materialId: id, amount }, lookup.value.get(id))
}

function setActiveCategory(category: LiveMaterialGroup['category']) {
  if (!canEdit.value || draft.value.category === category) return
  draft.value.category = category
  setCategoryExpanded(category, true)
}

// Create new group modal
const createModalOpen = ref(false)
const createDraft = ref<MaterialGroupWritePayload>(groupDraft())
const createError = ref('')
const creating = ref(false)
const canCreateSubmit = computed(() =>
  !saving.value
  && !creating.value
  && state.value.status === 'ready'
  && canCreate.value
  && validGroupWrite(createDraft.value, catalog.value),
)

function openCreateModal() {
  if (saving.value || state.value.status !== 'ready' || !canCreate.value) return
  createDraft.value = groupDraft()
  createError.value = ''
  createModalOpen.value = true
}

async function submitCreateGroup() {
  if (!canCreateSubmit.value) return
  createError.value = ''
  creating.value = true
  try {
    const response = await create({ ...createDraft.value, items: [] })
    if (response.result.status === 'stale') return
    if (response.result.status === 'error') {
      createError.value = response.result.message
      return
    }
    createModalOpen.value = false
    if (response.id !== null) {
      selectedId.value = response.id
      setCategoryExpanded(createDraft.value.category, true)
    }
    toast.success('Materialgruppe angelegt.')
  } finally {
    creating.value = false
  }
}

// Lock / Unlock modal & action
const lockModalOpen = ref(false)
const lockReasonInput = ref('')
const lockTargetGroup = ref<LiveMaterialGroup | null>(null)
const lockingSaving = ref(false)

function openLockModal(target: LiveMaterialGroup | null = activeGroup.value) {
  if (!target || !canEdit.value || saving.value) return
  lockTargetGroup.value = target
  lockReasonInput.value = (target.id === draftGroupId.value ? draft.value.lockReason : target.lockReason) ?? ''
  lockModalOpen.value = true
}

async function confirmLockGroup() {
  const target = lockTargetGroup.value
  if (!target || !canEdit.value || saving.value) return
  const reason = lockReasonInput.value.trim() || null
  if (target.id === draftGroupId.value) {
    draft.value.isLocked = true
    draft.value.lockReason = reason
    lockModalOpen.value = false
    lockTargetGroup.value = null
    toast.success(`Gruppe „${draft.value.name || target.name}“ gesperrt.`)
    return
  }
  lockingSaving.value = true
  try {
    const result = await update(target.id, { ...groupDraft(target), isLocked: true, lockReason: reason })
    if (result.status === 'success') {
      lockModalOpen.value = false
      lockTargetGroup.value = null
      toast.success(`Gruppe „${target.name}“ gesperrt.`)
    } else if (result.status === 'error') {
      toast.error(result.message)
    }
  } finally {
    lockingSaving.value = false
  }
}

async function unlockGroup(target: LiveMaterialGroup | null = activeGroup.value) {
  if (!target || !canEdit.value || saving.value) return
  if (target.id === draftGroupId.value) {
    draft.value.isLocked = false
    draft.value.lockReason = null
    toast.success(`Sperre für „${draft.value.name || target.name}“ aufgehoben.`)
    return
  }
  const result = await update(target.id, { ...groupDraft(target), isLocked: false, lockReason: null })
  if (result.status === 'success') {
    toast.success(`Sperre für „${target.name}“ aufgehoben.`)
  } else if (result.status === 'error') {
    toast.error(result.message)
  }
}

// Archive dialog
const deleteOpen = ref(false)
const deleteTarget = ref<{ id: number; revision: number; name: string } | null>(null)

function requestArchive(group: LiveMaterialGroup) {
  if (!canDelete.value || saving.value) return
  deleteTarget.value = { id: group.id, revision: group.revision, name: group.name }
  deleteOpen.value = true
}

async function confirmArchive() {
  const target = deleteTarget.value
  deleteTarget.value = null
  if (!target || !canDelete.value || saving.value) return
  const result = await archive(target.id, target.revision)
  if (result.status === 'success') toast.success('Materialgruppe archiviert. Materialien bleiben erhalten.')
  else if (result.status === 'error') toast.error(result.message)
}
</script>

<template>
  <PageHeader
    title="Materialgruppen"
    :show-tab-nav="false"
  >
    <template #actions>
      <Button
        v-if="canCreate"
        size="sm"
        :disabled="saving || state.status !== 'ready'"
        @click="openCreateModal"
      >
        <Plus class="size-4" />
        Neue Gruppe
      </Button>
    </template>

    <p
      v-if="!contextKey"
      role="alert"
      class="py-4 text-sm text-muted-foreground"
    >
      Keine aktive Organisation oder keine Berechtigung für Materialgruppen.
    </p>
    <div
      v-else-if="state.status === 'idle' || state.status === 'loading'"
      role="status"
      aria-busy="true"
      aria-label="Materialgruppen werden geladen"
      class="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden bg-background md:-mr-4 md:-mb-4 md:flex-row md:gap-0 md:pt-4"
    >
      <span class="sr-only">Materialgruppen werden geladen …</span>

      <!-- Linke Spalte: Skeleton für Suche & Gruppen-Liste -->
      <aside class="flex min-h-0 max-md:w-full shrink-0 flex-col border-b border-border bg-background pt-2 pb-3 md:w-[300px] md:border-r md:border-b-0 md:pt-0 md:pb-0">
        <div class="hidden shrink-0 items-center gap-2 pr-4 pb-4 md:flex">
          <Skeleton class="h-9 flex-1 rounded-md md:h-8 md:rounded-lg" />
          <Skeleton class="size-9 shrink-0 rounded-md md:size-8 md:rounded-lg" />
        </div>

        <div class="flex flex-col gap-3 pt-1 pb-4 md:pr-4 md:pb-6">
          <div
            v-for="sectionIdx in 2"
            :key="`sk-sec-${sectionIdx}`"
            class="flex flex-col gap-1"
          >
            <Skeleton class="mx-3 my-1.5 h-3.5 w-28" />
            <div
              v-for="itemIdx in (sectionIdx === 1 ? 4 : 3)"
              :key="`sk-item-${sectionIdx}-${itemIdx}`"
              class="flex items-center gap-2.5 rounded-lg px-3 py-2"
            >
              <Skeleton class="size-[30px] shrink-0 rounded-md" />
              <div class="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton class="h-4 w-3/4" />
                <Skeleton class="h-3 w-1/2" />
              </div>
            </div>
          </div>
        </div>
      </aside>

      <!-- Rechte Spalte: Skeleton für Gruppen-Details -->
      <section class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
        <!-- Gruppen-Header Skeleton -->
        <div class="grid shrink-0 grid-cols-1 items-center gap-3 px-1 pb-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:px-4">
          <div class="flex min-w-0 items-center gap-2.5 md:justify-self-start">
            <Skeleton class="h-8 w-12 shrink-0 rounded-lg" />
            <Skeleton class="h-7 w-44 rounded-md" />
          </div>
          <Skeleton class="h-6 w-20 rounded-full md:justify-self-center" />
          <div class="flex shrink-0 items-center gap-1 md:justify-self-end">
            <Skeleton class="h-8 w-24 rounded-md" />
            <Skeleton class="size-8 rounded-md" />
          </div>
        </div>

        <!-- Detail-Inhalt Skeleton -->
        <div class="mx-auto flex w-full max-w-4xl flex-col gap-8 px-1 pt-4 pb-10 md:px-10 md:pt-6 xl:px-16">
          <!-- Material-Liste -->
          <div class="flex flex-col gap-2.5">
            <div class="grid grid-cols-[minmax(0,1fr)_88px_148px] items-center gap-2.5">
              <Skeleton class="h-4 w-16" />
              <Skeleton class="h-4 w-12" />
              <Skeleton class="h-4 w-14" />
            </div>
            <div
              v-for="rowIdx in 4"
              :key="`sk-row-${rowIdx}`"
              class="grid grid-cols-[minmax(0,1fr)_88px_148px] items-center gap-2.5"
            >
              <Skeleton class="h-9 w-full rounded-md" />
              <Skeleton class="h-9 w-full rounded-md" />
              <Skeleton class="h-9 w-full rounded-md" />
            </div>
          </div>

          <!-- Geplante Buchungen -->
          <div class="flex flex-col gap-3">
            <Skeleton class="h-4 w-36" />
            <Skeleton class="h-9 w-full rounded-lg" />
            <Skeleton class="h-9 w-full rounded-lg" />
          </div>

          <!-- Logbuch -->
          <div class="flex flex-col gap-3 pt-2">
            <Skeleton class="h-4 w-20" />
            <Skeleton class="h-10 w-full rounded-md" />
            <Skeleton class="h-14 w-full rounded-lg" />
          </div>
        </div>
      </section>
    </div>
    <div
      v-else-if="state.status === 'error'"
      role="alert"
      class="flex flex-wrap items-center gap-3 py-4"
    >
      <p class="text-sm text-destructive">
        {{ state.error }}
      </p>
      <Button
        variant="outline"
        size="sm"
        :disabled="saving"
        @click="reload"
      >
        Erneut versuchen
      </Button>
    </div>

    <!-- Master-Detail Layout (identisch zu MaterialGroupsView) -->
    <div
      v-else
      class="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden max-md:pb-20 bg-background md:-mr-4 md:-mb-4 md:flex-row md:gap-0 md:pt-4"
    >
      <!-- Linke Spalte: Kategorisierte Gruppen-Liste -->
      <aside class="flex min-h-0 max-md:w-full shrink-0 flex-col border-b border-border bg-background pt-2 pb-3 md:w-[300px] md:border-r md:border-b-0 md:pt-0 md:pb-0">
        <!-- Suche & Filter -->
        <div class="hidden shrink-0 items-center gap-2 pr-4 pb-4 md:flex">
          <SearchInput
            v-model="search"
            placeholder="Suche nach Gruppe"
            aria-label="Materialgruppen suchen"
            wrapper-class="min-w-0 flex-1"
            input-class="md:h-8 md:rounded-lg"
          />

          <FilterMenu
            variant="icon"
            outlined
            label="Gruppen filtern"
            :groups="groupFilterMenuGroups"
            @toggle="handleGroupFilterToggle"
            @reset="statusFilter = 'all'"
          />
        </div>

        <!-- Scrollbare Liste mit Fade am oberen Rand -->
        <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <ScrollArea class="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
            <div class="flex flex-col gap-3 pt-1 pb-4 md:pr-4 md:pb-6">
              <template v-if="sections.length > 0">
                <Collapsible
                  v-for="section in sections"
                  :key="section.meta.key"
                  :open="isCategoryExpanded(section.meta.key)"
                  class="flex flex-col gap-0.5"
                  @update:open="(val) => setCategoryExpanded(section.meta.key, val)"
                >
                  <CollapsibleTrigger as-child>
                    <button
                      type="button"
                      class="group flex w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span class="text-xs font-semibold uppercase tracking-wide">
                        {{ section.meta.heading }} ({{ section.items.length }})
                      </span>
                      <ChevronDown
                        class="size-3.5 shrink-0 transition-transform duration-200"
                        :class="!isCategoryExpanded(section.meta.key) && '-rotate-90'"
                      />
                    </button>
                  </CollapsibleTrigger>

                  <CollapsibleContent class="flex flex-col gap-0.5">
                    <ContextMenu
                      v-for="group in section.items"
                      :key="group.id"
                    >
                      <ContextMenuTrigger as-child>
                        <button
                          type="button"
                          :aria-current="selectedId === group.id ? 'true' : undefined"
                          :class="cn(
                            'group flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            selectedId === group.id ? 'bg-secondary' : 'hover:bg-muted/60',
                          )"
                          @click="selectGroup(group.id)"
                        >
                          <div class="flex min-w-0 items-center gap-2.5">
                            <span
                              :class="cn(
                                'flex size-[30px] shrink-0 items-center justify-center rounded-md border text-foreground transition-colors',
                                selectedId === group.id
                                  ? 'border-border bg-background'
                                  : 'border-transparent bg-muted group-hover:border-border group-hover:bg-background',
                              )"
                            >
                              <component
                                :is="section.meta.icon"
                                class="size-3.5"
                              />
                            </span>

                            <div class="flex min-w-0 flex-col gap-px">
                              <span
                                :class="cn(
                                  'truncate text-sm leading-5',
                                  group.name.trim() ? 'text-foreground' : 'text-muted-foreground italic',
                                  selectedId === group.id ? 'font-semibold' : 'font-medium',
                                )"
                              >
                                {{ group.name.trim() || 'Neue Gruppe' }}
                              </span>
                              <span class="truncate text-xs leading-4 text-muted-foreground">
                                {{ getGroupMetaLine(group) }}
                              </span>
                            </div>
                          </div>

                          <!-- Status-Indikatoren -->
                          <div class="flex shrink-0 items-center gap-1.5">
                            <span
                              v-if="group.isLocked"
                              class="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
                              :title="group.lockReason ? `Gesperrt: ${group.lockReason}` : 'Gesperrt'"
                            >
                              <Lock class="size-3" />
                            </span>

                            <Badge
                              v-if="listBadgeSeverity(group)"
                              size="sm"
                              :class="cn(
                                'shrink-0',
                                listBadgeSeverity(group) === 'defect'
                                  ? 'border-status-defect-border bg-status-defect text-status-defect-foreground'
                                  : 'border-status-check-border bg-status-check text-status-check-foreground',
                              )"
                              :title="`${groupSummary(group).issueCount} Material-Hinweis(e)`"
                            >
                              <span
                                :class="cn(
                                  'size-1.5 shrink-0 rounded-full',
                                  listBadgeSeverity(group) === 'defect'
                                    ? 'bg-status-defect-dot'
                                    : 'bg-status-check-dot',
                                )"
                              />
                              {{ groupSummary(group).issueCount }}
                            </Badge>
                          </div>
                        </button>
                      </ContextMenuTrigger>

                      <ContextMenuContent v-if="canEdit || canDelete">
                        <template v-if="canEdit">
                          <ContextMenuItem
                            v-if="!group.isLocked"
                            @select="openLockModal(group)"
                          >
                            <Lock />
                            Gruppe sperren
                          </ContextMenuItem>
                          <ContextMenuItem
                            v-else
                            @select="unlockGroup(group)"
                          >
                            <LockOpen />
                            Sperre aufheben
                          </ContextMenuItem>
                        </template>
                        <ContextMenuSeparator v-if="canEdit && canDelete" />
                        <ContextMenuItem
                          v-if="canDelete"
                          variant="destructive"
                          @select="requestArchive(group)"
                        >
                          <Trash2 />
                          Gruppe archivieren
                        </ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>
                  </CollapsibleContent>
                </Collapsible>
              </template>

              <EmptyState
                v-else
                compact
                title="Keine Gruppen gefunden"
                description="Passe Suche oder Filter an oder lege eine neue Gruppe an."
              >
                <template #media>
                  <div class="flex size-10 items-center justify-center rounded-lg bg-muted text-foreground">
                    <Package class="size-5" />
                  </div>
                </template>
              </EmptyState>
            </div>
          </ScrollArea>
          <div
            class="pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-background to-transparent"
            aria-hidden="true"
          />
        </div>
      </aside>

      <!-- Rechte Spalte: Gruppen-Details & Live-Bearbeitung -->
      <section class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
        <template v-if="activeGroup && activeCategoryMeta && activeSummary">
          <!-- Gruppen-Header (3-Spalten: Titel | Status | Aktionen) -->
          <div class="grid shrink-0 grid-cols-1 items-center gap-3 px-1 pb-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:px-4">
            <div class="flex min-w-0 items-center gap-2.5 md:justify-self-start">
              <!-- Kategorie inline wechseln -->
              <DropdownMenu v-if="canEdit">
                <DropdownMenuTrigger as-child>
                  <button
                    type="button"
                    aria-label="Kategorie ändern"
                    :title="`Kategorie: ${getGroupCategoryMeta(draft.category).label}`"
                    :disabled="saving"
                    class="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-transparent bg-secondary px-2 text-foreground transition-colors hover:border-border hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    <component
                      :is="getGroupCategoryMeta(draft.category).icon"
                      class="size-4"
                    />
                    <ChevronDown class="size-3 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  class="w-52"
                >
                  <DropdownMenuLabel>Kategorie</DropdownMenuLabel>
                  <DropdownMenuItem
                    v-for="cat in MATERIAL_GROUP_CATEGORIES"
                    :key="cat.key"
                    @select="setActiveCategory(cat.key)"
                  >
                    <component
                      :is="cat.icon"
                      class="size-4 text-muted-foreground"
                    />
                    <span class="flex-1">{{ cat.label }}</span>
                    <Check
                      v-if="draft.category === cat.key"
                      class="size-4"
                    />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <span
                v-else
                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground"
                :title="`Kategorie: ${activeCategoryMeta.label}`"
              >
                <component
                  :is="activeCategoryMeta.icon"
                  class="size-4"
                />
              </span>

              <!-- Name inline bearbeiten -->
              <div
                v-if="canEdit"
                class="inline-grid max-w-full min-w-0 items-center"
              >
                <span
                  aria-hidden="true"
                  class="invisible col-start-1 row-start-1 truncate px-1.5 text-lg font-semibold leading-7 whitespace-pre"
                >{{ draft.name || 'Gruppenname …' }}</span>
                <Input
                  v-model="draft.name"
                  aria-label="Gruppenname"
                  placeholder="Gruppenname …"
                  maxlength="150"
                  class="col-start-1 row-start-1 -ml-1.5 h-8 w-[calc(100%+0.75rem)] min-w-0 rounded-md border-transparent bg-transparent px-1.5 py-0 font-sans text-lg font-semibold leading-7 tracking-normal shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:bg-background focus-visible:shadow-xs md:h-8 md:text-lg dark:bg-transparent dark:focus-visible:bg-input/30"
                />
              </div>
              <h2
                v-else
                class="min-w-0 truncate text-lg font-semibold leading-7 text-foreground"
              >
                {{ activeGroup.name }}
              </h2>
            </div>

            <!-- Zentrierter Status -->
            <div class="flex items-center gap-1.5 md:justify-center md:justify-self-center">
              <Badge
                v-if="draft.isLocked"
                variant="secondary"
                class="text-muted-foreground"
              >
                <Lock />
                Gesperrt
              </Badge>

              <span
                v-else-if="activeSummary.issueCount === 0"
                class="inline-flex shrink-0 items-center gap-1.5 px-2 py-1 text-xs font-medium leading-4 text-muted-foreground"
              >
                <span
                  class="size-2 shrink-0 rounded-full"
                  :class="statusStyles[primaryDotStatus({ items: draft.items, isLocked: draft.isLocked })].dot"
                />
                {{ activeSummary.label }}
              </span>

              <Badge
                v-else
                size="sm"
                :class="activeSummary.severity === 'defect'
                  ? 'border-status-defect-border bg-status-defect text-status-defect-foreground'
                  : 'border-status-check-border bg-status-check text-status-check-foreground'"
              >
                <span
                  class="size-1.5 shrink-0 rounded-full"
                  :class="activeSummary.severity === 'defect' ? 'bg-status-defect-dot' : 'bg-status-check-dot'"
                />
                {{ activeSummary.label }}
              </Badge>
            </div>

            <!-- Ghost-Aktionen & Autosave-Status rechts -->
            <div class="flex shrink-0 items-center gap-1 md:justify-self-end">
              <template v-if="canEdit">
                <span
                  v-if="autosaveState.status === 'saving' || autosaveState.status === 'pending'"
                  role="status"
                  aria-live="polite"
                  class="mr-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                >
                  <LoaderCircle
                    v-if="autosaveState.status === 'saving'"
                    class="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  {{ autosaveState.status === 'saving' ? 'Speichert …' : 'Wird gespeichert …' }}
                </span>
                <span
                  v-else-if="autosaveState.status === 'saved'"
                  role="status"
                  aria-live="polite"
                  class="mr-2 inline-flex items-center gap-1.5 text-xs font-medium text-status-in-stock-foreground"
                >
                  <Check class="size-3.5" aria-hidden="true" />
                  Gespeichert
                </span>
                <span
                  v-else-if="autosaveState.status === 'invalid'"
                  role="status"
                  class="mr-2 inline-flex items-center gap-1.5 text-xs font-medium text-status-check-foreground"
                  :title="autosaveState.message"
                >
                  <AlertTriangle class="size-3.5" aria-hidden="true" />
                  Eingabe prüfen
                </span>

                <Button
                  v-if="!draft.isLocked"
                  variant="ghost"
                  size="sm"
                  class="text-muted-foreground hover:text-foreground"
                  :disabled="saving"
                  @click="openLockModal(activeGroup)"
                >
                  <Lock class="size-4" />
                  Sperren
                </Button>
                <Button
                  v-else
                  variant="ghost"
                  size="sm"
                  class="text-muted-foreground hover:text-foreground"
                  :disabled="saving"
                  @click="unlockGroup(activeGroup)"
                >
                  <LockOpen class="size-4" />
                  Entsperren
                </Button>
              </template>

              <span
                v-if="canEdit && canDelete"
                class="mx-1 h-4 w-px bg-border"
                aria-hidden="true"
              />

              <Tooltip v-if="canDelete">
                <TooltipTrigger as-child>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label="Gruppe archivieren"
                    :disabled="saving"
                    @click="requestArchive(activeGroup)"
                  >
                    <Trash2 class="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  Archivieren
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          <!-- Scrollbarer Inhalt mit sanftem Fade am oberen Rand -->
          <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            <ScrollArea class="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
              <div
                :key="activeGroup.id"
                class="mx-auto flex w-full max-w-4xl flex-col gap-8 px-1 pt-4 pb-10 md:px-10 md:pt-6 xl:px-16"
              >
                <!-- Konflikt-/Speicherfehler-Hinweis -->
                <div
                  v-if="conflict || autosaveState.status === 'conflict' || autosaveState.status === 'error'"
                  role="alert"
                  class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
                >
                  <span class="flex min-w-0 items-center gap-2 text-destructive">
                    <CircleAlert class="size-4 shrink-0" aria-hidden="true" />
                    <span>{{ autosaveState.message || 'Die Gruppe wurde zwischenzeitlich geändert. Automatisches Speichern ist pausiert.' }}</span>
                  </span>
                  <Button
                    v-if="activeGroup"
                    variant="outline"
                    size="sm"
                    :disabled="saving"
                    @click="acceptCurrentRevision"
                  >
                    Aktuellen Stand übernehmen
                  </Button>
                </div>

                <!-- Sperrgrund -->
                <p
                  v-if="draft.isLocked && draft.lockReason"
                  class="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground"
                >
                  <span class="font-medium text-foreground">Sperrgrund:</span>
                  {{ draft.lockReason }}
                </p>

                <!-- Angepinnte Hinweise ganz oben -->
                <MaterialPinnedNotes
                  :entries="pinnedEntries"
                  clickable-sources
                  @toggle-pin="liveLogbookRef?.togglePin($event)"
                  @resolve-entry="liveLogbookRef?.resolveEntry($event)"
                  @source-click="(entry) => { if (entry.sourceId) openCatalogMaterialById(Number(entry.sourceId)) }"
                />

                <!-- 1. Material-Liste (Hauptfokus) -->
                <section class="flex flex-col gap-2.5">
                  <div class="grid grid-cols-[minmax(0,1fr)_88px_148px] items-center gap-2.5 text-sm font-medium leading-5 text-muted-foreground">
                    <div class="flex items-center gap-1.5">
                      <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                        Material
                      </h3>
                      <Tooltip>
                        <TooltipTrigger as-child>
                          <button
                            type="button"
                            class="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label="Hinweis zu Mengen und Status"
                          >
                            <Info class="size-3.5" aria-hidden="true" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="right" class="max-w-xs">
                          Die Mengen sind Soll-Zuordnungen, keine Reservierungen. Der Status berücksichtigt die direkt zugeordneten Materialdatensätze.
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <span>Menge</span>
                    <span>Status</span>
                  </div>

                  <DraggableRowList
                    v-if="draggableItems.length > 0"
                    :items="draggableItems"
                    grid-class="grid grid-cols-[minmax(0,1fr)_88px_148px] items-center gap-2.5"
                    row-label="Material verschieben"
                    :disabled="!canEdit"
                    @move="moveItemRow"
                  >
                    <template #row="{ item }">
                      <!-- Material Name (einzeilig, bündig zu Menge & Status) -->
                      <div
                        :class="cn(
                          'flex h-9 min-w-0 items-center justify-between gap-2 rounded-md border border-border bg-background pr-3 shadow-xs transition-colors hover:border-ring/40',
                          lookup.get(item.materialId) ? 'pl-1.5' : 'pl-3',
                        )"
                        :title="rowMetaTitle(item.materialId)"
                      >
                        <div class="flex min-w-0 flex-1 items-center gap-2">
                          <span
                            v-if="lookup.get(item.materialId)"
                            class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground"
                          >
                            <MaterialIcons
                              :icon="resolveMaterialIcon(lookup.get(item.materialId)!)"
                              class="size-3.5"
                            />
                          </span>
                          <button
                            v-if="lookup.has(item.materialId)"
                            type="button"
                            class="min-w-0 flex-1 cursor-pointer truncate text-left text-sm text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            @click="openCatalogMaterialById(item.materialId)"
                          >
                            {{ lookup.get(item.materialId)?.name }}
                          </button>
                          <span
                            v-else
                            class="min-w-0 flex-1 truncate text-sm text-foreground"
                          >
                            Material #{{ item.materialId }}
                          </span>
                        </div>
                        <Badge
                          v-if="rowShortage(item.materialId, item.amount)"
                          variant="secondary"
                          size="sm"
                          class="shrink-0"
                        >
                          Fehlmenge
                        </Badge>
                      </div>

                      <!-- Menge -->
                      <Input
                        :model-value="item.amount"
                        type="number"
                        min="1"
                        :readonly="!canEdit || !!lookup.get(item.materialId)?.archived || !lookup.has(item.materialId)"
                        :aria-label="`Sollmenge für ${lookup.get(item.materialId)?.name ?? `Material #${item.materialId}`}`"
                        class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        @update:model-value="(val) => updateItemAmount(item.materialId, val)"
                      />

                      <!-- Status -->
                      <div
                        :class="cn(
                          'flex h-9 min-w-0 items-center gap-2 rounded-md border px-3 text-sm font-medium',
                          !lookup.get(item.materialId) || lookup.get(item.materialId)?.archived
                            ? 'border-border bg-muted/30 text-muted-foreground'
                            : lookup.get(item.materialId)!.status === 'Im Lager'
                              ? 'border-border bg-muted/30 text-foreground'
                              : statusStyles[lookup.get(item.materialId)!.status].badge,
                        )"
                      >
                        <template v-if="lookup.get(item.materialId)?.archived">
                          <span class="truncate">Archiviert</span>
                        </template>
                        <template v-else-if="lookup.get(item.materialId)">
                          <span
                            class="size-2 shrink-0 rounded-full"
                            :class="statusStyles[lookup.get(item.materialId)!.status].dot"
                          />
                          <span class="truncate">{{ lookup.get(item.materialId)!.status }}</span>
                        </template>
                        <span v-else>—</span>
                      </div>

                      <!-- Entfernen -->
                      <RowRemoveButton
                        v-if="canEdit"
                        :label="`${lookup.get(item.materialId)?.name ?? 'Material'} entfernen`"
                        class="absolute top-1/2 -right-7 -translate-y-1/2"
                        @click="removeItemById(item.materialId)"
                      />
                    </template>

                    <template #ghost="{ item }">
                      <div
                        :class="cn(
                          'flex h-9 min-w-0 items-center gap-2 rounded-md border border-border bg-background pr-3 text-sm',
                          lookup.get(item.materialId) ? 'pl-1.5' : 'pl-3',
                        )"
                      >
                        <span
                          v-if="lookup.get(item.materialId)"
                          class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground"
                        >
                          <MaterialIcons
                            :icon="resolveMaterialIcon(lookup.get(item.materialId)!)"
                            class="size-3.5"
                          />
                        </span>
                        <span class="truncate">{{ lookup.get(item.materialId)?.name ?? `Material #${item.materialId}` }}</span>
                      </div>
                      <Input
                        :model-value="item.amount"
                        type="number"
                        readonly
                        tabindex="-1"
                        class="text-right tabular-nums"
                      />
                      <div class="flex h-9 min-w-0 items-center gap-2 rounded-md border border-border bg-muted/30 px-3 text-sm font-medium">
                        <span class="truncate">{{ lookup.get(item.materialId)?.status ?? '—' }}</span>
                      </div>
                    </template>
                  </DraggableRowList>

                  <EmptyState
                    v-else
                    compact
                    title="Noch keine Materialien"
                    description="Füge bestehende Materialien aus dem Bestand hinzu."
                  />

                  <!-- Inline Material-Picker Popover -->
                  <div
                    v-if="canEdit"
                    class="flex items-center gap-2 pt-1"
                  >
                    <Popover v-model:open="addPickerOpen">
                      <PopoverTrigger as-child>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          class="w-fit"
                          :disabled="draft.items.length >= 250 || saving"
                        >
                          <Plus class="size-4" />
                          Material hinzufügen
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="start"
                        :side-offset="6"
                        class="w-[380px] max-w-[calc(100vw-2rem)] overflow-hidden p-0"
                        @open-auto-focus.prevent
                      >
                        <div class="border-b border-border p-1.5">
                          <SearchInput
                            ref="catalogSearchRef"
                            v-model="catalogSearch"
                            variant="subtle"
                            :completion-suffix="catalogCompletionSuffix"
                            :show-enter-hint="Boolean(catalogCompletionSuffix) || highlightedMaterialIndex >= 0"
                            placeholder="Material suchen …"
                            aria-label="Material im Bestand suchen"
                            @keydown="handleCatalogSearchKeydown"
                          />
                        </div>
                        <MenuScrollContainer max-height="260px">
                          <template v-if="visibleMaterials.length > 0">
                            <button
                              v-for="(catItem, index) in visibleMaterials"
                              :key="catItem.id"
                              type="button"
                              :class="cn(
                                'flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground',
                                highlightedMaterialIndex === index && 'bg-accent text-accent-foreground',
                              )"
                              @pointermove="highlightedMaterialIndex = index"
                              @click="addMaterialById(catItem.id)"
                            >
                              <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                                <MaterialIcons
                                  :icon="resolveMaterialIcon(catItem)"
                                  class="size-3.5"
                                />
                              </span>
                              <span class="flex min-w-0 flex-1 flex-col">
                                <span class="truncate text-sm font-medium text-foreground">
                                  {{ catItem.name }}
                                </span>
                                <span class="truncate text-xs leading-4 text-muted-foreground tabular-nums">
                                  {{ catItem.inventoryNumber ?? `#${catItem.id}` }} · {{ catItem.location }}
                                </span>
                              </span>
                              <MaterialStatusBadge
                                :status="catItem.status"
                                class="shrink-0"
                              />
                              <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {{ catItem.quantity }} Stk.
                              </span>
                            </button>
                            <p
                              v-if="availableMaterials.length > 100"
                              class="px-3 py-2 text-center text-xs text-muted-foreground"
                            >
                              Die ersten 100 Treffer werden angezeigt. Verfeinere die Suche.
                            </p>
                          </template>
                          <p
                            v-else
                            class="px-3 py-4 text-center text-xs text-muted-foreground"
                          >
                            Kein passendes Material im Bestand gefunden.
                          </p>
                        </MenuScrollContainer>
                      </PopoverContent>
                    </Popover>
                  </div>
                </section>

                <!-- 2. Geplante Buchungen -->
                <section>
                  <MaterialGroupBookingsPanel
                    :group-id="activeGroup.id"
                  />
                </section>

                <!-- 3. Live-Logbuch & Änderungsverlauf -->
                <section class="pt-2">
                  <MaterialGroupLiveLogbook
                    ref="liveLogbookRef"
                    :group-id="activeGroup.id"
                    :logs-refresh-key="logsRefreshKey"
                    :history-refresh-key="historyRefreshKey"
                    :show-pinned="false"
                    :clickable-sources="true"
                    @update:pinned="pinnedEntries = $event"
                    @source-click="openCatalogMaterialById"
                    @material-status-changed="reload({ silent: true })"
                  />
                </section>
              </div>
            </ScrollArea>
            <div
              class="pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-gradient-to-b from-background to-transparent"
              aria-hidden="true"
            />
          </div>
        </template>

        <!-- Keine Gruppe ausgewählt -->
        <div
          v-else
          class="flex flex-1 items-center justify-center p-8"
        >
          <EmptyState
            title="Keine Gruppe ausgewählt"
            description="Wähle links eine Materialgruppe aus oder erstelle eine neue Gruppe."
          >
            <template #media>
              <div class="flex size-12 items-center justify-center rounded-xl bg-muted text-foreground">
                <Package class="size-6" />
              </div>
            </template>
            <template
              v-if="canCreate"
              #action
            >
              <Button
                size="sm"
                :disabled="saving || state.status !== 'ready'"
                @click="openCreateModal"
              >
                <Plus class="size-4" />
                Neue Gruppe
              </Button>
            </template>
          </EmptyState>
        </div>
      </section>
    </div>

    <!-- Modal: Neue Materialgruppe anlegen -->
    <AppModal
      v-model:open="createModalOpen"
      title="Materialgruppe anlegen"
      description="Erstelle eine neue Gruppe. Materialien kannst du direkt im Anschluss hinzufügen."
      size="sm"
      save-label="Anlegen"
      :loading="creating"
      :disabled="!canCreateSubmit"
      @save="submitCreateGroup"
    >
      <form
        class="flex flex-col gap-4"
        @submit.prevent="submitCreateGroup"
      >
        <p
          v-if="createError"
          role="alert"
          class="text-sm text-destructive"
        >
          {{ createError }}
        </p>
        <div class="flex flex-col gap-2">
          <Label for="create-group-name">Gruppenname</Label>
          <Input
            id="create-group-name"
            v-model="createDraft.name"
            maxlength="150"
            placeholder="z. B. Jurte 1"
            :disabled="creating"
          />
        </div>
        <div class="flex flex-col gap-2">
          <Label for="create-group-category">Kategorie</Label>
          <Select
            v-model="createDraft.category"
            :disabled="creating"
          >
            <SelectTrigger id="create-group-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="cat in MATERIAL_GROUP_CATEGORIES"
                :key="cat.key"
                :value="cat.key"
              >
                {{ cat.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </form>
    </AppModal>

    <!-- Modal: Gruppe sperren -->
    <AppModal
      v-model:open="lockModalOpen"
      title="Materialgruppe sperren"
      :description="lockTargetGroup ? `Sperre „${lockTargetGroup.name}“, damit sie vorerst nicht in Aktionsplanungen verplant wird.` : ''"
      save-label="Gruppe sperren"
      size="sm"
      :loading="lockingSaving"
      @save="confirmLockGroup"
    >
      <form
        class="flex flex-col gap-2"
        @submit.prevent="confirmLockGroup"
      >
        <Label for="live-group-lock-reason">Grund (optional)</Label>
        <Textarea
          id="live-group-lock-reason"
          v-model="lockReasonInput"
          maxlength="255"
          placeholder="z. B. Defektes Abspannseil – wartet auf Ersatzteil"
          rows="3"
        />
      </form>
    </AppModal>

    <!-- Archivieren bestätigen -->
    <ConfirmDialog
      v-model:open="deleteOpen"
      title="Materialgruppe archivieren"
      :description="`Die Gruppe „${deleteTarget?.name ?? ''}“ wird archiviert. Alle Materialdatensätze und Bestände bleiben erhalten.`"
      confirm-label="Archivieren"
      @confirm="confirmArchive"
    />

    <!-- Mobile: Suche und Filter unten -->
    <MobileSearchFilterBar
      v-if="contextKey && state.status === 'ready' && !mobileFilterOpen && !createModalOpen && !lockModalOpen && !deleteOpen && !itemDrawerOpen"
      v-model="search"
      v-model:focused="mobileSearchFocused"
      placeholder="Gruppe suchen…"
      aria-label="Materialgruppen suchen"
      :filter-count="statusFilter === 'all' ? 0 : 1"
      collapsible
      @filter-click="mobileFilterOpen = true"
    />

    <MobileFilterModal
      v-model:open="mobileFilterOpen"
      :groups="mobileFilterGroups"
      description="Materialgruppen nach Zustand filtern"
      :submit-label="`${filteredGroups.length} ${filteredGroups.length === 1 ? 'Gruppe' : 'Gruppen'} anzeigen`"
      @toggle="handleGroupFilterToggle"
      @reset="statusFilter = 'all'"
    />

    <!-- Einzelmaterial-Details (Deep-Link aus Material-Badge oder Zeile) -->
    <MaterialDetailsDrawer
      v-model:open="itemDrawerOpen"
      :material="drawerMaterial"
      read-only
      @material-status-changed="handleDrawerMaterialStatusChanged"
    />
  </PageHeader>
</template>
