<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import RecipeThumbnail from '@/components/cookbook/RecipeThumbnail.vue'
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
    selectedKeys.value = list ? [...list.recipeEntryKeys] : []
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

function selectedCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'Rezept' : 'Rezepte'} ausgewählt`
}

function handleSave() {
  if (!canSave.value) return
  const activeOverrides: Record<string, number> = {}
  if (props.editingList) {
    for (const key of selectedKeys.value) {
      const override = props.editingList.recipePortionOverrides[key]
      if (override !== undefined && override !== props.defaultPortions) {
        activeOverrides[key] = override
      }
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
    :save-label="saveLabel"
    :disabled="!canSave"
    size="lg"
    @save="handleSave"
  >
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <Label>
          {{ selectedDaysTitle ?? 'Rezepte auswählen' }}
        </Label>

        <span class="text-xs font-medium text-muted-foreground tabular-nums">
          {{ selectedCountLabel(selectedKeys.length) }}
        </span>
      </div>

      <div class="flex flex-col gap-3">
        <section
          v-for="group in props.dayGroups"
          :key="group.day.id"
          class="flex flex-col gap-2.5 rounded-xl border border-border p-3"
        >
          <!-- Tageskopf -->
          <div
            role="button"
            tabindex="0"
            class="-mx-1.5 flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-muted/50 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            @click="toggleDay(group)"
            @keydown.enter.prevent="toggleDay(group)"
            @keydown.space.prevent="toggleDay(group)"
          >
            <Checkbox
              :model-value="getDayState(group)"
              :aria-label="`Alle Rezepte von Tag ${group.day.dayNumber} (${group.day.label}) auswählen`"
              @click.stop
              @update:model-value="() => toggleDay(group)"
            />
            <div class="flex min-w-0 items-baseline gap-2">
              <span class="text-sm font-semibold text-foreground">
                Tag {{ group.day.dayNumber }} · {{ group.day.label }}
              </span>
              <span class="text-xs text-muted-foreground">
                {{ group.day.date }}
              </span>
            </div>
          </div>

          <!-- Einzelne Rezepte -->
          <ul class="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <li
              v-for="entry in group.entries"
              :key="entry.key"
              role="button"
              tabindex="0"
              :aria-pressed="selectedKeySet.has(entry.key)"
              :aria-label="`${entry.recipe.name} (${entry.mealTitle}) auswählen`"
              :class="cn(
                'flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg bg-muted/50 p-2.5 transition-colors hover:bg-muted outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                selectedKeySet.has(entry.key) && 'bg-secondary ring-1 ring-inset ring-foreground/20 hover:bg-secondary/90',
              )"
              @click="toggleRecipeEntry(entry.key)"
              @keydown.enter.prevent="toggleRecipeEntry(entry.key)"
              @keydown.space.prevent="toggleRecipeEntry(entry.key)"
            >
              <RecipeThumbnail
                :src="entry.recipe.imageUrl"
                :alt="entry.recipe.name"
                size="sm"
              />

              <span class="min-w-0 flex-1 line-clamp-2 text-sm font-medium leading-tight text-foreground">
                {{ entry.recipe.name }}
              </span>

              <Check
                v-if="selectedKeySet.has(entry.key)"
                class="size-4 shrink-0 text-foreground"
                aria-hidden="true"
              />
            </li>
          </ul>
        </section>
      </div>
    </div>
  </AppModal>
</template>
