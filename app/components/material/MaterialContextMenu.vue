<script setup lang="ts">
import { Trash2 } from '@lucide/vue'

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

      <ContextMenuItem
        @select="emit('changeStatus')"
      >
        Status ändern
      </ContextMenuItem>

      <ContextMenuItem
        @select="emit('reportDamage')"
      >
        Schaden melden
      </ContextMenuItem>

      <ContextMenuItem
        @select="emit('details')"
      >
        Details
      </ContextMenuItem>

      <ContextMenuSeparator class="mx-0 my-1" />

      <!-- Destructive action -->
      <ContextMenuItem
        variant="destructive"
        @select="emit('delete')"
      >
        <Trash2 class="size-4" />
        Löschen
      </ContextMenuItem>

    </ContextMenuContent>

  </ContextMenu>
</template>