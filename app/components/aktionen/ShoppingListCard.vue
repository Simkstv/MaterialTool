<script setup lang="ts">
import { computed } from 'vue'
import { Trash2 } from '@lucide/vue'
import DoneCheck from '@/components/common/DoneCheck.vue'
import RecipeThumbnail from '@/components/cookbook/RecipeThumbnail.vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { resolveRecipePortions } from '@/lib/shoppingList'
import { cn } from '@/lib/utils'
import type { ResolvedEntryWithDay } from './ShoppingListDetail.vue'

const props = withDefaults(defineProps<{
  title: string
  entries: ResolvedEntryWithDay[]
  portionOverrides?: Record<string, number>
  defaultPortions: number
  totalIngredients: number
  checkedCount: number
  isComplete: boolean
  maxVisibleThumbnails?: number
  /** Ohne Kontextmenü zum Löschen */
  readonly?: boolean
}>(), {
  portionOverrides: () => ({}),
  maxVisibleThumbnails: 6,
  readonly: false,
})

const emit = defineEmits<{
  click: []
  delete: []
}>()

const recipeNames = computed(() =>
  Array.from(new Set(props.entries.map(entry => entry.recipe.name))).join(', '),
)

const visibleEntries = computed(() =>
  props.entries.slice(0, props.maxVisibleThumbnails),
)

const overflowCount = computed(() =>
  Math.max(0, props.entries.length - props.maxVisibleThumbnails),
)

function getEntryPortions(entry: ResolvedEntryWithDay): number {
  return resolveRecipePortions(props.portionOverrides[entry.key], props.defaultPortions, entry.recipe.portions)
}
</script>

<template>
  <ContextMenu>
    <ContextMenuTrigger as-child :disabled="props.readonly">
      <button
        type="button"
        :class="cn(
          'flex min-w-0 flex-col gap-3 rounded-[20px] bg-secondary p-3 text-left transition-colors duration-300 hover:bg-secondary/80 active:bg-secondary/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:rounded-xl md:border',
          props.isComplete
            ? 'md:border-brand-mint-solid/35 md:bg-brand-mint md:hover:bg-brand-mint-hover'
            : 'md:border-border md:bg-background md:hover:bg-accent/50',
        )"
        @click="emit('click')"
      >
        <span class="flex w-full min-w-0 items-center gap-3">
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-base font-semibold leading-6 text-foreground md:text-sm md:leading-5">
              {{ props.title }}
            </span>
            <span v-if="recipeNames" class="truncate text-sm leading-5 text-muted-foreground md:text-xs md:leading-4">
              {{ recipeNames }}
            </span>
          </span>
          <span class="flex h-11 shrink-0 items-center pr-1">
            <DoneCheck v-if="props.isComplete" label="Alles eingekauft" />
            <TaskCount v-else :done="props.checkedCount" :total="props.totalIngredients" noun="Artikeln" />
          </span>
        </span>

        <TooltipProvider v-if="visibleEntries.length > 0" :delay-duration="150">
          <span class="flex flex-wrap items-center gap-2">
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

            <span
              v-if="overflowCount > 0"
              class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-xs font-semibold text-muted-foreground tabular-nums"
              :aria-label="`${overflowCount} weitere Rezepte`"
            >
              +{{ overflowCount }}
            </span>
          </span>
        </TooltipProvider>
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
