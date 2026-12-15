<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import {
  Tent,
  Utensils,
  Hammer,
  Blocks,
  Search,
  ListFilter,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Pencil,
  Trash2,
} from '@lucide/vue'

import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue'

import {
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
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

import MaterialContextMenu from './MaterialContextMenu.vue'
import TableCellMaterial, { type TableCellMaterialLine } from './TableCellMaterial.vue'
import { type GroupLinePosition, type GroupLineVariant } from './GroupLine.vue'
import { type MaterialIconName } from './MaterialIcons.vue'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'

// Types

type MaterialCategory = 'zelt' | 'kueche' | 'tools' | 'sonstiges'
type MaterialStatus = 'Im Lager' | 'In Reparatur' | 'Außer Haus' | 'Beschädigt'
type MaterialCondition = 'Intakt' | 'Prüfung' | 'Beschädigt' | 'Defekt'

interface Material {
  id: number
  name: string
  quantity: number
  belongsTo?: string
  category: MaterialCategory
  subCategory?: string
  icon?: MaterialIconName
  location: string
  status: MaterialStatus
  condition: MaterialCondition
  isContainer?: boolean
  children?: Material[]
}

interface MaterialRow {
  material: Material
  isGroup: boolean
  lines: TableCellMaterialLine[]
  separatorOffsetPx: number
}

const columns: DataTableColumn[] = [
  { key: 'item', label: 'Item', colClass: 'min-w-65' },
  { key: 'quantity', label: 'Menge', colClass: 'w-20' },
  { key: 'belongsTo', label: 'Gehört zu', colClass: 'w-35' },
  { key: 'location', label: 'Lagerort', colClass: 'w-60' },
  { key: 'status', label: 'Status', colClass: 'w-35' },
  { key: 'condition', label: 'Zustand', colClass: 'w-25' },
  { key: 'actions', label: 'Aktionen', colClass: 'w-30' },
]

// Events

const emit = defineEmits<{
  details: [material: Material]
  edit: [material: Material]
  delete: [material: Material]
  changeStatus: [material: Material]
  reportDamage: [material: Material]
}>()

// Categories

const categories = {
  zelt: {
    label: 'Zelt',
    icon: Tent,
  },
  kueche: {
    label: 'Küche',
    icon: Utensils,
  },
  tools: {
    label: 'Werkzeug',
    icon: Hammer,
  },
  sonstiges: {
    label: 'Sonstiges',
    icon: Blocks,
  },
}

const tabs = [
  { label: 'Alles', value: 'alles' },
  { label: 'Zelte', value: 'zelt', icon: Tent },
  { label: 'Küche', value: 'kueche', icon: Utensils },
  { label: 'Werkzeug & Technik', value: 'tools', icon: Hammer },
  { label: 'Sonstiges', value: 'sonstiges', icon: Blocks },
]

// States

const internalActiveTab = ref('alles')
const internalSearch = ref('')
const internalLocationFilter = ref<string>('all')
const internalStatusFilter = ref<MaterialStatus | 'all'>('all')
const internalConditionFilter = ref<MaterialCondition | 'all'>('all')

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

const conditionFilter = computed({
  get: () => props.conditionFilter ?? internalConditionFilter.value,
  set: (value: MaterialCondition | 'all') => {
    internalConditionFilter.value = value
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
    condition: 'Intakt',
    ...overrides,
  }
}

const exampleMaterials: Material[] = [
  createMaterial(1, 'Kothe 1', {
    subCategory: 'Zelte',
    icon: 'Kothe',
    isContainer: true,
    children: [
      createMaterial(10, 'Kiste Kothe 1', {
        belongsTo: 'Kothe 1',
        subCategory: 'Zelte / Kiste',
        icon: 'Kiste',
        isContainer: true,
        children: [
          ...Array.from({ length: 4 }, (_, index) =>
            createMaterial(101 + index, 'Kothenblatt', {
              belongsTo: 'Kothe 1',
              subCategory: 'Zelte / Material',
              icon: 'Kothenblatt',
              condition: index === 1 ? 'Defekt' : 'Intakt',
            }),
          ),
          createMaterial(107, 'Heringe', {
            belongsTo: 'Kothe 1',
            subCategory: 'Zelte / Material',
            icon: 'Heringe',
            quantity: 8,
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

const props = defineProps<{
  items?: Material[]
  activeTab?: string
  search?: string
  locationFilter?: string
  statusFilter?: MaterialStatus | 'all'
  conditionFilter?: MaterialCondition | 'all'
  hideToolbar?: boolean
}>()

const materials = computed(() => props.items ?? exampleMaterials)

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
    material.condition,
  ]

  return (
    (activeTab.value === 'alles' ||
      material.category === activeTab.value) &&

    matchesFuzzyQuery(search.value, searchableFields) &&

    (locationFilter.value === 'all' ||
      material.location.toLowerCase() === locationFilter.value.toLowerCase()) &&

    (statusFilter.value === 'all' ||
      material.status === statusFilter.value) &&

    (conditionFilter.value === 'all' ||
      material.condition === conditionFilter.value)
  )
}

const categoryFallbackIcons: Record<MaterialCategory, MaterialIconName> = {
  zelt: 'Kothe',
  kueche: 'Besteck',
  tools: 'Hammer',
  sonstiges: 'Papier',
}

function resolveMaterialIcon(material: Material): MaterialIconName {
  if (material.icon) {
    return material.icon
  }

  const name = material.name.toLowerCase()
  if (material.isContainer || name.includes('kiste')) return 'Kiste'
  if (name.includes('kothenblatt')) return 'Kothenblatt'
  if (name.includes('jurtenbahn')) return 'Jurtenbahn'
  if (name.includes('kothe')) return 'Kothe'
  if (name.includes('jurte')) return 'Jurte'
  if (name.includes('sudan')) return 'Sudan'
  if (name.includes('sg 20') || name.includes('sg20')) return 'SG 20/30'
  if (name.includes('seil')) return 'Seil'
  if (name.includes('hering')) return 'Heringe'
  if (name.includes('stange')) return 'Stangen'
  if (name.includes('topf')) return 'Topf'
  if (name.includes('messer')) return 'Messer'
  if (name.includes('besteck')) return 'Besteck'
  if (name.includes('schraubenzieher')) return 'Schraubenzieher'
  if (name.includes('hammer')) return 'Hammer'
  if (name.includes('stecker')) return 'Stecker'
  if (name.includes('lampe') || name.includes('licht')) return 'Lampe'
  if (name.includes('feuer')) return 'Feuer'
  if (name.includes('nebel') || name.includes('technik')) return 'Technik'

  return categoryFallbackIcons[material.category]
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

const filteredMaterials = computed(() =>
  materials.value
    .map(filterMaterialTree)
    .filter((material): material is Material => material !== null),
)

function resetFilters() {
  locationFilter.value = 'all'
  statusFilter.value = 'all'
  conditionFilter.value = 'all'
}

const hasFilters = computed(() =>
  locationFilter.value !== 'all' ||
  statusFilter.value !== 'all' ||
  conditionFilter.value !== 'all',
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
  [activeTab, search, statusFilter, conditionFilter, pageSize],
  () => {
    currentPage.value = 1
  },
)

watch(totalPages, () => {
  changePage(currentPage.value)
})

// Visible table rows

function getLinePosition(index: number, total: number): GroupLinePosition {
  if (total === 1) return 'Single'
  if (index === total - 1) return 'Last'
  if (index === 0) return 'First'
  return 'Middle'
}

function getSeparatorOffsetPx(
  depth: number,
  isOpen: boolean,
  isLast: boolean,
  lineIsLastStack: boolean[],
): number {
  if (depth === 0) return 0
  if (isOpen || !isLast) return 48 + (depth - 1) * 40

  for (let k = lineIsLastStack.length - 1; k >= 0; k -= 1) {
    if (!lineIsLastStack[k]) {
      return 48 + k * 40
    }
  }

  return 0
}

function appendMaterialRows(
  items: Material[],
  depth: number,
  lineIsLastStack: boolean[],
  rows: MaterialRow[],
) {
  items.forEach((material, index) => {
    const children = material.children ?? []
    const isGroup = Boolean(material.isContainer || children.length)
    const isLast = index === items.length - 1
    const isOpen = Boolean(children.length && (isExpanded(material.id) || isFiltering.value))

    const lines: TableCellMaterialLine[] = []
    for (let level = 0; level < depth; level += 1) {
      const variant: GroupLineVariant = level === 0 ? 'Group' : 'Nested Group'
      if (level < depth - 1) {
        lines.push({
          variant,
          position: 'Middle',
          showBranch: false,
          hidden: lineIsLastStack[level],
        })
      }
      else {
        lines.push({
          variant,
          position: getLinePosition(index, items.length),
          showBranch: true,
        })
      }
    }

    rows.push({
      material,
      isGroup,
      lines,
      separatorOffsetPx: getSeparatorOffsetPx(depth, isOpen, isLast, lineIsLastStack),
    })

    if (isOpen) {
      const nextStack = depth >= 1 ? [...lineIsLastStack, isLast] : lineIsLastStack
      appendMaterialRows(children, depth + 1, nextStack, rows)
    }
  })
}

const visibleRows = computed<MaterialRow[]>(() => {
  const rows: MaterialRow[] = []
  appendMaterialRows(paginatedMaterials.value, 0, [], rows)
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

// Badge styling

const statusStyles: Record<MaterialStatus, { badge: string; dot: string }> = {
  'Im Lager': {
    badge: 'bg-[#e6f7ed] text-[#193b2d] dark:bg-[#29a383]/15 dark:text-[#6ee7b7] dark:border-[#29a383]/25',
    dot: 'bg-[#29a383]',
  },
  'In Reparatur': {
    badge: 'bg-[#fef9c3] text-[#713f12] dark:bg-[#f5d90a]/15 dark:text-[#fde047] dark:border-[#f5d90a]/25',
    dot: 'bg-[#f5d90a]',
  },
  'Außer Haus': {
    badge: 'bg-[#e6f4fe] text-[#193b2d] dark:bg-[#0090ff]/15 dark:text-[#7dd3fc] dark:border-[#0090ff]/25',
    dot: 'bg-[#0090ff]',
  },
  'Beschädigt': {
    badge: 'bg-[#fce7eb] text-[#193b2d] dark:bg-[#e54666]/15 dark:text-[#fda4af] dark:border-[#e54666]/25',
    dot: 'bg-[#e54666]',
  },
}

const conditionStyles: Record<MaterialCondition, string> = {
  Intakt: 'bg-[#e6f7ed] text-[#208368] dark:bg-[#29a383]/15 dark:text-[#6ee7b7] dark:border-[#29a383]/25',
  Prüfung: 'bg-[#fef9c3] text-[#854d0e] dark:bg-[#f5d90a]/15 dark:text-[#fde047] dark:border-[#f5d90a]/25',
  Beschädigt: 'bg-[#ffedd5] text-[#9a3412] dark:bg-[#f97316]/15 dark:text-[#fdba74] dark:border-[#f97316]/25',
  Defekt: 'bg-[#fce1e1] text-[#e7000b] dark:bg-[#e54666]/15 dark:text-[#fca5a5] dark:border-[#e54666]/25',
}

function belongsToStyle(value?: string) {
  if (value?.startsWith('Kothe')) {
    return 'bg-[#e5484d] text-white'
  }

  if (value?.startsWith('Sudan')) {
    return 'bg-[#0090ff] text-white'
  }

  return 'bg-secondary text-secondary-foreground'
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

  materials.value = removeMaterialById(materials.value, target.id)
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
          <TabsList class="h-9 w-max gap-0 rounded-lg bg-secondary p-1">

            <TabsTrigger
              v-for="tab in tabs"
              :key="tab.value"
              :value="tab.value"
              class="h-7 flex-none gap-1.5 rounded-md border-0 px-3
                     text-sm font-medium shadow-none
                     data-[state=active]:bg-background
                     data-[state=active]:text-foreground
                     data-[state=active]:shadow-none"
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
              v-for="status in (
                ['Im Lager', 'Außer Haus', 'Beschädigt'] as const
              )"
              :key="status"
              @select="statusFilter = status"
            >
              {{ status }}
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuLabel>Zustand</DropdownMenuLabel>

            <DropdownMenuItem @select="conditionFilter = 'all'">
              Alle Zustände
            </DropdownMenuItem>

            <DropdownMenuItem @select="conditionFilter = 'Intakt'">
              Intakt
            </DropdownMenuItem>

            <DropdownMenuItem @select="conditionFilter = 'Defekt'">
              Defekt
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem @select="resetFilters">
              Filter zurücksetzen
            </DropdownMenuItem>

          </DropdownMenuContent>
        </DropdownMenu>

        <!-- Search input -->

        <div class="relative w-60 max-w-full">

          <Search
            class="pointer-events-none absolute left-3 top-1/2
                   size-4 -translate-y-1/2 text-muted-foreground"
          />

          <Input
            v-model="search"
            placeholder="Suche nach Material"
            aria-label="Suche nach Material"
            class="h-9 rounded-lg pl-8.5"
          />

        </div>

      </div>
    </div>

    <!-- Material table -->

    <DataTable
      :columns="columns"
      :empty="visibleRows.length === 0"
      table-class="min-w-[1100px]"
    >
      <template #empty>
        <Empty>
          <EmptyHeader class="max-w-md">
            <EmptyMedia class="mb-4">
              <img
                :src="currentEmptyImage.src"
                :alt="currentEmptyImage.alt"
                class="size-52 rounded-xl object-cover"
              >
            </EmptyMedia>
            <EmptyTitle>
              {{ search.trim() ? `Kein Treffer für "${search.trim()}" gefunden!` : 'Keine Materialien gefunden!' }}
            </EmptyTitle>
            <EmptyDescription>
              Füge Material hinzu, um eine Materialliste zu starten oder suche nach etwas Sinnvollem.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </template>

      <TableBody class="[&_tr:not(:last-child)>td:not(:first-child)]:border-b [&_tr:not(:last-child)>td:not(:first-child)]:border-border">

          <MaterialContextMenu
            v-for="(row, rowIndex) in visibleRows"
            :key="row.material.id"
            @change-status="emit('changeStatus', row.material)"
            @report-damage="emit('reportDamage', row.material)"
            @details="emit('details', row.material)"
            @delete="requestDelete(row.material)"
          >
            <TableRow
              class="group h-14 border-b-0 font-medium hover:bg-secondary/70"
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
                  @toggle="toggleExpanded(row.material.id)"
                />
                <div
                  v-if="rowIndex < visibleRows.length - 1"
                  class="pointer-events-none absolute bottom-0 right-0 h-px bg-border"
                  :style="{ left: `${row.separatorOffsetPx}px` }"
                  aria-hidden="true"
                />
              </TableCell>

              <!-- Quantity -->

              <TableCell>
                {{ row.material.quantity }}
              </TableCell>

              <!-- Belongs to -->

              <TableCell>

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

              <TableCell>
                <div
                  class="truncate"
                  :title="row.material.location"
                >
                  {{ row.material.location }}
                </div>
              </TableCell>

              <!-- Status -->

              <TableCell>
                <Badge
                  class="h-5.5 gap-1 border-transparent"
                  :class="statusStyles[row.material.status].badge"
                >
                  <span
                    class="size-2 shrink-0 rounded-full"
                    :class="statusStyles[row.material.status].dot"
                  />

                  {{ row.material.status }}
                </Badge>
              </TableCell>

              <!-- Condition -->

              <TableCell>
                <Badge
                  class="h-5.5 border-transparent"
                  :class="conditionStyles[row.material.condition]"
                >
                  {{ row.material.condition }}
                </Badge>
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
                          @click="emit('details', row.material)"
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

    <AlertDialog v-model:open="deleteDialogOpen">
      <AlertDialogContent @close-auto-focus.prevent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            „{{ deleteTarget?.name }}“ löschen?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {{
              deleteTarget?.children?.length
                ? 'Diese Gruppe und alle darin enthaltenen Materialien werden unwiderruflich gelöscht.'
                : 'Dieses Material wird unwiderruflich aus der Materialliste entfernt.'
            }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            :class="buttonVariants({ variant: 'destructive' })"
            @click="confirmDelete"
          >
            Löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

  </div>
</template>