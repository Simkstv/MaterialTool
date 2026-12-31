<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Trash2 } from '@lucide/vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import MobileChip from '@/components/common/MobileChip.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { getCategoryIcon } from '@/lib/ingredientCategories'
import type { CatalogIngredient } from '@/composables/useIngredientCatalog'
import type { MobileEditIngredient } from './MobileRecipeEditBody.vue'

const props = defineProps<{
  ingredient: MobileEditIngredient | null
  isNew: boolean
  canRemove: boolean
  units: string[]
  searchIngredients: (query: string, limit?: number) => CatalogIngredient[]
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  remove: []
  'amount-input': []
  'apply-suggestion': [suggestion: CatalogIngredient]
  'paste-ingredients': [event: ClipboardEvent]
}>()

const nameInputRef = ref<HTMLInputElement | null>(null)
const amountInputRef = ref<HTMLInputElement | null>(null)
const showSuggestions = ref(false)

const suggestions = computed(() => {
  const name = props.ingredient?.name.trim()
  return showSuggestions.value && name ? props.searchIngredients(name, 6) : []
})

// Bestehende Rezepte können Einheiten außerhalb der Liste haben (z. B. „Bund“)
const unitOptions = computed(() => {
  const current = props.ingredient?.unit
  return current && !props.units.includes(current) ? [current, ...props.units] : props.units
})

watch(open, () => {
  showSuggestions.value = false
})

// Beim Bearbeiten nicht sofort die Tastatur öffnen, sonst verdeckt sie Einheiten und Aktionen
function handleOpenAutoFocus(event: Event) {
  event.preventDefault()
  if (props.isNew) nameInputRef.value?.focus()
  else (event.target as HTMLElement | null)?.focus()
}

function focusAmount() {
  showSuggestions.value = false
  amountInputRef.value?.focus()
  amountInputRef.value?.select()
}

function applySuggestion(suggestion: CatalogIngredient) {
  emit('apply-suggestion', suggestion)
  focusAmount()
}
</script>

<template>
  <MobileModal
    v-model:open="open"
    :title="props.isNew ? 'Zutat hinzufügen' : 'Zutat bearbeiten'"
    description="Name, Menge und Einheit der Zutat festlegen"
    @open-auto-focus="handleOpenAutoFocus"
  >
    <div
      v-if="props.ingredient"
      class="flex flex-col gap-4"
    >
      <div class="flex flex-col gap-1.5">
        <label
          for="mobile-ingredient-name"
          class="text-[13px] font-medium leading-[18px] text-muted-foreground"
        >
          Zutat
        </label>
        <Popover
          :open="suggestions.length > 0"
          @update:open="isOpen => { if (!isOpen) showSuggestions = false }"
        >
          <PopoverAnchor as-child>
            <input
              id="mobile-ingredient-name"
              ref="nameInputRef"
              v-model="props.ingredient.name"
              type="text"
              autocomplete="off"
              enterkeyhint="next"
              placeholder="Zutat"
              class="h-11 w-full rounded-lg bg-secondary px-3.5 text-sm leading-5 text-foreground outline-none placeholder:text-muted-foreground focus-visible:field-focus"
              @input="showSuggestions = true"
              @blur="showSuggestions = false"
              @paste="emit('paste-ingredients', $event)"
              @keydown.enter.prevent="focusAmount"
            >
          </PopoverAnchor>
          <PopoverContent
            align="start"
            :side-offset="6"
            :collision-padding="16"
            class="w-(--reka-popover-trigger-width) overflow-hidden rounded-[16px] p-0 shadow-lg"
            @open-auto-focus.prevent
            @close-auto-focus.prevent
            @interact-outside="event => { if (event.target === nameInputRef) event.preventDefault() }"
          >
            <MenuScrollContainer
              max-height="232px"
              available-height-var="--reka-popover-content-available-height"
              class="p-1.5"
            >
              <button
                v-for="suggestion in suggestions"
                :key="suggestion.name"
                type="button"
                class="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm active:bg-secondary"
                @mousedown.prevent
                @click="applySuggestion(suggestion)"
              >
                <component
                  :is="getCategoryIcon(suggestion.category)"
                  v-if="getCategoryIcon(suggestion.category)"
                  class="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate font-medium text-foreground">{{ suggestion.name }}</span>
                <span class="shrink-0 text-xs text-muted-foreground">{{ suggestion.defaultUnit }}</span>
              </button>
            </MenuScrollContainer>
          </PopoverContent>
        </Popover>
      </div>

      <div class="flex flex-col gap-1.5">
        <label
          for="mobile-ingredient-amount"
          class="text-[13px] font-medium leading-[18px] text-muted-foreground"
        >
          Menge
        </label>
        <input
          id="mobile-ingredient-amount"
          ref="amountInputRef"
          v-model.number="props.ingredient.amount"
          type="number"
          inputmode="decimal"
          enterkeyhint="done"
          min="0"
          step="any"
          placeholder="0"
          class="h-11 w-full rounded-lg bg-secondary px-3.5 text-sm leading-5 text-foreground outline-none placeholder:text-muted-foreground focus-visible:field-focus [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          @input="emit('amount-input')"
          @keydown.enter.prevent="open = false"
        >
      </div>

      <div
        role="group"
        aria-labelledby="mobile-ingredient-unit-label"
        class="flex flex-col gap-1.5"
      >
        <span
          id="mobile-ingredient-unit-label"
          class="text-[13px] font-medium leading-[18px] text-muted-foreground"
        >
          Einheit
        </span>
        <div class="flex flex-wrap gap-2">
          <MobileChip
            v-for="unit in unitOptions"
            :key="unit"
            :label="unit"
            :selected="props.ingredient.unit === unit"
            @click="props.ingredient.unit = unit"
          />
        </div>
      </div>
    </div>

    <template #footer>
      <Button
        type="button"
        variant="ghost-destructive"
        class="h-12 flex-1 rounded-xl"
        :disabled="!props.canRemove"
        @click="emit('remove')"
      >
        <Trash2 class="size-4" />
        Entfernen
      </Button>
      <Button
        type="button"
        class="h-12 flex-1 rounded-xl"
        @click="open = false"
      >
        Fertig
      </Button>
    </template>
  </MobileModal>
</template>
