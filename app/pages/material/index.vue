<script setup lang="ts">
import { computed, ref } from 'vue'

import PageHeader from '@/components/common/PageHeader.vue'
import MaterialTable from '@/components/material/MaterialTable.vue'
import MaterialEditSidebar from '@/components/material/MaterialEditSidebar.vue'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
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
  Blocks,
  ListFilter,
  ChevronDown,
  Check,
  Search,
  Plus,
  X,
} from '@lucide/vue'

import type {
  MaterialStatus,
  MaterialCondition,
} from '@/components/material/materialConfig'

// --------------------------------
// Edit Mode
// --------------------------------

const editMode = ref(false)

function createMaterial() {
  editMode.value = !editMode.value
}

// --------------------------------
// Tabs
// --------------------------------

const tabs = [
  { label: 'Alles', value: 'alles', icon: LayoutGrid },
  { label: 'Zelte', value: 'zelt', icon: Tent },
  { label: 'Küche', value: 'kueche', icon: Utensils },
  { label: 'Werkzeuge & Technik', value: 'tools', icon: Hammer },
  { label: 'Sonstiges', value: 'sonstiges', icon: Blocks },
]

// --------------------------------
// Lagerorte
// --------------------------------

const materialkellerLocations = [
  { label: 'Vorne', value: 'Materialkeller / vorne' },
  { label: 'Hinten', value: 'Materialkeller / hinten' },
  { label: 'Stangenlager', value: 'Materialkeller / Stangenlager' },
]

const locations = [
  'Gruppenraum',
  ...materialkellerLocations.map(loc => loc.value),
]

// --------------------------------
// Filteroptionen
// --------------------------------

const statusOptions: Array<{
  label: MaterialStatus
  dotClass: string
}> = [
  { label: 'Im Lager', dotClass: 'bg-[#29a383]' },
  { label: 'In Reparatur', dotClass: 'bg-[#f5d90a]' },
  { label: 'Außer Haus', dotClass: 'bg-[#0090ff]' },
  { label: 'Beschädigt', dotClass: 'bg-[#e54666]' },
]

const conditionOptions: MaterialCondition[] = [
  'Intakt',
  'Prüfung',
  'Beschädigt',
  'Defekt',
]

// --------------------------------
// States
// --------------------------------

const activeTab = ref('alles')
const search = ref('')

const locationFilter = ref<string>('all')
const statusFilter = ref<MaterialStatus | 'all'>('all')
const conditionFilter = ref<MaterialCondition | 'all'>('all')

// --------------------------------
// Aktive Filter
// --------------------------------

const hasFilters = computed(() =>
  locationFilter.value !== 'all' ||
  statusFilter.value !== 'all' ||
  conditionFilter.value !== 'all',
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

  if (conditionFilter.value !== 'all') {
    list.push({
      key: 'condition',
      label: conditionFilter.value,
    })
  }

  return list
})

// --------------------------------
// Filterfunktionen
// --------------------------------

function toggleLocation(value: string) {
  locationFilter.value =
    locationFilter.value === value ? 'all' : value
}

function toggleStatus(value: MaterialStatus) {
  statusFilter.value =
    statusFilter.value === value ? 'all' : value
}

function toggleCondition(value: MaterialCondition) {
  conditionFilter.value =
    conditionFilter.value === value ? 'all' : value
}

function resetFilters() {
  locationFilter.value = 'all'
  statusFilter.value = 'all'
  conditionFilter.value = 'all'
}

// --------------------------------
// Material hinzufügen
// --------------------------------

function handleCreateMaterial(material: unknown) {
  console.log('Neues Material:', material)

  // TODO: Material über die API speichern
}
</script>

<template>
  <PageHeader
    v-model="activeTab"
    title="Material"
    :tabs="tabs"
  >
    <!-- Header Actions -->
    <template #actions>
      <Button
        size="sm"
        :variant="editMode ? 'outline' : 'default'"
        @click="createMaterial"
      >
        <X
          v-if="editMode"
          class="size-4"
        />

        <Plus
          v-else
          class="size-4"
        />

        {{ editMode ? 'Schließen' : 'Hinzufügen' }}
      </Button>
    </template>

    <!-- Tab Actions -->
    <template #tab-actions>

      <!-- Filter -->
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button
            variant="outline"
            size="sm"
            class="px-2.5"
            :class="{ 'border-dashed': hasFilters }"
          >
            <ListFilter class="size-4" />

            Filter

            <!-- Aktive Filter Badges -->
            <template v-if="activeFilterBadges.length > 0">
              <Separator
                orientation="vertical"
                class="mx-0.5 h-4"
              />

              <Badge
                v-if="activeFilterBadges.length > 2"
                variant="secondary"
              >
                {{ activeFilterBadges.length }} aktiv
              </Badge>

              <template v-else>
                <Badge
                  v-for="item in activeFilterBadges"
                  :key="item.key"
                  variant="secondary"
                >
                  <span
                    v-if="item.dotClass"
                    class="size-1.5 shrink-0 rounded-full"
                    :class="item.dotClass"
                  />

                  {{ item.label }}
                </Badge>
              </template>
            </template>

            <ChevronDown
              class="size-4 text-muted-foreground"
            />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          class="w-44"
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

          <!-- Zustand -->
          <DropdownMenuLabel>
            Zustand
          </DropdownMenuLabel>

          <DropdownMenuItem
            v-for="condition in conditionOptions"
            :key="condition"
            @select="toggleCondition(condition)"
          >
            {{ condition }}

            <Check
              v-if="conditionFilter === condition"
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
      <div class="relative w-60 max-w-full">
        <Search
          class="pointer-events-none absolute left-3 top-1/2
                 size-4 -translate-y-1/2 text-muted-foreground"
        />

        <Input
          v-model="search"
          placeholder="Suche nach Material"
          aria-label="Suche nach Material"
          class="h-8 rounded-lg pl-8.5"
        />
      </div>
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
          :active-tab="activeTab"
          :search="search"
          :location-filter="locationFilter"
          :status-filter="statusFilter"
          :condition-filter="conditionFilter"
          hide-toolbar
          @details="material => console.log('Details', material)"
          @edit="material => console.log('Bearbeiten', material)"
          @delete="material => console.log('Löschen', material)"
        />
      </div>

      <!-- Material Edit Sidebar -->
      <MaterialEditSidebar
        v-if="editMode"
        :locations="locations"
        @submit="handleCreateMaterial"
      />

    </div>
  </PageHeader>
</template>