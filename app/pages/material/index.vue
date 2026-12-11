<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'

import {
  Plus,
  Download,
  LayoutGrid,
  Tent,
  Utensils,
  Hammer,
  Blocks,
} from '@lucide/vue'

const activeTab = ref('alles')

// Material categories
const tabs = [
  {
    label: 'Alles',
    value: 'alles',
    icon: LayoutGrid,
  },
  {
    label: 'Zelt',
    value: 'zelt',
    icon: Tent,
  },
  {
    label: 'Küche',
    value: 'kueche',
    icon: Utensils,
  },
  {
    label: 'Werkzeug & Technik',
    value: 'tools',
    icon: Hammer,
  },
  {
    label: 'Sonstiges',
    value: 'sonstiges',
    icon: Blocks,
  },
]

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

    <!-- Top right -->
    <template #actions>
      <Button
        variant="outline"
        size="sm"
        @click="exportMaterials"
      >
        <Download class="size-4" />
        Exportieren
      </Button>
    </template>

    <!-- Bottom right -->
    <template #tab-actions>
      <Button
        size="sm"
        @click="createMaterial"
      >
        <Plus class="size-4" />
        Material hinzufügen
      </Button>
    </template>

    <!-- Dynamic tab content -->
    <TabsContent
      v-for="tab in tabs"
      :key="tab.value"
      :value="tab.value"
      class="p-4"
    >
      Table content view for: {{ tab.value }}
    </TabsContent>

  </PageHeader>
</template>