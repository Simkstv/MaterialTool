<script setup lang="ts">
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'

import FilterMenu, { type FilterMenuGroup, type FilterMenuOption } from '@/components/common/FilterMenu.vue'
import MobileFilterModal from '@/components/common/MobileFilterModal.vue'
import MobileSearchFilterBar from '@/components/common/MobileSearchFilterBar.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useUrlFilterSync } from '@/composables/useUrlFilterSync'
import { useMaterialGroups } from '@/composables/useMaterialGroups'
import { useMaterialInventory } from '@/composables/useMaterialInventory'
import { useMaterialPresets } from '@/composables/useMaterialPresets'
import { usePermissions } from '@/composables/usePermissions'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { collectSingleMaterials, matchesMaterialFilters } from '@/lib/materialFilter'
import { isMaterialRevision, validMaterialWrite } from '@/lib/materialWrite'
import { validMaterialPreset, type MaterialPresetWritePayload } from '@/lib/materialPreset'
import { findInventoryMaterial } from '@/lib/materialHierarchy'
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
import { generateInventoryNumber, type MaterialSetPreset } from '@/components/material/materialGroupsConfig'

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
const mobileSearchFocused = ref(false)
const mobileFilterOpen = ref(false)

const locationFilter = ref<string[]>([])
const statusFilter = ref<MaterialStatus[]>([])
const createModalOpen = ref(false)
const editingMaterial = ref<Material | null>(null)
const presetModalOpen = ref(false)
const materialTableRef = ref<InstanceType<typeof MaterialTable> | null>(null)
const { state: inventory, reload, frontendOnly, saving, create, update, remove, createFromPreset } = useMaterialInventory()
const demoPresets = ref<MaterialSetPreset[]>([])
if (import.meta.dev && frontendOnly) {
  void import('@/components/material/materialGroupsConfig').then(({ INITIAL_MATERIAL_PRESETS }) => {
    demoPresets.value = INITIAL_MATERIAL_PRESETS
  })
}
const { state: groupState } = useMaterialGroups()
const { state: presetState, reload: reloadPresets } = useMaterialPresets({ enabled: () => props.mode === 'items' })

const groupNamesByMaterialId = computed(() => {
  const map = new Map<number, string[]>()
  const groups = groupState.value.snapshot?.groups
  if (!groups) return map
  for (const group of groups) {
    const name = group.name.trim()
    if (!name) continue
    for (const entry of group.items) {
      const existing = map.get(entry.materialId)
      if (!existing) map.set(entry.materialId, [name])
      else if (!existing.includes(name)) existing.push(name)
    }
  }
  return map
})

function attachGroupNames(items: Material[]): Material[] {
  const lookup = groupNamesByMaterialId.value
  if (lookup.size === 0) return items
  return items.map((item) => {
    const groupNames = lookup.get(item.id)
    return {
      ...item,
      belongsTo: item.belongsTo ?? (groupNames?.length ? groupNames.join(', ') : undefined),
      children: item.children?.length ? attachGroupNames(item.children) : item.children,
    }
  })
}

const tableItems = computed(() =>
  frontendOnly ? undefined : attachGroupNames(inventory.value.items),
)
const { hasPermission } = usePermissions()
const canCreate = computed(() => frontendOnly || hasPermission('Material.create'))
const canEdit = computed(() => frontendOnly || hasPermission('Material.edit'))
const canDelete = computed(() => frontendOnly || hasPermission('Material.delete'))
const canChangeQuantity = computed(() => frontendOnly || hasPermission('Material.stock'))
const editBlocked = computed(() => {
  if (frontendOnly) return false
  if (inventory.value.status !== 'ready') return true
  const target = editingMaterial.value
  if (!target) return false
  const latest = findInventoryMaterial(inventory.value.items, target.id)
  return !isMaterialRevision(target.revision) || latest?.revision !== target.revision
})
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
  locationFilter.value[0] ?? (frontendOnly ? 'Materialkeller / vorne' : (actualLocations.value[0]?.value ?? '')),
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

// Ohne Backend liegt der Bestand im selben Zustand, den auch MaterialTable verwendet
const demoMaterials = frontendOnly
  ? useScopedFeatureState<Material[]>('materials', () => [])
  : ref<Material[]>([])

const searchedMaterials = computed(() =>
  collectSingleMaterials(tableItems.value ?? demoMaterials.value).filter(material =>
    matchesMaterialFilters(material, {
      category: activeTab.value,
      search: search.value,
      locations: [],
      statuses: [],
    }),
  ),
)

function countMaterials({ locations = locationFilter.value, statuses = statusFilter.value }: {
  locations?: string[]
  statuses?: MaterialStatus[]
} = {}): number {
  return searchedMaterials.value.filter(material =>
    matchesMaterialFilters(material, { category: 'alles', search: '', locations, statuses }),
  ).length
}

function withLocationCounts(options: FilterMenuOption[]): FilterMenuOption[] {
  return options.map(option => option.children?.length
    ? { ...option, children: withLocationCounts(option.children) }
    : { ...option, count: countMaterials({ locations: [option.value] }) })
}

/** Mobiles Filter-Sheet: dieselben Optionen, zusätzlich mit Trefferzahlen. */
const mobileFilterGroups = computed<FilterMenuGroup[]>(() => filterGroups.value.map(group => ({
  ...group,
  options: group.key === 'location'
    ? withLocationCounts(group.options)
    : group.options.map(option => ({
        ...option,
        count: countMaterials({ statuses: [option.value as MaterialStatus] }),
      })),
})))

const activeFilterCount = computed(() => locationFilter.value.length + statusFilter.value.length)
const mobileSubmitLabel = computed(() => {
  const count = countMaterials()
  return `${count} ${count === 1 ? 'Material' : 'Materialien'} anzeigen`
})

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
  if (!canCreate.value || saving.value || (!frontendOnly && inventory.value.status !== 'ready')) return
  if (props.mode === 'groups') {
    // TODO(backend): Erstellung von Materialgruppe anbinden
    return
  }
  editingMaterial.value = null
  createModalOpen.value = true
}

function handleEditMaterial(material: Material) {
  if (!canEdit.value || saving.value) return
  if (props.mode === 'groups') {
    // TODO(backend): Bearbeitung von Materialgruppe anbinden
    return
  }
  // The table's filter can remove children from a row; use the complete tree.
  const source = frontendOnly ? material : findInventoryMaterial(inventory.value.items, material.id)
  if (!source) return
  editingMaterial.value = source
  createModalOpen.value = true
}

async function handleSaveMaterial(payload: MaterialCreatePayload) {
  if (!validMaterialWrite(payload) || saving.value) return
  if (!frontendOnly) {
    const target = editingMaterial.value
    if (editBlocked.value || (target ? !canEdit.value : !canCreate.value)) return
    const revision = target?.revision
    if (target && !isMaterialRevision(revision)) return
    const result = target && isMaterialRevision(revision)
      ? await update(target.id, revision, payload) : await create(payload)
    if (result.status === 'success') {
      createModalOpen.value = false
      editingMaterial.value = null
      toast.success(target ? 'Material gespeichert.' : 'Material angelegt.')
    } else if (result.status === 'error') {
      toast.error(result.message)
    }
    return
  }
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

async function handleDeleteMaterial(material: Material) {
  if (frontendOnly || !canDelete.value || saving.value || inventory.value.status !== 'ready') return
  if (!isMaterialRevision(material.revision)) { toast.error('Bitte aktualisiere die Materialliste.'); return }
  const result = await remove(material.id, material.revision)
  if (result.status === 'success') toast.success('Material archiviert.')
  else if (result.status === 'error') toast.error(result.message)
}

async function handleCreateFromPreset(payload: MaterialPresetCreatePayload) {
  const createGroups = props.mode === 'items' ? false : payload.createGroups
  if (!frontendOnly) {
    if (!canCreate.value || saving.value || inventory.value.status !== 'ready') return
    const request: MaterialPresetWritePayload = {
      name: payload.preset.name, category: payload.preset.category, count: payload.count,
      location: payload.location, createGroups, items: payload.items,
    }
    if (!validMaterialPreset(request)) {
      toast.error('Bitte prüfe Vorlage, Mengen und Lagerort.')
      return
    }
    const result = await createFromPreset(request)
    if (result.status === 'success') {
      presetModalOpen.value = false
      toast.success('Material aus Vorlage angelegt.')
    } else if (result.status === 'error') {
      toast.error(result.message)
    }
    return
  }
  const table = materialTableRef.value
  const existingInventoryNumbers = table?.getExistingInventoryNumbers() ?? []
  let nextId = table?.getNextId() ?? Date.now()
  const created: Material[] = []

  const poolItems = payload.items.filter(item => item.isPool)
  const individualItems = payload.items.filter(item => !item.isPool)

  for (let setIdx = 1; setIdx <= payload.count; setIdx += 1) {
    const groupName = `${payload.preset.name} ${setIdx}`

    if (createGroups) {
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
      createGroups
        ? `Vorlage „${payload.preset.name} 1“ inkl. Materialgruppe angelegt.`
        : `Einzelteile aus Vorlage „${payload.preset.name}“ angelegt.`,
    )
  }
  else {
    toast.success(
      createGroups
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
    :hide-tab-actions-on-mobile="mode === 'items'"
  >
    <!-- Header Actions -->
    <template #actions>
      <div v-if="!frontendOnly" class="flex items-center gap-2">
        <Button v-if="mode === 'items' && canCreate" variant="outline" size="sm" :disabled="saving || inventory.status !== 'ready'" @click="presetModalOpen = true">
          <Layers class="size-4" />
          Aus Vorlage
        </Button>
        <Button v-if="mode === 'items' && canCreate" size="sm" :disabled="saving || inventory.status !== 'ready'" @click="handleCreateClick">
          <Plus class="size-4" />
          {{ addLabel }}
        </Button>
      </div>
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
      class="flex min-h-0 w-full min-w-0 flex-1 gap-4 max-md:pb-20"
    >
      <!-- Materialtabelle -->
      <div
        class="flex min-h-0 min-w-0 flex-1
               flex-col overflow-hidden"
      >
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
          :items="tableItems"
          :read-only="!frontendOnly"
          :allow-edit="canEdit && !saving"
          :allow-delete="canDelete && !saving"
          :active-tab="activeTab"
          :search="search"
          :location-filter="locationFilter"
          :status-filter="statusFilter"
          :view-mode="mode"
          hide-toolbar
          @edit="handleEditMaterial"
          @delete="handleDeleteMaterial"
          @material-status-changed="reload({ silent: true })"
        />
      </div>
    </div>

    <!-- Mobile: Suche und Filter unten -->
    <MobileSearchFilterBar
      v-if="mode === 'items' && !mobileFilterOpen && !createModalOpen && !presetModalOpen"
      v-model="search"
      v-model:focused="mobileSearchFocused"
      placeholder="Material suchen…"
      aria-label="Suche nach Material"
      :filter-count="activeFilterCount"
      collapsible
      @filter-click="mobileFilterOpen = true"
    />

    <MobileFilterModal
      v-if="mode === 'items'"
      v-model:open="mobileFilterOpen"
      :groups="mobileFilterGroups"
      description="Material nach Lagerort und Status filtern"
      :submit-label="mobileSubmitLabel"
      @toggle="toggleFilter"
      @reset="resetFilters"
    />

    <MaterialCreateModal
      v-if="mode === 'items'"
      v-model:open="createModalOpen"
      :material="editingMaterial"
      :inventory="inventory.items"
      :controlled-save="!frontendOnly"
      :loading="saving"
      :blocked="editBlocked"
      :lock-quantity="!!editingMaterial && !canChangeQuantity"
      :default-category="defaultCreateCategory"
      :default-location="defaultCreateLocation"
      @save="handleSaveMaterial"
    />

    <MaterialPresetModal
      v-if="mode === 'items'"
      v-model:open="presetModalOpen"
      :presets="frontendOnly ? demoPresets : presetState.presets"
      :presets-loading="!frontendOnly && (presetState.status === 'idle' || presetState.status === 'loading')"
      :presets-error="!frontendOnly && presetState.status === 'error' ? presetState.error : ''"
      :controlled-save="!frontendOnly"
      :loading="saving"
      :allow-create-groups="false"
      :default-location="defaultCreateLocation"
      @retry-presets="reloadPresets"
      @save="handleCreateFromPreset"
    />
  </PageHeader>
</template>
