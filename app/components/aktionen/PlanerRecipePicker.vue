<script setup lang="ts">
import { computed, ref } from 'vue'
import { UtensilsCrossed } from '@lucide/vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import type { RecipeOption } from './planerConfig'

const props = withDefaults(defineProps<{
  recipes: RecipeOption[]
  selectedId?: string
  placeholder?: string
  ariaLabel?: string
  emptyText?: string
  maxHeight?: string
}>(), {
  selectedId: undefined,
  placeholder: 'Rezept suchen …',
  ariaLabel: 'Rezept suchen',
  emptyText: 'Keine Rezepte gefunden',
  maxHeight: '240px',
})

const emit = defineEmits<{
  select: [recipe: RecipeOption]
}>()

const open = defineModel<boolean>('open', { default: false })
const query = defineModel<string>('query', { default: '' })

const anchorRef = ref<HTMLElement | null>(null)

const filteredRecipes = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.recipes
  return props.recipes.filter(r =>
    r.name.toLowerCase().includes(q) || r.diet.toLowerCase().includes(q),
  )
})

function handleSelect(recipe: RecipeOption) {
  emit('select', recipe)
  open.value = false
  query.value = ''
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverAnchor as-child>
      <div
        ref="anchorRef"
        class="flex-1"
        @click="open = true"
      >
        <SearchInput
          v-model="query"
          :placeholder="props.placeholder"
          :aria-label="props.ariaLabel"
          @focus="open = true"
        />
      </div>
    </PopoverAnchor>

    <PopoverContent
      align="start"
      :collision-padding="16"
      avoid-collisions
      class="w-(--reka-popover-trigger-width) overflow-hidden p-0"
      @open-auto-focus.prevent
      @interact-outside="(e) => { if (anchorRef?.contains(e.target as Node)) e.preventDefault() }"
    >
      <MenuScrollContainer
        available-height-var="--reka-popover-content-available-height"
        :max-height="props.maxHeight"
      >
        <button
          v-for="recipe in filteredRecipes"
          :key="recipe.id"
          type="button"
          class="flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left transition-colors hover:bg-accent"
          @click="handleSelect(recipe)"
        >
          <div class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary text-muted-foreground">
            <img
              v-if="recipe.imageUrl"
              :src="recipe.imageUrl"
              :alt="recipe.name"
              class="size-full object-cover"
            >
            <UtensilsCrossed v-else class="size-4" />
          </div>

          <div class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm font-medium leading-5 text-foreground">
              {{ recipe.name }}
            </span>
            <span class="truncate text-xs leading-4 text-muted-foreground">
              {{ recipe.diet }}
            </span>
          </div>

          <span
            class="flex size-4 shrink-0 items-center justify-center rounded-full border"
            :class="props.selectedId === recipe.id ? 'border-primary bg-primary' : 'border-input'"
          >
            <span
              v-if="props.selectedId === recipe.id"
              class="size-1.5 rounded-full bg-primary-foreground"
            />
          </span>
        </button>

        <p
          v-if="filteredRecipes.length === 0"
          class="px-2 py-3 text-center text-xs text-muted-foreground"
        >
          {{ props.emptyText }}
        </p>
      </MenuScrollContainer>
    </PopoverContent>
  </Popover>
</template>
