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

const itemClass = `
  rounded-md
  px-1.5 py-1
  gap-1.5
  text-sm font-normal leading-5
  cursor-pointer
  hover:bg-accent
  focus:bg-accent
  data-[highlighted]:bg-accent
`
</script>

<template>
  <ContextMenu>

    <!-- Trigger -->
    <ContextMenuTrigger as-child>
      <slot />
    </ContextMenuTrigger>

    <!-- Context menu -->
    <ContextMenuContent
      class="w-48 rounded-[12px] border-0
             bg-card p-1 shadow-sm"
    >

      <ContextMenuItem
        :class="itemClass"
        @select="emit('changeStatus')"
      >
        Status ändern
      </ContextMenuItem>

      <ContextMenuItem
        :class="itemClass"
        @select="emit('reportDamage')"
      >
        Schaden melden
      </ContextMenuItem>

      <ContextMenuItem
        :class="itemClass"
        @select="emit('details')"
      >
        Details
      </ContextMenuItem>

      <ContextMenuSeparator class="mx-0 my-1" />

      <!-- Destructive action -->
      <ContextMenuItem
        class="group rounded-md px-1.5 py-1
               gap-1.5 cursor-pointer
               text-sm font-normal leading-5
               text-destructive
               hover:bg-destructive hover:text-white
               focus:bg-destructive focus:text-white
               data-[highlighted]:bg-destructive
               data-[highlighted]:text-white"
        @select="emit('delete')"
      >
        <Trash2 class="size-4 text-current" />

        Löschen
      </ContextMenuItem>

    </ContextMenuContent>

  </ContextMenu>
</template>