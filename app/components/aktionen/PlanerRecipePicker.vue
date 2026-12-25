<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { Check, Search, UtensilsCrossed } from '@lucide/vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import type { RecipeOption } from './planerConfig'

const props = withDefaults(defineProps<{
  recipes: RecipeOption[]
  selectedId?: string
  selectedIds?: string[]
  multiple?: boolean
  placeholder?: string
  ariaLabel?: string
  emptyText?: string
  maxHeight?: string
}>(), {
  selectedId: undefined,
  selectedIds: () => [],
  multiple: false,
  placeholder: 'Rezept suchen …',
  ariaLabel: 'Rezept suchen',
  emptyText: 'Keine Rezepte gefunden',
  maxHeight: '240px',
})

const emit = defineEmits<{
  select: [recipe: RecipeOption]
  toggle: [recipe: RecipeOption]
}>()

const open = defineModel<boolean>('open', { default: false })
const query = defineModel<string>('query', { default: '' })

const isMobile = useMediaQuery('(max-width: 767px)')
const anchorRef = ref<HTMLElement | null>(null)

watch(open, (isOpen) => {
  if (!isOpen && isMobile.value && typeof document !== 'undefined') {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.closest('[data-slot="drawer-content"]')) {
      active.blur()
    }
  }
})

const filteredRecipes = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.recipes
  return props.recipes.filter(r =>
    r.name.toLowerCase().includes(q) || r.diet.toLowerCase().includes(q),
  )
})

function isSelected(id: string): boolean {
  return props.multiple
    ? props.selectedIds.includes(id)
    : props.selectedId === id
}

function handleSelect(recipe: RecipeOption) {
  if (props.multiple) {
    emit('toggle', recipe)
    return
  }
  emit('select', recipe)
  open.value = false
  query.value = ''
}
</script>

<template>
  <!-- Mobile: Such-Icon öffnet Bottom Drawer mit Suchfeld + Rezeptliste -->
  <Drawer
    v-if="isMobile"
    v-model:open="open"
    swipe-direction="down"
  >
    <DrawerTrigger as-child>
      <Button
        type="button"
        variant="outline"
        size="icon"
        :aria-label="props.ariaLabel"
      >
        <Search class="size-4" />
      </Button>
    </DrawerTrigger>

    <DrawerContent class="max-h-[85dvh] rounded-t-2xl border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl">
      <DrawerHeader class="relative z-10 shrink-0 px-5 pt-3 pb-2 text-center">
        <DrawerTitle class="text-base font-semibold leading-6 text-foreground">
          {{ props.ariaLabel }}
        </DrawerTitle>
        <DrawerDescription class="sr-only">
          Suche ein Rezept aus und wähle es für den Block aus.
        </DrawerDescription>
      </DrawerHeader>

      <div class="relative z-10 shrink-0 px-5 pb-3">
        <SearchInput
          v-model="query"
          :placeholder="props.placeholder"
          :aria-label="props.ariaLabel"
        />
        <div
          class="pointer-events-none absolute inset-x-0 top-full h-4 bg-linear-to-b from-background to-transparent"
          aria-hidden="true"
        />
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <button
          v-for="recipe in filteredRecipes"
          :key="recipe.id"
          type="button"
          class="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-accent active:bg-accent"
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
            v-if="props.multiple"
            class="flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors"
            :class="isSelected(recipe.id) ? 'border-primary bg-primary text-primary-foreground' : 'border-input'"
          >
            <Check
              v-if="isSelected(recipe.id)"
              class="size-3"
            />
          </span>
          <span
            v-else
            class="flex size-4 shrink-0 items-center justify-center rounded-full border"
            :class="isSelected(recipe.id) ? 'border-primary bg-primary' : 'border-input'"
          >
            <span
              v-if="isSelected(recipe.id)"
              class="size-1.5 rounded-full bg-primary-foreground"
            />
          </span>
        </button>

        <p
          v-if="filteredRecipes.length === 0"
          class="px-2 py-4 text-center text-sm text-muted-foreground"
        >
          {{ props.emptyText }}
        </p>
      </div>
    </DrawerContent>
  </Drawer>

  <!-- Desktop: Inline-Suchfeld mit Popover -->
  <Popover
    v-else
    v-model:open="open"
  >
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
      :collision-padding="20"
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
            v-if="props.multiple"
            class="flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors"
            :class="isSelected(recipe.id) ? 'border-primary bg-primary text-primary-foreground' : 'border-input'"
          >
            <Check
              v-if="isSelected(recipe.id)"
              class="size-3"
            />
          </span>
          <span
            v-else
            class="flex size-4 shrink-0 items-center justify-center rounded-full border"
            :class="isSelected(recipe.id) ? 'border-primary bg-primary' : 'border-input'"
          >
            <span
              v-if="isSelected(recipe.id)"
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
