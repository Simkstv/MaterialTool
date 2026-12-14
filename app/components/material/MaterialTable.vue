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

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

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

import MaterialContextMenu from './MaterialContextMenu.vue'
import TableCellMaterial, { type TableCellMaterialVariante } from './TableCellMaterial.vue'
import { type GroupLinePosition } from './GroupLine.vue'
import { type MaterialIconName } from './MaterialIcons.vue'

// Types

type MaterialCategory = 'zelt' | 'kueche' | 'tools' | 'sonstiges'
type MaterialStatus = 'Im Lager' | 'Außer Haus' | 'Beschädigt'
type MaterialCondition = 'Intakt' | 'Defekt'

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
  variante: TableCellMaterialVariante
  isChild: boolean
  linePosition: GroupLinePosition
  nestedLinePosition: GroupLinePosition
  parentIsLast: boolean
  separatorOffsetClass: 'left-0' | 'left-12' | 'left-[88px]'
}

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
  const query = search.value.trim().toLowerCase()

  const searchableText = [
    material.name,
    material.belongsTo,
    material.location,
    categories[material.category].label,
    material.status,
    material.condition,
  ].filter(Boolean).join(' ').toLowerCase()

  return (
    (activeTab.value === 'alles' ||
      material.category === activeTab.value) &&

    (!query || searchableText.includes(query)) &&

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
  statusFilter.value = 'all'
  conditionFilter.value = 'all'
}

const hasFilters = computed(() =>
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
  if (index === total - 1) return 'Last'
  if (index === 0) return 'First'
  return 'Middle'
}

const visibleRows = computed<MaterialRow[]>(() => {
  const rows: MaterialRow[] = []

  for (const material of paginatedMaterials.value) {
    const children = material.children ?? []
    const isGroup = Boolean(material.isContainer || children.length)

    rows.push({
      material,
      variante: isGroup ? 'Group' : 'Item',
      isChild: false,
      linePosition: 'First',
      nestedLinePosition: 'First',
      parentIsLast: false,
      separatorOffsetClass: 'left-0',
    })

    if (children.length && (isExpanded(material.id) || isFiltering.value)) {
      children.forEach((child, childIndex) => {
        const grandChildren = child.children ?? []
        const isNestedGroup = Boolean(child.isContainer || grandChildren.length)
        const childLinePosition = getLinePosition(childIndex, children.length)
        const childIsLast = childIndex === children.length - 1
        const childIsOpen = Boolean(grandChildren.length && (isExpanded(child.id) || isFiltering.value))

        rows.push({
          material: child,
          variante: isNestedGroup ? 'Nested Group' : 'Nested Item',
          isChild: true,
          linePosition: childLinePosition,
          nestedLinePosition: 'First',
          parentIsLast: false,
          separatorOffsetClass: !childIsLast || childIsOpen ? 'left-12' : 'left-0',
        })

        if (childIsOpen) {
          grandChildren.forEach((grandChild, grandIndex) => {
            const grandLinePosition = getLinePosition(grandIndex, grandChildren.length)
            const grandIsLast = grandIndex === grandChildren.length - 1
            let separatorOffsetClass: 'left-0' | 'left-12' | 'left-[88px]' = 'left-[88px]'
            if (grandIsLast) {
              separatorOffsetClass = childIsLast ? 'left-0' : 'left-12'
            }

            rows.push({
              material: grandChild,
              variante: 'Nested Nested Item',
              isChild: true,
              linePosition: childLinePosition,
              nestedLinePosition: grandLinePosition,
              parentIsLast: childIsLast,
              separatorOffsetClass,
            })
          })
        }
      })
    }
  }

  return rows
})

// Badge styling

const statusStyles = {
  'Im Lager': {
    badge: 'bg-[#e6f7ed] text-[#193b2d]',
    dot: 'bg-[#29a383]',
  },
  'Außer Haus': {
    badge: 'bg-[#e6f4fe] text-[#193b2d]',
    dot: 'bg-[#6e56cf]',
  },
  'Beschädigt': {
    badge: 'bg-[#fce7eb] text-[#193b2d]',
    dot: 'bg-[#e54666]',
  },
}

const conditionStyles = {
  Intakt: 'bg-[#e6f7ed] text-[#208368]',
  Defekt: 'bg-[#fce1e1] text-[#e7000b]',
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
              class="h-9 gap-0 rounded-lg p-0!"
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

    <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">

      <Table class="w-full min-w-[1100px] table-fixed">

        <TableHeader class="bg-secondary">
          <TableRow class="h-10 hover:bg-transparent">

            <TableHead class="min-w-65">
              Item
            </TableHead>

            <TableHead class="w-20">
              Menge
            </TableHead>

            <TableHead class="w-35">
              Gehört zu
            </TableHead>

            <TableHead class="w-35">
              Kategorie
            </TableHead>

            <TableHead class="w-60">
              Lagerort
            </TableHead>

            <TableHead class="w-35">
              Status
            </TableHead>

            <TableHead class="w-25">
              Zustand
            </TableHead>

            <TableHead class="w-30">
              Aktionen
            </TableHead>

          </TableRow>
        </TableHeader>

        <TableBody class="[&_tr:not(:last-child)>td:not(:first-child)]:border-b [&_tr:not(:last-child)>td:not(:first-child)]:border-border">

          <TableRow v-if="visibleRows.length === 0">
            <TableCell
              :colspan="8"
              class="h-32 text-center text-muted-foreground"
            >
              Keine Materialien gefunden.
            </TableCell>
          </TableRow>

          <MaterialContextMenu
            v-for="(row, rowIndex) in visibleRows"
            :key="row.material.id"
            @change-status="emit('changeStatus', row.material)"
            @report-damage="emit('reportDamage', row.material)"
            @details="emit('details', row.material)"
            @delete="emit('delete', row.material)"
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
                  :variante="row.variante"
                  :state="isRowExpanded(row.material) ? 'Open' : 'Default'"
                  :line-position="row.linePosition"
                  :nested-line-position="row.nestedLinePosition"
                  :parent-is-last="row.parentIsLast"
                  :expand-disabled="!row.material.children?.length || isFiltering"
                  @toggle="toggleExpanded(row.material.id)"
                />
                <div
                  v-if="rowIndex < visibleRows.length - 1"
                  class="pointer-events-none absolute bottom-0 right-0 h-px bg-border"
                  :class="row.separatorOffsetClass"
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

              <!-- Category -->

              <TableCell>
                <div class="flex items-center gap-1">

                  <Badge
                    variant="outline"
                    class="h-5.5 gap-1 bg-background"
                  >
                    <component
                      :is="categories[row.material.category].icon"
                      class="size-3"
                    />

                    {{ categories[row.material.category].label }}
                  </Badge>

                  <Badge
                    v-if="row.material.isContainer && row.material.id === 1"
                    variant="outline"
                    class="h-5.5 bg-background"
                  >
                    Kiste
                  </Badge>

                </div>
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
                <div
                  class="flex items-center gap-2 transition-opacity
                         pointer-fine:opacity-0
                         group-hover:opacity-100
                         group-focus-within:opacity-100"
                >

                  <Button
                    variant="ghost"
                    size="icon"
                    class="size-7"
                    title="Details anzeigen"
                    aria-label="Details anzeigen"
                    @click="emit('details', row.material)"
                  >
                    <Info class="size-4" />
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    class="size-7"
                    title="Bearbeiten"
                    aria-label="Bearbeiten"
                    @click="emit('edit', row.material)"
                  >
                    <Pencil class="size-4" />
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    class="size-7 text-destructive
                           hover:bg-destructive/10
                           hover:text-destructive"
                    title="Löschen"
                    aria-label="Löschen"
                    @click="emit('delete', row.material)"
                  >
                    <Trash2 class="size-4" />
                  </Button>

                </div>
              </TableCell>

            </TableRow>
          </MaterialContextMenu>
        </TableBody>

      </Table>
    </div>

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
              class="size-7 rounded-md font-medium"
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
            class="h-9 w-auto min-w-15 gap-2 rounded-lg text-foreground"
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

  </div>
</template>