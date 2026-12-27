<script setup lang="ts">
import { Info, RefreshCw, Trash2, TriangleAlert } from '@lucide/vue'

import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from '@/components/ui/context-menu'

const emit = defineEmits<{
  changeStatus: []
  reportDamage: []
  details: []
  delete: []
}>()
</script>

<template>
  <ContextMenu>
    <!-- Trigger -->
    <ContextMenuTrigger as-child>
      <slot />
    </ContextMenuTrigger>

    <!-- Context menu -->
    <ContextMenuContent>
      <ContextMenuItem @select="emit('changeStatus')">
        <RefreshCw />
        Status ändern
      </ContextMenuItem>

      <ContextMenuItem @select="emit('reportDamage')">
        <TriangleAlert />
        Schaden melden
      </ContextMenuItem>

      <ContextMenuItem @select="emit('details')">
        <Info />
        Details
      </ContextMenuItem>

      <ContextMenuSeparator />

      <!-- Destructive action -->
      <ContextMenuItem
        variant="destructive"
        @select="emit('delete')"
      >
        <Trash2 />
        Löschen
      </ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>
</template>