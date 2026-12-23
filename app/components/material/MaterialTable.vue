<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import {
  Tent,
  Utensils,
  Hammer,
  SoapDispenserDroplet,
  Blocks,
  Calendar,
  ListFilter,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Pencil,
  Trash2,
} from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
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
        ? 'w-[26%]'
        : 'w-[28%]',
  },
  ...(showQuantity.value
    ? [{ key: 'quantity', label: 'Menge', colClass: 'w-20' }]
    : []),
  ...(showBelongsTo.value
    ? [{ key: 'belongsTo', label: 'Gehört zu', colClass: 'w-[13%]' }]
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
        ? 'w-[13%]'
        : 'w-[15%]',
  },
  { key: 'booking', label: 'Buchung' },
  { key: 'actions', label: 'Aktionen', colClass: 'w-30' },
])

// Events

const emit = defineEmits<{
  details: [material: Material]
  edit: [material: Material]
  delete: [material: Material]
  changeStatus: [material: Material]
  reportDamage: [material: Material]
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
const internalLocationFilter = ref<string>('all')
const internalStatusFilter = ref<MaterialStatus | 'all'>('all')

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

const locationFilter = computed({
  get: () => props.locationFilter ?? internalLocationFilter.value,
  set: (value: string) => {
    internalLocationFilter.value = value
  },
})

const statusFilter = computed({
  get: () => props.statusFilter ?? internalStatusFilter.value,
  set: (value: MaterialStatus | 'all') => {
    internalStatusFilter.value = value
  },
})

const currentPage = ref(1)
const pageSize = ref('30')

const expandedItems = ref<number[]>([1, 10])

// Example data

function createMaterial(
  id: number,
  name: string,
  overrides: Partial<Material> = {},
): Material {
  return {
    id,
    name,
    quantity: 1,
    category: 'zelt',
    location: 'Materialkeller / vorne',
    status: 'Im Lager',
    ...overrides,
  }
}

// TODO(backend): Platzhalter-Materialliste später über Material-API laden
const exampleMaterials: Material[] = [
  createMaterial(1, 'Kothe 1', {
    subCategory: 'Zelte',
    icon: 'Kothe',
    isContainer: true,
    nextBooking: {
      actionName: 'Pfingstlager',
      dateRange: '14.–17. Mai',
    },
    children: [
      createMaterial(10, 'Kiste Kothe 1', {
        belongsTo: 'Kothe 1',
        subCategory: 'Zelte / Kiste',
        icon: 'Kiste',
        isContainer: true,
        nextBooking: {
          actionName: 'Pfingstlager',
          dateRange: '14.–17. Mai',
        },
        children: [
          ...Array.from({ length: 4 }, (_, index) =>
            createMaterial(101 + index, 'Kothenblatt', {
              belongsTo: 'Kothe 1',
              subCategory: 'Zelte / Material',
              icon: 'Kothenblatt',
              status: index === 1 ? 'Defekt' : 'Im Lager',
              nextBooking: index === 1
                ? undefined
                : {
                    actionName: 'Pfingstlager',
                    dateRange: '14.–17. Mai',
                  },
            }),
          ),
          createMaterial(107, 'Heringe', {
            belongsTo: 'Kothe 1',
            subCategory: 'Zelte / Material',
            icon: 'Heringe',
            quantity: 8,
            nextBooking: {
              actionName: 'Pfingstlager',
              dateRange: '14.–17. Mai',
            },
          }),
        ],
      }),
      createMaterial(105, 'Seil', {
        belongsTo: 'Kothe 1',
        subCategory: 'Zelte / Material',
        icon: 'Seil',
        quantity: 2,
      }),
      createMaterial(2, 'Stangen Kothe 1', {
        belongsTo: 'Kothe 1',
        subCategory: 'Zelte / Material',
        icon: 'Stangen',
        quantity: 4,
        location: 'Materialkeller / Stangenlager',
        nextBooking: {
          actionName: 'Pfingstlager',
          dateRange: '14.–17. Mai',
        },
      }),
    ],
  }),

  createMaterial(3, 'T-Hering Kiste', {
    isContainer: true,
    children: [
      createMaterial(301, 'T-Hering', {
        quantity: 20,
      }),
    ],
  }),

  createMaterial(4, 'Nebelmaschine', {
    category: 'sonstiges',
    location: 'Materialkeller / hinten',
    status: 'Beschädigt',
  }),

  createMaterial(5, 'Sudan 1', {
    belongsTo: 'Sudan 1',
    subCategory: 'Zelte',
    icon: 'Sudan',
    isContainer: true,
    nextBooking: {
      actionName: 'Sommerlager',
      dateRange: '18.–25. Juli',
    },
  }),

  createMaterial(6, 'Jurte 1', {
    subCategory: 'Zelte',
    icon: 'Jurte',
    isContainer: true,
  }),

  createMaterial(7, 'SG 20', {
    subCategory: 'Zelte',
    icon: 'SG 20/30',
    isContainer: true,
  }),

  createMaterial(8, 'Topf', {
    category: 'kueche',
    subCategory: 'Küche',
    icon: 'Topf',
    location: 'Materialkeller / hinten',
    status: 'Außer Haus',
    nextBooking: {
      actionName: 'Stufenwochenende',
      dateRange: '05.–07. Juni',
    },
  }),

  createMaterial(9, 'Outdoor Lichterkette', {
    category: 'sonstiges',
    quantity: 2,
    location: 'Gruppenraum',
  }),

  createMaterial(14, 'Werkzeug Kiste', {
    category: 'tools',
    isContainer: true,
  }),
]

const props = withDefaults(defineProps<{
  items?: Material[]
  activeTab?: string
  search?: string
  locationFilter?: string
  statusFilter?: MaterialStatus | 'all'
  hideToolbar?: boolean
  viewMode?: 'all' | 'items' | 'groups'
}>(), {
  viewMode: 'all',
})

const localMaterials = ref<Material[]>(exampleMaterials)
const materials = computed(() => props.items ?? localMaterials.value)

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

    (locationFilter.value === 'all' ||
      material.location.toLowerCase() === locationFilter.value.toLowerCase()) &&

    (statusFilter.value === 'all' ||
      material.status === statusFilter.value)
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
  locationFilter.value = 'all'
  statusFilter.value = 'all'
}

const hasFilters = computed(() =>
  locationFilter.value !== 'all' ||
  statusFilter.value !== 'all',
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

const visiblePages = computed<(number | string)[]>(() => {
  const total = totalPages.value
  const page = currentPage.value

  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }

  if (page <= 3) {
    return [1, 2, 3, '...', total]
  }

  if (page >= total - 2) {
    return [1, '...', total - 2, total - 1, total]
  }

  return [1, 'left', page, 'right', total]
})

function changePage(page: number) {
  currentPage.value = Math.min(
    totalPages.value,
    Math.max(1, page),
  )
}

watch(
  [activeTab, search, statusFilter, pageSize],
  () => {
    currentPage.value = 1
  },
)

watch(totalPages, () => {
  changePage(currentPage.value)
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
  if (newItems.length === 0) return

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

defineExpose({
  addMaterials,
  getExistingInventoryNumbers: () => collectInventoryNumbers(materials.value),
  getContainerNames: () => collectContainerNames(materials.value),
  getNextId: () => getNextMaterialId(materials.value),
})

function openBelongsToMaterial(belongsTo: string) {
  const match = findMaterialByName(materials.value, belongsTo)
  if (match) {
    detailsTarget.value = match
  }
}

function requestDetails(material: Material) {
  detailsTarget.value = material
  emit('details', material)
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
  const target = deleteTarget.value
  if (!target) return

  if (!props.items) {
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
        <div class="max-w-full overflow-x-auto">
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

        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              variant="outline"
              class="gap-0 rounded-lg p-0!"
            >
              <span class="flex items-center gap-1.5 px-2.5">
                <ListFilter class="size-4" />
                Filter

                <span
                  v-if="hasFilters"
                  class="size-1.5 rounded-full bg-primary"
                />
              </span>

              <span class="flex size-9 items-center justify-center border-l">
                <ChevronDown class="size-4" />
              </span>
            </Button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" class="w-48">

            <DropdownMenuLabel>Status</DropdownMenuLabel>

            <DropdownMenuItem @select="statusFilter = 'all'">
              Alle Status
            </DropdownMenuItem>

            <DropdownMenuItem
              v-for="status in (Object.keys(statusStyles) as MaterialStatus[])"
              :key="status"
              @select="statusFilter = status"
            >
              {{ status }}
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem @select="resetFilters">
              Filter zurücksetzen
            </DropdownMenuItem>

          </DropdownMenuContent>
        </DropdownMenu>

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
      :table-class="isGroupsMode ? 'min-w-[760px]' : 'min-w-[1100px]'"
    >
      <template #empty>
        <EmptyState
          :image="currentEmptyImage.src"
          :image-size="208"
          :title="search.trim() ? `Kein Treffer für '${search.trim()}' gefunden!` : 'Keine Materialien gefunden!'"
          description="Füge Material hinzu, um eine Materialliste zu starten oder suche nach etwas Sinnvollem."
        />
      </template>

      <TableBody class="[&_tr:not(:last-child)>td:not(:first-child)]:border-b [&_tr:not(:last-child)>td:not(:first-child)]:border-border">

          <MaterialContextMenu
            v-for="(row, rowIndex) in visibleRows"
            :key="row.material.id"
            @change-status="emit('changeStatus', row.material)"
            @report-damage="emit('reportDamage', row.material)"
            @details="requestDetails(row.material)"
            @delete="requestDelete(row.material)"
          >
            <TableRow
              class="group h-14 border-b-0 font-medium hover:bg-muted/50"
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

              <TableCell v-if="showQuantity">
                {{ row.material.quantity }}
              </TableCell>

              <!-- Belongs to -->

              <TableCell v-if="showBelongsTo">

                <Badge
                  v-if="row.material.belongsTo"
                  class="h-5.5 border-transparent"
                  :class="belongsToStyle(row.material.belongsTo)"
                >
                  {{ row.material.belongsTo }}
                </Badge>

                <span v-else>-</span>

              </TableCell>

              <!-- Location -->

              <TableCell v-if="showLocation">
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
                    <span class="truncate text-sm leading-5 font-medium text-foreground">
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
                    class="flex items-center gap-2 transition-opacity
                           pointer-fine:opacity-0
                           group-hover:opacity-100
                           has-[:focus-visible]:opacity-100"
                  >
                    <Tooltip>
                      <TooltipTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon"
                          class="size-7"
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
                          size="icon"
                          class="size-7"
                          aria-label="Bearbeiten"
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
                          variant="ghost"
                          size="icon"
                          class="size-7 text-destructive
                                 hover:bg-destructive/10
                                 hover:text-destructive"
                          aria-label="Löschen"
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

    <div class="flex shrink-0 flex-wrap items-center justify-between gap-4">

      <!-- Page navigation -->

      <div class="flex items-center gap-0.5">

        <Button
          variant="ghost"
          size="icon"
          aria-label="Vorherige Seite"
          :disabled="currentPage === 1"
          @click="changePage(currentPage - 1)"
        >
          <ChevronLeft class="size-4" />
        </Button>

        <div class="flex h-9 items-center rounded-lg bg-secondary p-1">

          <template
            v-for="page in visiblePages"
            :key="page"
          >

            <Button
              v-if="typeof page === 'number'"
              variant="ghost"
              size="icon"
              class="size-7 font-medium"
              :class="currentPage === page
                ? 'bg-background text-foreground hover:bg-background'
                : 'text-muted-foreground'"
              :aria-current="currentPage === page ? 'page' : undefined"
              @click="changePage(page)"
            >
              {{ page }}
            </Button>

            <span
              v-else
              class="flex size-7 items-center justify-center
                     text-sm text-muted-foreground"
            >
              ...
            </span>

          </template>

        </div>

        <Button
          variant="ghost"
          size="icon"
          aria-label="Nächste Seite"
          :disabled="currentPage === totalPages"
          @click="changePage(currentPage + 1)"
        >
          <ChevronRight class="size-4" />
        </Button>

      </div>

      <!-- Items per page -->

      <div class="flex items-center gap-2 text-sm text-muted-foreground">

        <span>Pro Seite</span>

        <Select v-model="pageSize">

          <SelectTrigger
            class="w-auto min-w-15 text-foreground"
            aria-label="Einträge pro Seite"
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem
              v-for="size in [10, 20, 30, 50, 100]"
              :key="size"
              :value="String(size)"
            >
              {{ size }}
            </SelectItem>
          </SelectContent>

        </Select>

        <span>von {{ totalItems }} Items</span>

      </div>
    </div>

    <MaterialDetailsDrawer
      v-model:open="detailsDrawerOpen"
      :material="detailsTarget"
      @select-belongs-to="openBelongsToMaterial"
      @propose-change="material => emit('edit', material)"
      @report-damage="material => emit('reportDamage', material)"
    />

    <ConfirmDialog
      v-model:open="deleteDialogOpen"
      :title="`„${deleteTarget?.name}“ löschen?`"
      :description="deleteTarget?.children?.length
        ? 'Diese Gruppe und alle darin enthaltenen Materialien werden unwiderruflich gelöscht.'
        : 'Dieses Material wird unwiderruflich aus der Materialliste entfernt.'"
      @confirm="confirmDelete"
    />

  </div>
</template>