<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHeader from '@/components/common/PageHeader.vue'
import MaterialTable from '@/components/material/MaterialTable.vue'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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
  Search,
  Plus,
  Download,
} from '@lucide/vue'

type MaterialStatus = 'Im Lager' | 'Außer Haus' | 'Beschädigt'
type MaterialCondition = 'Intakt' | 'Defekt'

const tabs = [
  { label: 'Alles', value: 'alles', icon: LayoutGrid },
  { label: 'Zelte', value: 'zelt', icon: Tent },
  { label: 'Küche', value: 'kueche', icon: Utensils },
  { label: 'Werkzeuge & Technik', value: 'tools', icon: Hammer },
  { label: 'Sonstiges', value: 'sonstiges', icon: Blocks },
]

const activeTab = ref('alles')
const search = ref('')
const statusFilter = ref<MaterialStatus | 'all'>('all')
const conditionFilter = ref<MaterialCondition | 'all'>('all')

const hasFilters = computed(() =>
  statusFilter.value !== 'all' ||
  conditionFilter.value !== 'all',
)

function resetFilters() {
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
        class="h-8 rounded-lg"
        @click="exportMaterials"
      >
        <Download class="size-4" />
        Exportieren
      </Button>

      <Button
        class="h-8 rounded-lg"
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
            class="h-8 gap-1.5 rounded-lg px-2.5"
          >
            <ListFilter class="size-4" />
            Filter
            <span
              v-if="hasFilters"
              class="size-1.5 rounded-full bg-primary"
            />
            <ChevronDown class="size-4 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" class="w-48">
          <DropdownMenuLabel>Status</DropdownMenuLabel>

          <DropdownMenuItem @select="statusFilter = 'all'">
            Alle Status
          </DropdownMenuItem>

          <DropdownMenuItem
            v-for="status in (['Im Lager', 'Außer Haus', 'Beschädigt'] as const)"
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
        :status-filter="statusFilter"
        :condition-filter="conditionFilter"
        hide-toolbar
        @details="material => console.log('Details', material)"
        @edit="material => console.log('Bearbeiten', material)"
        @delete="material => console.log('Löschen', material)"
        @change-status="material => console.log('Status ändern', material)"
        @report-damage="material => console.log('Schaden melden', material)"
      />
    </div>
  </PageHeader>
</template>
