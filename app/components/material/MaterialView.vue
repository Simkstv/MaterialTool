<script setup lang="ts">
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'

import FilterMenuButton from '@/components/common/FilterMenuButton.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import MaterialCreateModal, {
  type MaterialCreatePayload,
} from '@/components/material/MaterialCreateModal.vue'
import MaterialPresetModal, {
  type MaterialPresetCreatePayload,
} from '@/components/material/MaterialPresetModal.vue'
import MaterialTable from '@/components/material/MaterialTable.vue'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import {
  LayoutGrid,
  Tent,
  Utensils,
  Hammer,
  SoapDispenserDroplet,
  Blocks,
  Check,
  Plus,
  Layers,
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

const locationFilter = ref<string>('all')
const statusFilter = ref<MaterialStatus | 'all'>('all')
const createModalOpen = ref(false)
const editingMaterial = ref<Material | null>(null)
const presetModalOpen = ref(false)
const materialTableRef = ref<InstanceType<typeof MaterialTable> | null>(null)

const defaultCreateCategory = computed<MaterialCategory>(() => {
  const allowed: MaterialCategory[] = ['zelt', 'kueche', 'tools', 'hygiene', 'sonstiges']
  return allowed.includes(activeTab.value as MaterialCategory)
    ? (activeTab.value as MaterialCategory)
    : 'zelt'
})

const defaultCreateLocation = computed(() =>
  locationFilter.value !== 'all'
    ? locationFilter.value
    : 'Materialkeller / vorne',
)

const hasFilters = computed(() =>
  locationFilter.value !== 'all' ||
  statusFilter.value !== 'all',
)

const activeFilterBadges = computed(() => {
  const list: Array<{
    key: string
    label: string
    dotClass?: string
  }> = []

  if (locationFilter.value !== 'all') {
    const subMatch = materialkellerLocations.find(
      loc => loc.value === locationFilter.value,
    )

    list.push({
      key: 'location',
      label: subMatch
        ? `Materialkeller · ${subMatch.label}`
        : locationFilter.value,
    })
  }

  if (statusFilter.value !== 'all') {
    const statusMatch = statusOptions.find(
      opt => opt.label === statusFilter.value,
    )

    list.push({
      key: 'status',
      label: statusFilter.value,
      dotClass: statusMatch?.dotClass,
    })
  }

  return list
})

function toggleLocation(value: string) {
  locationFilter.value =
    locationFilter.value === value ? 'all' : value
}

function toggleStatus(value: MaterialStatus) {
  statusFilter.value =
    statusFilter.value === value ? 'all' : value
}

function resetFilters() {
  locationFilter.value = 'all'
  statusFilter.value = 'all'
}

function handleCreateClick() {
  if (props.mode === 'groups') {
    // TODO(backend): Erstellung von Materialgruppe anbinden
    return
  }
  editingMaterial.value = null
  createModalOpen.value = true
}

function handleEditMaterial(material: Material) {
  if (props.mode === 'groups') {
    // TODO(backend): Bearbeitung von Materialgruppe anbinden
    return
  }
  editingMaterial.value = material
  createModalOpen.value = true
}

function handleSaveMaterial(payload: MaterialCreatePayload) {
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
      <div
        v-if="mode === 'items'"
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
      <!-- Filter -->
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <FilterMenuButton
            :count="activeFilterBadges.length"
            dashed
          >
            <template #badges>
              <Transition name="filter-badge-pop">
                <Separator
                  v-if="activeFilterBadges.length > 0"
                  orientation="vertical"
                  class="mx-0.5 h-4"
                />
              </Transition>

              <TransitionGroup
                name="filter-badge-pop"
                tag="span"
                class="inline-flex items-center gap-1.5 empty:hidden"
              >
                <Badge
                  v-if="activeFilterBadges.length > 2"
                  key="filter-count-summary"
                  variant="secondary"
                  size="sm"
                  class="tabular-nums"
                >
                  {{ activeFilterBadges.length }} aktiv
                </Badge>

                <template v-else>
                  <Badge
                    v-for="item in activeFilterBadges"
                    :key="item.key"
                    variant="secondary"
                    size="sm"
                  >
                    <span
                      v-if="item.dotClass"
                      class="size-1.5 shrink-0 rounded-full"
                      :class="item.dotClass"
                    />

                    {{ item.label }}
                  </Badge>
                </template>
              </TransitionGroup>
            </template>
          </FilterMenuButton>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          class="w-48"
        >
          <!-- Lagerort -->
          <DropdownMenuLabel>
            Lagerort
          </DropdownMenuLabel>

          <DropdownMenuItem
            @select="toggleLocation('Gruppenraum')"
          >
            Gruppenraum

            <Check
              v-if="locationFilter === 'Gruppenraum'"
              class="ml-auto size-4"
            />
          </DropdownMenuItem>

          <!-- Materialkeller -->
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              Materialkeller
            </DropdownMenuSubTrigger>

            <DropdownMenuPortal>
              <DropdownMenuSubContent class="w-36">
                <DropdownMenuItem
                  v-for="loc in materialkellerLocations"
                  :key="loc.value"
                  @select="toggleLocation(loc.value)"
                >
                  {{ loc.label }}

                  <Check
                    v-if="locationFilter === loc.value"
                    class="ml-auto size-4"
                  />
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>

          <DropdownMenuSeparator />

          <!-- Status -->
          <DropdownMenuLabel>
            Status
          </DropdownMenuLabel>

          <DropdownMenuItem
            v-for="status in statusOptions"
            :key="status.label"
            @select="toggleStatus(status.label)"
          >
            <span
              class="size-2 shrink-0 rounded-full"
              :class="status.dotClass"
            />

            {{ status.label }}

            <Check
              v-if="statusFilter === status.label"
              class="ml-auto size-4"
            />
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <!-- Filter zurücksetzen -->
          <DropdownMenuItem
            variant="destructive"
            @select="resetFilters"
          >
            Filter zurücksetzen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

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
        <MaterialTable
          ref="materialTableRef"
          :active-tab="activeTab"
          :search="search"
          :location-filter="locationFilter"
          :status-filter="statusFilter"
          :view-mode="mode"
          hide-toolbar
          @edit="handleEditMaterial"
        />
      </div>
    </div>

    <MaterialCreateModal
      v-if="mode === 'items'"
      v-model:open="createModalOpen"
      :material="editingMaterial"
      :default-category="defaultCreateCategory"
      :default-location="defaultCreateLocation"
      @save="handleSaveMaterial"
    />

    <MaterialPresetModal
      v-if="mode === 'items'"
      v-model:open="presetModalOpen"
      :default-location="defaultCreateLocation"
      @save="handleCreateFromPreset"
    />
  </PageHeader>
</template>
