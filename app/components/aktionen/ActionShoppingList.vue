<script setup lang="ts">
import { computed, ref } from 'vue'
import { Plus } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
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
import ShoppingListCard from './ShoppingListCard.vue'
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
  addShoppingList(payload)
}

function handleDeleteActiveList() {
  if (!activeList.value) return
  deleteShoppingList(activeList.value.id)
  detailOpen.value = false
  activeListId.value = null
}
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
        <ShoppingListCard
          v-for="summary in listSummaries"
          :key="summary.list.id"
          :title="summary.title"
          :entries="summary.entries"
          :portion-overrides="summary.list.recipePortionOverrides"
          :default-portions="defaultPortions"
          :total-ingredients="summary.totalIngredients"
          :checked-count="summary.checkedCount"
          :progress-percent="summary.progressPercent"
          :is-complete="summary.isComplete"
          @click="openDetail(summary.list.id)"
        />

        <!-- Inline-Karte zum Anlegen einer weiteren Einkaufsliste -->
        <button
          type="button"
          class="group flex min-h-[168px] flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-border bg-background/50 p-4 text-center transition-colors hover:border-foreground/30 hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="openCreateModal"
        >
          <div class="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-secondary group-hover:text-foreground">
            <Plus class="size-5" />
          </div>

          <div class="flex flex-col gap-0.5">
            <span class="text-sm font-medium text-foreground">
              Einkaufsliste anlegen
            </span>
            <span
              v-if="unscheduledRecipeCount > 0"
              class="text-xs text-muted-foreground tabular-nums"
            >
              {{ unscheduledRecipeCount }} {{ unscheduledRecipeCount === 1 ? 'eingeplante Mahlzeit' : 'eingeplante Mahlzeiten' }} noch ohne Liste
            </span>
            <span
              v-else
              class="text-xs text-muted-foreground"
            >
              Alle Mahlzeiten sind zugeordnet
            </span>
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
