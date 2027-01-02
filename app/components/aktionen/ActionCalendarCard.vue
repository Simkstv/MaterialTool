<script setup lang="ts">
import { computed } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { ExternalLink, KeyRound, Sticker } from '@lucide/vue'

import ActionCard from '@/components/aktionen/ActionCard.vue'
import MobileActionCard from '@/components/aktionen/MobileActionCard.vue'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { useLongPress } from '@/composables/useLongPress'
import type { ActionItem } from '@/lib/actionsData'

const props = defineProps<{
  action: ActionItem
}>()

const emit = defineEmits<{
  open: [action: ActionItem]
  /** „Card gestalten“, mobil mit der gedrückten Karte als Ausgangspunkt */
  design: [action: ActionItem, origin?: HTMLElement]
}>()

const isMobile = useMediaQuery('(max-width: 767px)')
const isLocked = computed(() => props.action.canAccess === false)

// Mobil öffnet Gedrückthalten direkt die Kartengestaltung statt eines Kontextmenüs
const { longPressHandlers } = useLongPress<ActionItem>({
  enabled: isMobile,
  onLongPress: (action, element) => {
    if (action.canAccess !== false) emit('design', action, element)
  },
})
</script>

<template>
  <ContextMenu>
    <ContextMenuTrigger as-child :disabled="isMobile">
      <div
        class="aspect-[1.68/1] w-full max-md:select-none"
        v-on="longPressHandlers(props.action)"
      >
        <MobileActionCard
          v-if="isMobile"
          :action="props.action"
        />
        <ActionCard
          v-else
          :action="props.action"
          size="compact"
          soft-shadow
        />
      </div>
    </ContextMenuTrigger>
    <ContextMenuContent class="w-48">
      <ContextMenuItem @select="emit('open', props.action)">
        <component :is="isLocked ? KeyRound : ExternalLink" class="size-4" />
        {{ isLocked ? 'Mit Code beitreten' : 'Aktion öffnen' }}
      </ContextMenuItem>
      <ContextMenuItem v-if="!isLocked" @select="emit('design', props.action)">
        <Sticker class="size-4" />
        Card gestalten
      </ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>
</template>
