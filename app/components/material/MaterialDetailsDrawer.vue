<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  AlertTriangle,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Package,
  Tent,
  Truck,
  Warehouse,
  Wrench,
  XCircle,
} from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/table'
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue'
import MaterialIconWrapper from './MaterialIconWrapper.vue'
import TableCellMaterial from './TableCellMaterial.vue'
import {
  type Material,
  type MaterialCondition,
  type MaterialRow,
  type MaterialStatus,
  appendMaterialRows,
  belongsToStyle,
  categories,
  conditionStyles,
  resolveMaterialIcon,
  statusStyles,
} from './materialConfig'

const props = defineProps<{
  material: Material | null
}>()

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  selectBelongsTo: [belongsTo: string]
  proposeChange: [material: Material]
  reportDamage: [material: Material]
}>()

const contentColumns: DataTableColumn[] = [
  { key: 'item', label: 'Item', colClass: 'min-w-[260px]' },
  { key: 'quantity', label: 'Menge', colClass: 'w-20' },
  { key: 'targetQuantity', label: 'Soll', colClass: 'w-20' },
  { key: 'status', label: 'Status', colClass: 'w-35' },
  { key: 'condition', label: 'Zustand', colClass: 'w-25' },
]

const expandedIds = ref<number[]>([])

watch(
  () => props.material?.id,
  () => {
    const firstChildIds = (props.material?.children ?? [])
      .filter(child => Boolean(child.children?.length))
      .map(child => child.id)
    expandedIds.value = firstChildIds
  },
  { immediate: true },
)

function isExpanded(id: number) {
  return expandedIds.value.includes(id)
}

function toggleExpanded(id: number) {
  if (isExpanded(id)) {
    expandedIds.value = expandedIds.value.filter(entry => entry !== id)
  }
  else {
    expandedIds.value = [...expandedIds.value, id]
  }
}

const contentRows = computed<MaterialRow[]>(() => {
  const children = props.material?.children ?? []
  if (children.length === 0) return []

  const rows: MaterialRow[] = []
  appendMaterialRows(
    children,
    0,
    [],
    item => Boolean(item.children?.length && isExpanded(item.id)),
    rows,
  )
  return rows
})

function countContentStats(items: Material[]): { total: number; intact: number } {
  return items.reduce(
    (acc, item) => {
      acc.total += 1
      if (item.condition === 'Intakt') {
        acc.intact += 1
      }
      if (item.children?.length) {
        const nested = countContentStats(item.children)
        acc.total += nested.total
        acc.intact += nested.intact
      }
      return acc
    },
    { total: 0, intact: 0 },
  )
}

const contentStats = computed(() =>
  countContentStats(props.material?.children ?? []),
)

const statusIcons: Record<MaterialStatus, typeof Warehouse> = {
  'Im Lager': Warehouse,
  'In Reparatur': Wrench,
  'Außer Haus': Truck,
  'Beschädigt': AlertTriangle,
}

const conditionIcons: Record<MaterialCondition, typeof CircleCheck> = {
  Intakt: CircleCheck,
  Prüfung: CircleAlert,
  Beschädigt: AlertTriangle,
  Defekt: XCircle,
}

const belongsToIcon = computed(() => {
  const value = props.material?.belongsTo
  if (!value) return Package
  if (value.startsWith('Kothe') || value.startsWith('Sudan')) return Tent
  return Package
})

const metadataItems = computed(() => {
  const m = props.material
  if (!m) return []

  return [
    { label: 'Menge', value: String(m.quantity) },
    { label: 'Lagerort', value: m.location },
    { label: 'Kategorie', value: categories[m.category].label },
    { label: 'Organisation', value: m.organization ?? 'Stamm Don Bosco' },
    { label: 'Schadenssperre', value: m.damageLock ?? 'Keine bestätigte Sperre' },
    { label: 'Inventarnummer', value: m.inventoryNumber ?? 'DB-K-8059-E7C5-C200' },
  ]
})
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      class="flex w-full flex-col gap-0 p-0 sm:max-w-[760px]"
      @close-auto-focus.prevent
    >
      <template v-if="material">
        <!-- Dialogkopf -->
        <SheetHeader class="border-b border-border p-4 pr-12">
          <div class="flex items-center gap-2">
            <MaterialIconWrapper
              :icon="resolveMaterialIcon(material)"
              class="size-10 [&_svg]:size-6"
            />
            <SheetTitle class="truncate text-xl font-bold leading-7">
              {{ material.name }}
            </SheetTitle>
          </div>
          <SheetDescription class="sr-only">
            Detailansicht für {{ material.name }}
          </SheetDescription>
        </SheetHeader>

        <!-- Drawer-Inhalt -->
        <div class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
          <!-- Übersicht · Drei Karten -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <!-- Gehört zu -->
            <Card class="flex-row items-center gap-2 rounded-[10px] p-3 shadow-none">
              <div
                class="flex size-8 shrink-0 items-center justify-center rounded-[6px]"
                :class="belongsToStyle(material.belongsTo)"
              >
                <component
                  :is="belongsToIcon"
                  class="size-4"
                />
              </div>

              <div class="flex min-w-0 flex-1 flex-col items-start">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Gehört zu
                </span>

                <button
                  v-if="material.belongsTo"
                  type="button"
                  class="max-w-full truncate text-left text-sm font-bold leading-5 text-card-foreground underline underline-offset-2"
                  @click="emit('selectBelongsTo', material.belongsTo)"
                >
                  {{ material.belongsTo }}
                </button>
                <span
                  v-else
                  class="text-sm font-bold leading-5 text-card-foreground"
                >
                  -
                </span>
              </div>

              <Button
                v-if="material.belongsTo"
                variant="ghost"
                size="icon-sm"
                class="shrink-0 text-muted-foreground"
                :aria-label="`${material.belongsTo} öffnen`"
                @click="emit('selectBelongsTo', material.belongsTo)"
              >
                <ChevronRight class="size-4" />
              </Button>
            </Card>

            <!-- Status -->
            <Card class="flex-row items-center gap-2 rounded-[10px] p-3 shadow-none">
              <div
                class="flex size-8 shrink-0 items-center justify-center rounded-[6px]"
                :class="statusStyles[material.status].badge"
              >
                <component
                  :is="statusIcons[material.status]"
                  class="size-4"
                />
              </div>

              <div class="flex min-w-0 flex-1 flex-col items-start">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Status
                </span>
                <span class="truncate text-sm font-bold leading-5 text-card-foreground">
                  {{ material.status }}
                </span>
              </div>
            </Card>

            <!-- Zustand -->
            <Card class="flex-row items-center gap-2 rounded-[10px] p-3 shadow-none">
              <div
                class="flex size-8 shrink-0 items-center justify-center rounded-[6px]"
                :class="conditionStyles[material.condition]"
              >
                <component
                  :is="conditionIcons[material.condition]"
                  class="size-4"
                />
              </div>

              <div class="flex min-w-0 flex-1 flex-col items-start">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Zustand
                </span>
                <span class="truncate text-sm font-bold leading-5 text-card-foreground">
                  {{ material.condition }}
                </span>
              </div>
            </Card>
          </div>

          <!-- Stammdatenraster -->
          <Card class="rounded-[10px] p-4 shadow-none">
            <div class="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
              <div
                v-for="item in metadataItems"
                :key="item.label"
                class="flex min-w-0 flex-col gap-1"
              >
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  {{ item.label }}
                </span>
                <span class="truncate text-sm font-medium leading-5 text-foreground" :title="item.value">
                  {{ item.value }}
                </span>
              </div>
            </div>
          </Card>

          <!-- Inhalt -->
          <div class="flex min-h-0 flex-1 flex-col gap-3">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-base font-semibold leading-6 text-foreground">
                Inhalt
              </h3>
              <span
                v-if="contentStats.total > 0"
                class="text-sm font-medium leading-5 text-muted-foreground"
              >
                {{ contentStats.intact }} von {{ contentStats.total }} Teilen Intakt
              </span>
            </div>

            <DataTable
              :columns="contentColumns"
              :empty="contentRows.length === 0"
              table-class="min-w-[660px]"
              class="max-h-[457px]"
            >
              <template #empty>
                <Empty class="p-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Package />
                    </EmptyMedia>
                    <EmptyTitle>Kein Inhalt vorhanden</EmptyTitle>
                    <EmptyDescription>
                      Diesem Material sind keine weiteren Teile zugeordnet.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </template>

              <TableBody class="[&_tr:not(:last-child)>td:not(:first-child)]:border-b [&_tr:not(:last-child)>td:not(:first-child)]:border-border">
                <TableRow
                  v-for="(row, rowIndex) in contentRows"
                  :key="row.material.id"
                  class="h-14 border-b-0 font-medium hover:bg-secondary/70"
                >
                  <!-- Item -->
                  <TableCell class="relative p-0">
                    <TableCellMaterial
                      :name="row.material.name"
                      :kategorie="row.material.subCategory ?? categories[row.material.category].label"
                      :icon="resolveMaterialIcon(row.material)"
                      :is-group="row.isGroup"
                      :state="Boolean(row.material.children?.length && isExpanded(row.material.id)) ? 'Open' : 'Default'"
                      :lines="row.lines"
                      :expand-disabled="!row.material.children?.length"
                      @toggle="toggleExpanded(row.material.id)"
                    />
                    <div
                      v-if="rowIndex < contentRows.length - 1"
                      class="pointer-events-none absolute bottom-0 right-0 h-px bg-border"
                      :style="{ left: `${row.separatorOffsetPx}px` }"
                      aria-hidden="true"
                    />
                  </TableCell>

                  <!-- Menge -->
                  <TableCell>{{ row.material.quantity }}</TableCell>

                  <!-- Soll -->
                  <TableCell>{{ row.material.targetQuantity ?? row.material.quantity }}</TableCell>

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

                  <!-- Zustand -->
                  <TableCell>
                    <Badge
                      class="h-5.5 border-transparent"
                      :class="conditionStyles[row.material.condition]"
                    >
                      {{ row.material.condition }}
                    </Badge>
                  </TableCell>
                </TableRow>
              </TableBody>
            </DataTable>
          </div>
        </div>

        <!-- Footer -->
        <SheetFooter class="flex-row items-center justify-end gap-2 border-t border-border bg-secondary/50 p-4">
          <Button
            variant="ghost"
            @click="emit('proposeChange', material)"
          >
            Änderung vorschlagen
          </Button>
          <Button
            variant="outline"
            @click="emit('reportDamage', material)"
          >
            Schaden melden
          </Button>
        </SheetFooter>
      </template>
    </SheetContent>
  </Sheet>
</template>
