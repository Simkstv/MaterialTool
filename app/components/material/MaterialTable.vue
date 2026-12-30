<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'

import {
  Tent,
  Utensils,
  Hammer,
  SoapDispenserDroplet,
  Blocks,
  Calendar,
  Info,
  Pencil,
  Trash2,
} from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import SearchInput from '@/components/common/SearchInput.vue'

import {
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/table'
import MaterialContextMenu from './MaterialContextMenu.vue'
import MaterialDetailsDrawer from './MaterialDetailsDrawer.vue'
import MaterialStatusBadge from './MaterialStatusBadge.vue'
import TableCellMaterial from './TableCellMaterial.vue'
import {
  type Material,
  type MaterialCategory,
  type MaterialRow,
  type MaterialStatus,
  appendMaterialRows,
  belongsToStyle,
  categories,
  resolveMaterialIcon,
  statusStyles,
} from './materialConfig'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import materialEmptyBoat from '@/assets/img/emptyStates/material-empty-1.jpg'
import materialEmptyPepps from '@/assets/img/emptyStates/material-empty-pepps.png'

import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

const isGroupsMode = computed(() => props.viewMode === 'groups')
const showQuantity = computed(() => !isGroupsMode.value)
const showBelongsTo = computed(() => props.viewMode === 'items')
const showLocation = computed(() => !isGroupsMode.value)

const columns = computed<DataTableColumn[]>(() => [
  {
    key: 'item',
    label: 'Item',
    colClass: isGroupsMode.value
      ? 'w-[36%]'
      : showBelongsTo.value
        ? 'w-[23%]'
        : 'w-[26%]',
  },
  ...(showQuantity.value
    ? [{ key: 'quantity', label: 'Menge', colClass: 'w-20' }]
    : []),
  ...(showBelongsTo.value
    ? [{ key: 'belongsTo', label: 'Gehört zu', colClass: 'w-[11%]' }]
    : []),
  ...(showLocation.value
    ? [{ key: 'location', label: 'Lagerort' }]
    : []),
  {
    key: 'status',
    label: 'Status',
    colClass: isGroupsMode.value
      ? 'w-[20%]'
      : showBelongsTo.value
        ? 'w-[12%]'
        : 'w-[14%]',
  },
  { key: 'booking', label: 'Buchung' },
  { key: 'actions', label: 'Aktionen', colClass: 'w-32' },
])

// Events

const emit = defineEmits<{
  details: [material: Material]
  edit: [material: Material]
  delete: [material: Material]
  changeStatus: [material: Material]
  reportDamage: [material: Material]
  materialStatusChanged: []
}>()

// Categories (imported from ./materialConfig)

const tabs = [
  { label: 'Alles', value: 'alles' },
  { label: 'Zelte', value: 'zelt', icon: Tent },
  { label: 'Küche', value: 'kueche', icon: Utensils },
  { label: 'Werkzeug & Technik', value: 'tools', icon: Hammer },
  { label: 'Hygiene', value: 'hygiene', icon: SoapDispenserDroplet },
  { label: 'Sonstiges', value: 'sonstiges', icon: Blocks },
]

// States

const internalActiveTab = ref('alles')
const internalSearch = ref('')
const internalLocationFilter = ref<string[]>([])
const internalStatusFilter = ref<MaterialStatus[]>([])

const activeTab = computed({
  get: () => props.activeTab ?? internalActiveTab.value,
  set: (value: string) => {
    internalActiveTab.value = value
  },
})

const search = computed({
  get: () => props.search ?? internalSearch.value,
  set: (value: string) => {
    internalSearch.value = value
  },
})

const selectedLocations = computed<string[]>({
  get: () => {
    const raw = props.locationFilter ?? internalLocationFilter.value
    if (Array.isArray(raw)) return raw
    return raw && raw !== 'all' ? [raw] : []
  },
  set: (value: string[]) => {
    internalLocationFilter.value = value
  },
})

const selectedStatuses = computed<MaterialStatus[]>({
  get: () => {
    const raw = props.statusFilter ?? internalStatusFilter.value
    if (Array.isArray(raw)) return raw
    return raw && raw !== 'all' ? [raw] : []
  },
  set: (value: MaterialStatus[]) => {
    internalStatusFilter.value = value
  },
})

const tableFilterGroups = computed<FilterMenuGroup[]>(() => [
  {
    key: 'status',
    label: 'Status',
    values: selectedStatuses.value,
    options: (Object.keys(statusStyles) as MaterialStatus[]).map(status => ({
      value: status,
      label: status,
      dotClass: statusStyles[status].dot,
    })),
  },
])

function toggleTableFilter({ groupKey, value }: { groupKey: string, value: string }) {
  if (groupKey === 'status') {
    const status = value as MaterialStatus
    selectedStatuses.value = selectedStatuses.value.includes(status)
      ? selectedStatuses.value.filter(s => s !== status)
      : [...selectedStatuses.value, status]
  }
}

const currentPage = ref(1)
const pageSize = ref('30')

const expandedItems = ref<number[]>([1, 10])

const props = withDefaults(defineProps<{
  items?: Material[]
  activeTab?: string
  search?: string
  locationFilter?: string | string[]
  statusFilter?: MaterialStatus | 'all' | MaterialStatus[]
  hideToolbar?: boolean
  readOnly?: boolean
  allowEdit?: boolean
  allowDelete?: boolean
  viewMode?: 'all' | 'items' | 'groups'
}>(), {
  viewMode: 'all',
})

const { frontendOnly } = useCurrentUser()
const localMaterials = props.readOnly ? ref<Material[]>([]) : useScopedFeatureState<Material[]>('materials', () => [])
if (import.meta.dev && frontendOnly && !props.readOnly && !props.items && localMaterials.value.length === 0) {
  void import('./materialMockData').then(({ exampleMaterials }) => {
    if (localMaterials.value.length === 0) {
      localMaterials.value = structuredClone(exampleMaterials)
    }
  })
}
const materials = computed(() => props.items ?? localMaterials.value)
const canEdit = computed(() => !props.readOnly || props.allowEdit === true)
const canDelete = computed(() => !props.readOnly || props.allowDelete === true)

// Expand / collapse

function isExpanded(id: number) {
  return expandedItems.value.includes(id)
}

function toggleExpanded(id: number) {
  if (isExpanded(id)) {
    expandedItems.value = expandedItems.value.filter(
      item => item !== id,
    )
  } else {
    expandedItems.value.push(id)
  }
}

// Filtering

function matchesFilters(material: Material) {
  const searchableFields = [
    material.name,
    material.inventoryNumber,
    material.belongsTo,
    material.location,
    categories[material.category].label,
    material.status,
    material.nextBooking?.actionName,
    material.nextBooking?.dateRange,
  ]

  return (
    (activeTab.value === 'alles' ||
      material.category === activeTab.value) &&

    matchesFuzzyQuery(search.value, searchableFields) &&

    (selectedLocations.value.length === 0 ||
      selectedLocations.value.some(loc => material.location.toLowerCase() === loc.toLowerCase())) &&

    (selectedStatuses.value.length === 0 ||
      selectedStatuses.value.includes(material.status))
  )
}

function filterMaterialTree(material: Material): Material | null {
  const children = (material.children ?? [])
    .map(filterMaterialTree)
    .filter((child): child is Material => child !== null)

  if (!matchesFilters(material) && children.length === 0) {
    return null
  }

  return {
    ...material,
    children,
  }
}

function collectSingleMaterials(items: Material[]): Material[] {
  const result: Material[] = []
  for (const item of items) {
    const hasChildren = Boolean(item.children?.length)
    if (!item.isContainer && !hasChildren) {
      result.push({ ...item, children: undefined })
    }
    if (hasChildren) {
      result.push(...collectSingleMaterials(item.children!))
    }
  }
  return result
}

const filteredMaterials = computed(() => {
  if (props.viewMode === 'items') {
    return collectSingleMaterials(materials.value).filter(matchesFilters)
  }

  if (props.viewMode === 'groups') {
    return materials.value
      .filter(m => m.isContainer || Boolean(m.children?.length))
      .map(filterMaterialTree)
      .filter((material): material is Material => material !== null)
  }

  return materials.value
    .map(filterMaterialTree)
    .filter((material): material is Material => material !== null)
})

function resetFilters() {
  selectedLocations.value = []
  selectedStatuses.value = []
}

const hasFilters = computed(() =>
  selectedLocations.value.length > 0 ||
  selectedStatuses.value.length > 0,
)

const isFiltering = computed(() =>
  activeTab.value !== 'alles' ||
  search.value.trim() !== '' ||
  hasFilters.value,
)

// Pagination

const totalItems = computed(() => filteredMaterials.value.length)

const totalPages = computed(() =>
  Math.max(
    1,
    Math.ceil(totalItems.value / Number(pageSize.value)),
  ),
)

const paginatedMaterials = computed(() => {
  const start = (currentPage.value - 1) * Number(pageSize.value)

  return filteredMaterials.value.slice(
    start,
    start + Number(pageSize.value),
  )
})

watch(
  [activeTab, search, selectedLocations, selectedStatuses, pageSize],
  () => {
    currentPage.value = 1
  },
)

watch(totalPages, (pages) => {
  if (currentPage.value > pages) {
    currentPage.value = pages
  }
})

// Visible table rows

const visibleRows = computed<MaterialRow[]>(() => {
  const rows: MaterialRow[] = []
  appendMaterialRows(
    paginatedMaterials.value,
    0,
    [],
    material => isRowExpanded(material),
    rows,
  )
  return rows
})

const emptyStateImages = [
  { src: materialEmptyBoat, alt: 'Kein Material gefunden' },
  { src: materialEmptyPepps, alt: 'Gar nix mehr?' },
] as const

const emptyImageIndex = ref(1)

watch(
  () => visibleRows.value.length === 0,
  (isEmpty) => {
    if (isEmpty) {
      emptyImageIndex.value = (emptyImageIndex.value + 1) % emptyStateImages.length
    }
  },
  { immediate: true },
)

const currentEmptyImage = computed(() => emptyStateImages[emptyImageIndex.value]!)

const detailsTarget = ref<Material | null>(null)
const liveDetailsTarget = computed(() => {
  const current = detailsTarget.value
  if (!current) return null
  return props.readOnly
    ? (findMaterialById(materials.value, current.id) ?? current)
    : current
})
const detailsDrawerOpen = computed({
  get: () => detailsTarget.value !== null,
  set: (open: boolean) => {
    if (!open) {
      detailsTarget.value = null
    }
  },
})

function findMaterialByName(items: Material[], name: string): Material | null {
  for (const item of items) {
    if (item.name === name) return item
    if (item.children?.length) {
      const nested = findMaterialByName(item.children, name)
      if (nested) return nested
    }
  }
  return null
}

function collectInventoryNumbers(items: Material[]): string[] {
  const result: string[] = []
  for (const item of items) {
    if (item.inventoryNumber) result.push(item.inventoryNumber)
    if (item.children?.length) {
      result.push(...collectInventoryNumbers(item.children))
    }
  }
  return result
}

function collectContainerNames(items: Material[]): string[] {
  const names: string[] = []
  for (const item of items) {
    if (item.isContainer || item.children?.length) {
      names.push(item.name)
    }
    if (item.children?.length) {
      names.push(...collectContainerNames(item.children))
    }
  }
  return Array.from(new Set(names))
}

function getNextMaterialId(items: Material[]): number {
  let maxId = 0
  for (const item of items) {
    if (item.id > maxId) maxId = item.id
    if (item.children?.length) {
      const childMax = getNextMaterialId(item.children)
      if (childMax > maxId) maxId = childMax
    }
  }
  return maxId + 1
}

function addMaterials(newItems: Material[]) {
  if (props.readOnly || newItems.length === 0) return

  const topLevel: Material[] = []
  for (const item of newItems) {
    if (item.belongsTo) {
      const parent = findMaterialByName(localMaterials.value, item.belongsTo)
      if (parent) {
        parent.children = parent.children ? [item, ...parent.children] : [item]
        parent.isContainer = true
        if (!expandedItems.value.includes(parent.id)) {
          expandedItems.value.push(parent.id)
        }
        continue
      }
    }
    topLevel.push(item)
  }

  if (topLevel.length > 0) {
    localMaterials.value = [...topLevel, ...localMaterials.value]
  }
  currentPage.value = 1
}

function findMaterialById(items: Material[], id: number): Material | null {
  for (const item of items) {
    if (item.id === id) return item
    if (item.children?.length) {
      const nested = findMaterialById(item.children, id)
      if (nested) return nested
    }
  }
  return null
}

function updateMaterial(id: number, updates: Partial<Material>): Material | null {
  if (props.readOnly) return null
  const target = findMaterialById(localMaterials.value, id)
  if (!target) return null

  Object.assign(target, updates)
  if (detailsTarget.value?.id === id) {
    detailsTarget.value = target
  }
  return target
}

defineExpose({
  addMaterials,
  updateMaterial,
  getExistingInventoryNumbers: () => collectInventoryNumbers(materials.value),
  getContainerNames: () => collectContainerNames(materials.value),
  getNextId: () => getNextMaterialId(materials.value),
})

function openBelongsToMaterial(belongsTo: string) {
  const groupName = belongsTo.trim()
  if (!groupName) return
  detailsDrawerOpen.value = false
  navigateTo({
    path: '/material/gruppen',
    query: { group: groupName },
  })
}

function requestDetails(material: Material) {
  const source = props.readOnly ? findMaterialById(materials.value, material.id) ?? material : material
  detailsTarget.value = source
  emit('details', source)
}

function handleRowDoubleClick(material: Material, event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('button, a, input, select, textarea, [role="button"]')) {
    return
  }
  requestDetails(material)
}

const deleteTarget = ref<Material | null>(null)
const deleteDialogOpen = computed({
  get: () => deleteTarget.value !== null,
  set: (open: boolean) => {
    if (!open) {
      deleteTarget.value = null
    }
  },
})

function requestDelete(material: Material) {
  if (!canDelete.value) return
  deleteTarget.value = material
}

function removeMaterialById(items: Material[], targetId: number): Material[] {
  return items
    .filter(item => item.id !== targetId)
    .map(item => (
      item.children?.length
        ? { ...item, children: removeMaterialById(item.children, targetId) }
        : item
    ))
}

function confirmDelete() {
  if (!canDelete.value) return
  const target = deleteTarget.value
  if (!target) return

  if (!props.items && !props.readOnly) {
    localMaterials.value = removeMaterialById(localMaterials.value, target.id)
  }
  emit('delete', target)
  deleteTarget.value = null
}

function isRowExpanded(material: Material) {
  return Boolean(material.children?.length) &&
    (isExpanded(material.id) || isFiltering.value)
}
</script>

<template>
  <div class="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-4 pt-4">

    <!-- Toolbar -->

    <div
      v-if="!props.hideToolbar"
      class="flex flex-wrap items-center justify-between gap-4"
    >

      <!-- Category tabs -->

      <Tabs
        v-model="activeTab"
        class="min-w-0"
      >
        <div class="max-w-full overflow-x-auto overflow-y-hidden py-1.5 md:py-0">
          <TabsList variant="nav">

            <TabsTrigger
              v-for="tab in tabs"
              :key="tab.value"
              :value="tab.value"
              variant="nav"
            >
              <component
                :is="tab.icon"
                v-if="tab.icon"
                class="size-4"
              />

              {{ tab.label }}
            </TabsTrigger>

          </TabsList>
        </div>
      </Tabs>

      <!-- Filter and search -->

      <div class="ml-auto flex flex-wrap items-center gap-2">

        <FilterMenu
          :groups="tableFilterGroups"
          @toggle="toggleTableFilter"
          @reset="resetFilters"
        />

        <!-- Search input -->
        <SearchInput
          v-model="search"
          placeholder="Suche nach Material"
          aria-label="Suche nach Material"
          wrapper-class="w-60 max-w-full"
          input-class="md:h-9 md:rounded-lg"
        />

      </div>
    </div>

    <!-- Material table -->

    <DataTable
      :columns="columns"
      :empty="visibleRows.length === 0"
      :table-class="isGroupsMode ? 'min-w-[760px]' : 'min-w-[920px]'"
    >
      <template #empty>
        <EmptyState
          :image="currentEmptyImage.src"
          :image-size="208"
          :title="search.trim() ? `Kein Treffer für '${search.trim()}' gefunden!` : 'Keine Materialien gefunden!'"
          :description="props.readOnly ? 'Es sind keine passenden Materialien im geladenen Bestand vorhanden.' : 'Füge Material hinzu, um eine Materialliste zu starten oder suche nach etwas Sinnvollem.'"
        />
      </template>

      <TableBody class="[&_tr:not(:last-child)>td:not(:first-child)]:border-b [&_tr:not(:last-child)>td:not(:first-child)]:border-border">

          <MaterialContextMenu
            v-for="(row, rowIndex) in visibleRows"
            :key="row.material.id"
            :read-only="props.readOnly"
            :allow-delete="canDelete"
            @change-status="emit('changeStatus', row.material)"
            @report-damage="emit('reportDamage', row.material)"
            @details="requestDetails(row.material)"
            @delete="requestDelete(row.material)"
          >
            <TableRow
              class="group h-14 border-b-0 hover:bg-muted/50"
              @dblclick="handleRowDoubleClick(row.material, $event)"
            >

              <!-- Item -->

              <TableCell class="relative p-0">
                <TableCellMaterial
                  :name="row.material.name"
                  :kategorie="row.material.subCategory ?? categories[row.material.category].label"
                  :icon="resolveMaterialIcon(row.material)"
                  :is-group="row.isGroup"
                  :state="isRowExpanded(row.material) ? 'Open' : 'Default'"
                  :lines="row.lines"
                  :expand-disabled="!row.material.children?.length || isFiltering"
                  :compact-left="props.viewMode === 'items'"
                  @toggle="toggleExpanded(row.material.id)"
                />
                <div
                  v-if="rowIndex < visibleRows.length - 1"
                  class="pointer-events-none absolute bottom-0 right-0 h-px bg-border"
                  :style="{ left: props.viewMode === 'items' ? '0px' : `${row.separatorOffsetPx}px` }"
                  aria-hidden="true"
                />
              </TableCell>

              <!-- Quantity -->

              <TableCell
                v-if="showQuantity"
                class="font-normal tabular-nums text-foreground"
              >
                {{ row.material.quantity }}
              </TableCell>

              <!-- Belongs to -->

              <TableCell v-if="showBelongsTo">

                <Badge
                  v-if="row.material.belongsTo"
                  class="border-transparent"
                  :class="belongsToStyle(row.material.belongsTo)"
                >
                  {{ row.material.belongsTo }}
                </Badge>

                <span
                  v-else
                  class="text-muted-foreground"
                >-</span>

              </TableCell>

              <!-- Location -->

              <TableCell
                v-if="showLocation"
                class="font-normal text-muted-foreground"
              >
                <div
                  class="truncate"
                  :title="row.material.location"
                >
                  {{ row.material.location }}
                </div>
              </TableCell>

              <!-- Status -->

              <TableCell>
                <MaterialStatusBadge :status="row.material.status" />
              </TableCell>

              <!-- Next booking -->

              <TableCell>
                <div
                  v-if="row.material.nextBooking"
                  class="flex min-w-0 items-center gap-2"
                  :title="`${row.material.nextBooking.actionName} (${row.material.nextBooking.dateRange})`"
                >
                  <Calendar class="size-4 shrink-0 text-muted-foreground" />
                  <div class="flex min-w-0 flex-col">
                    <span class="truncate text-sm leading-5 font-normal text-foreground">
                      {{ row.material.nextBooking.actionName }}
                    </span>
                    <span class="truncate text-xs leading-4 font-normal text-muted-foreground">
                      {{ row.material.nextBooking.dateRange }}
                    </span>
                  </div>
                </div>
                <span
                  v-else
                  class="text-muted-foreground"
                >
                  -
                </span>
              </TableCell>

              <!-- Actions -->

              <TableCell>
                <TooltipProvider :delay-duration="250">
                  <div
                    class="flex items-center gap-1 transition-opacity
                           pointer-fine:opacity-0
                           group-hover:opacity-100
                           has-[:focus-visible]:opacity-100"
                  >
                    <Tooltip>
                      <TooltipTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Details anzeigen"
                          @click="requestDetails(row.material)"
                        >
                          <Info class="size-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        Details anzeigen
                      </TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Bearbeiten"
                          :disabled="!canEdit"
                          @click="emit('edit', row.material)"
                        >
                          <Pencil class="size-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        Bearbeiten
                      </TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger as-child>
                        <Button
                          variant="ghost-destructive"
                          size="icon-sm"
                          aria-label="Löschen"
                          :disabled="!canDelete"
                          @click="requestDelete(row.material)"
                        >
                          <Trash2 class="size-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        Löschen
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </TooltipProvider>
              </TableCell>

            </TableRow>
          </MaterialContextMenu>
        </TableBody>
    </DataTable>

    <!-- Pagination -->
    <PaginationBar
      v-model:current-page="currentPage"
      v-model:page-size="pageSize"
      :total-items="totalItems"
    />

    <MaterialDetailsDrawer
      v-model:open="detailsDrawerOpen"
      :material="liveDetailsTarget"
      :read-only="props.readOnly"
      @select-belongs-to="openBelongsToMaterial"
      @propose-change="material => emit('edit', material)"
      @report-damage="material => emit('reportDamage', material)"
      @material-status-changed="emit('materialStatusChanged')"
    />

    <ConfirmDialog
      v-model:open="deleteDialogOpen"
      :title="`„${deleteTarget?.name}“ löschen?`"
      :description="props.readOnly
        ? 'Das Material wird archiviert. Container mit aktivem Inhalt können nicht gelöscht werden.'
        : deleteTarget?.children?.length
          ? 'Diese Gruppe und alle darin enthaltenen Materialien werden unwiderruflich gelöscht.'
          : 'Dieses Material wird unwiderruflich aus der Materialliste entfernt.'"
      @confirm="confirmDelete"
    />

  </div>
</template>