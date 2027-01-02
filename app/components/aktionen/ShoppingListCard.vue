<script setup lang="ts">
import { computed } from 'vue'
import { Trash2 } from '@lucide/vue'
import RecipeThumbnail from '@/components/cookbook/RecipeThumbnail.vue'
import { Badge } from '@/components/ui/badge'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { Progress } from '@/components/ui/progress'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { resolveRecipePortions } from '@/lib/shoppingList'
import type { ResolvedEntryWithDay } from './ShoppingListDetail.vue'

const props = withDefaults(defineProps<{
  title: string
  entries: ResolvedEntryWithDay[]
  portionOverrides?: Record<string, number>
  defaultPortions: number
  totalIngredients: number
  checkedCount: number
  progressPercent: number
  isComplete: boolean
  maxVisibleThumbnails?: number
}>(), {
  portionOverrides: () => ({}),
  maxVisibleThumbnails: 6,
})

const emit = defineEmits<{
  click: []
  delete: []
}>()

const visibleEntries = computed(() =>
  props.entries.slice(0, props.maxVisibleThumbnails),
)

const overflowCount = computed(() =>
  Math.max(0, props.entries.length - props.maxVisibleThumbnails),
)

const statusLabel = computed(() =>
  props.isComplete ? 'Fertig' : `${props.checkedCount}/${props.totalIngredients}`,
)

function getEntryPortions(entry: ResolvedEntryWithDay): number {
  return resolveRecipePortions(props.portionOverrides[entry.key], props.defaultPortions, entry.recipe.portions)
}
</script>

<template>
  <ContextMenu>
    <ContextMenuTrigger as-child>
      <button
        type="button"
        class="flex flex-col overflow-hidden rounded-xl border border-border/10 bg-muted/60 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        @click="emit('click')"
      >
        <!-- Card-Kopf -->
        <div class="flex items-start justify-between gap-3 border-b border-dashed border-border/60 p-4">
          <div class="min-w-0 flex-1">
            <h3 class="truncate text-base font-semibold text-foreground">
              {{ props.title }}
            </h3>
            <p class="mt-0.5 text-sm text-muted-foreground tabular-nums md:text-xs">
              {{ props.entries.length }} {{ props.entries.length === 1 ? 'Rezept' : 'Rezepte' }}
              · {{ props.totalIngredients }} Zutaten
            </p>
          </div>

          <Badge
            :variant="props.isComplete ? 'success' : 'secondary'"
            class="shrink-0 tabular-nums"
          >
            {{ statusLabel }}
          </Badge>
        </div>

        <div class="flex flex-1 flex-col gap-3.5 p-4">
          <!-- Kompakte Bild-Leiste der Rezepte -->
          <TooltipProvider :delay-duration="150">
            <div class="flex flex-wrap items-center gap-2">
              <Tooltip
                v-for="entry in visibleEntries"
                :key="entry.key"
              >
                <TooltipTrigger as-child>
                  <RecipeThumbnail
                    :src="entry.recipe.imageUrl"
                    :alt="entry.recipe.name"
                    size="md"
                  />
                </TooltipTrigger>
                <TooltipContent>
                  <p class="font-medium">{{ entry.recipe.name }}</p>
                  <p class="text-[11px] opacity-80 tabular-nums">
                    {{ entry.dayLabel }} · {{ entry.mealTitle }} · {{ getEntryPortions(entry) }} Port.
                  </p>
                </TooltipContent>
              </Tooltip>

              <Tooltip v-if="overflowCount > 0">
                <TooltipTrigger as-child>
                  <div class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-xs font-semibold text-muted-foreground tabular-nums">
                    +{{ overflowCount }}
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p class="font-medium">{{ overflowCount }} weitere Rezepte</p>
                </TooltipContent>
              </Tooltip>
            </div>
          </TooltipProvider>

          <!-- Fortschritt -->
          <div class="mt-auto pt-1">
            <Progress
              :model-value="props.progressPercent"
              variant="success"
              size="sm"
            />
          </div>
        </div>
      </button>
    </ContextMenuTrigger>

    <ContextMenuContent>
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
