<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, Plus, UtensilsCrossed } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useActionPlaner, type PlanerDay } from '@/composables/useActionPlaner'
import { useRecipes } from '@/composables/useRecipes'
import {
  useShoppingLists,
  type PlannedRecipeEntry,
  type ShoppingDayGroup,
  type ShoppingListRecord,
} from '@/composables/useShoppingLists'
import { formatMinutes } from '@/lib/format'
import {
  aggregateShoppingList,
  formatShoppingListDaysTitle,
} from '@/lib/shoppingList'
import { cn } from '@/lib/utils'
import ShoppingListDetail, { type ResolvedEntryWithDay } from './ShoppingListDetail.vue'
import ShoppingListModal from './ShoppingListModal.vue'

const emit = defineEmits<{
  openPlaner: []
}>()

const { days, events, defaultPortions, getEventRecipeIds } = useActionPlaner()
const { findRecipe } = useRecipes()
const {
  shoppingLists,
  addShoppingList,
  updateShoppingList,
  deleteShoppingList,
  toggleIngredient,
  resetChecked,
} = useShoppingLists()

const activeListId = ref<string | null>(null)
const detailOpen = ref(false)
const modalOpen = ref(false)
const editingList = ref<ShoppingListRecord | null>(null)

const dayGroups = computed<ShoppingDayGroup[]>(() => {
  const groups: ShoppingDayGroup[] = []

  for (const day of days) {
    const dayEvents = events.value
      .filter(ev => ev.dayId === day.id)
      .sort((a, b) => a.startMinutes - b.startMinutes)

    const entries: PlannedRecipeEntry[] = []

    for (const ev of dayEvents) {
      const recipeIds = getEventRecipeIds(ev)
      for (const recipeId of recipeIds) {
        const recipe = findRecipe(recipeId)
        if (!recipe) continue
        entries.push({
          key: `${ev.id}-${recipe.id}`,
          eventId: ev.id,
          mealTitle: ev.title,
          timeLabel: `${formatMinutes(ev.startMinutes)}–${formatMinutes(ev.endMinutes)}`,
          startMinutes: ev.startMinutes,
          recipe,
        })
      }
    }

    if (entries.length > 0) {
      groups.push({ day, entries })
    }
  }

  return groups
})

const entryByKey = computed(() => {
  const map = new Map<string, ResolvedEntryWithDay & { day: PlanerDay }>()
  for (const group of dayGroups.value) {
    for (const entry of group.entries) {
      map.set(entry.key, {
        ...entry,
        day: group.day,
        dayLabel: `Tag ${group.day.dayNumber} · ${group.day.shortLabel}`,
      })
    }
  }
  return map
})

function resolveEntries(list: ShoppingListRecord): Array<ResolvedEntryWithDay & { day: PlanerDay }> {
  const resolved: Array<ResolvedEntryWithDay & { day: PlanerDay }> = []
  for (const key of list.recipeEntryKeys) {
    const found = entryByKey.value.get(key)
    if (found) resolved.push(found)
  }
  return resolved
}

const listSummaries = computed(() =>
  shoppingLists.value.map((list) => {
    const entries = resolveEntries(list)
    const title = formatShoppingListDaysTitle(entries.map(e => e.day))
    const groups = aggregateShoppingList(
      entries.map(e => ({
        recipe: e.recipe,
        portions: list.recipePortionOverrides[e.key] ?? defaultPortions.value,
      })),
    )
    const totalIngredients = groups.reduce((sum, g) => sum + g.items.length, 0)
    const checkedSet = new Set(list.checkedIngredientKeys)
    let checkedCount = 0
    for (const group of groups) {
      for (const item of group.items) {
        if (checkedSet.has(item.key)) checkedCount += 1
      }
    }
    const progressPercent = totalIngredients > 0
      ? Math.round((checkedCount / totalIngredients) * 100)
      : 0

    return {
      list,
      title,
      entries,
      totalIngredients,
      checkedCount,
      progressPercent,
      isComplete: totalIngredients > 0 && checkedCount === totalIngredients,
    }
  }),
)

const activeList = computed(() => {
  if (!activeListId.value) return null
  return shoppingLists.value.find(l => l.id === activeListId.value) ?? null
})

const activeListEntries = computed(() =>
  activeList.value ? resolveEntries(activeList.value) : [],
)

const activeListTitle = computed(() =>
  formatShoppingListDaysTitle(activeListEntries.value.map(e => e.day)),
)

const unscheduledRecipeCount = computed(() => {
  const used = new Set<string>()
  for (const list of shoppingLists.value) {
    for (const key of list.recipeEntryKeys) used.add(key)
  }
  let count = 0
  for (const key of entryByKey.value.keys()) {
    if (!used.has(key)) count += 1
  }
  return count
})

function openDetail(listId: string) {
  activeListId.value = listId
  detailOpen.value = true
}

function openCreateModal() {
  editingList.value = null
  modalOpen.value = true
}

function openEditModal(list: ShoppingListRecord) {
  editingList.value = list
  modalOpen.value = true
}

function handleSaveModal(payload: {
  recipeEntryKeys: string[]
  recipePortionOverrides: Record<string, number>
}) {
  if (editingList.value) {
    updateShoppingList(editingList.value.id, payload)
    return
  }
  const created = addShoppingList(payload)
  openDetail(created.id)
}

function handleDeleteActiveList() {
  if (!activeList.value) return
  deleteShoppingList(activeList.value.id)
  detailOpen.value = false
  activeListId.value = null
}

const isCompleteLabel = (complete: boolean, checked: number, total: number) =>
  complete ? 'Fertig' : `${checked}/${total}`
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4">
    <!-- Leerzustand: keine Rezepte im Planer -->
    <EmptyState
      v-if="dayGroups.length === 0"
      title="Noch keine Rezepte eingeplant"
      description="Verknüpfe im Planer Essensblöcke mit Rezepten aus dem Kochbuch, um daraus Einkaufslisten anzulegen."
      action-label="Zum Planer"
      @action="emit('openPlaner')"
    />

    <!-- Übersicht der vorbereiteten Einkaufslisten -->
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <p class="text-sm font-medium text-foreground tabular-nums">
            {{ shoppingLists.length }} {{ shoppingLists.length === 1 ? 'Einkaufsliste' : 'Einkaufslisten' }}
          </p>
          <p
            v-if="unscheduledRecipeCount > 0"
            class="text-xs text-muted-foreground"
          >
            {{ unscheduledRecipeCount }} eingeplante {{ unscheduledRecipeCount === 1 ? 'Mahlzeit ist' : 'Mahlzeiten sind' }} noch keiner Liste zugeordnet.
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          @click="openCreateModal"
        >
          <Plus class="size-4" />
          <span>Einkaufsliste anlegen</span>
        </Button>
      </div>

      <!-- Leerzustand: noch keine Einkaufsliste angelegt -->
      <EmptyState
        v-if="listSummaries.length === 0"
        title="Noch keine Einkaufsliste angelegt"
        description="Erstelle zum Beispiel eine Liste für jeden zweiten Lagertag und wähle die Rezepte aus, die du dafür einkaufen möchtest."
        action-label="Einkaufsliste anlegen"
        @action="openCreateModal"
      />

      <!-- Karten-Raster der vorbereiteten Einkaufslisten -->
      <div
        v-else
        class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        <button
          v-for="summary in listSummaries"
          :key="summary.list.id"
          type="button"
          class="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-foreground/25 hover:bg-accent/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="openDetail(summary.list.id)"
        >
          <!-- Card-Kopf -->
          <div class="flex items-start justify-between gap-3 border-b border-dashed border-border p-4">
            <div class="min-w-0 flex-1">
              <h3 class="truncate text-base font-semibold text-foreground">
                {{ summary.title }}
              </h3>
              <p class="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {{ summary.entries.length }} {{ summary.entries.length === 1 ? 'Rezept' : 'Rezepte' }}
                · {{ summary.totalIngredients }} Zutaten
              </p>
            </div>

            <Badge
              :variant="summary.isComplete ? 'default' : 'secondary'"
              :class="cn(
                'shrink-0 tabular-nums',
                summary.isComplete && 'bg-brand-mint text-brand-mint-foreground hover:bg-brand-mint',
              )"
            >
              {{ isCompleteLabel(summary.isComplete, summary.checkedCount, summary.totalIngredients) }}
            </Badge>
          </div>

          <div class="flex flex-1 flex-col gap-3.5 p-4">
            <!-- Kompakte Bild-Leiste der Rezepte -->
            <TooltipProvider :delay-duration="150">
              <div class="flex flex-wrap items-center gap-2">
                <Tooltip
                  v-for="entry in summary.entries.slice(0, 6)"
                  :key="entry.key"
                >
                  <TooltipTrigger as-child>
                    <div class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-secondary text-muted-foreground">
                      <img
                        v-if="entry.recipe.imageUrl"
                        :src="entry.recipe.imageUrl"
                        :alt="entry.recipe.name"
                        class="size-full object-cover"
                      >
                      <UtensilsCrossed v-else class="size-4" />
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p class="font-medium">{{ entry.recipe.name }}</p>
                    <p class="text-[11px] opacity-80 tabular-nums">
                      {{ entry.dayLabel }} · {{ entry.mealTitle }} · {{ summary.list.recipePortionOverrides[entry.key] ?? defaultPortions }} Port.
                    </p>
                  </TooltipContent>
                </Tooltip>

                <Tooltip v-if="summary.entries.length > 6">
                  <TooltipTrigger as-child>
                    <div class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-xs font-semibold text-muted-foreground tabular-nums">
                      +{{ summary.entries.length - 6 }}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p class="font-medium">{{ summary.entries.length - 6 }} weitere Rezepte</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </TooltipProvider>

            <!-- Fortschritt & Öffnen-Hinweis -->
            <div class="mt-auto flex flex-col gap-2 pt-1">
              <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  class="h-full rounded-full bg-brand-mint-solid transition-all duration-300"
                  :style="{ width: `${summary.progressPercent}%` }"
                />
              </div>

              <div class="flex items-center justify-between text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">
                <span>Einkaufsliste öffnen</span>
                <ChevronRight class="size-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </div>
          </div>
        </button>
      </div>
    </template>

    <!-- Detail-Sheet (rechts auf Desktop, Full-Screen auf Mobile) -->
    <ShoppingListDetail
      v-model:open="detailOpen"
      :list="activeList"
      :title="activeListTitle"
      :entries="activeListEntries"
      :default-portions="defaultPortions"
      @edit="activeList && openEditModal(activeList)"
      @delete="handleDeleteActiveList"
      @toggle-ingredient="(key, checked) => activeList && toggleIngredient(activeList.id, key, checked)"
      @reset-checked="activeList && resetChecked(activeList.id)"
    />

    <!-- Anlegen / Bearbeiten Modal -->
    <ShoppingListModal
      v-model:open="modalOpen"
      :day-groups="dayGroups"
      :default-portions="defaultPortions"
      :editing-list="editingList"
      @save="handleSaveModal"
    />
  </div>
</template>
