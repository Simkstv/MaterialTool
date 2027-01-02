<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Package,
  Plus,
} from '@lucide/vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import RowRemoveButton from '@/components/common/RowRemoveButton.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import { useActionPlaner } from '@/composables/useActionPlaner'
import { useActionReading } from '@/composables/useActionReading'
import { useActionTaskList, useTaskTarget } from '@/composables/useActionTaskList'
import {
  buildPlannerMaterialGroups,
  formatMaterialQuantity,
  getMaterialCategoryIcon,
  type ActionMaterialOwnRow,
  type MaterialPlannerGroupKey,
  type PacklistRowItem,
} from '@/lib/actionMaterialList'
import type { ActionMaterialItemApiDto } from '@/lib/actionsApiModel'
import { cn } from '@/lib/utils'
import ActionPacklistDrawer from './ActionPacklistDrawer.vue'

export interface ActionMaterialCatalogOption {
  key: string
  kind: 'material' | 'group'
  refId: number
  name: string
  category?: string
  subtitle?: string
}

const props = withDefaults(defineProps<{
  actionId: string
  actionTitle?: string
  actionDateRange?: string
  live?: boolean
  remoteItems?: ActionMaterialItemApiDto[]
  catalogOptions?: ActionMaterialCatalogOption[]
  busy?: boolean
}>(), {
  actionTitle: '',
  actionDateRange: '',
  live: false,
  remoteItems: () => [],
  catalogOptions: () => [],
  busy: false,
})

const emit = defineEmits<{
  openPlanerBlock: [blockId: string]
  createRemoteItem: [payload: { materialId: number | null; groupId: number | null; quantity: number; note?: string }]
  updateRemoteItem: [item: ActionMaterialItemApiDto, quantity: number, position?: number]
  deleteRemoteItem: [item: ActionMaterialItemApiDto]
}>()

const { days, events } = useActionPlaner()
const { isReadOnly } = useActionReading()
const { materialTask, returnTask, isOver, setAutoDone } = useActionTaskList()

const isListComplete = computed(() => materialTask.value?.status === 'done')
const isReturned = computed(() => returnTask.value?.status === 'done')

// Per-action client-persisted state for custom (non-catalog) items, checked packlist keys, and ordering
interface PersistedMaterialState {
  customItems: Array<{ id: string; name: string; quantity: number; note?: string }>
  checkedKeys: string[]
  collapsedGroups: Record<MaterialPlannerGroupKey, boolean>
  orderKeys: string[]
}

const STORAGE_PREFIX = 'materialtool:action-materiallist:v1:'

function loadPersistedState(actionId: string): PersistedMaterialState {
  const fallback: PersistedMaterialState = {
    customItems: [],
    checkedKeys: [],
    collapsedGroups: { Programm: false, Essen: false, Neutral: false },
    orderKeys: [],
  }
  if (!import.meta.client || !actionId) return fallback
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${actionId}`)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<PersistedMaterialState>
    return {
      customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
      checkedKeys: Array.isArray(parsed.checkedKeys) ? parsed.checkedKeys : [],
      collapsedGroups: {
        Programm: Boolean(parsed.collapsedGroups?.Programm),
        Essen: Boolean(parsed.collapsedGroups?.Essen),
        Neutral: Boolean(parsed.collapsedGroups?.Neutral),
      },
      orderKeys: Array.isArray(parsed.orderKeys) ? parsed.orderKeys : [],
    }
  }
  catch {
    return fallback
  }
}

const localState = reactive<PersistedMaterialState>(loadPersistedState(props.actionId))

function persistLocalState() {
  if (!import.meta.client || !props.actionId) return
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${props.actionId}`, JSON.stringify(localState))
  }
  catch {
    // ignore storage quota errors
  }
}

watch(() => props.actionId, (id) => {
  const next = loadPersistedState(id)
  localState.customItems = next.customItems
  localState.checkedKeys = next.checkedKeys
  localState.collapsedGroups = next.collapsedGroups
  localState.orderKeys = next.orderKeys
})

const searchQuery = ref('')
const packlistOpen = ref(false)
const activeRowId = ref<string | null>(null)
const draftRow = reactive({
  id: 'new-material-row',
  name: '',
  quantity: 1,
})
const draftAnchorRef = ref<HTMLElement | null>(null)
const draftNameInputRef = ref<{ $el?: HTMLInputElement } | null>(null)
const draftAmountInputRef = ref<{ $el?: HTMLInputElement } | null>(null)
const highlightedIndex = ref(-1)
const isDragging = ref(false)

// Combine remote catalog items (live mode) + custom items into own list rows
const ownRows = computed<ActionMaterialOwnRow[]>(() => {
  const rows: ActionMaterialOwnRow[] = []

  if (props.live) {
    for (const item of props.remoteItems) {
      rows.push({
        id: `remote:${item.id}`,
        remoteId: item.id,
        remoteRevision: item.revision,
        kind: item.kind,
        catalogId: item.kind === 'group' ? `group:${item.groupId}` : `material:${item.materialId}`,
        materialId: item.materialId,
        groupId: item.groupId,
        name: item.name,
        quantity: item.quantity,
        category: item.category || undefined,
        subtitle: item.kind === 'group'
          ? 'Gruppe komplett'
          : (item.category ? item.category : 'Einzelmaterial'),
        note: item.note || undefined,
        isCustom: false,
      })
    }
  }

  for (const custom of localState.customItems) {
    rows.push({
      id: `custom:${custom.id}`,
      kind: 'custom',
      name: custom.name,
      quantity: Math.max(1, Math.round(custom.quantity || 1)),
      subtitle: custom.note ? `Eigenes Material · ${custom.note}` : 'Eigenes Material',
      note: custom.note,
      isCustom: true,
    })
  }

  if (localState.orderKeys.length === 0) return rows
  const orderMap = new Map<string, number>()
  localState.orderKeys.forEach((key, idx) => orderMap.set(key, idx))
  return [...rows].sort((a, b) => {
    const ai = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER
    const bi = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER
    return ai - bi
  })
})

const normalizedSearch = computed(() => searchQuery.value.trim().toLowerCase())

const filteredOwnRows = computed(() => {
  const q = normalizedSearch.value
  if (!q) return ownRows.value
  return ownRows.value.filter(row =>
    row.name.toLowerCase().includes(q)
    || (row.subtitle ?? '').toLowerCase().includes(q)
    || (row.note ?? '').toLowerCase().includes(q),
  )
})

const allPlannerGroups = computed(() => buildPlannerMaterialGroups(events.value, days.value))

const filteredPlannerGroups = computed(() => {
  const q = normalizedSearch.value
  if (!q) return allPlannerGroups.value
  return allPlannerGroups.value
    .map(group => ({
      ...group,
      items: group.items.filter(item =>
        item.name.toLowerCase().includes(q)
        || item.blockTitle.toLowerCase().includes(q)
        || group.meta.label.toLowerCase().includes(q),
      ),
    }))
    .filter(group => group.items.length > 0)
})

// Lookup of names/catalogIds already present in planner (for duplicate hint in autocomplete)
const plannerMatchByName = computed(() => {
  const map = new Map<string, string>()
  for (const group of allPlannerGroups.value) {
    for (const item of group.items) {
      const key = item.name.trim().toLowerCase()
      if (!map.has(key)) map.set(key, item.blockTitle)
    }
  }
  return map
})

const plannerMatchByCatalogId = computed(() => {
  const map = new Map<string, string>()
  for (const group of allPlannerGroups.value) {
    for (const item of group.items) {
      if (item.catalogId && !map.has(item.catalogId)) {
        map.set(item.catalogId, item.blockTitle)
      }
    }
  }
  return map
})

const ownCatalogKeySet = computed(() => {
  const set = new Set<string>()
  for (const row of ownRows.value) {
    if (row.catalogId) set.add(row.catalogId)
  }
  return set
})

// Collapse-all state for planner cards
const allPlannerCollapsed = computed(() =>
  filteredPlannerGroups.value.length > 0
  && filteredPlannerGroups.value.every(group => Boolean(localState.collapsedGroups[group.key])),
)

function toggleGroupCollapsed(key: MaterialPlannerGroupKey) {
  localState.collapsedGroups[key] = !localState.collapsedGroups[key]
  persistLocalState()
}

function toggleAllPlannerGroups() {
  const target = !allPlannerCollapsed.value
  for (const group of filteredPlannerGroups.value) {
    localState.collapsedGroups[group.key] = target
  }
  persistLocalState()
}

// Autocomplete catalog filtering
const filteredCatalog = computed(() => {
  const q = draftRow.name.trim().toLowerCase()
  if (!q) return props.catalogOptions
  return props.catalogOptions.filter(option =>
    option.name.toLowerCase().includes(q)
    || (option.category ?? '').toLowerCase().includes(q),
  )
})

const completionSuffix = computed(() => {
  if (activeRowId.value !== draftRow.id || isDragging.value) return ''
  const typed = draftRow.name
  if (!typed.trim()) return ''
  const top = filteredCatalog.value.find(
    opt => !ownCatalogKeySet.value.has(opt.key) && opt.name.toLowerCase().startsWith(typed.toLowerCase()),
  )
  if (!top) return ''
  return top.name.slice(typed.length)
})

const showCustomOption = computed(() => {
  const q = draftRow.name.trim().toLowerCase()
  if (!q) return false
  return !props.catalogOptions.some(opt => opt.name.trim().toLowerCase() === q)
})

function getPlannerDuplicateLabel(option: ActionMaterialCatalogOption): string | null {
  if (option.kind === 'material') {
    const byId = plannerMatchByCatalogId.value.get(String(option.refId))
    if (byId) return byId
  }
  return plannerMatchByName.value.get(option.name.trim().toLowerCase()) ?? null
}

function openSuggestions() {
  activeRowId.value = draftRow.id
  highlightedIndex.value = -1
}

function closeSuggestions() {
  activeRowId.value = null
  highlightedIndex.value = -1
}

function focusDraftName() {
  nextTick(() => {
    const el = draftNameInputRef.value?.$el
    if (el && typeof el.focus === 'function') el.focus()
  })
}

useTaskTarget(['material'], () => !props.busy, focusDraftName)

function focusDraftAmount() {
  nextTick(() => {
    const el = draftAmountInputRef.value?.$el
    if (el && typeof el.focus === 'function') {
      el.focus()
      el.select()
    }
  })
}

function resetDraft() {
  draftRow.name = ''
  draftRow.quantity = 1
  closeSuggestions()
}

function selectCatalogOption(option: ActionMaterialCatalogOption, options: { refocus?: boolean } = {}) {
  if (ownCatalogKeySet.value.has(option.key)) return
  const qty = Math.max(1, Math.round(draftRow.quantity || 1))
  if (props.live) {
    emit('createRemoteItem', {
      materialId: option.kind === 'material' ? option.refId : null,
      groupId: option.kind === 'group' ? option.refId : null,
      quantity: qty,
      note: '',
    })
  }
  else {
    localState.customItems.push({
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: option.name,
      quantity: qty,
      note: option.kind === 'group' ? 'Gruppe komplett' : (option.category || undefined),
    })
    persistLocalState()
  }
  resetDraft()
  if (options.refocus !== false) focusDraftName()
}

function submitCustomDraft(options: { refocus?: boolean } = {}) {
  const trimmed = draftRow.name.trim()
  if (!trimmed) return
  localState.customItems.push({
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    quantity: Math.max(1, Math.round(draftRow.quantity || 1)),
  })
  persistLocalState()
  resetDraft()
  if (options.refocus !== false) focusDraftName()
}

function commitDraft(options: { refocus?: boolean } = {}) {
  const trimmed = draftRow.name.trim()
  if (!trimmed) return
  const lower = trimmed.toLowerCase()
  const exactMatch = props.catalogOptions.find(opt => opt.name.trim().toLowerCase() === lower)
  if (exactMatch) {
    if (ownCatalogKeySet.value.has(exactMatch.key)) {
      closeSuggestions()
      return
    }
    selectCatalogOption(exactMatch, options)
    return
  }
  submitCustomDraft(options)
}

function handleDraftKeydown(event: KeyboardEvent) {
  const list = filteredCatalog.value

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (activeRowId.value !== draftRow.id) openSuggestions()
    if (list.length === 0) return
    let idx = highlightedIndex.value
    for (let step = 0; step < list.length; step++) {
      idx = (idx + 1) % list.length
      if (!ownCatalogKeySet.value.has(list[idx]!.key)) {
        highlightedIndex.value = idx
        break
      }
    }
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (list.length === 0) return
    let idx = highlightedIndex.value <= 0 ? list.length : highlightedIndex.value
    for (let step = 0; step < list.length; step++) {
      idx = (idx - 1 + list.length) % list.length
      if (!ownCatalogKeySet.value.has(list[idx]!.key)) {
        highlightedIndex.value = idx
        break
      }
    }
    return
  }

  if (event.key === 'Escape' && activeRowId.value === draftRow.id) {
    event.preventDefault()
    event.stopPropagation()
    closeSuggestions()
    return
  }

  if (event.key === 'Tab' && completionSuffix.value) {
    const top = list.find(
      opt => !ownCatalogKeySet.value.has(opt.key) && opt.name.toLowerCase().startsWith(draftRow.name.toLowerCase()),
    )
    if (top) {
      event.preventDefault()
      selectCatalogOption(top)
    }
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    const highlighted = highlightedIndex.value >= 0 ? list[highlightedIndex.value] : undefined
    if (highlighted && !ownCatalogKeySet.value.has(highlighted.key)) {
      selectCatalogOption(highlighted)
      return
    }
    const exactMatch = draftRow.name.trim()
      ? list.find(opt => !ownCatalogKeySet.value.has(opt.key) && opt.name.toLowerCase() === draftRow.name.trim().toLowerCase())
      : undefined
    if (exactMatch) {
      selectCatalogOption(exactMatch)
      return
    }
    if (showCustomOption.value) {
      closeSuggestions()
      focusDraftAmount()
    }
  }
}

function handleDraftBlur() {
  window.setTimeout(() => {
    const activeEl = document.activeElement
    if (draftAnchorRef.value && activeEl instanceof Node && draftAnchorRef.value.contains(activeEl)) return
    const amountEl = draftAmountInputRef.value?.$el
    if (amountEl && activeEl === amountEl) return
    if (activeRowId.value === draftRow.id) closeSuggestions()
    commitDraft({ refocus: false })
  }, 120)
}

function handleDraftAmountBlur() {
  window.setTimeout(() => {
    const activeEl = document.activeElement
    if (draftAnchorRef.value && activeEl instanceof Node && draftAnchorRef.value.contains(activeEl)) return
    const amountEl = draftAmountInputRef.value?.$el
    if (amountEl && activeEl === amountEl) return
    commitDraft({ refocus: false })
  }, 120)
}

function handleDraftAmountEnter() {
  commitDraft({ refocus: true })
}

function handleUpdateOwnQuantity(row: ActionMaterialOwnRow, raw: string | number) {
  const num = Math.max(1, Number.parseInt(String(raw), 10) || 1)
  if (row.isCustom) {
    const targetId = row.id.replace(/^custom:/, '')
    const found = localState.customItems.find(c => c.id === targetId)
    if (found && found.quantity !== num) {
      found.quantity = num
      persistLocalState()
    }
    return
  }
  if (row.remoteId) {
    const remote = props.remoteItems.find(i => i.id === row.remoteId)
    if (remote && remote.quantity !== num) {
      emit('updateRemoteItem', remote, num, remote.position)
    }
  }
}

function handleRemoveOwnRow(row: ActionMaterialOwnRow) {
  if (row.isCustom) {
    const targetId = row.id.replace(/^custom:/, '')
    localState.customItems = localState.customItems.filter(c => c.id !== targetId)
    localState.orderKeys = localState.orderKeys.filter(k => k !== row.id)
    localState.checkedKeys = localState.checkedKeys.filter(k => k !== row.id)
    persistLocalState()
    return
  }
  if (row.remoteId) {
    const remote = props.remoteItems.find(i => i.id === row.remoteId)
    if (remote) emit('deleteRemoteItem', remote)
  }
}

function handleMoveOwnRow(fromIndex: number, toIndex: number) {
  const list = [...ownRows.value]
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length) return
  const [moved] = list.splice(fromIndex, 1)
  if (!moved) return
  list.splice(toIndex, 0, moved)
  localState.orderKeys = list.map(item => item.id)
  persistLocalState()
}

// Packlist drawer data
const packlistOwnItems = computed<PacklistRowItem[]>(() =>
  ownRows.value.map(row => ({
    key: row.id,
    name: row.name,
    subtitle: [row.subtitle, row.note].filter(Boolean).join(' · '),
    quantity: row.quantity,
    source: 'own',
  })),
)

function plannerItemDetails(item: { kind: string, blockTitle: string, dayLabel?: string }): string {
  return [
    item.kind === 'custom' ? 'Eigenes Material' : null,
    item.blockTitle,
    item.dayLabel || null,
  ].filter(Boolean).join(' · ')
}

const packlistPlannerGroups = computed(() =>
  allPlannerGroups.value.map(group => ({
    key: group.key,
    items: group.items.map(item => ({
      key: item.key,
      name: item.name,
      subtitle: plannerItemDetails(item),
      quantity: item.quantity,
      source: group.key,
      blockId: item.blockId,
    })),
  })),
)

function handleTogglePackItem(key: string, checked: boolean) {
  const set = new Set(localState.checkedKeys)
  if (checked) set.add(key)
  else set.delete(key)
  localState.checkedKeys = Array.from(set)
  persistLocalState()
}

function handleResetPackChecked() {
  localState.checkedKeys = []
  persistLocalState()
}

function handleAddQuickItem(payload: { name: string; quantity: number }) {
  localState.customItems.push({
    id: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: payload.name,
    quantity: payload.quantity,
  })
  persistLocalState()
}
</script>

<template>
  <div class="flex min-h-0 w-full flex-1 flex-col gap-5">
    <!-- Toolbar direkt unter der Tab-Nav -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <SearchInput
        v-model="searchQuery"
        placeholder="Material suchen …"
        aria-label="Material suchen"
        size="sm"
        clearable
        class="w-full sm:w-60"
      />

      <div v-if="!isReadOnly" class="flex shrink-0 items-center gap-2">
        <template v-if="isOver">
          <Button
            v-if="returnTask"
            type="button"
            size="sm"
            :variant="isReturned ? 'outline' : 'default'"
            :aria-pressed="isReturned"
            @click="setAutoDone('return', !isReturned)"
          >
            <Check v-if="isReturned" class="size-4" />
            Alles ist zurück
          </Button>
        </template>
        <template v-else>
          <Button
            v-if="materialTask"
            type="button"
            variant="outline"
            size="sm"
            :aria-pressed="isListComplete"
            @click="setAutoDone('material', !isListComplete)"
          >
            <Check v-if="isListComplete" class="size-4" />
            Liste ist vollständig
          </Button>
          <Button
            type="button"
            size="sm"
            @click="packlistOpen = true"
          >
            Packen starten
          </Button>
        </template>
      </div>
    </div>

    <!-- Zwei-Spalten-Layout auf Desktop: links eigene Liste (~60%), rechts Aus dem Planer (~40%) — Spalte bleibt immer stabil gegen Layout-Shift -->
    <div class="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-12">
      <!-- Prio 1 (links): Eigene Materialliste (Editor exakt wie PlanerBlockDrawer, ohne Checkboxen) -->
      <section class="flex flex-col gap-2.5">
      <div class="grid h-6 grid-cols-[minmax(0,1fr)_84px] items-center gap-2.5 text-sm font-medium text-muted-foreground">
        <span>Material</span>
        <span>Menge</span>
      </div>

      <DraggableRowList
        v-if="filteredOwnRows.length > 0"
        :items="filteredOwnRows"
        :disabled="isReadOnly || Boolean(normalizedSearch) || props.busy"
        grid-class="grid grid-cols-[minmax(0,1fr)_84px] items-center gap-2.5"
        row-label="Material verschieben"
        @move="handleMoveOwnRow"
        @drag-start="() => { isDragging = true; closeSuggestions() }"
        @drag-end="isDragging = false"
      >
        <template #row="{ item }">
          <div class="flex h-9 min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-background pl-1.5 pr-3 text-sm">
            <div class="flex min-w-0 items-center gap-2">
              <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                <component
                  :is="getMaterialCategoryIcon(item.category, item.kind)"
                  class="size-3.5"
                />
              </span>
              <span class="truncate font-medium text-foreground">{{ item.name }}</span>
            </div>
            <span
              v-if="item.subtitle"
              class="hidden shrink-0 text-xs text-muted-foreground sm:inline"
            >
              {{ item.subtitle }}
            </span>
          </div>

          <span v-if="isReadOnly" class="text-right text-sm font-medium tabular-nums text-foreground">
            {{ formatMaterialQuantity(item.quantity) }}
          </span>
          <Input
            v-else
            :model-value="item.quantity"
            type="number"
            min="1"
            max="100000"
            aria-label="Menge"
            :disabled="props.busy"
            class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            @update:model-value="(val) => handleUpdateOwnQuantity(item, val)"
          />

          <RowRemoveButton
            v-if="!isReadOnly"
            :label="`${item.name} entfernen`"
            class="absolute top-1/2 -right-7 -translate-y-1/2"
            @click="handleRemoveOwnRow(item)"
          />
        </template>
      </DraggableRowList>

      <!-- Neue Zeile mit Autocomplete-Popover (exakt wie PlanerBlockDrawer.vue) -->
      <div
        v-if="!normalizedSearch && !isReadOnly"
        class="grid grid-cols-[minmax(0,1fr)_84px] items-center gap-2.5"
      >
        <Popover
          :open="activeRowId === draftRow.id && (filteredCatalog.length > 0 || showCustomOption)"
          @update:open="(val) => { if (!val && activeRowId === draftRow.id) closeSuggestions() }"
        >
          <PopoverAnchor as-child>
            <div
              ref="draftAnchorRef"
              class="relative min-w-0"
            >
              <div
                v-if="completionSuffix"
                aria-hidden="true"
                class="pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent px-3 text-sm whitespace-pre"
              >
                <span class="invisible">{{ draftRow.name }}</span>
                <span class="text-muted-foreground">{{ completionSuffix }}</span>
              </div>
              <Input
                ref="draftNameInputRef"
                v-model="draftRow.name"
                placeholder="Material oder Gruppe suchen …"
                aria-label="Material oder Gruppe hinzufügen"
                :disabled="props.busy"
                @focus="openSuggestions"
                @blur="handleDraftBlur"
                @input="openSuggestions"
                @keydown="handleDraftKeydown"
              />
            </div>
          </PopoverAnchor>

          <PopoverContent
            align="start"
            :side-offset="6"
            class="w-(--reka-popover-trigger-width) min-w-[280px] overflow-hidden p-0"
            @open-auto-focus.prevent
            @interact-outside="(e) => { if (draftAnchorRef?.contains(e.target as Node)) e.preventDefault() }"
          >
            <MenuScrollContainer max-height="240px">
              <button
                v-for="(option, idx) in filteredCatalog"
                :key="option.key"
                type="button"
                :disabled="ownCatalogKeySet.has(option.key)"
                :class="cn(
                  'flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left transition-colors',
                  ownCatalogKeySet.has(option.key)
                    ? 'cursor-not-allowed opacity-60'
                    : highlightedIndex === idx
                      ? 'bg-accent text-accent-foreground'
                      : 'hover:bg-accent hover:text-accent-foreground',
                )"
                @mouseenter="() => { if (!ownCatalogKeySet.has(option.key)) highlightedIndex = idx }"
                @mousedown.prevent
                @click="selectCatalogOption(option)"
              >
                <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                  <component
                    :is="getMaterialCategoryIcon(option.category, option.kind)"
                    class="size-3.5"
                  />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium text-foreground">
                    {{ option.name }}
                  </p>
                  <p
                    v-if="option.subtitle"
                    class="truncate text-xs text-muted-foreground"
                  >
                    {{ option.subtitle }}
                  </p>
                </div>
                <Badge
                  v-if="ownCatalogKeySet.has(option.key)"
                  variant="secondary"
                  class="shrink-0"
                >
                  Bereits gewählt
                </Badge>
                <Badge
                  v-else-if="getPlannerDuplicateLabel(option)"
                  variant="outline"
                  class="shrink-0"
                >
                  Im Planer ({{ getPlannerDuplicateLabel(option) }})
                </Badge>
                <Badge
                  v-else-if="option.kind === 'group'"
                  variant="secondary"
                  class="shrink-0"
                >
                  Gruppe
                </Badge>
              </button>

              <p
                v-if="filteredCatalog.length === 0 && !showCustomOption"
                class="px-2 py-3 text-center text-xs text-muted-foreground"
              >
                {{ props.catalogOptions.length === 0 ? 'Tippe einen Namen ein, um eigenes Material hinzuzufügen.' : 'Kein Material gefunden' }}
              </p>

              <button
                v-if="showCustomOption"
                type="button"
                class="flex w-full items-center gap-2.5 border-t border-border px-2 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
                @mousedown.prevent
                @click="submitCustomDraft()"
              >
                <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                  <Plus class="size-3.5" />
                </span>
                <span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                  „{{ draftRow.name.trim() }}“ als eigenes Material hinzufügen
                </span>
              </button>
            </MenuScrollContainer>
          </PopoverContent>
        </Popover>

        <Input
          ref="draftAmountInputRef"
          v-model="draftRow.quantity"
          type="number"
          min="1"
          max="100000"
          aria-label="Menge"
          :disabled="props.busy"
          class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          @blur="handleDraftAmountBlur"
          @keydown.enter.prevent="handleDraftAmountEnter"
        />
      </div>

      <Button
        v-if="!normalizedSearch && !isReadOnly"
        type="button"
        variant="ghost"
        size="sm"
        class="mt-0.5 w-fit text-muted-foreground hover:text-foreground"
        @click="focusDraftName"
      >
        <Plus class="size-4" />
        Material hinzufügen
      </Button>
      <p v-if="isReadOnly && ownRows.length === 0" class="text-sm text-muted-foreground">
        Noch kein Material eingetragen
      </p>
    </section>

    <!-- Prio 2 (rechts auf Desktop, darunter auf Mobile): Einklappbare Karten aus dem Planer -->
    <div class="border-t border-border pt-4 lg:border-t-0 lg:pt-0">
      <div class="mb-2.5 flex h-6 items-center justify-between gap-2">
        <h2 class="text-sm font-medium text-muted-foreground">
          Aus dem Planer
        </h2>

        <Button
          v-if="filteredPlannerGroups.length > 0"
          type="button"
          variant="ghost"
          size="xs"
          class="text-muted-foreground hover:text-foreground"
          @click="toggleAllPlannerGroups"
        >
          <component
            :is="allPlannerCollapsed ? ChevronDown : ChevronUp"
            class="size-3.5"
          />
          {{ allPlannerCollapsed ? 'Alle ausklappen' : 'Alle einklappen' }}
        </Button>
      </div>

      <div
        v-if="filteredPlannerGroups.length > 0"
        class="flex flex-col gap-3"
      >
          <section
            v-for="group in filteredPlannerGroups"
            :key="group.key"
            class="overflow-hidden rounded-xl bg-background md:border md:border-border"
          >
            <!-- Farbiger Card-Header im Aktionskarten-Stil -->
            <button
              type="button"
              :aria-expanded="!localState.collapsedGroups[group.key]"
              :class="cn(
                'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-0',
                group.meta.headerBgClass,
                group.meta.headerTextClass,
                !localState.collapsedGroups[group.key] && 'md:border-b',
                !localState.collapsedGroups[group.key] && group.meta.headerBorderClass,
              )"
              @click="toggleGroupCollapsed(group.key)"
            >
              <span class="flex min-w-0 items-center gap-2 text-sm font-semibold">
                <component
                  :is="localState.collapsedGroups[group.key] ? ChevronRight : ChevronDown"
                  class="size-4 shrink-0"
                />
                {{ group.meta.label }}
              </span>
              <span class="shrink-0 text-xs font-medium tabular-nums">
                {{ group.items.length }} {{ group.items.length === 1 ? 'Eintrag' : 'Einträge' }}
              </span>
            </button>

            <!-- Weißer Content-Bereich (ohne Checkboxen) -->
            <MobileListWrapper
              v-if="!localState.collapsedGroups[group.key]"
              class="rounded-none pt-0.5 md:hidden"
            >
              <MobileListItem
                v-for="item in group.items"
                :key="item.key"
                type="chevron"
                :label="item.name"
                :description="plannerItemDetails(item)"
                :value="formatMaterialQuantity(item.quantity)"
                @click="emit('openPlanerBlock', item.blockId)"
              />
            </MobileListWrapper>

            <ul
              v-if="!localState.collapsedGroups[group.key]"
              class="hidden divide-y divide-border/70 bg-background md:block"
            >
              <li
                v-for="item in group.items"
                :key="item.key"
                class="flex items-center gap-3 px-4 py-2.5"
              >
                <span class="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  <Package class="size-3.5" />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium text-foreground">
                    {{ item.name }}
                  </p>
                  <p
                    v-if="item.kind === 'custom' || item.dayLabel"
                    class="truncate text-xs text-muted-foreground"
                  >
                    <template v-if="item.kind === 'custom'">Eigenes Material</template>
                    <template v-if="item.kind === 'custom' && item.dayLabel"> · </template>
                    <template v-if="item.dayLabel">{{ item.dayLabel }}</template>
                  </p>
                </div>
                <Badge
                  variant="outline"
                  as-child
                >
                  <button
                    type="button"
                    class="cursor-pointer transition-colors hover:border-foreground/30 hover:bg-accent hover:text-accent-foreground"
                    :aria-label="`Block „${item.blockTitle}“ im Planer öffnen`"
                    @click="emit('openPlanerBlock', item.blockId)"
                  >
                    <CalendarDays />
                    <span class="max-w-[180px] truncate">{{ item.blockTitle }}</span>
                    <ArrowUpRight class="opacity-60" />
                  </button>
                </Badge>
                <span class="w-10 shrink-0 text-right text-sm font-semibold tabular-nums text-foreground">
                  {{ formatMaterialQuantity(item.quantity) }}
                </span>
              </li>
            </ul>
          </section>
      </div>

      <div
        v-else-if="!normalizedSearch"
        class="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border px-5 py-8 text-center"
      >
        <p class="text-sm font-medium text-foreground">
          Noch kein Material im Planer
        </p>
        <p class="max-w-xs text-xs text-muted-foreground">
          Material aus Programm-, Essens- und sonstigen Blöcken erscheint hier automatisch.
        </p>
      </div>
    </div>
    </div>

    <!-- Suchtreffer leer -->
    <p
      v-if="normalizedSearch && filteredOwnRows.length === 0 && filteredPlannerGroups.length === 0"
      class="py-10 text-center text-sm text-muted-foreground"
    >
      Kein Material für „{{ searchQuery }}“ gefunden.
    </p>

    <!-- Packmodus-Drawer (Desktop Side-Sheet & Mobile Full-Screen) -->
    <ActionPacklistDrawer
      v-model:open="packlistOpen"
      :title="props.actionTitle"
      :date-range="props.actionDateRange"
      :own-items="packlistOwnItems"
      :planner-groups="packlistPlannerGroups"
      :checked-keys="localState.checkedKeys"
      @toggle-item="handleTogglePackItem"
      @reset-checked="handleResetPackChecked"
      @add-quick-item="handleAddQuickItem"
    />
  </div>
</template>
