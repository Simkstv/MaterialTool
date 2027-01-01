<script setup lang="ts">
import { formatDateDe } from '@/lib/format'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import {
  Check,
  ChevronDown,
  ChevronRight,
  LoaderCircle,
  Lock,
  LockOpen,
  Package,
  Plus,
  Trash2,
} from '@lucide/vue'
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import { useCurrentUser } from '@/composables/useCurrentUser'
import MaterialDetailsDrawer from './MaterialDetailsDrawer.vue'
import MaterialIcons, { type MaterialIconName } from './MaterialIcons.vue'
import MaterialPinnedNotes from './MaterialPinnedNotes.vue'
import MaterialStatusBadge from './MaterialStatusBadge.vue'
import MaterialTimelineLog, { type AddLogEntryPayload } from './MaterialTimelineLog.vue'
import { isEntryPinned, resolveMaterialIcon, type Material, type MaterialLogEntry, statusStyles } from './materialConfig'
import {
  INITIAL_MATERIAL_CATALOG,
  INITIAL_MATERIAL_GROUPS,
  MATERIAL_GROUP_CATEGORIES,
  computeGroupStatusSummary,
  createEmptyGroupItem,
  getGroupCategoryMeta,
  type MaterialGroup,
  type MaterialGroupCatalogItem,
  type MaterialGroupItem,
} from './materialGroupsConfig'

type GroupFilter = 'all' | 'issues' | 'locked' | 'booked' | 'free'

const catalog = useScopedFeatureState<MaterialGroupCatalogItem[]>(
  'material-group-catalog', () => structuredClone(INITIAL_MATERIAL_CATALOG),
)

const groups = useScopedFeatureState<MaterialGroup[]>(
  'material-groups', () => structuredClone(INITIAL_MATERIAL_GROUPS),
)

const { user: currentUser } = useCurrentUser()
const currentUserName = computed(() =>
  currentUser.value.firstName?.trim() || 'Frontend Developer',
)
const timelineLogRef = ref<InstanceType<typeof MaterialTimelineLog> | null>(null)

const route = useRoute()

function findGroupFromQuery(queryValue: unknown): MaterialGroup | null {
  if (typeof queryValue !== 'string') return null
  const needle = queryValue.trim().toLowerCase()
  if (!needle) return null
  return groups.value.find(
    g => g.id.toLowerCase() === needle || g.name.trim().toLowerCase() === needle,
  ) ?? null
}

const initialQueryGroup = findGroupFromQuery(route.query.group)
const selectedGroupId = ref<string | null>(initialQueryGroup?.id ?? groups.value[0]?.id ?? null)
const search = ref('')
const statusFilter = ref<GroupFilter>('all')
const mobileSearchFocused = ref(false)
const mobileFilterOpen = ref(false)

const deleteDialogOpen = ref(false)
const lockModalOpen = ref(false)
const lockReasonInput = ref('')
const pendingActionGroupId = ref<string | null>(null)
const groupNameInputRef = ref<{ $el?: HTMLElement } | HTMLInputElement | null>(null)

const pendingActionGroup = computed<MaterialGroup | null>(() => {
  if (pendingActionGroupId.value) {
    return groups.value.find(g => g.id === pendingActionGroupId.value) ?? activeGroup.value
  }
  return activeGroup.value
})

// Live auto-save feedback (matching PlanerBlockDrawer)
const saveState = ref<'idle' | 'saving' | 'saved'>('idle')
let saveTimer: ReturnType<typeof setTimeout> | null = null
let savedResetTimer: ReturnType<typeof setTimeout> | null = null

function triggerAutoSave() {
  if (saveTimer) clearTimeout(saveTimer)
  if (savedResetTimer) clearTimeout(savedResetTimer)
  saveState.value = 'saving'
  // TODO(backend): Änderungen an der Gruppe per API speichern
  saveTimer = setTimeout(() => {
    saveTimer = null
    saveState.value = 'saved'
    savedResetTimer = setTimeout(() => {
      savedResetTimer = null
      saveState.value = 'idle'
    }, 1800)
  }, 200)
}

onBeforeUnmount(() => {
  if (saveTimer) clearTimeout(saveTimer)
  if (savedResetTimer) clearTimeout(savedResetTimer)
})

const filterLabels: Record<Exclude<GroupFilter, 'all'>, string> = {
  issues: 'Mit Mängeln',
  locked: 'Gesperrt',
  booked: 'Gebucht',
  free: 'Frei',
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

function handleGroupFilterToggle({ value }: { groupKey: string, value: string }) {
  const next = value as Exclude<GroupFilter, 'all'>
  statusFilter.value = statusFilter.value === next ? 'all' : next
}

function countUpcomingBookings(group: MaterialGroup): number {
  return group.bookings.filter(b => !b.isPast).length
}

function matchesStatusFilter(group: MaterialGroup, filter: GroupFilter): boolean {
  if (filter === 'issues') return computeGroupStatusSummary(group).issueCount > 0
  if (filter === 'locked') return Boolean(group.isLocked)
  if (filter === 'booked') return countUpcomingBookings(group) > 0
  if (filter === 'free') return countUpcomingBookings(group) === 0
  return true
}

const searchedGroups = computed(() => {
  const q = search.value.trim()
  if (!q) return groups.value
  return groups.value.filter(group => matchesFuzzyQuery(q, [
    group.name,
    getGroupCategoryMeta(group.category).label,
    ...group.items.map(item => item.name),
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

const groupedSections = computed(() => {
  return MATERIAL_GROUP_CATEGORIES
    .map((meta) => {
      const items = filteredGroups.value.filter(g => g.category === meta.key)
      return { meta, items }
    })
    .filter(section => section.items.length > 0)
})

const activeGroup = computed<MaterialGroup | null>(() =>
  groups.value.find(g => g.id === selectedGroupId.value) ?? null,
)

const activeCategoryMeta = computed(() =>
  activeGroup.value ? getGroupCategoryMeta(activeGroup.value.category) : null,
)

const activeSummary = computed(() =>
  activeGroup.value ? computeGroupStatusSummary(activeGroup.value) : null,
)

const upcomingBookings = computed(() =>
  (activeGroup.value?.bookings ?? []).filter(b => !b.isPast),
)

const pastBookings = computed(() =>
  (activeGroup.value?.bookings ?? []).filter(b => Boolean(b.isPast)),
)

const activeLogEntries = computed<MaterialLogEntry[]>(() => {
  const group = activeGroup.value
  if (!group) return []

  const groupEntries = group.logEntries ?? []
  const pastBookingEntries: MaterialLogEntry[] = pastBookings.value.map(booking => ({
    id: `grp-booking-${booking.id}`,
    type: 'note',
    date: booking.dateRange,
    timestamp: booking.timestamp,
    title: 'Hinweis',
    text: booking.returnNote
      ? `Aktion „${booking.actionName}“ (${booking.dateRange}): ${booking.returnNote}`
      : `Für Aktion „${booking.actionName}“ (${booking.dateRange}) eingeplant.`,
    readonly: true,
  }))

  return [...groupEntries, ...pastBookingEntries]
})

const pinnedLogEntries = computed<MaterialLogEntry[]>(() =>
  activeLogEntries.value.filter(isEntryPinned),
)

const itemDrawerOpen = ref(false)
const drawerMaterial = ref<Material | null>(null)

const ENTRY_TYPE_TITLES: Record<AddLogEntryPayload['type'], string> = {
  note: 'Notiz',
  checked: 'Geprüft & OK',
  damage: 'Mangel',
}

function formatTodayShortDe(): string {
  return formatDateDe(new Date(), { day: '2-digit', month: 'short' })
}

function handleAddGroupEntry(payload: AddLogEntryPayload) {
  if (!activeGroup.value) return
  if (!activeGroup.value.logEntries) {
    activeGroup.value.logEntries = []
  }
  const now = new Date()
  const entry: MaterialLogEntry = {
    id: `grp-${payload.type}-${Date.now()}`,
    type: payload.type,
    date: formatTodayShortDe(),
    timestamp: now.toISOString(),
    title: payload.title ?? ENTRY_TYPE_TITLES[payload.type],
    text: payload.text,
    author: currentUserName.value,
    photoUrl: payload.photoUrl ?? null,
    photoName: payload.photoName ?? null,
  }
  activeGroup.value.logEntries.unshift(entry)
  triggerAutoSave()
  toast.success(`${entry.title} im Logbuch gespeichert.`)
}

function handleToggleGroupPin(entry: MaterialLogEntry) {
  const target = activeGroup.value?.logEntries?.find(e => e.id === entry.id)
  if (!target) return
  target.pinned = !isEntryPinned(target)
  triggerAutoSave()
  toast.success(target.pinned ? 'Hinweis angepinnt.' : 'Hinweis gelöst.')
}

function handleResolveGroupEntry(entry: MaterialLogEntry) {
  if (!activeGroup.value?.logEntries) return
  const target = activeGroup.value.logEntries.find(e => e.id === entry.id)
  if (!target || target.resolved) return
  const now = new Date()
  target.resolved = true
  target.pinned = false
  target.resolvedAt = now.toISOString()
  target.resolvedBy = currentUserName.value

  activeGroup.value.logEntries.unshift({
    id: `grp-resolved-${Date.now()}`,
    type: 'checked',
    date: formatTodayShortDe(),
    timestamp: now.toISOString(),
    title: `${entry.title} behoben`,
    author: currentUserName.value,
    sourceLabel: entry.sourceLabel,
    sourceId: entry.sourceId,
    readonly: true,
  })
  triggerAutoSave()
  toast.success('Mangel als behoben markiert.')
}

function handleSourceClick(entry: MaterialLogEntry) {
  if (!entry.sourceLabel) return
  const catalogMatch = entry.sourceId
    ? catalog.value.find(c => c.id === entry.sourceId)
    : catalog.value.find(c => c.name === entry.sourceLabel)
  const groupItemMatch = activeGroup.value?.items.find(
    i => (entry.sourceId && i.catalogId === entry.sourceId) || i.name === entry.sourceLabel,
  )

  const numericId = catalogMatch
    ? Math.max(1, catalog.value.indexOf(catalogMatch) + 1)
    : 999

  drawerMaterial.value = {
    id: numericId,
    name: catalogMatch?.name ?? entry.sourceLabel,
    quantity: groupItemMatch?.amount ?? catalogMatch?.stockCount ?? 1,
    targetQuantity: catalogMatch?.stockCount ?? groupItemMatch?.amount ?? 1,
    belongsTo: activeGroup.value?.name,
    category: catalogMatch?.category ?? activeGroup.value?.category ?? 'sonstiges',
    location: catalogMatch?.location ?? 'Materialkeller',
    status: groupItemMatch?.status ?? catalogMatch?.status ?? 'Im Lager',
    inventoryNumber: catalogMatch?.inventoryNumber,
    logEntries: activeGroup.value?.logEntries
      ?.filter(e => e.sourceLabel === entry.sourceLabel)
      .map(e => ({ ...e, sourceLabel: undefined, sourceId: undefined, readonly: false })),
  }
  itemDrawerOpen.value = true
}

function handleUpdateGroupNote(payload: { id: string; text: string }) {
  const target = activeGroup.value?.logEntries?.find(e => e.id === payload.id)
  if (!target || target.readonly || target.author !== currentUserName.value) return
  target.text = payload.text
  triggerAutoSave()
  toast.success('Kommentar aktualisiert.')
}

function handleDeleteGroupNote(entryId: string) {
  if (!activeGroup.value?.logEntries) return
  const target = activeGroup.value.logEntries.find(e => e.id === entryId)
  if (!target || target.readonly || target.author !== currentUserName.value) return
  activeGroup.value.logEntries = activeGroup.value.logEntries.filter(e => e.id !== entryId)
  triggerAutoSave()
  toast.success('Kommentar gelöscht.')
}

// Einklappbare Kategorie-Sektionen in der linken Liste
const collapsedCategories = ref<Record<string, boolean>>({})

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

watch(
  () => route.query.group,
  (queryValue) => {
    const match = findGroupFromQuery(queryValue)
    if (!match) return
    selectedGroupId.value = match.id
    setCategoryExpanded(match.category, true)
  },
  { immediate: true },
)

watch(activeGroup, (group) => {
  if (!group) return
  if (group.items.length === 0) {
    group.items.push(createEmptyGroupItem())
  }
  activeItemRowId.value = null
  highlightedCatalogIndex.value = -1
})

function selectGroup(id: string) {
  selectedGroupId.value = id
}

function getGroupMetaLine(group: MaterialGroup): string {
  const itemCount = group.items.filter(i => i.name.trim().length > 0).length
  const itemLabel = itemCount === 1 ? '1 Item' : `${itemCount} Items`
  const upcomingCount = countUpcomingBookings(group)
  const bookingLabel = upcomingCount > 0
    ? `${upcomingCount}× gebucht`
    : 'Frei'
  return `${itemLabel} · ${bookingLabel}`
}

// ── Create / Delete ────────────────────────────────────
function focusGroupNameInput() {
  nextTick(() => {
    const raw = groupNameInputRef.value
    const el = raw instanceof HTMLInputElement
      ? raw
      : raw?.$el instanceof HTMLInputElement
        ? raw.$el
        : raw?.$el?.querySelector?.('input')
    el?.focus()
    el?.select?.()
  })
}

function handleCreateGroup() {
  const newGroup: MaterialGroup = {
    id: `group-${Date.now()}`,
    name: '',
    category: 'zelt',
    notesHtml: '',
    bookings: [],
    items: [createEmptyGroupItem()],
  }
  groups.value.push(newGroup)
  setCategoryExpanded(newGroup.category, true)
  selectedGroupId.value = newGroup.id
  focusGroupNameInput()
}

function handleGroupNameInput(event: Event) {
  if (!activeGroup.value) return
  activeGroup.value.name = (event.target as HTMLInputElement).value
  triggerAutoSave()
}

function setGroupCategory(category: MaterialGroup['category']) {
  if (!activeGroup.value || activeGroup.value.category === category) return
  activeGroup.value.category = category
  triggerAutoSave()
}

const deleteDescription = computed(() => {
  const group = pendingActionGroup.value
  if (!group) return ''
  if (group.bookings.length > 0) {
    const countLabel = group.bookings.length === 1 ? '1 Buchung' : `${group.bookings.length} Buchungen`
    return `Die Gruppe „${group.name}“ ist aktuell in ${countLabel} verplant und wird unwiderruflich gelöscht.`
  }
  return `Die Gruppe „${group.name}“ wird inkl. aller Kommentare und Material-Zuordnungen unwiderruflich gelöscht.`
})

function openDeleteDialog(target: MaterialGroup | null = activeGroup.value) {
  if (!target) return
  pendingActionGroupId.value = target.id
  deleteDialogOpen.value = true
}

function confirmDeleteGroup() {
  const group = pendingActionGroup.value
  if (!group) return
  const idx = groups.value.findIndex(g => g.id === group.id)
  const wasSelected = selectedGroupId.value === group.id
  groups.value = groups.value.filter(g => g.id !== group.id)
  deleteDialogOpen.value = false
  pendingActionGroupId.value = null
  if (wasSelected) {
    if (groups.value.length > 0) {
      const nextGroup = groups.value[Math.min(idx, groups.value.length - 1)]
      selectedGroupId.value = nextGroup?.id ?? null
    }
    else {
      selectedGroupId.value = null
    }
  }
  toast.success(`Gruppe „${group.name}“ gelöscht.`)
}

function handleBookingClick(actionName: string) {
  toast.info(`Buchung „${actionName}“ — Direktlink zur Aktionsplanung folgt.`)
}

function openLockModal(target: MaterialGroup | null = activeGroup.value) {
  if (!target) return
  pendingActionGroupId.value = target.id
  lockReasonInput.value = target.lockReason ?? ''
  lockModalOpen.value = true
}

function confirmLockGroup() {
  const target = pendingActionGroup.value
  if (!target) return
  const reason = lockReasonInput.value.trim() || undefined
  target.isLocked = true
  target.lockReason = reason
  if (!target.logEntries) {
    target.logEntries = []
  }
  const now = new Date()
  target.logEntries.unshift({
    id: `grp-lock-${Date.now()}`,
    type: 'note',
    date: formatTodayShortDe(),
    timestamp: now.toISOString(),
    title: 'Gruppe gesperrt',
    text: reason ? `Gruppe gesperrt: ${reason}` : 'Gruppe für Aktionsplanungen gesperrt.',
    author: currentUserName.value,
    readonly: true,
  })
  lockModalOpen.value = false
  pendingActionGroupId.value = null
  triggerAutoSave()
  toast.success(`Gruppe „${target.name}“ gesperrt.`)
}

function unlockGroup(target: MaterialGroup | null = activeGroup.value) {
  if (!target) return
  target.isLocked = false
  target.lockReason = undefined
  if (!target.logEntries) {
    target.logEntries = []
  }
  const now = new Date()
  target.logEntries.unshift({
    id: `grp-unlock-${Date.now()}`,
    type: 'checked',
    date: formatTodayShortDe(),
    timestamp: now.toISOString(),
    title: 'Gruppe entsperrt',
    text: 'Sperre für Aktionsplanungen aufgehoben.',
    author: currentUserName.value,
    readonly: true,
  })
  pendingActionGroupId.value = null
  triggerAutoSave()
  toast.success(`Sperre für „${target.name}“ aufgehoben.`)
}

// ── Material Autocomplete (matching PlanerBlockDrawer UX) ──
const activeItemRowId = ref<string | null>(null)
const highlightedCatalogIndex = ref(-1)
const isDraggingItem = ref(false)
const itemNameInputRefs = new Map<string, HTMLInputElement>()
const itemAmountInputRefs = new Map<string, HTMLInputElement>()
const itemAnchorRefs = new Map<string, HTMLElement>()

function setItemNameRef(id: string, el: unknown) {
  const input = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLInputElement | null)
  if (input instanceof HTMLInputElement) itemNameInputRefs.set(id, input)
  else itemNameInputRefs.delete(id)
}

function setItemAmountRef(id: string, el: unknown) {
  const input = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLInputElement | null)
  if (input instanceof HTMLInputElement) itemAmountInputRefs.set(id, input)
  else itemAmountInputRefs.delete(id)
}

function setItemAnchorRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) itemAnchorRefs.set(id, el)
  else itemAnchorRefs.delete(id)
}

const activeItemRow = computed(() =>
  (activeGroup.value?.items ?? []).find(i => i.id === activeItemRowId.value) ?? null,
)

const filteredCatalog = computed(() => {
  const q = (activeItemRow.value?.name ?? '').trim()
  if (!q) return catalog.value
  return catalog.value.filter(item =>
    matchesFuzzyQuery(q, [
      item.name,
      item.materialType,
      item.inventoryNumber,
      item.location,
      item.status,
    ]),
  )
})

function openSuggestions(rowId: string) {
  activeItemRowId.value = rowId
  highlightedCatalogIndex.value = -1
}

function closeSuggestions() {
  activeItemRowId.value = null
  highlightedCatalogIndex.value = -1
}

function focusItemAmount(rowId: string) {
  nextTick(() => {
    const input = itemAmountInputRefs.get(rowId)
    input?.focus()
    input?.select()
  })
}

function focusItemName(rowId: string) {
  nextTick(() => {
    itemNameInputRefs.get(rowId)?.focus()
  })
}

function selectCatalogItemForRow(row: MaterialGroupItem, item: MaterialGroupCatalogItem) {
  row.name = item.name
  row.catalogId = item.id
  row.status = item.status
  row.amount = Math.max(1, row.amount || 1)
  closeSuggestions()
  triggerAutoSave()
  focusItemAmount(row.id)
}

function handleItemNameInput(row: MaterialGroupItem) {
  if (row.catalogId) {
    const match = catalog.value.find(c => c.id === row.catalogId)
    if (!match || match.name !== row.name) {
      row.catalogId = undefined
      row.status = undefined
    }
  }
  openSuggestions(row.id)
  triggerAutoSave()
}

function getCatalogMeta(catalogId?: string): MaterialGroupCatalogItem | undefined {
  if (!catalogId) return undefined
  return catalog.value.find(c => c.id === catalogId)
}

function resolveGroupItemIcon(item: MaterialGroupItem): MaterialIconName | undefined {
  const meta = getCatalogMeta(item.catalogId)
  if (meta) return resolveMaterialIcon(meta)
  if (!item.name.trim()) return undefined
  return resolveMaterialIcon({
    name: item.name,
    category: activeGroup.value?.category ?? 'sonstiges',
  })
}

function getCompletionSuffix(row: MaterialGroupItem): string {
  if (activeItemRowId.value !== row.id || isDraggingItem.value) return ''
  const typed = row.name
  if (!typed.trim()) return ''
  const top = filteredCatalog.value.find(
    item => item.name.toLowerCase().startsWith(typed.toLowerCase()),
  )
  if (!top) return ''
  return top.name.slice(typed.length)
}

function handleItemNameKeydown(row: MaterialGroupItem, event: KeyboardEvent) {
  const list = filteredCatalog.value

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (activeItemRowId.value !== row.id) openSuggestions(row.id)
    if (list.length === 0) return
    highlightedCatalogIndex.value = (highlightedCatalogIndex.value + 1) % list.length
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (list.length === 0) return
    highlightedCatalogIndex.value = highlightedCatalogIndex.value <= 0
      ? list.length - 1
      : highlightedCatalogIndex.value - 1
    return
  }

  if (event.key === 'Escape' && activeItemRowId.value === row.id) {
    event.preventDefault()
    event.stopPropagation()
    closeSuggestions()
    return
  }

  if (event.key === 'Tab' && getCompletionSuffix(row)) {
    const top = list.find(item => item.name.toLowerCase().startsWith(row.name.toLowerCase()))
    if (top) {
      event.preventDefault()
      selectCatalogItemForRow(row, top)
    }
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    const highlighted = highlightedCatalogIndex.value >= 0 ? list[highlightedCatalogIndex.value] : undefined
    if (highlighted) {
      selectCatalogItemForRow(row, highlighted)
      return
    }
    const inlineMatch = row.name.trim()
      ? list.find(item => item.name.toLowerCase().startsWith(row.name.toLowerCase()))
      : undefined
    if (inlineMatch) {
      selectCatalogItemForRow(row, inlineMatch)
      return
    }
    closeSuggestions()
    focusItemAmount(row.id)
  }
}

function addItemRow() {
  if (!activeGroup.value) return
  const next = createEmptyGroupItem()
  activeGroup.value.items.push(next)
  triggerAutoSave()
  focusItemName(next.id)
}

function handleItemAmountEnter(index: number) {
  if (!activeGroup.value) return
  const nextRow = activeGroup.value.items[index + 1]
  if (nextRow) {
    focusItemName(nextRow.id)
    return
  }
  addItemRow()
}

function updateItemAmount(row: MaterialGroupItem, raw: string | number) {
  row.amount = Math.max(1, Number.parseInt(String(raw), 10) || 1)
  triggerAutoSave()
}

function removeItemRow(id: string) {
  if (!activeGroup.value) return
  const remaining = activeGroup.value.items.filter(i => i.id !== id)
  activeGroup.value.items = remaining.length > 0 ? remaining : [createEmptyGroupItem()]
  triggerAutoSave()
}

function moveItemRow(fromIndex: number, toIndex: number) {
  if (!activeGroup.value) return
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return
  if (fromIndex >= activeGroup.value.items.length || toIndex >= activeGroup.value.items.length) return
  const [moved] = activeGroup.value.items.splice(fromIndex, 1)
  if (!moved) return
  activeGroup.value.items.splice(toIndex, 0, moved)
  triggerAutoSave()
}
</script>

<template>
  <PageHeader
    title="Materialgruppen"
    :show-tab-nav="false"
  >
    <template #actions>
      <Button
        size="sm"
        @click="handleCreateGroup"
      >
        <Plus class="size-4" />
        Neue Gruppe
      </Button>
    </template>

    <!-- Master-Detail Container (links 16px Padding vom Layout, rechts & unten bis an den Bildschirmrand) -->
    <div class="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-background max-md:pb-20 md:-mr-4 md:-mb-4 md:pt-4">
      <!-- Linke Spalte: Kategorisierte Gruppen-Liste -->
      <aside class="flex min-h-0 w-[300px] shrink-0 flex-col border-r border-border bg-background">
        <!-- Suche & Filter (32px, bündig mit vertikalem Trenner & rechtem Header) -->
        <div class="hidden shrink-0 items-center gap-2 pr-4 pb-4 md:flex">
          <SearchInput
            v-model="search"
            placeholder="Suche nach Gruppe"
            aria-label="Suche nach Gruppe"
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

        <!-- Scrollbare Liste mit sanftem Fade am oberen Rand -->
        <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <ScrollArea class="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
            <div class="flex flex-col gap-3 pt-1 pr-4 pb-6">
            <template v-if="groupedSections.length > 0">
              <Collapsible
                v-for="section in groupedSections"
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
                        :class="cn(
                          'group flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          selectedGroupId === group.id
                            ? 'bg-secondary'
                            : 'hover:bg-muted/60',
                        )"
                        @click="selectGroup(group.id)"
                      >
                        <div class="flex min-w-0 items-center gap-2.5">
                          <span
                            :class="cn(
                              'flex size-[30px] shrink-0 items-center justify-center rounded-md border text-foreground transition-colors',
                              selectedGroupId === group.id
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
                                selectedGroupId === group.id ? 'font-semibold' : 'font-medium',
                              )"
                            >
                              {{ group.name.trim() || 'Neue Gruppe' }}
                            </span>
                            <span class="truncate text-xs leading-4 text-muted-foreground">
                              {{ getGroupMetaLine(group) }}
                            </span>
                          </div>
                        </div>

                        <!-- Status-Indikatoren (Gesperrt / Problem-Zähler) -->
                        <div class="flex shrink-0 items-center gap-1.5">
                          <span
                            v-if="group.isLocked"
                            class="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
                            :title="group.lockReason ? `Gesperrt: ${group.lockReason}` : 'Gesperrt'"
                          >
                            <Lock class="size-3" />
                          </span>

                          <Badge
                            v-if="computeGroupStatusSummary(group).issueCount > 0"
                            size="sm"
                            :class="cn(
                              'shrink-0',
                              computeGroupStatusSummary(group).issueSeverity === 'defect'
                                ? 'border-status-defect-border bg-status-defect text-status-defect-foreground'
                                : 'border-status-check-border bg-status-check text-status-check-foreground',
                            )"
                            :title="`${computeGroupStatusSummary(group).issueCount} Material-Hinweis(e)`"
                          >
                            <span
                              :class="cn(
                                'size-1.5 shrink-0 rounded-full',
                                computeGroupStatusSummary(group).issueSeverity === 'defect'
                                  ? 'bg-status-defect-dot'
                                  : 'bg-status-check-dot',
                              )"
                            />
                            {{ computeGroupStatusSummary(group).issueCount }}
                          </Badge>
                        </div>
                      </button>
                    </ContextMenuTrigger>

                    <ContextMenuContent>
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
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        variant="destructive"
                        @select="openDeleteDialog(group)"
                      >
                        <Trash2 />
                        Gruppe löschen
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
          <!-- Gruppen-Header (bündig mit Suchleiste & vertikalem Trenner, 3-Spalten: Titel | Status | Aktionen) -->
          <div class="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 pb-4">
            <div class="flex min-w-0 items-center gap-2.5 justify-self-start">
              <!-- Kategorie inline wechseln (klar als Picker erkennbar) -->
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <button
                    type="button"
                    aria-label="Kategorie ändern"
                    :title="`Kategorie: ${activeCategoryMeta.label}`"
                    class="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-transparent bg-secondary px-2 text-foreground transition-colors hover:border-border hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <component
                      :is="activeCategoryMeta.icon"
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
                    @select="setGroupCategory(cat.key)"
                  >
                    <component
                      :is="cat.icon"
                      class="size-4 text-muted-foreground"
                    />
                    <span class="flex-1">{{ cat.label }}</span>
                    <Check
                      v-if="activeGroup.category === cat.key"
                      class="size-4"
                    />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <!-- Name inline bearbeiten (auto-sizing ohne tote Lücke) -->
              <div class="inline-grid max-w-full min-w-0 items-center">
                <span
                  aria-hidden="true"
                  class="invisible col-start-1 row-start-1 truncate px-1.5 text-lg font-semibold leading-7 whitespace-pre"
                >{{ activeGroup.name || 'Gruppenname …' }}</span>
                <Input
                  ref="groupNameInputRef"
                  :model-value="activeGroup.name"
                  aria-label="Gruppenname"
                  placeholder="Gruppenname …"
                  class="col-start-1 row-start-1 -ml-1.5 h-8 w-[calc(100%+0.75rem)] min-w-0 rounded-md border-transparent bg-transparent px-1.5 py-0 font-sans text-lg font-semibold leading-7 tracking-normal shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:bg-background focus-visible:shadow-xs md:h-8 md:text-lg dark:bg-transparent dark:focus-visible:bg-input/30"
                  @input="handleGroupNameInput"
                />
              </div>
            </div>

            <!-- Zentrierter Status (Gesperrt bzw. ruhiger Status-Punkt ohne offene Mängel) -->
            <div class="flex items-center justify-center gap-1.5 justify-self-center">
              <Badge
                v-if="activeGroup.isLocked"
                variant="secondary"
                class="text-muted-foreground"
              >
                <Lock />
                Gesperrt
              </Badge>

              <span
                v-if="!activeGroup.isLocked && activeSummary.issueCount === 0"
                class="inline-flex shrink-0 items-center gap-1.5 px-2 py-1 text-xs font-medium leading-4 text-muted-foreground"
              >
                <span
                  class="size-2 shrink-0 rounded-full"
                  :class="statusStyles[activeSummary.primaryStatus].dot"
                />
                {{ activeSummary.primaryStatus }}
              </span>
            </div>

            <!-- Einheitliche Ghost-Aktionen rechts (Trenner vor Löschen) -->
            <div class="flex shrink-0 items-center gap-1 justify-self-end">
              <span
                v-if="saveState !== 'idle'"
                role="status"
                aria-live="polite"
                class="mr-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              >
                <LoaderCircle
                  v-if="saveState === 'saving'"
                  class="size-3.5 animate-spin"
                  aria-hidden="true"
                />
                <Check
                  v-else
                  class="size-3.5"
                  aria-hidden="true"
                />
                {{ saveState === 'saving' ? 'Speichert …' : 'Gespeichert' }}
              </span>

              <Button
                v-if="!activeGroup.isLocked"
                variant="ghost"
                size="sm"
                class="text-muted-foreground hover:text-foreground"
                @click="openLockModal()"
              >
                <Lock class="size-4" />
                Sperren
              </Button>
              <Button
                v-else
                variant="ghost"
                size="sm"
                class="text-muted-foreground hover:text-foreground"
                @click="unlockGroup()"
              >
                <LockOpen class="size-4" />
                Entsperren
              </Button>

              <span
                class="mx-1 h-4 w-px bg-border"
                aria-hidden="true"
              />

              <Tooltip>
                <TooltipTrigger as-child>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label="Gruppe löschen"
                    @click="openDeleteDialog()"
                  >
                    <Trash2 class="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  Löschen
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          <!-- Scrollbarer Inhalt mit sanftem Fade am oberen Rand -->
          <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            <ScrollArea class="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
              <div
                :key="activeGroup.id"
                class="mx-auto flex w-full max-w-4xl flex-col gap-8 px-10 pt-6 pb-10 xl:px-16"
              >
              <!-- Angepinnte Hinweise ganz oben (sofort ohne Scrollen sichtbar) -->
              <MaterialPinnedNotes
                :entries="pinnedLogEntries"
                clickable-sources
                @toggle-pin="handleToggleGroupPin"
                @resolve-entry="handleResolveGroupEntry"
                @source-click="handleSourceClick"
              />

              <!-- 1. Material-Liste (Hauptfokus) mit Autocomplete & Status -->
              <section class="flex flex-col gap-2.5">
                <div class="grid grid-cols-[minmax(0,1fr)_88px_148px] items-center gap-2.5 text-sm font-medium leading-5 text-muted-foreground">
                  <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                    Material
                  </h3>
                  <span>Menge</span>
                  <span>Status</span>
                </div>

                <DraggableRowList
                  :items="activeGroup.items"
                  grid-class="grid grid-cols-[minmax(0,1fr)_88px_148px] items-center gap-2.5"
                  row-label="Material verschieben"
                  @move="moveItemRow"
                  @drag-start="() => { isDraggingItem = true; closeSuggestions() }"
                  @drag-end="isDraggingItem = false"
                >
                  <template #row="{ item, index }">
                    <!-- Material Name + Autocomplete -->
                    <Popover
                      :open="activeItemRowId === item.id"
                      @update:open="(val) => { if (!val && activeItemRowId === item.id) closeSuggestions() }"
                    >
                      <PopoverAnchor as-child>
                        <div
                          :ref="(el) => setItemAnchorRef(item.id, el)"
                          class="relative min-w-0"
                        >
                          <span
                            v-if="resolveGroupItemIcon(item)"
                            class="pointer-events-none absolute top-1/2 left-1.5 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-md bg-secondary text-foreground"
                          >
                            <MaterialIcons
                              :icon="resolveGroupItemIcon(item)"
                              class="size-3.5"
                            />
                          </span>
                          <div
                            v-if="getCompletionSuffix(item)"
                            aria-hidden="true"
                            :class="cn(
                              'pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent pr-3 text-sm whitespace-pre',
                              resolveGroupItemIcon(item) ? 'pl-9.5' : 'pl-3',
                            )"
                          >
                            <span class="invisible">{{ item.name }}</span>
                            <span class="text-muted-foreground">{{ getCompletionSuffix(item) }}</span>
                          </div>
                          <Input
                            :ref="(el) => setItemNameRef(item.id, el)"
                            v-model="item.name"
                            placeholder="Material"
                            aria-label="Material"
                            :class="resolveGroupItemIcon(item) ? 'pl-9.5' : undefined"
                            :title="getCatalogMeta(item.catalogId)?.inventoryNumber
                              ? `${getCatalogMeta(item.catalogId)?.materialType ?? item.name} · ID ${getCatalogMeta(item.catalogId)?.inventoryNumber}`
                              : undefined"
                            @focus="openSuggestions(item.id)"
                            @input="handleItemNameInput(item)"
                            @keydown="handleItemNameKeydown(item, $event)"
                          />
                        </div>
                      </PopoverAnchor>

                      <PopoverContent
                        align="start"
                        :side-offset="6"
                        class="w-(--reka-popover-trigger-width) min-w-[340px] overflow-hidden p-0"
                        @open-auto-focus.prevent
                        @interact-outside="(e) => { if (itemAnchorRefs.get(item.id)?.contains(e.target as Node)) e.preventDefault() }"
                      >
                        <MenuScrollContainer max-height="260px">
                          <template v-if="filteredCatalog.length > 0">
                            <button
                              v-for="(catItem, cIdx) in filteredCatalog"
                              :key="catItem.id"
                              type="button"
                              :class="cn(
                                'flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left transition-colors',
                                highlightedCatalogIndex === cIdx
                                  ? 'bg-accent text-accent-foreground'
                                  : 'hover:bg-accent hover:text-accent-foreground',
                              )"
                              @mouseenter="highlightedCatalogIndex = cIdx"
                              @click="selectCatalogItemForRow(item, catItem)"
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
                                <span
                                  v-if="catItem.inventoryNumber"
                                  class="truncate text-xs leading-4 text-muted-foreground tabular-nums"
                                >
                                  {{ catItem.inventoryNumber }}
                                  <template v-if="catItem.materialType && catItem.materialType !== catItem.name">
                                    · {{ catItem.materialType }}
                                  </template>
                                </span>
                              </span>
                              <MaterialStatusBadge
                                :status="catItem.status"
                                class="shrink-0"
                              />
                              <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {{ catItem.stockCount }} {{ catItem.unit }}
                              </span>
                            </button>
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

                    <!-- Menge -->
                    <Input
                      :ref="(el) => setItemAmountRef(item.id, el)"
                      :model-value="item.amount"
                      type="number"
                      min="1"
                      aria-label="Menge"
                      class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      @update:model-value="(val) => updateItemAmount(item, val)"
                      @keydown.enter.prevent="handleItemAmountEnter(index)"
                    />

                    <!-- Status (read-only aus dem Materialstamm, optisch auf die Inputs abgestimmt) -->
                    <div
                      :class="cn(
                        'flex h-9 min-w-0 items-center gap-2 rounded-md border px-3 text-sm font-medium',
                        !item.status
                          ? 'border-border bg-muted/30 text-muted-foreground'
                          : item.status === 'Im Lager'
                            ? 'border-border bg-muted/30 text-foreground'
                            : statusStyles[item.status].badge,
                      )"
                    >
                      <template v-if="item.status">
                        <span
                          class="size-2 shrink-0 rounded-full"
                          :class="statusStyles[item.status].dot"
                        />
                        <span class="truncate">{{ item.status }}</span>
                      </template>
                      <span v-else>—</span>
                    </div>

                    <!-- Entfernen -->
                    <RowRemoveButton
                      :label="`${item.name || 'Zeile'} entfernen`"
                      :hidden="activeGroup.items.length <= 1 && !item.name"
                      class="absolute top-1/2 -right-7 -translate-y-1/2"
                      @click="removeItemRow(item.id)"
                    />
                  </template>

                  <template #ghost="{ item }">
                    <div class="relative min-w-0">
                      <span
                        v-if="resolveGroupItemIcon(item)"
                        class="pointer-events-none absolute top-1/2 left-1.5 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-md bg-secondary text-foreground"
                      >
                        <MaterialIcons
                          :icon="resolveGroupItemIcon(item)"
                          class="size-3.5"
                        />
                      </span>
                      <Input
                        :model-value="item.name"
                        placeholder="Material"
                        readonly
                        tabindex="-1"
                        :class="resolveGroupItemIcon(item) ? 'pl-9.5' : undefined"
                      />
                    </div>
                    <Input
                      :model-value="item.amount"
                      type="number"
                      readonly
                      tabindex="-1"
                      class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <div
                      :class="cn(
                        'flex h-9 min-w-0 items-center gap-2 rounded-md border px-3 text-sm font-medium',
                        !item.status
                          ? 'border-border bg-muted/30 text-muted-foreground'
                          : item.status === 'Im Lager'
                            ? 'border-border bg-muted/30 text-foreground'
                            : statusStyles[item.status].badge,
                      )"
                    >
                      <template v-if="item.status">
                        <span
                          class="size-2 shrink-0 rounded-full"
                          :class="statusStyles[item.status].dot"
                        />
                        <span class="truncate">{{ item.status }}</span>
                      </template>
                      <span v-else>—</span>
                    </div>
                  </template>

                  <template #footer>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="w-fit"
                      @click="addItemRow"
                    >
                      <Plus class="size-4" />
                      Material hinzufügen
                    </Button>
                  </template>
                </DraggableRowList>
              </section>

              <!-- 2. Geplante Buchungen -->
              <section class="flex flex-col gap-3">
                <div class="flex items-center gap-2">
                  <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                    Geplante Buchungen
                  </h3>
                  <span
                    v-if="upcomingBookings.length > 0"
                    class="text-xs font-medium text-muted-foreground"
                  >
                    {{ upcomingBookings.length }} geplant
                  </span>
                </div>

                <div
                  v-if="upcomingBookings.length > 0"
                  class="flex flex-col"
                >
                  <div
                    v-for="(booking, idx) in upcomingBookings"
                    :key="booking.id"
                    class="relative flex items-stretch gap-3"
                  >
                    <!-- Timeline-Spur -->
                    <div
                      class="relative flex w-4 shrink-0 justify-center"
                      aria-hidden="true"
                    >
                      <span
                        class="absolute w-px bg-border"
                        :class="[
                          idx === 0 ? 'top-4' : 'top-0',
                          idx === upcomingBookings.length - 1
                            ? 'bottom-[calc(100%-1rem)]'
                            : 'bottom-0',
                        ]"
                      />
                      <span class="relative z-10 mt-3.5 size-2.5 shrink-0 rounded-full border-2 border-background bg-primary ring-1 ring-border" />
                    </div>

                    <button
                      type="button"
                      class="group mb-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      @click="handleBookingClick(booking.actionName)"
                    >
                      <span class="w-32 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                        {{ booking.dateRange }}
                      </span>
                      <span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                        {{ booking.actionName }}
                      </span>
                      <ChevronRight class="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  </div>
                </div>

                <p
                  v-else
                  class="text-sm text-muted-foreground"
                >
                  Aktuell keine geplanten Buchungen für diese Gruppe.
                </p>
              </section>

              <!-- 3. Einheitliches Logbuch (Gruppen-Kommentare, Einzelitem-Hinweise & vergangene Buchungen) -->
              <section class="pt-2">
                <MaterialTimelineLog
                  ref="timelineLogRef"
                  title="Logbuch"
                  :entries="activeLogEntries"
                  :current-user-name="currentUserName"
                  :show-pinned="false"
                  composer-placeholder="Kommentar zur Gruppe schreiben (z. B. trocken eingepackt) …"
                  empty-text="Noch keine Einträge im Logbuch."
                  clickable-sources
                  @add-entry="handleAddGroupEntry"
                  @update-note="handleUpdateGroupNote"
                  @delete-note="handleDeleteGroupNote"
                  @toggle-pin="handleToggleGroupPin"
                  @resolve-entry="handleResolveGroupEntry"
                  @source-click="handleSourceClick"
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

        <!-- Kein Eintrag ausgewählt -->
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
            <template #action>
              <Button
                size="sm"
                @click="handleCreateGroup"
              >
                <Plus class="size-4" />
                Neue Gruppe
              </Button>
            </template>
          </EmptyState>
        </div>
      </section>
    </div>

    <!-- Modal: Gruppe sperren -->
    <AppModal
      v-model:open="lockModalOpen"
      title="Materialgruppe sperren"
      :description="pendingActionGroup ? `Sperre „${pendingActionGroup.name}“, damit sie vorerst nicht in Aktionsplanungen verplant wird.` : ''"
      save-label="Gruppe sperren"
      size="sm"
      @save="confirmLockGroup"
    >
      <form
        class="flex flex-col gap-2"
        @submit.prevent="confirmLockGroup"
      >
        <Label for="material-group-lock-reason">Grund (optional)</Label>
        <Textarea
          id="material-group-lock-reason"
          v-model="lockReasonInput"
          placeholder="z. B. Defektes Abspannseil – wartet auf Ersatzteil"
          rows="3"
        />
      </form>
    </AppModal>

    <!-- Löschen bestätigen -->
    <ConfirmDialog
      v-if="deleteDialogOpen && pendingActionGroup"
      v-model:open="deleteDialogOpen"
      title="Materialgruppe löschen?"
      :description="deleteDescription"
      confirm-label="Gruppe löschen"
      @confirm="confirmDeleteGroup"
    />

    <!-- Mobile: Suche und Filter unten -->
    <MobileSearchFilterBar
      v-if="!mobileFilterOpen && !lockModalOpen && !deleteDialogOpen && !itemDrawerOpen"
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

    <!-- Einzelitem-Details (Deep-Link aus Item-Badge im Logbuch) -->
    <MaterialDetailsDrawer
      v-model:open="itemDrawerOpen"
      :material="drawerMaterial"
    />
  </PageHeader>
</template>
