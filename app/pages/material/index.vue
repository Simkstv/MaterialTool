<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import MaterialTable from '@/components/material/MaterialTable.vue'

import { Button } from '@/components/ui/button'

import {
  Plus,
  Download,
} from '@lucide/vue'

function createMaterial() {
  console.log('Material erstellen')
}

function exportMaterials() {
  console.log('Material exportieren')
}
</script>

<template>
  <PageHeader title="Material">
    <template #actions>

      <Button
        variant="outline"
        @click="exportMaterials"
      >
        <Download class="size-4" />
        Exportieren
      </Button>

      <Button @click="createMaterial">
        <Plus class="size-4" />
        Material hinzufügen
      </Button>

    </template>

    <div class="w-full min-w-0 px-4 pb-6">
      <MaterialTable
        @details="material => console.log('Details', material)"
        @edit="material => console.log('Bearbeiten', material)"
        @delete="material => console.log('Löschen', material)"
      />
    </div>

  </PageHeader>
</template>