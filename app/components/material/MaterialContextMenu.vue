<script setup lang="ts">
import { Info, RefreshCw, Trash2, TriangleAlert } from '@lucide/vue'

import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from '@/components/ui/context-menu'

defineProps<{ readOnly?: boolean; allowDelete?: boolean }>()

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
      <ContextMenuItem v-if="!readOnly" @select="emit('changeStatus')">
        <RefreshCw />
        Status ändern
      </ContextMenuItem>

      <ContextMenuItem v-if="!readOnly" @select="emit('reportDamage')">
        <TriangleAlert />
        Schaden melden
      </ContextMenuItem>

      <ContextMenuItem @select="emit('details')">
        <Info />
        Details
      </ContextMenuItem>

      <ContextMenuSeparator v-if="!readOnly || allowDelete" />

      <!-- Destructive action -->
      <ContextMenuItem
        v-if="!readOnly || allowDelete"
        variant="destructive"
        @select="emit('delete')"
      >
        <Trash2 />
        Löschen
      </ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>
</template>