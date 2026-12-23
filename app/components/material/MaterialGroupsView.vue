<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Copy,
  ListFilter,
  LoaderCircle,
  Lock,
  LockOpen,
  MessageSquareText,
  Package,
  Plus,
  Trash2,
} from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import RichTextEditor from '@/components/common/RichTextEditor.vue'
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
import MaterialGroupDuplicateModal, {
  type DuplicateGroupPayload,
} from './MaterialGroupDuplicateModal.vue'
import MaterialStatusBadge from './MaterialStatusBadge.vue'
import { statusStyles } from './materialConfig'
import {
  INITIAL_MATERIAL_CATALOG,
  INITIAL_MATERIAL_GROUPS,
  MATERIAL_GROUP_CATEGORIES,
  computeGroupStatusSummary,
  createEmptyGroupItem,
  generateInventoryNumber,
  getGroupCategoryMeta,
  suggestClonedItemName,
  type MaterialGroup,
  type MaterialGroupCatalogItem,
  type MaterialGroupItem,
} from './materialGroupsConfig'

type GroupFilter = 'all' | 'issues' | 'locked' | 'booked' | 'free'

const catalog = ref<MaterialGroupCatalogItem[]>(
  INITIAL_MATERIAL_CATALOG.map(item => ({ ...item })),
)

const groups = ref<MaterialGroup[]>(
  INITIAL_MATERIAL_GROUPS.map(g => ({
    ...g,
    bookings: g.bookings.map(b => ({ ...b })),
    items: g.items.map(i => ({ ...i })),
  })),
)

const selectedGroupId = ref<string | null>(groups.value[0]?.id ?? null)
const search = ref('')
const statusFilter = ref<GroupFilter>('all')

const deleteDialogOpen = ref(false)
const duplicateModalOpen = ref(false)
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

const filterLabels: Record<GroupFilter, string> = {
  all: 'Alle Gruppen',
  issues: 'Mit Mängeln',
  locked: 'Gesperrt',
  booked: 'Gebucht',
  free: 'Frei',
}

function countUpcomingBookings(group: MaterialGroup): number {
  return group.bookings.filter(b => !b.isPast).length
}

const filteredGroups = computed(() => {
  const q = search.value.trim()
  return groups.value.filter((group) => {
    if (statusFilter.value === 'issues' && computeGroupStatusSummary(group).issueCount === 0) {
      return false
    }
    if (statusFilter.value === 'locked' && !group.isLocked) {
      return false
    }
    if (statusFilter.value === 'booked' && countUpcomingBookings(group) === 0) {
      return false
    }
    if (statusFilter.value === 'free' && countUpcomingBookings(group) > 0) {
      return false
    }
    if (!q) return true
    if (matchesFuzzyQuery(group.name, q)) return true
    return group.items.some(item => matchesFuzzyQuery(item.name, q))
  })
})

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

const activeIntactCount = computed(() => {
  if (!activeGroup.value) return 0
  return activeGroup.value.items.filter(
    item => item.name.trim().length > 0 && (!item.status || item.status === 'Im Lager'),
  ).length
})

const upcomingBookings = computed(() =>
  (activeGroup.value?.bookings ?? []).filter(b => !b.isPast),
)

const pastBookings = computed(() =>
  (activeGroup.value?.bookings ?? []).filter(b => Boolean(b.isPast)),
)

const showPastBookings = ref(true)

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

// ── Create / Duplicate / Delete ─────────────────────────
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

function openDuplicateModal(target: MaterialGroup | null = activeGroup.value) {
  if (!target) return
  pendingActionGroupId.value = target.id
  duplicateModalOpen.value = true
}

function handleDuplicateGroupConfirm(payload: DuplicateGroupPayload) {
  const source = pendingActionGroup.value
  if (!source) return

  const cloneSet = new Set(payload.cloneItemIds)
  const existingInventoryNumbers = catalog.value
    .map(c => c.inventoryNumber)
    .filter((n): n is string => Boolean(n))

  let clonedCount = 0
  let sharedCount = 0
  const stamp = Date.now()

  const nextItems: MaterialGroupItem[] = source.items
    .filter(item => item.name.trim().length > 0)
    .map((item, idx) => {
      const rowId = `grp-item-${stamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`
      const shouldClone = payload.mode === 'clone-items' && cloneSet.has(item.id)

      if (!shouldClone) {
        sharedCount += 1
        return {
          ...item,
          id: rowId,
        }
      }

      const sourceCatalogItem = item.catalogId
        ? catalog.value.find(c => c.id === item.catalogId)
        : undefined
      const materialType = sourceCatalogItem?.materialType ?? item.name.trim()
      const newInventoryNumber = generateInventoryNumber(materialType, existingInventoryNumbers)
      existingInventoryNumbers.push(newInventoryNumber)

      const newCatalogId = `item-${stamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`
      const newName = suggestClonedItemName(item.name, source.name, payload.name)

      const newCatalogItem: MaterialGroupCatalogItem = {
        id: newCatalogId,
        name: newName,
        materialType,
        inventoryNumber: newInventoryNumber,
        isPool: false,
        category: sourceCatalogItem?.category ?? source.category,
        location: sourceCatalogItem?.location ?? 'Materialkeller / vorne',
        status: 'Im Lager',
        stockCount: Math.max(1, item.amount || 1),
        unit: sourceCatalogItem?.unit ?? 'Stk.',
      }
      catalog.value.push(newCatalogItem)
      clonedCount += 1

      return {
        id: rowId,
        catalogId: newCatalogId,
        name: newName,
        amount: Math.max(1, item.amount || 1),
        status: 'Im Lager',
      }
    })

  const duplicated: MaterialGroup = {
    id: `group-${stamp}`,
    name: payload.name,
    category: source.category,
    notesHtml: payload.includeNotes ? source.notesHtml : '',
    bookings: [],
    items: nextItems.length > 0 ? nextItems : [createEmptyGroupItem()],
  }

  const sourceIndex = groups.value.findIndex(g => g.id === source.id)
  if (sourceIndex >= 0) {
    groups.value.splice(sourceIndex + 1, 0, duplicated)
  }
  else {
    groups.value.push(duplicated)
  }

  setCategoryExpanded(duplicated.category, true)
  selectedGroupId.value = duplicated.id
  pendingActionGroupId.value = null

  // TODO(backend): Gruppe + neu erzeugte Material-Exemplare per API speichern
  if (payload.mode === 'clone-items') {
    toast.success(`Gruppe „${duplicated.name}“ angelegt (${clonedCount} neue Exemplare, ${sharedCount} verknüpft).`)
  }
  else {
    toast.success(`Gruppe „${duplicated.name}“ angelegt (${sharedCount} Artikel verknüpft).`)
  }
}

const deleteDescription = computed(() => {
  const group = pendingActionGroup.value
  if (!group) return ''
  if (group.bookings.length > 0) {
    const countLabel = group.bookings.length === 1 ? '1 Buchung' : `${group.bookings.length} Buchungen`
    return `Die Gruppe „${group.name}“ ist aktuell in ${countLabel} verplant und wird unwiderruflich gelöscht.`
  }
  return `Die Gruppe „${group.name}“ wird inkl. aller Notizen und Material-Zuordnungen unwiderruflich gelöscht.`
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
  target.isLocked = true
  target.lockReason = lockReasonInput.value.trim() || undefined
  lockModalOpen.value = false
  pendingActionGroupId.value = null
  triggerAutoSave()
  toast.success(`Gruppe „${target.name}“ gesperrt.`)
}

function unlockGroup(target: MaterialGroup | null = activeGroup.value) {
  if (!target) return
  target.isLocked = false
  target.lockReason = undefined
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
  const q = (activeItemRow.value?.name ?? '').trim().toLowerCase()
  if (!q) return catalog.value
  return catalog.value.filter(item =>
    item.name.toLowerCase().includes(q)
    || (item.materialType?.toLowerCase().includes(q) ?? false)
    || (item.inventoryNumber?.toLowerCase().includes(q) ?? false)
    || item.location.toLowerCase().includes(q)
    || item.status.toLowerCase().includes(q),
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
    :show-border="false"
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

    <!-- Master-Detail Container (Mail-App Aufbau gemäß Figma 942:167513) -->
    <div class="flex min-h-0 w-full min-w-0 flex-1 overflow-hidden rounded-lg border border-border bg-background">
      <!-- Linke Spalte: Kategorisierte Gruppen-Liste -->
      <aside class="flex w-[300px] shrink-0 flex-col border-r border-border bg-background">
        <!-- Suche & Filter (32px, identische Höhe h-14 wie rechter Header) -->
        <div class="flex h-14 shrink-0 items-center gap-2 px-4">
          <SearchInput
            v-model="search"
            placeholder="Suche nach Gruppe"
            aria-label="Suche nach Gruppe"
            wrapper-class="min-w-0 flex-1"
            input-class="md:h-8 md:rounded-lg"
          />

          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Gruppen filtern"
                :class="cn('size-8 shrink-0 rounded-lg', statusFilter !== 'all' && 'border-dashed')"
              >
                <ListFilter class="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              class="w-48"
            >
              <DropdownMenuLabel>Filter</DropdownMenuLabel>
              <DropdownMenuItem
                v-for="(label, key) in filterLabels"
                :key="key"
                @select="statusFilter = key"
              >
                <span class="flex-1">{{ label }}</span>
                <Check
                  v-if="statusFilter === key"
                  class="size-4"
                />
              </DropdownMenuItem>
              <template v-if="statusFilter !== 'all'">
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  @select="statusFilter = 'all'"
                >
                  Filter zurücksetzen
                </DropdownMenuItem>
              </template>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <!-- Scrollbare Liste -->
        <ScrollArea class="min-h-0 flex-1">
          <div class="flex flex-col gap-3 px-4 pb-4">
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
                    class="flex w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span class="text-sm font-medium leading-5 text-muted-foreground">
                      {{ section.meta.heading }} ({{ section.items.length }})
                    </span>
                    <ChevronDown
                      class="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200"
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
                          'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          selectedGroupId === group.id
                            ? 'bg-secondary'
                            : 'hover:bg-muted/60',
                        )"
                        @click="selectGroup(group.id)"
                      >
                        <div class="flex min-w-0 items-center gap-2.5">
                          <span
                            :class="cn(
                              'flex size-[30px] shrink-0 items-center justify-center rounded-md text-foreground',
                              selectedGroupId === group.id
                                ? 'border border-border bg-background'
                                : 'bg-muted',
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

                          <span
                            v-if="computeGroupStatusSummary(group).issueCount > 0"
                            :class="cn(
                              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-1.5 py-0.5 text-xs font-medium leading-4',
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
                          </span>
                        </div>
                      </button>
                    </ContextMenuTrigger>

                    <ContextMenuContent class="w-48">
                      <ContextMenuItem
                        v-if="!group.isLocked"
                        @select="openLockModal(group)"
                      >
                        <Lock class="size-4" />
                        Gruppe sperren
                      </ContextMenuItem>
                      <ContextMenuItem
                        v-else
                        @select="unlockGroup(group)"
                      >
                        <LockOpen class="size-4" />
                        Sperre aufheben
                      </ContextMenuItem>
                      <ContextMenuItem @select="openDuplicateModal(group)">
                        <Copy class="size-4" />
                        Gruppe duplizieren
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        variant="destructive"
                        @select="openDeleteDialog(group)"
                      >
                        <Trash2 class="size-4" />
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
      </aside>

      <!-- Rechte Spalte: Gruppen-Details & Live-Bearbeitung -->
      <section class="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <template v-if="activeGroup && activeCategoryMeta && activeSummary">
          <!-- Gruppen-Header (exakt h-14, 3-Spalten: Titel | Status | Aktionen) -->
          <div class="grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-border px-4">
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
                  class="col-start-1 row-start-1 -ml-1.5 h-8 w-[calc(100%+0.75rem)] min-w-0 rounded-md border-transparent bg-transparent px-1.5 py-0 font-sans text-lg font-semibold leading-7 tracking-normal shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:border-ring focus-visible:bg-background focus-visible:shadow-xs md:text-lg dark:bg-transparent dark:focus-visible:bg-input/30"
                  @input="handleGroupNameInput"
                />
              </div>
            </div>

            <!-- Zentrierte Status-Badges (stackbar: z. B. Gesperrt + 2 Hinweise) -->
            <div class="flex items-center justify-center gap-1.5 justify-self-center">
              <span
                v-if="activeGroup.isLocked"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium leading-4 text-muted-foreground"
              >
                <Lock class="size-3" />
                Gesperrt
              </span>

              <span
                v-if="activeSummary.issueSeverity === 'defect'"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-status-defect-border bg-status-defect px-2.5 py-1 text-xs font-medium leading-4 text-status-defect-foreground"
              >
                <CircleAlert class="size-3.5" />
                {{ activeSummary.issueCount === 1 ? '1 Hinweis' : `${activeSummary.issueCount} Hinweise` }}
              </span>
              <span
                v-else-if="activeSummary.issueSeverity === 'warning'"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-status-check-border bg-status-check px-2.5 py-1 text-xs font-medium leading-4 text-status-check-foreground"
              >
                <AlertTriangle class="size-3.5" />
                {{ activeSummary.issueCount === 1 ? '1 Hinweis' : `${activeSummary.issueCount} Hinweise` }}
              </span>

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

              <Tooltip>
                <TooltipTrigger as-child>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="text-muted-foreground hover:text-foreground"
                    aria-label="Gruppe duplizieren"
                    @click="openDuplicateModal()"
                  >
                    <Copy class="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  Duplizieren
                </TooltipContent>
              </Tooltip>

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

          <!-- Scrollbarer Inhalt -->
          <ScrollArea class="min-h-0 flex-1">
            <div
              :key="activeGroup.id"
              class="mx-auto flex w-full max-w-4xl flex-col gap-8 px-10 py-6 xl:px-16"
            >
              <!-- Sperr-Hinweis (ruhig & neutral, kein Error-State) -->
              <div
                v-if="activeGroup.isLocked"
                class="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-4 py-3 text-foreground"
              >
                <div class="flex min-w-0 items-center gap-2.5">
                  <Lock class="size-4 shrink-0 text-muted-foreground" />
                  <div class="flex min-w-0 flex-col">
                    <span class="text-sm font-medium leading-5">
                      Für Aktionsplanungen gesperrt
                    </span>
                    <span
                      v-if="activeGroup.lockReason"
                      class="text-xs leading-4 text-muted-foreground"
                    >
                      {{ activeGroup.lockReason }}
                    </span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  class="shrink-0"
                  @click="unlockGroup()"
                >
                  <LockOpen class="size-4" />
                  Freigeben
                </Button>
              </div>

              <!-- 1. Material-Liste (Hauptfokus) mit Autocomplete & Status -->
              <section class="flex flex-col gap-2.5">
                <div class="flex items-center justify-between gap-2">
                  <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                    Material
                  </h3>
                  <span
                    v-if="activeSummary.filledItemsCount > 0"
                    class="text-xs font-medium text-muted-foreground"
                  >
                    {{ activeIntactCount }} von {{ activeSummary.filledItemsCount }} Teilen im Lager
                  </span>
                </div>

                <div class="grid grid-cols-[minmax(0,1fr)_88px_148px] items-center gap-2.5 text-sm font-medium text-muted-foreground">
                  <span>Artikel</span>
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
                          <div
                            v-if="getCompletionSuffix(item)"
                            aria-hidden="true"
                            class="pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent px-3 text-sm whitespace-pre"
                          >
                            <span class="invisible">{{ item.name }}</span>
                            <span class="text-muted-foreground">{{ getCompletionSuffix(item) }}</span>
                          </div>
                          <Input
                            :ref="(el) => setItemNameRef(item.id, el)"
                            v-model="item.name"
                            placeholder="Material"
                            aria-label="Material"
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
                                <component
                                  :is="getGroupCategoryMeta(catItem.category).icon"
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
                    <Input
                      :model-value="item.name"
                      placeholder="Material"
                      readonly
                      tabindex="-1"
                    />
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

              <!-- 2. Notizen -->
              <section class="flex flex-col gap-3">
                <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                  Notizen
                </h3>
                <RichTextEditor
                  v-model="activeGroup.notesHtml"
                  placeholder="Notizen und Anmerkungen …"
                  aria-label="Gruppen-Notizen"
                  min-height-class="min-h-28"
                  @update:model-value="triggerAutoSave"
                />
              </section>

              <!-- 3. Buchungen (Zeitleiste / Logbuch) -->
              <section class="flex flex-col gap-3">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                      Buchungen
                    </h3>
                    <span
                      v-if="upcomingBookings.length > 0"
                      class="text-xs font-medium text-muted-foreground"
                    >
                      {{ upcomingBookings.length }} geplant
                    </span>
                  </div>

                  <Button
                    v-if="pastBookings.length > 0"
                    type="button"
                    variant="ghost"
                    size="xs"
                    class="text-xs text-muted-foreground hover:text-foreground"
                    @click="showPastBookings = !showPastBookings"
                  >
                    {{ showPastBookings ? 'Vergangene ausblenden' : `Vergangene anzeigen (${pastBookings.length})` }}
                  </Button>
                </div>

                <div
                  v-if="upcomingBookings.length > 0 || (showPastBookings && pastBookings.length > 0)"
                  class="flex flex-col"
                >
                  <!-- Geplante Buchungen -->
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
                          idx === upcomingBookings.length - 1 && !(showPastBookings && pastBookings.length > 0)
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

                  <!-- Trenner zwischen Geplant & Vergangen -->
                  <div
                    v-if="showPastBookings && pastBookings.length > 0"
                    class="relative flex items-stretch gap-3"
                  >
                    <div
                      class="relative flex w-4 shrink-0 justify-center"
                      aria-hidden="true"
                    >
                      <span
                        v-if="upcomingBookings.length > 0"
                        class="absolute inset-y-0 w-px bg-border"
                      />
                    </div>
                    <span class="px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                      Vergangen
                    </span>
                  </div>

                  <!-- Vergangene Buchungen (Logbuch) -->
                  <template v-if="showPastBookings">
                    <div
                      v-for="(booking, idx) in pastBookings"
                      :key="booking.id"
                      class="relative flex items-stretch gap-3"
                    >
                      <div
                        class="relative flex w-4 shrink-0 justify-center"
                        aria-hidden="true"
                      >
                        <span
                          class="absolute w-px bg-border"
                          :class="[
                            idx === 0 && upcomingBookings.length === 0 ? 'top-4' : 'top-0',
                            idx === pastBookings.length - 1 ? 'bottom-[calc(100%-1rem)]' : 'bottom-0',
                          ]"
                        />
                        <span class="relative z-10 mt-3.5 size-2 shrink-0 rounded-full border-2 border-background bg-muted-foreground/50" />
                      </div>

                      <button
                        type="button"
                        class="group mb-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        @click="handleBookingClick(booking.actionName)"
                      >
                        <span class="w-32 shrink-0 text-xs font-medium text-muted-foreground/80 tabular-nums">
                          {{ booking.dateRange }}
                        </span>
                        <span class="min-w-0 flex-1 truncate text-sm font-medium text-muted-foreground">
                          {{ booking.actionName }}
                        </span>
                        <Tooltip v-if="booking.returnNote">
                          <TooltipTrigger as-child>
                            <span class="flex min-w-0 max-w-[45%] items-center gap-1.5 text-xs text-muted-foreground/80">
                              <MessageSquareText class="size-3.5 shrink-0" />
                              <span class="truncate">{{ booking.returnNote }}</span>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="top" class="max-w-xs">
                            {{ booking.returnNote }}
                          </TooltipContent>
                        </Tooltip>
                        <ChevronRight class="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                      </button>
                    </div>
                  </template>
                </div>

                <p
                  v-else
                  class="text-sm text-muted-foreground"
                >
                  Aktuell keine geplanten Buchungen für diese Gruppe.
                </p>
              </section>
            </div>
          </ScrollArea>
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

    <!-- Modal: Gruppe duplizieren -->
    <MaterialGroupDuplicateModal
      v-model:open="duplicateModalOpen"
      :source-group="pendingActionGroup"
      :existing-names="groups.map(g => g.name)"
      :catalog="catalog"
      @confirm="handleDuplicateGroupConfirm"
    />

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
  </PageHeader>
</template>
