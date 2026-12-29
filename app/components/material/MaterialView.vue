<script setup lang="ts">
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'

import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useUrlFilterSync } from '@/composables/useUrlFilterSync'
import { useMaterialInventory } from '@/composables/useMaterialInventory'
import MaterialCreateModal, {
  type MaterialCreatePayload,
} from '@/components/material/MaterialCreateModal.vue'
import MaterialPresetModal, {
  type MaterialPresetCreatePayload,
} from '@/components/material/MaterialPresetModal.vue'
import MaterialTable from '@/components/material/MaterialTable.vue'

import { Button } from '@/components/ui/button'

import {
  LayoutGrid,
  Tent,
  Utensils,
  Hammer,
  SoapDispenserDroplet,
  Blocks,
  Plus,
  Layers,
  MapPin,
  CircleDot,
} from '@lucide/vue'

import type {
  Material,
  MaterialCategory,
  MaterialStatus,
} from '@/components/material/materialConfig'
import { generateInventoryNumber } from '@/components/material/materialGroupsConfig'

const props = defineProps<{
  mode: 'items' | 'groups'
  title: string
  addLabel: string
}>()

const tabs = [
  { label: 'Alles', value: 'alles', icon: LayoutGrid },
  { label: 'Zelte', value: 'zelt', icon: Tent },
  { label: 'Küche', value: 'kueche', icon: Utensils },
  { label: 'Werkzeuge & Technik', value: 'tools', icon: Hammer },
  { label: 'Hygiene', value: 'hygiene', icon: SoapDispenserDroplet },
  { label: 'Sonstiges', value: 'sonstiges', icon: Blocks },
]

const materialkellerLocations = [
  { label: 'Vorne', value: 'Materialkeller / vorne' },
  { label: 'Hinten', value: 'Materialkeller / hinten' },
  { label: 'Stangenlager', value: 'Materialkeller / Stangenlager' },
]

const statusOptions: Array<{
  label: MaterialStatus
  dotClass: string
}> = [
  { label: 'Im Lager', dotClass: 'bg-status-in-stock-dot' },
  { label: 'Außer Haus', dotClass: 'bg-status-out-dot' },
  { label: 'In Reparatur', dotClass: 'bg-status-repair-dot' },
  { label: 'Überprüfen', dotClass: 'bg-status-check-dot' },
  { label: 'Beschädigt', dotClass: 'bg-status-damaged-dot' },
  { label: 'Defekt', dotClass: 'bg-status-defect-dot' },
  { label: 'Verbraucht', dotClass: 'bg-muted-foreground' },
  { label: 'Leer', dotClass: 'bg-status-empty-dot' },
]

const activeTab = ref('alles')
const search = ref('')

const locationFilter = ref<string[]>([])
const statusFilter = ref<MaterialStatus[]>([])
const createModalOpen = ref(false)
const editingMaterial = ref<Material | null>(null)
const presetModalOpen = ref(false)
const materialTableRef = ref<InstanceType<typeof MaterialTable> | null>(null)
const { state: inventory, reload, frontendOnly } = useMaterialInventory()
const actualLocations = computed(() => {
  const locations = new Set<string>()
  function collect(items: Material[]) {
    for (const item of items) {
      if (item.location) locations.add(item.location)
      collect(item.children ?? [])
    }
  }
  collect(inventory.value.items)
  return [...locations].sort((a, b) => a.localeCompare(b, 'de')).map(value => ({ value, label: value }))
})

const allowedLocations = ['Gruppenraum', ...materialkellerLocations.map(l => l.value)]
const allowedStatuses = statusOptions.map(s => s.label)

useUrlFilterSync(
  {
    location: locationFilter,
    status: statusFilter,
  },
  {
    ...(frontendOnly ? { location: allowedLocations } : {}),
    status: allowedStatuses,
  },
)

const defaultCreateCategory = computed<MaterialCategory>(() => {
  const allowed: MaterialCategory[] = ['zelt', 'kueche', 'tools', 'hygiene', 'sonstiges']
  return allowed.includes(activeTab.value as MaterialCategory)
    ? (activeTab.value as MaterialCategory)
    : 'zelt'
})

const defaultCreateLocation = computed(() =>
  locationFilter.value[0] ?? 'Materialkeller / vorne',
)

const filterGroups = computed<FilterMenuGroup[]>(() => [
  {
    key: 'location',
    label: 'Lagerort',
    icon: MapPin,
    values: locationFilter.value,
    options: frontendOnly ? [
      { value: 'Gruppenraum', label: 'Gruppenraum' },
      {
        value: 'Materialkeller',
        label: 'Materialkeller',
        children: materialkellerLocations,
      },
    ] : actualLocations.value,
  },
  {
    key: 'status',
    label: 'Status',
    icon: CircleDot,
    values: statusFilter.value,
    options: statusOptions.map(s => ({
      value: s.label,
      label: s.label,
      dotClass: s.dotClass,
    })),
  },
])

function toggleFilter({ groupKey, value }: { groupKey: string, value: string }) {
  if (groupKey === 'location') {
    locationFilter.value = locationFilter.value.includes(value)
      ? locationFilter.value.filter(item => item !== value)
      : [...locationFilter.value, value]
  }
  else if (groupKey === 'status') {
    const status = value as MaterialStatus
    statusFilter.value = statusFilter.value.includes(status)
      ? statusFilter.value.filter(item => item !== status)
      : [...statusFilter.value, status]
  }
}

function resetFilters() {
  locationFilter.value = []
  statusFilter.value = []
}

function handleCreateClick() {
  if (!frontendOnly) return
  if (props.mode === 'groups') {
    // TODO(backend): Erstellung von Materialgruppe anbinden
    return
  }
  editingMaterial.value = null
  createModalOpen.value = true
}

function handleEditMaterial(material: Material) {
  if (!frontendOnly) return
  if (props.mode === 'groups') {
    // TODO(backend): Bearbeitung von Materialgruppe anbinden
    return
  }
  editingMaterial.value = material
  createModalOpen.value = true
}

function handleSaveMaterial(payload: MaterialCreatePayload) {
  if (!frontendOnly) return
  const table = materialTableRef.value

  if (editingMaterial.value) {
    const updated = table?.updateMaterial(editingMaterial.value.id, {
      name: payload.name,
      category: payload.category,
      location: payload.location,
      quantity: payload.quantity,
      status: payload.status,
    })
    editingMaterial.value = null

    // TODO(backend): Bearbeitetes Material per API speichern
    toast.success(`Material „${updated?.name ?? payload.name}“ gespeichert.`)
    return
  }

  const existingInventoryNumbers = table?.getExistingInventoryNumbers() ?? []
  const nextId = table?.getNextId() ?? Date.now()
  const invNumber = generateInventoryNumber(payload.name, existingInventoryNumbers)

  const created: Material = {
    id: nextId,
    name: payload.name,
    quantity: payload.quantity,
    category: payload.category,
    location: payload.location,
    status: payload.status,
    inventoryNumber: invNumber,
  }

  table?.addMaterials([created])

  // TODO(backend): Neu erstelltes Material per API speichern
  toast.success(`Material „${created.name}“ angelegt.`)
}

function handleCreateFromPreset(payload: MaterialPresetCreatePayload) {
  if (!frontendOnly) return
  const table = materialTableRef.value
  const existingInventoryNumbers = table?.getExistingInventoryNumbers() ?? []
  let nextId = table?.getNextId() ?? Date.now()
  const created: Material[] = []

  const poolItems = payload.items.filter(item => item.isPool)
  const individualItems = payload.items.filter(item => !item.isPool)

  for (let setIdx = 1; setIdx <= payload.count; setIdx += 1) {
    const groupName = `${payload.preset.name} ${setIdx}`

    if (payload.createGroups) {
      const children: Material[] = []
      for (const item of individualItems) {
        const inv = generateInventoryNumber(item.name, existingInventoryNumbers)
        existingInventoryNumbers.push(inv)
        children.push({
          id: nextId++,
          name: item.name,
          quantity: item.amount,
          category: payload.preset.category,
          location: payload.location,
          status: 'Im Lager',
          belongsTo: groupName,
          inventoryNumber: inv,
        })
      }

      created.push({
        id: nextId++,
        name: groupName,
        quantity: 1,
        category: payload.preset.category,
        subCategory: payload.preset.category === 'zelt' ? 'Zelte' : undefined,
        location: payload.location,
        status: 'Im Lager',
        isContainer: true,
        children,
      })
    }
    else {
      for (const item of individualItems) {
        const inv = generateInventoryNumber(item.name, existingInventoryNumbers)
        existingInventoryNumbers.push(inv)
        created.push({
          id: nextId++,
          name: item.name,
          quantity: item.amount,
          category: payload.preset.category,
          location: payload.location,
          status: 'Im Lager',
          inventoryNumber: inv,
        })
      }
    }
  }

  for (const poolItem of poolItems) {
    const inv = generateInventoryNumber(poolItem.name, existingInventoryNumbers)
    existingInventoryNumbers.push(inv)
    created.push({
      id: nextId++,
      name: poolItem.name,
      quantity: poolItem.amount * payload.count,
      category: payload.preset.category,
      location: payload.location,
      status: 'Im Lager',
      inventoryNumber: inv,
    })
  }

  table?.addMaterials(created)

  // TODO(backend): Aus Vorlage erzeugte Materialien & Gruppen per API speichern
  if (payload.count === 1) {
    toast.success(
      payload.createGroups
        ? `Vorlage „${payload.preset.name} 1“ inkl. Materialgruppe angelegt.`
        : `Einzelteile aus Vorlage „${payload.preset.name}“ angelegt.`,
    )
  }
  else {
    toast.success(
      payload.createGroups
        ? `${payload.count}× „${payload.preset.name}“ inkl. Materialgruppen angelegt.`
        : `${payload.count} Sets aus Vorlage „${payload.preset.name}“ angelegt.`,
    )
  }
}
</script>

<template>
  <PageHeader
    v-model="activeTab"
    :title="title"
    :tabs="tabs"
    :show-border="false"
  >
    <!-- Header Actions -->
    <template #actions>
      <Button v-if="!frontendOnly" variant="outline" size="sm" :disabled="inventory.status === 'loading'" @click="reload">
        Aktualisieren
      </Button>
      <div
        v-else-if="mode === 'items'"
        class="flex items-center gap-2"
      >
        <Button
          variant="outline"
          size="sm"
          @click="presetModalOpen = true"
        >
          <Layers class="size-4" />
          Aus Vorlage
        </Button>

        <Button
          size="sm"
          @click="handleCreateClick"
        >
          <Plus class="size-4" />
          {{ addLabel }}
        </Button>
      </div>

      <Button
        v-else
        size="sm"
        @click="handleCreateClick"
      >
        <Plus class="size-4" />
        {{ addLabel }}
      </Button>
    </template>

    <!-- Tab Actions -->
    <template #tab-actions>
      <!-- Filter (Linear-style Drilldown + Multi-Select + Shortcut F) -->
      <FilterMenu
        :groups="filterGroups"
        shortcut="f"
        @toggle="toggleFilter"
        @reset="resetFilters"
      />

      <!-- Suche -->
      <SearchInput
        v-model="search"
        :placeholder="mode === 'groups' ? 'Suche nach Gruppe' : 'Suche nach Material'"
        :aria-label="mode === 'groups' ? 'Suche nach Gruppe' : 'Suche nach Material'"
        wrapper-class="min-w-0 flex-1 md:w-60 md:flex-none"
        input-class="md:h-8 md:rounded-lg"
      />
    </template>

    <!-- Page Content -->
    <div
      class="flex min-h-0 w-full min-w-0 flex-1 gap-4"
    >
      <!-- Materialtabelle -->
      <div
        class="flex min-h-0 min-w-0 flex-1
               flex-col overflow-hidden"
      >
        <p v-if="!frontendOnly" class="py-2 text-sm text-muted-foreground">
          Materialbestand aus der Datenbank. Bearbeitung und Logbuch folgen mit der Schreib-API.
        </p>
        <p v-if="!frontendOnly && (inventory.status === 'idle' || inventory.status === 'loading')" role="status" class="py-4 text-sm text-muted-foreground">
          Materialien werden geladen …
        </p>
        <div v-else-if="!frontendOnly && inventory.status === 'error'" role="alert" class="flex flex-wrap items-center gap-3 py-4">
          <p class="text-sm text-destructive">{{ inventory.error }}</p>
          <Button variant="outline" size="sm" @click="reload">Erneut versuchen</Button>
        </div>
        <MaterialTable
          v-else
          ref="materialTableRef"
          :items="frontendOnly ? undefined : inventory.items"
          :read-only="!frontendOnly"
          :active-tab="activeTab"
          :search="search"
          :location-filter="locationFilter"
          :status-filter="statusFilter"
          :view-mode="frontendOnly ? mode : 'all'"
          hide-toolbar
          @edit="handleEditMaterial"
        />
      </div>
    </div>

    <MaterialCreateModal
      v-if="frontendOnly && mode === 'items'"
      v-model:open="createModalOpen"
      :material="editingMaterial"
      :default-category="defaultCreateCategory"
      :default-location="defaultCreateLocation"
      @save="handleSaveMaterial"
    />

    <MaterialPresetModal
      v-if="frontendOnly && mode === 'items'"
      v-model:open="presetModalOpen"
      :default-location="defaultCreateLocation"
      @save="handleCreateFromPreset"
    />
  </PageHeader>
</template>
