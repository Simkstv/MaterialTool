<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  RotateCcw,
  ShoppingCart,
  UtensilsCrossed,
} from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecipeDietBadge from '@/components/cookbook/RecipeDietBadge.vue'
import RecipePortionsStepper from '@/components/cookbook/RecipePortionsStepper.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useActionPlaner, type PlanerDay } from '@/composables/useActionPlaner'
import { useRecipes, type RecipeOption } from '@/composables/useRecipes'
import { formatMinutes } from '@/lib/format'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import { aggregateShoppingList } from '@/lib/shoppingList'
import { cn } from '@/lib/utils'

interface PlannedRecipeEntry {
  key: string
  eventId: string
  mealTitle: string
  timeLabel: string
  startMinutes: number
  recipe: RecipeOption
}

interface ShoppingDayGroup {
  day: PlanerDay
  entries: PlannedRecipeEntry[]
}

const emit = defineEmits<{
  openPlaner: []
}>()

const { days, events, getEventRecipeIds } = useActionPlaner()
const { findRecipe } = useRecipes()

const portions = ref(20)
const selectedDayIds = ref<string[]>([])
const checkedIngredientKeys = ref<string[]>([])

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

const unlinkedMealCount = computed(() => {
  return events.value.filter(
    ev => ev.type === 'Essen' && getEventRecipeIds(ev).length === 0,
  ).length
})

const availableDayIds = computed(() => dayGroups.value.map(group => group.day.id))

// Standardmäßig alle Tage mit eingeplanten Rezepten auswählen; gelöschte/leere Tage bereinigen
watch(
  availableDayIds,
  (ids, prevIds) => {
    if (!prevIds) {
      selectedDayIds.value = [...ids]
      return
    }
    const idSet = new Set(ids)
    const kept = selectedDayIds.value.filter(id => idSet.has(id))
    const prevSet = new Set(prevIds)
    const newlyAdded = ids.filter(id => !prevSet.has(id))
    selectedDayIds.value = [...kept, ...newlyAdded]
  },
  { immediate: true },
)

const selectedDayIdSet = computed(() => new Set(selectedDayIds.value))

const selectedRecipes = computed<RecipeOption[]>(() => {
  const list: RecipeOption[] = []
  for (const group of dayGroups.value) {
    if (!selectedDayIdSet.value.has(group.day.id)) continue
    for (const entry of group.entries) {
      list.push(entry.recipe)
    }
  }
  return list
})

const totalRecipeCount = computed(() =>
  dayGroups.value.reduce((sum, group) => sum + group.entries.length, 0),
)

const shoppingGroups = computed(() =>
  aggregateShoppingList(selectedRecipes.value, portions.value),
)

const totalIngredientCount = computed(() =>
  shoppingGroups.value.reduce((sum, group) => sum + group.items.length, 0),
)

const checkedSet = computed(() => new Set(checkedIngredientKeys.value))

const checkedInCurrentListCount = computed(() => {
  let count = 0
  for (const group of shoppingGroups.value) {
    for (const item of group.items) {
      if (checkedSet.value.has(item.key)) count += 1
    }
  }
  return count
})

const allDaysSelected = computed(
  () => availableDayIds.value.length > 0 && selectedDayIds.value.length === availableDayIds.value.length,
)

function isDaySelected(dayId: string): boolean {
  return selectedDayIdSet.value.has(dayId)
}

function toggleDay(dayId: string, next?: boolean | 'indeterminate') {
  const shouldSelect = typeof next === 'boolean' ? next : !isDaySelected(dayId)
  if (shouldSelect) {
    if (!selectedDayIdSet.value.has(dayId)) {
      selectedDayIds.value = [...selectedDayIds.value, dayId]
    }
    return
  }
  selectedDayIds.value = selectedDayIds.value.filter(id => id !== dayId)
}

function selectAllDays() {
  selectedDayIds.value = [...availableDayIds.value]
}

function clearDaySelection() {
  selectedDayIds.value = []
}

function toggleIngredient(key: string, next?: boolean | 'indeterminate') {
  const shouldCheck = typeof next === 'boolean' ? next : !checkedSet.value.has(key)
  if (shouldCheck) {
    if (!checkedSet.value.has(key)) {
      checkedIngredientKeys.value = [...checkedIngredientKeys.value, key]
    }
    return
  }
  checkedIngredientKeys.value = checkedIngredientKeys.value.filter(k => k !== key)
}

function resetCheckedIngredients() {
  checkedIngredientKeys.value = []
}

function recipeCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'Rezept' : 'Rezepte'}`
}

function ingredientCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'Zutat' : 'Zutaten'}`
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4">
    <!-- Leerzustand: noch keine Rezepte im Planer -->
    <EmptyState
      v-if="dayGroups.length === 0"
      title="Noch keine Rezepte eingeplant"
      description="Verknüpfe im Planer Essensblöcke mit Rezepten aus dem Kochbuch, damit sie hier nach Tagen sortiert für den Einkauf erscheinen."
      action-label="Zum Planer"
      @action="emit('openPlaner')"
    />

    <template v-else>
      <!-- Kompakte Steuerleiste -->
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
        <div class="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            :variant="allDaysSelected ? 'secondary' : 'outline'"
            size="sm"
            @click="selectAllDays"
          >
            Alle Tage
          </Button>
          <Button
            v-if="selectedDayIds.length > 0"
            type="button"
            variant="ghost"
            size="sm"
            @click="clearDaySelection"
          >
            Auswahl leeren
          </Button>

          <span class="pl-1 text-sm text-muted-foreground tabular-nums">
            {{ selectedDayIds.length }} von {{ dayGroups.length }} Tagen ausgewählt
            · {{ recipeCountLabel(selectedRecipes.length) }}
          </span>
        </div>

        <div class="flex items-center gap-2">
          <span class="text-xs font-medium text-muted-foreground">
            Portionen pro Rezept
          </span>
          <RecipePortionsStepper
            id="shopping-list-portions"
            v-model="portions"
            :min="1"
            :max="500"
          />
        </div>
      </div>

      <!-- Hauptbereich: Tage/Rezepte links, Einkaufsliste rechts -->
      <div class="grid min-h-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <!-- Linke Spalte: Eingeplante Rezepte nach Tagen -->
        <section
          class="flex flex-col gap-3"
          aria-label="Eingeplante Rezepte nach Tagen"
        >
          <div
            v-for="group in dayGroups"
            :key="group.day.id"
            :class="cn(
              'overflow-hidden rounded-lg border bg-background transition-colors',
              isDaySelected(group.day.id) ? 'border-brand-mint-ring/40' : 'border-border',
            )"
          >
            <!-- Tageskopf -->
            <div
              role="button"
              tabindex="0"
              :aria-pressed="isDaySelected(group.day.id)"
              :class="cn(
                'flex cursor-pointer items-center justify-between gap-3 border-b border-border px-4 py-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                isDaySelected(group.day.id)
                  ? 'bg-brand-mint/35 dark:bg-brand-mint/50'
                  : 'bg-muted/40 hover:bg-muted/70',
              )"
              @click="toggleDay(group.day.id)"
              @keydown.enter.prevent="toggleDay(group.day.id)"
              @keydown.space.prevent="toggleDay(group.day.id)"
            >
              <div class="flex min-w-0 items-center gap-3">
                <Checkbox
                  :model-value="isDaySelected(group.day.id)"
                  :aria-label="`Tag ${group.day.dayNumber} (${group.day.label}, ${group.day.date}) für den Einkauf auswählen`"
                  @click.stop
                  @update:model-value="value => toggleDay(group.day.id, value)"
                />
                <div class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span class="text-sm font-semibold text-foreground">
                    Tag {{ group.day.dayNumber }} · {{ group.day.label }}
                  </span>
                  <span class="text-xs font-medium text-muted-foreground">
                    {{ group.day.date }}
                  </span>
                </div>
              </div>

              <Badge
                :variant="isDaySelected(group.day.id) ? 'default' : 'secondary'"
                :class="cn(
                  'shrink-0 tabular-nums',
                  isDaySelected(group.day.id) && 'bg-brand-mint text-brand-mint-foreground hover:bg-brand-mint',
                )"
              >
                {{ recipeCountLabel(group.entries.length) }}
              </Badge>
            </div>

            <!-- Rezepte des Tages -->
            <ul class="divide-y divide-border/70">
              <li
                v-for="entry in group.entries"
                :key="entry.key"
                :class="cn(
                  'flex items-center gap-3 px-4 py-3 transition-opacity',
                  !isDaySelected(group.day.id) && 'opacity-55',
                )"
              >
                <div class="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary text-muted-foreground">
                  <img
                    v-if="entry.recipe.imageUrl"
                    :src="entry.recipe.imageUrl"
                    :alt="entry.recipe.name"
                    class="size-full object-cover"
                  >
                  <UtensilsCrossed v-else class="size-4" />
                </div>

                <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span class="truncate text-sm font-medium text-foreground">
                      {{ entry.recipe.name }}
                    </span>
                    <RecipeDietBadge :diet-form="entry.recipe.dietForm" />
                  </div>
                  <div class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums">
                    <span>{{ entry.mealTitle }}</span>
                    <span>·</span>
                    <span>{{ entry.timeLabel }}</span>
                    <span>·</span>
                    <span>{{ ingredientCountLabel(entry.recipe.ingredients.length) }}</span>
                  </div>
                </div>
              </li>
            </ul>
          </div>

          <p
            v-if="unlinkedMealCount > 0"
            class="px-1 text-xs text-muted-foreground"
          >
            {{ unlinkedMealCount }} weitere {{ unlinkedMealCount === 1 ? 'Essensblock' : 'Essensblöcke' }} im Planer {{ unlinkedMealCount === 1 ? 'hat' : 'haben' }} noch kein verknüpftes Rezept.
          </p>
        </section>

        <!-- Rechte Spalte: Aggregierte Einkaufsliste -->
        <aside
          class="flex flex-col overflow-hidden rounded-lg border border-border bg-background lg:sticky lg:top-4"
          aria-label="Einkaufsliste"
        >
          <div class="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
            <div class="flex min-w-0 flex-col gap-0.5">
              <div class="flex items-center gap-2">
                <ShoppingCart class="size-4 shrink-0 text-muted-foreground" />
                <h2 class="text-sm font-semibold text-foreground">
                  Einkaufsliste
                </h2>
              </div>
              <p class="text-xs text-muted-foreground tabular-nums">
                <template v-if="selectedRecipes.length > 0">
                  {{ ingredientCountLabel(totalIngredientCount) }} aus {{ recipeCountLabel(selectedRecipes.length) }} · {{ portions }} {{ portions === 1 ? 'Portion' : 'Portionen' }}
                  <span v-if="checkedInCurrentListCount > 0">
                    · {{ checkedInCurrentListCount }} abgehakt
                  </span>
                </template>
                <template v-else>
                  Keine Tage ausgewählt ({{ recipeCountLabel(totalRecipeCount) }} verfügbar)
                </template>
              </p>
            </div>

            <Button
              v-if="checkedInCurrentListCount > 0"
              type="button"
              variant="ghost"
              size="xs"
              aria-label="Abgehakte Zutaten zurücksetzen"
              @click="resetCheckedIngredients"
            >
              <RotateCcw class="size-3.5" />
              <span class="hidden sm:inline">Zurücksetzen</span>
            </Button>
          </div>

          <div
            v-if="selectedRecipes.length === 0"
            class="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center"
          >
            <ShoppingCart class="size-6 text-muted-foreground/60" />
            <p class="text-sm font-medium text-foreground">
              Keine Tage ausgewählt
            </p>
            <p class="max-w-xs text-xs leading-relaxed text-muted-foreground">
              Wähle links mindestens einen Tag aus, für den du einkaufen möchtest.
            </p>
          </div>

          <div
            v-else
            class="divide-y divide-border"
          >
            <div
              v-for="catGroup in shoppingGroups"
              :key="catGroup.category"
              class="flex flex-col"
            >
              <div class="flex items-center gap-2 bg-muted/40 px-4 py-2">
                <component
                  :is="resolveIngredientCategoryIcon(catGroup.category)"
                  class="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <h3 class="text-xs font-semibold text-muted-foreground">
                  {{ catGroup.category }}
                </h3>
              </div>

              <ul class="divide-y divide-border/60">
                <li
                  v-for="item in catGroup.items"
                  :key="item.key"
                  :class="cn(
                    'flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted/30',
                    checkedSet.has(item.key) && 'opacity-55',
                  )"
                  @click="toggleIngredient(item.key)"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <Checkbox
                      :model-value="checkedSet.has(item.key)"
                      :aria-label="`${item.name} abhaken`"
                      @click.stop
                      @update:model-value="value => toggleIngredient(item.key, value)"
                    />
                    <span
                      :class="cn(
                        'truncate text-sm font-medium text-foreground',
                        checkedSet.has(item.key) && 'line-through',
                      )"
                    >
                      {{ item.name }}
                    </span>
                    <span
                      v-if="item.recipeCount > 1"
                      class="shrink-0 text-xs text-muted-foreground tabular-nums"
                    >
                      ({{ item.recipeCount }}×)
                    </span>
                  </div>

                  <span
                    :class="cn(
                      'shrink-0 text-right text-sm font-semibold text-foreground tabular-nums',
                      checkedSet.has(item.key) && 'line-through',
                    )"
                  >
                    {{ item.amountLabel }}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
