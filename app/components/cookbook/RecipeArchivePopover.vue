<script setup lang="ts">
import { computed } from 'vue'
import { History, Tent } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { RecipeArchiveEntry } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  entries?: RecipeArchiveEntry[]
  variant?: 'outline' | 'ghost'
  align?: 'start' | 'center' | 'end'
  compact?: boolean
}>(), {
  entries: () => [],
  variant: 'outline',
  align: 'end',
  compact: false,
})

const usageCount = computed(() => props.entries.length)

const buttonLabel = computed(() => {
  if (props.compact) return usageCount.value > 0 ? `${usageCount.value}×` : 'Archiv'
  return usageCount.value > 0 ? `${usageCount.value}× gekocht` : 'Archiv'
})
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <Button
        type="button"
        :variant="props.variant"
        size="sm"
        class="gap-1.5 tabular-nums"
        :aria-label="usageCount > 0 ? `Archiv öffnen (${usageCount}× gekocht)` : 'Archiv öffnen'"
      >
        <History class="size-4 shrink-0" />
        <span :class="props.compact ? 'hidden sm:inline' : 'hidden sm:inline'">
          {{ buttonLabel }}
        </span>
      </Button>
    </PopoverTrigger>

    <PopoverContent
      :align="props.align"
      class="w-72 p-0"
    >
      <div class="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <span class="text-xs font-semibold text-foreground">
          Archiv
        </span>
        <span class="text-xs text-muted-foreground tabular-nums">
          {{ usageCount === 0 ? 'Noch nicht gekocht' : `${usageCount}× gekocht` }}
        </span>
      </div>

      <!-- TODO(backend): Einsatz-Historie aus verknüpften Aktionen laden -->
      <ul
        v-if="usageCount > 0"
        class="max-h-60 overflow-y-auto"
      >
        <li
          v-for="(entry, idx) in props.entries"
          :key="entry.id"
          :class="cn(
            'flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm',
            idx < usageCount - 1 && 'border-b border-border',
          )"
        >
          <div class="flex min-w-0 items-center gap-2">
            <Tent
              class="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span class="truncate font-medium text-foreground">
              {{ entry.eventName }}
            </span>
          </div>
          <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
            {{ entry.dateLabel }} · {{ entry.portions }} Pers.
          </span>
        </li>
      </ul>

      <p
        v-else
        class="px-3.5 py-4 text-center text-xs text-muted-foreground"
      >
        Dieses Rezept wurde noch bei keiner Aktion eingeplant.
      </p>
    </PopoverContent>
  </Popover>
</template>
