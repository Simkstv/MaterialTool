<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import { Check, Minus } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import RecipeThumbnail from '@/components/cookbook/RecipeThumbnail.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { ShoppingDayGroup, ShoppingListRecord } from '@/composables/useShoppingLists'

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

const isMobile = useMediaQuery('(max-width: 767px)')
const [DefineBody, ReuseBody] = createReusableTemplate()

const selectedKeys = ref<string[]>([])

const isEditing = computed(() => Boolean(props.editingList))

const modalTitle = computed(() =>
  isEditing.value ? 'Einkaufsliste bearbeiten' : 'Einkaufsliste anlegen',
)

const saveLabel = computed(() =>
  isEditing.value ? 'Speichern' : 'Anlegen',
)

const selectedKeySet = computed(() => new Set(selectedKeys.value))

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

function toggleRecipeEntry(entryKey: string) {
  selectedKeys.value = selectedKeySet.value.has(entryKey)
    ? selectedKeys.value.filter(k => k !== entryKey)
    : [...selectedKeys.value, entryKey]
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
  <DefineBody>
    <div class="flex flex-col gap-3">
      <section
        v-for="group in props.dayGroups"
        :key="group.day.id"
        class="flex flex-col"
      >
        <label class="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm leading-5">
          <Checkbox
            class="size-5 rounded-md"
            :model-value="getDayState(group)"
            :aria-label="`Alle Rezepte von Tag ${group.day.dayNumber} (${group.day.label}) auswählen`"
            @update:model-value="toggleDay(group)"
          >
            <Minus v-if="getDayState(group) === 'indeterminate'" class="size-3.5" aria-hidden="true" />
            <Check v-else class="size-3.5" aria-hidden="true" />
          </Checkbox>
          <span class="min-w-0 flex-1 truncate font-medium text-foreground">
            Tag {{ group.day.dayNumber }} · {{ group.day.label }}
          </span>
          <span class="shrink-0 text-muted-foreground">{{ group.day.date }}</span>
        </label>

        <MobileListWrapper>
          <MobileListItem
            v-for="entry in group.entries"
            :key="entry.key"
            type="checkbox"
            :label="entry.recipe.name"
            :description="entry.mealTitle"
            :selected="selectedKeySet.has(entry.key)"
            @click="toggleRecipeEntry(entry.key)"
          >
            <template #leading>
              <RecipeThumbnail :src="entry.recipe.imageUrl" alt="" size="md" />
            </template>
          </MobileListItem>
        </MobileListWrapper>
      </section>
    </div>
  </DefineBody>

  <MobileModal v-if="isMobile" v-model:open="open" :title="modalTitle">
    <ReuseBody />
    <template #footer>
      <Button type="button" variant="secondary" class="flex-1" @click="open = false">
        Abbrechen
      </Button>
      <Button type="button" class="flex-1" :disabled="!canSave" @click="handleSave">
        {{ saveLabel }}
      </Button>
    </template>
  </MobileModal>

  <AppModal
    v-else
    v-model:open="open"
    :title="modalTitle"
    :save-label="saveLabel"
    :disabled="!canSave"
    @save="handleSave"
  >
    <ReuseBody />
  </AppModal>
</template>
