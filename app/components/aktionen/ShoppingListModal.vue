<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { UtensilsCrossed } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import RecipeDietBadge from '@/components/cookbook/RecipeDietBadge.vue'
import RecipePortionsStepper from '@/components/cookbook/RecipePortionsStepper.vue'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import type { ShoppingDayGroup, ShoppingListRecord } from '@/composables/useShoppingLists'
import { formatShoppingListDaysTitle } from '@/lib/shoppingList'
import { cn } from '@/lib/utils'

const open = defineModel<boolean>('open', { required: true })

const props = withDefaults(defineProps<{
  dayGroups: ShoppingDayGroup[]
  defaultPortions: number
  editingList?: ShoppingListRecord | null
}>(), {
  editingList: null,
})

const emit = defineEmits<{
  save: [payload: {
    recipeEntryKeys: string[]
    recipePortionOverrides: Record<string, number>
  }]
}>()

const selectedKeys = ref<string[]>([])
const portionOverrides = ref<Record<string, number>>({})

const isEditing = computed(() => Boolean(props.editingList))

const modalTitle = computed(() =>
  isEditing.value ? 'Einkaufsliste bearbeiten' : 'Einkaufsliste anlegen',
)

const saveLabel = computed(() =>
  isEditing.value ? 'Speichern' : 'Anlegen',
)

const selectedKeySet = computed(() => new Set(selectedKeys.value))

const selectedDaysTitle = computed(() => {
  const days = props.dayGroups
    .filter(group => group.entries.some(entry => selectedKeySet.value.has(entry.key)))
    .map(group => group.day)
  return days.length > 0 ? formatShoppingListDaysTitle(days) : null
})

const canSave = computed(() => selectedKeys.value.length > 0)

watch(
  [open, () => props.editingList] as const,
  ([isOpen, list]) => {
    if (!isOpen) return
    if (list) {
      selectedKeys.value = [...list.recipeEntryKeys]
      portionOverrides.value = { ...list.recipePortionOverrides }
      return
    }
    selectedKeys.value = []
    portionOverrides.value = {}
  },
  { immediate: true },
)

function getDayState(group: ShoppingDayGroup): boolean | 'indeterminate' {
  const keys = group.entries.map(e => e.key)
  const selectedCount = keys.filter(k => selectedKeySet.value.has(k)).length
  if (selectedCount === 0) return false
  if (selectedCount === keys.length) return true
  return 'indeterminate'
}

function toggleDay(group: ShoppingDayGroup) {
  const keys = group.entries.map(e => e.key)
  const state = getDayState(group)
  if (state === true) {
    const keySet = new Set(keys)
    selectedKeys.value = selectedKeys.value.filter(k => !keySet.has(k))
    return
  }
  const merged = new Set(selectedKeys.value)
  for (const key of keys) merged.add(key)
  selectedKeys.value = Array.from(merged)
}

function toggleRecipeEntry(entryKey: string, next?: boolean | 'indeterminate') {
  const hasKey = selectedKeySet.value.has(entryKey)
  const shouldSelect = typeof next === 'boolean' ? next : !hasKey
  if (shouldSelect && !hasKey) {
    selectedKeys.value = [...selectedKeys.value, entryKey]
    return
  }
  if (!shouldSelect && hasKey) {
    selectedKeys.value = selectedKeys.value.filter(k => k !== entryKey)
  }
}

function getEffectivePortions(entryKey: string): number {
  return portionOverrides.value[entryKey] ?? props.defaultPortions
}

function setEntryPortions(entryKey: string, value: number) {
  if (value === props.defaultPortions) {
    const next = { ...portionOverrides.value }
    delete next[entryKey]
    portionOverrides.value = next
    return
  }
  portionOverrides.value = {
    ...portionOverrides.value,
    [entryKey]: value,
  }
}

function hasCustomPortions(entryKey: string): boolean {
  const override = portionOverrides.value[entryKey]
  return override !== undefined && override !== props.defaultPortions
}

function selectedCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'Rezept' : 'Rezepte'} ausgewählt`
}

function handleSave() {
  if (!canSave.value) return
  const activeOverrides: Record<string, number> = {}
  for (const key of selectedKeys.value) {
    const override = portionOverrides.value[key]
    if (override !== undefined && override !== props.defaultPortions) {
      activeOverrides[key] = override
    }
  }
  emit('save', {
    recipeEntryKeys: [...selectedKeys.value],
    recipePortionOverrides: activeOverrides,
  })
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    :title="modalTitle"
    description="Wähle die Tage oder einzelnen Rezepte aus, für die du einkaufen möchtest."
    :save-label="saveLabel"
    :disabled="!canSave"
    size="lg"
    @save="handleSave"
  >
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <div class="flex flex-col gap-0.5">
          <Label>
            {{ selectedDaysTitle ?? 'Rezepte auswählen' }}
          </Label>
          <p class="text-xs text-muted-foreground tabular-nums">
            Standard: {{ props.defaultPortions }} Portionen pro Rezept (aus der Aktion)
          </p>
        </div>

        <span class="text-xs font-medium text-muted-foreground tabular-nums">
          {{ selectedCountLabel(selectedKeys.length) }}
        </span>
      </div>

      <div class="flex flex-col gap-2.5">
        <div
          v-for="group in props.dayGroups"
          :key="group.day.id"
          class="overflow-hidden rounded-lg border border-border bg-background"
        >
          <!-- Tageskopf -->
          <div
            role="button"
            tabindex="0"
            class="flex cursor-pointer items-center justify-between gap-3 border-b border-border bg-muted/40 px-3.5 py-2.5 transition-colors hover:bg-muted/70 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            @click="toggleDay(group)"
            @keydown.enter.prevent="toggleDay(group)"
            @keydown.space.prevent="toggleDay(group)"
          >
            <div class="flex min-w-0 items-center gap-2.5">
              <Checkbox
                :model-value="getDayState(group)"
                :aria-label="`Alle Rezepte von Tag ${group.day.dayNumber} (${group.day.label}) auswählen`"
                @click.stop
                @update:model-value="() => toggleDay(group)"
              />
              <span class="text-sm font-semibold text-foreground">
                Tag {{ group.day.dayNumber }} · {{ group.day.label }}
              </span>
              <span class="text-xs text-muted-foreground">
                {{ group.day.date }}
              </span>
            </div>

            <Badge
              variant="secondary"
              class="shrink-0 tabular-nums"
            >
              {{ group.entries.length }} {{ group.entries.length === 1 ? 'Rezept' : 'Rezepte' }}
            </Badge>
          </div>

          <!-- Einzelne Rezepte -->
          <ul class="divide-y divide-border/60">
            <li
              v-for="entry in group.entries"
              :key="entry.key"
              :class="cn(
                'flex cursor-pointer flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-muted/30',
                selectedKeySet.has(entry.key) && 'bg-brand-mint/20 dark:bg-brand-mint/30',
              )"
              @click="toggleRecipeEntry(entry.key)"
            >
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <Checkbox
                  :model-value="selectedKeySet.has(entry.key)"
                  :aria-label="`${entry.recipe.name} (${entry.mealTitle}) auswählen`"
                  @click.stop
                  @update:model-value="value => toggleRecipeEntry(entry.key, value)"
                />

                <div class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary text-muted-foreground">
                  <img
                    v-if="entry.recipe.imageUrl"
                    :src="entry.recipe.imageUrl"
                    :alt="entry.recipe.name"
                    class="size-full object-cover"
                  >
                  <UtensilsCrossed v-else class="size-4" />
                </div>

                <div class="flex min-w-0 flex-1 flex-col">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span class="truncate text-sm font-medium text-foreground">
                      {{ entry.recipe.name }}
                    </span>
                    <RecipeDietBadge :diet-form="entry.recipe.dietForm" />
                    <Badge
                      v-if="selectedKeySet.has(entry.key) && hasCustomPortions(entry.key)"
                      variant="outline"
                      class="text-[11px] tabular-nums"
                    >
                      Angepasst
                    </Badge>
                  </div>
                  <span class="text-xs text-muted-foreground tabular-nums">
                    {{ entry.mealTitle }} · {{ entry.timeLabel }} · {{ entry.recipe.ingredients.length }} Zutaten
                  </span>
                </div>
              </div>

              <!-- Optionaler Portionen-Override pro Rezept -->
              <div
                v-if="selectedKeySet.has(entry.key)"
                class="flex shrink-0 items-center gap-2 pl-7 sm:pl-0"
                @click.stop
              >
                <RecipePortionsStepper
                  :id="`portions-${entry.key}`"
                  :model-value="getEffectivePortions(entry.key)"
                  :min="1"
                  :max="500"
                  @update:model-value="value => setEntryPortions(entry.key, value)"
                />
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </AppModal>
</template>
