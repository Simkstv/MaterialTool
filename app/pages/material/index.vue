<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHeader from '@/components/common/PageHeader.vue'
import MaterialTable from '@/components/material/MaterialTable.vue'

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
  Download,
} from '@lucide/vue'

type MaterialStatus = 'Im Lager' | 'In Reparatur' | 'Außer Haus' | 'Beschädigt'
type MaterialCondition = 'Intakt' | 'Prüfung' | 'Beschädigt' | 'Defekt'

const tabs = [
  { label: 'Alles', value: 'alles', icon: LayoutGrid },
  { label: 'Zelte', value: 'zelt', icon: Tent },
  { label: 'Küche', value: 'kueche', icon: Utensils },
  { label: 'Werkzeuge & Technik', value: 'tools', icon: Hammer },
  { label: 'Sonstiges', value: 'sonstiges', icon: Blocks },
]

const materialkellerLocations = [
  { label: 'Vorne', value: 'Materialkeller / vorne' },
  { label: 'Hinten', value: 'Materialkeller / hinten' },
  { label: 'Stangenlager', value: 'Materialkeller / Stangenlager' },
]

const statusOptions: Array<{ label: MaterialStatus; dotClass: string }> = [
  { label: 'Im Lager', dotClass: 'bg-[#29a383]' },
  { label: 'In Reparatur', dotClass: 'bg-[#f5d90a]' },
  { label: 'Außer Haus', dotClass: 'bg-[#0090ff]' },
]

const conditionOptions: MaterialCondition[] = [
  'Intakt',
  'Prüfung',
  'Beschädigt',
  'Defekt',
]

const activeTab = ref('alles')
const search = ref('')
const locationFilter = ref<string>('all')
const statusFilter = ref<MaterialStatus | 'all'>('all')
const conditionFilter = ref<MaterialCondition | 'all'>('all')

const hasFilters = computed(() =>
  locationFilter.value !== 'all' ||
  statusFilter.value !== 'all' ||
  conditionFilter.value !== 'all',
)

const activeFilterBadges = computed(() => {
  const list: Array<{ key: string; label: string; dotClass?: string }> = []

  if (locationFilter.value !== 'all') {
    const subMatch = materialkellerLocations.find(loc => loc.value === locationFilter.value)
    list.push({
      key: 'location',
      label: subMatch ? `Materialkeller · ${subMatch.label}` : locationFilter.value,
    })
  }

  if (statusFilter.value !== 'all') {
    const statusMatch = statusOptions.find(opt => opt.label === statusFilter.value)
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

function toggleLocation(value: string) {
  locationFilter.value = locationFilter.value === value ? 'all' : value
}

function toggleStatus(value: MaterialStatus) {
  statusFilter.value = statusFilter.value === value ? 'all' : value
}

function toggleCondition(value: MaterialCondition) {
  conditionFilter.value = conditionFilter.value === value ? 'all' : value
}

function resetFilters() {
  locationFilter.value = 'all'
  statusFilter.value = 'all'
  conditionFilter.value = 'all'
}

function createMaterial() {
  console.log('Material erstellen')
}

function exportMaterials() {
  console.log('Material exportieren')
}
</script>

<template>
  <PageHeader
    v-model="activeTab"
    title="Material"
    :tabs="tabs"
  >
    <template #actions>
      <Button
        variant="outline"
        size="sm"
        @click="exportMaterials"
      >
        <Download class="size-4" />
        Exportieren
      </Button>

      <Button
        size="sm"
        @click="createMaterial"
      >
        <Plus class="size-4" />
        hinzufügen
      </Button>
    </template>

    <template #tab-actions>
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

            <template v-if="activeFilterBadges.length > 0">
              <Separator orientation="vertical" class="mx-0.5 h-4" />

              <Badge
                v-if="activeFilterBadges.length > 2"
                variant="secondary"
                class="rounded-sm px-1.5 font-normal"
              >
                {{ activeFilterBadges.length }} aktiv
              </Badge>

              <template v-else>
                <Badge
                  v-for="item in activeFilterBadges"
                  :key="item.key"
                  variant="secondary"
                  class="rounded-sm px-1.5 font-normal"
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

            <ChevronDown class="size-4 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" class="w-44">
          <DropdownMenuLabel>Lagerort</DropdownMenuLabel>

          <DropdownMenuItem @select="toggleLocation('Gruppenraum')">
            Gruppenraum
            <Check
              v-if="locationFilter === 'Gruppenraum'"
              class="ml-auto size-4"
            />
          </DropdownMenuItem>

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

          <DropdownMenuLabel>Status</DropdownMenuLabel>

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

          <DropdownMenuLabel>Zustand</DropdownMenuLabel>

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

          <DropdownMenuItem
            variant="destructive"
            @select="resetFilters"
          >
            Filter zurücksetzen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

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

    <div class="flex min-h-0 w-full min-w-0 flex-1 flex-col">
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
  </PageHeader>
</template>
