<script setup lang="ts">
import { computed } from 'vue'
import { Tent } from '@lucide/vue'
import { cn } from '@/lib/utils'
import type { RecipeArchiveEntry } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  entries?: RecipeArchiveEntry[]
  listClass?: string
}>(), {
  entries: () => [],
  listClass: '',
})

const usageCount = computed(() => props.entries.length)
</script>

<template>
  <!-- TODO(backend): Einsatz-Historie aus verknüpften Aktionen laden -->
  <ul
    v-if="usageCount > 0"
    :class="cn('max-h-60 overflow-y-auto', props.listClass)"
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
</template>
