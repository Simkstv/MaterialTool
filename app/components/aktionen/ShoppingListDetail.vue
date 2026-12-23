<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  Pencil,
  RotateCcw,
  ShoppingBasket,
  Trash2,
  UtensilsCrossed,
  X,
} from '@lucide/vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import type {
  PlannedRecipeEntry,
  ShoppingListRecord,
} from '@/composables/useShoppingLists'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import { aggregateShoppingList } from '@/lib/shoppingList'
import { cn } from '@/lib/utils'

export interface ResolvedEntryWithDay extends PlannedRecipeEntry {
  dayLabel: string
}

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  list: ShoppingListRecord | null
  title: string
  entries: ResolvedEntryWithDay[]
  defaultPortions: number
}>()

const emit = defineEmits<{
  edit: []
  delete: []
  toggleIngredient: [key: string, checked?: boolean]
  resetChecked: []
}>()

const confirmDeleteOpen = ref(false)
const checkedExpanded = ref(true)

const recipeScrollRef = ref<HTMLElement | null>(null)
const listScrollRef = ref<HTMLElement | null>(null)
const canScrollRecipesLeft = ref(false)
const canScrollRecipesRight = ref(false)
const isHeaderVisible = ref(true)
let recipeResizeObserver: ResizeObserver | null = null
let lastListScrollTop = 0
let scrollAnchorTop = 0
let scrollDirection: 'up' | 'down' | null = null
let scrollLockTimer: ReturnType<typeof setTimeout> | null = null

function lockScrollCheckBriefly() {
  if (scrollLockTimer) clearTimeout(scrollLockTimer)
  scrollLockTimer = setTimeout(() => {
    scrollLockTimer = null
    if (listScrollRef.value) {
      lastListScrollTop = listScrollRef.value.scrollTop
      scrollAnchorTop = lastListScrollTop
    }
  }, 240)
}

function handleListScroll() {
  const el = listScrollRef.value
  if (!el) return
  const current = el.scrollTop
  const step = current - lastListScrollTop
  lastListScrollTop = current

  if (current <= 24) {
    scrollDirection = null
    scrollAnchorTop = current
    if (!isHeaderVisible.value) {
      isHeaderVisible.value = true
      lockScrollCheckBriefly()
    }
    return
  }

  if (scrollLockTimer) return

  if (step > 0 && scrollDirection !== 'down') {
    scrollDirection = 'down'
    scrollAnchorTop = current
  }
  else if (step < 0 && scrollDirection !== 'up') {
    scrollDirection = 'up'
    scrollAnchorTop = current
  }

  const distance = current - scrollAnchorTop

  if (current > 80 && distance >= 32 && isHeaderVisible.value) {
    isHeaderVisible.value = false
    scrollAnchorTop = current
    lockScrollCheckBriefly()
  }
  else if (distance <= -24 && !isHeaderVisible.value) {
    isHeaderVisible.value = true
    scrollAnchorTop = current
    lockScrollCheckBriefly()
  }
}

function updateRecipeScrollState() {
  const el = recipeScrollRef.value
  if (!el) {
    canScrollRecipesLeft.value = false
    canScrollRecipesRight.value = false
    return
  }
  canScrollRecipesLeft.value = el.scrollLeft > 1
  canScrollRecipesRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

function scrollRecipes(direction: 'left' | 'right') {
  const el = recipeScrollRef.value
  if (!el) return
  el.scrollBy({
    left: direction === 'left' ? -220 : 220,
    behavior: 'smooth',
  })
}

watch(
  recipeScrollRef,
  (el) => {
    recipeResizeObserver?.disconnect()
    recipeResizeObserver = null
    if (!el || typeof ResizeObserver === 'undefined') {
      updateRecipeScrollState()
      return
    }
    updateRecipeScrollState()
    recipeResizeObserver = new ResizeObserver(updateRecipeScrollState)
    recipeResizeObserver.observe(el)
  },
)

watch(
  [open, () => props.list?.id, () => props.entries.length] as const,
  async () => {
    isHeaderVisible.value = true
    lastListScrollTop = 0
    scrollAnchorTop = 0
    scrollDirection = null
    await nextTick()
    updateRecipeScrollState()
  },
)

onBeforeUnmount(() => {
  recipeResizeObserver?.disconnect()
  recipeResizeObserver = null
  if (scrollLockTimer) {
    clearTimeout(scrollLockTimer)
    scrollLockTimer = null
  }
})

function getEffectivePortions(entryKey: string): number {
  return props.list?.recipePortionOverrides[entryKey] ?? props.defaultPortions
}

function hasCustomPortions(entryKey: string): boolean {
  const override = props.list?.recipePortionOverrides[entryKey]
  return override !== undefined && override !== props.defaultPortions
}

const shoppingGroups = computed(() => {
  if (!props.list) return []
  return aggregateShoppingList(
    props.entries.map(e => ({
      recipe: e.recipe,
      portions: getEffectivePortions(e.key),
    })),
  )
})

const totalIngredientCount = computed(() =>
  shoppingGroups.value.reduce((sum, group) => sum + group.items.length, 0),
)

const checkedSet = computed(() => new Set(props.list?.checkedIngredientKeys ?? []))

const checkedCount = computed(() => {
  let count = 0
  for (const group of shoppingGroups.value) {
    for (const item of group.items) {
      if (checkedSet.value.has(item.key)) count += 1
    }
  }
  return count
})

const remainingCount = computed(() =>
  Math.max(0, totalIngredientCount.value - checkedCount.value),
)

const uncheckedGroups = computed(() =>
  shoppingGroups.value
    .map(group => ({
      ...group,
      items: group.items.filter(item => !checkedSet.value.has(item.key)),
    }))
    .filter(group => group.items.length > 0),
)

const checkedItems = computed(() => {
  const list = []
  for (const group of shoppingGroups.value) {
    for (const item of group.items) {
      if (checkedSet.value.has(item.key)) {
        list.push(item)
      }
    }
  }
  return list
})

const progressPercent = computed(() => {
  if (totalIngredientCount.value === 0) return 0
  return Math.round((checkedCount.value / totalIngredientCount.value) * 100)
})

const isComplete = computed(
  () => totalIngredientCount.value > 0 && checkedCount.value === totalIngredientCount.value,
)
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      :show-close-button="false"
      class="flex h-dvh w-screen flex-col gap-0 overflow-hidden p-0 md:h-[calc(100dvh-1.5rem)] md:max-w-[520px]"
    >
      <template v-if="props.list">
        <!-- Fixer Kopf: blendet beim Runterscrollen sanft aus und beim Hochscrollen wieder ein -->
        <div
          :class="cn(
            'grid shrink-0 transition-[grid-template-rows,opacity] duration-200 ease-out',
            isHeaderVisible ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          )"
        >
          <div class="overflow-hidden">
            <header class="flex flex-col gap-3 border-b border-border bg-background px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 md:px-5 md:pt-4">
          <!-- Obere Zeile: Titel + Aktionen -->
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex-1 pt-0.5">
              <SheetTitle class="truncate text-lg font-semibold leading-6 tracking-tight text-foreground">
                {{ props.title }}
              </SheetTitle>
              <SheetDescription class="mt-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                {{ remainingCount === 0 && totalIngredientCount > 0 ? 'Alles erledigt' : `${remainingCount} offen` }}
                · {{ totalIngredientCount }} {{ totalIngredientCount === 1 ? 'Zutat' : 'Zutaten' }}
                · Standard {{ props.defaultPortions }} Port.
              </SheetDescription>
            </div>

            <div class="flex shrink-0 items-center gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Weitere Aktionen"
                  >
                    <MoreVertical class="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem @select="emit('edit')">
                    <Pencil class="size-4" />
                    <span>Bearbeiten</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    v-if="checkedCount > 0"
                    @select="emit('resetChecked')"
                  >
                    <RotateCcw class="size-4" />
                    <span>Häkchen zurücksetzen</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    @select="confirmDeleteOpen = true"
                  >
                    <Trash2 class="size-4" />
                    <span>Löschen</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Einkaufsliste schließen"
                @click="open = false"
              >
                <X class="size-4" />
              </Button>
            </div>
          </div>

          <!-- Fortschrittsbalken + Zähler -->
          <div class="flex items-center gap-3">
            <div class="h-2 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                class="h-full rounded-full bg-brand-mint-solid transition-all duration-300 ease-out"
                :style="{ width: `${progressPercent}%` }"
              />
            </div>

            <Badge
              :variant="isComplete ? 'default' : 'secondary'"
              :class="cn(
                'shrink-0 tabular-nums',
                isComplete && 'bg-brand-mint text-brand-mint-foreground hover:bg-brand-mint',
              )"
            >
              {{ checkedCount }} / {{ totalIngredientCount }}
            </Badge>
          </div>

          <!-- Zugeordnete Rezepte (einzeilig, edge-to-edge horizontal scrollbar + Desktop-Pfeile) -->
          <div
            v-if="entries.length > 0"
            class="relative -mx-4 pt-0.5 md:-mx-5"
          >
            <div
              ref="recipeScrollRef"
              class="flex flex-nowrap items-center gap-5 overflow-x-auto px-4 scrollbar-hidden md:px-5"
              @scroll.passive="updateRecipeScrollState"
            >
              <div
                v-for="entry in entries"
                :key="entry.key"
                class="flex shrink-0 items-center gap-2.5"
              >
                <div class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary text-muted-foreground">
                  <img
                    v-if="entry.recipe.imageUrl"
                    :src="entry.recipe.imageUrl"
                    :alt="entry.recipe.name"
                    class="size-full object-cover"
                  >
                  <UtensilsCrossed v-else class="size-4" />
                </div>
                <div class="flex min-w-0 flex-col">
                  <span class="whitespace-nowrap text-sm font-medium leading-tight text-foreground">
                    {{ entry.recipe.name }}
                  </span>
                  <span class="whitespace-nowrap text-xs leading-tight text-muted-foreground tabular-nums">
                    {{ entry.dayLabel }} · {{ entry.mealTitle }}
                    <template v-if="hasCustomPortions(entry.key)">
                      · <strong class="font-medium text-foreground">{{ getEffectivePortions(entry.key) }} Port.</strong>
                    </template>
                  </span>
                </div>
              </div>
            </div>

            <!-- Desktop: Scroll-Pfeil links -->
            <button
              v-if="canScrollRecipesLeft"
              type="button"
              class="absolute inset-y-0 left-0 hidden w-12 cursor-pointer items-center justify-start bg-gradient-to-r from-background via-background/95 to-transparent pl-2.5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex"
              aria-label="Rezepte nach links scrollen"
              @click="scrollRecipes('left')"
            >
              <ChevronLeft class="size-4" />
            </button>

            <!-- Desktop: Scroll-Pfeil rechts -->
            <button
              v-if="canScrollRecipesRight"
              type="button"
              class="absolute inset-y-0 right-0 hidden w-12 cursor-pointer items-center justify-end bg-gradient-to-l from-background via-background/95 to-transparent pr-2.5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex"
              aria-label="Rezepte nach rechts scrollen"
              @click="scrollRecipes('right')"
            >
              <ChevronRight class="size-4" />
            </button>
          </div>

            </header>
          </div>
        </div>

        <!-- Eigener Scroll-Bereich für die Zutaten -->
        <div
          ref="listScrollRef"
          class="min-h-0 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
          @scroll.passive="handleListScroll"
        >
          <!-- Leerzustand: keine Rezepte -->
          <div
            v-if="shoppingGroups.length === 0"
            class="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center"
          >
            <ShoppingBasket class="size-7 text-muted-foreground/60" />
            <p class="text-sm font-medium text-foreground">
              Keine Rezepte in dieser Liste
            </p>
            <p class="max-w-xs text-xs text-muted-foreground">
              Bearbeite die Einkaufsliste, um geplante Rezepte hinzuzufügen.
            </p>
          </div>

          <!-- Offene Kategorien + Google-Keep-Bereich "Erledigt" ganz unten -->
          <div
            v-else
            class="flex flex-col"
          >
            <!-- Alles erledigt Banner über dem Erledigt-Bereich -->
            <div
              v-if="isComplete"
              class="flex flex-col items-center justify-center gap-2 border-b border-border px-6 py-10 text-center"
            >
              <div class="flex size-11 items-center justify-center rounded-full bg-brand-mint text-brand-mint-foreground">
                <CheckCircle2 class="size-6" />
              </div>
              <p class="text-base font-semibold text-foreground">
                Alles eingekauft!
              </p>
              <p class="max-w-xs text-xs text-muted-foreground">
                Alle {{ totalIngredientCount }} Zutaten dieser Liste sind erledigt.
              </p>
            </div>

            <!-- Offene Zutaten nach Kategorien -->
            <div
              v-if="uncheckedGroups.length > 0"
              class="divide-y divide-border"
            >
              <section
                v-for="catGroup in uncheckedGroups"
                :key="catGroup.category"
                class="flex flex-col"
              >
                <div class="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border/60 bg-muted px-4 py-2 md:px-5">
                  <div class="flex min-w-0 items-center gap-2">
                    <component
                      :is="resolveIngredientCategoryIcon(catGroup.category)"
                      class="size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <h3 class="truncate text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {{ catGroup.category }}
                    </h3>
                  </div>
                  <span class="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                    {{ catGroup.items.length }}
                  </span>
                </div>

                <ul class="divide-y divide-border/60">
                  <li
                    v-for="item in catGroup.items"
                    :key="item.key"
                    role="checkbox"
                    aria-checked="false"
                    tabindex="0"
                    class="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors select-none active:bg-accent/60 hover:bg-muted/35 md:min-h-[48px] md:px-5"
                    @click="emit('toggleIngredient', item.key)"
                    @keydown.enter.prevent="emit('toggleIngredient', item.key)"
                    @keydown.space.prevent="emit('toggleIngredient', item.key)"
                  >
                    <div class="flex min-w-0 items-center gap-3.5">
                      <Checkbox
                        :model-value="false"
                        :aria-label="`${item.name} abhaken`"
                        class="size-5 rounded-md md:size-4 md:rounded-[4px]"
                        @click.stop
                        @update:model-value="value => emit('toggleIngredient', item.key, typeof value === 'boolean' ? value : undefined)"
                      />
                      <div class="flex min-w-0 flex-col">
                        <span class="text-[15px] leading-snug font-medium text-foreground md:text-sm">
                          {{ item.name }}
                        </span>
                        <span
                          v-if="item.recipeCount > 1"
                          class="text-xs text-muted-foreground tabular-nums"
                        >
                          Für {{ item.recipeCount }} Rezepte
                        </span>
                      </div>
                    </div>

                    <span class="shrink-0 rounded-md bg-secondary px-2 py-1 text-right text-sm font-semibold text-foreground tabular-nums md:bg-transparent md:px-0 md:py-0">
                      {{ item.amountLabel }}
                    </span>
                  </li>
                </ul>
              </section>
            </div>

            <!-- Abgehakte Zutaten (wie bei Google Notizen ganz unten) -->
            <section
              v-if="checkedItems.length > 0"
              class="border-t border-border"
            >
              <button
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-2 bg-muted/40 px-4 py-2.5 text-left transition-colors hover:bg-muted/70 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:px-5"
                :aria-expanded="checkedExpanded"
                @click="checkedExpanded = !checkedExpanded"
              >
                <span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase tabular-nums">
                  Erledigt ({{ checkedItems.length }})
                </span>
                <ChevronDown
                  :class="cn(
                    'size-4 text-muted-foreground transition-transform duration-200',
                    !checkedExpanded && '-rotate-90',
                  )"
                />
              </button>

              <ul
                v-if="checkedExpanded"
                class="divide-y divide-border/60"
              >
                <li
                  v-for="item in checkedItems"
                  :key="item.key"
                  role="checkbox"
                  aria-checked="true"
                  tabindex="0"
                  class="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors select-none active:bg-accent/60 hover:bg-muted/35 md:min-h-[48px] md:px-5"
                  @click="emit('toggleIngredient', item.key)"
                  @keydown.enter.prevent="emit('toggleIngredient', item.key)"
                  @keydown.space.prevent="emit('toggleIngredient', item.key)"
                >
                  <div class="flex min-w-0 items-center gap-3.5">
                    <Checkbox
                      :model-value="true"
                      :aria-label="`${item.name} wieder öffnen`"
                      class="size-5 rounded-md md:size-4 md:rounded-[4px]"
                      @click.stop
                      @update:model-value="value => emit('toggleIngredient', item.key, typeof value === 'boolean' ? value : undefined)"
                    />
                    <span class="text-[15px] leading-snug font-medium text-muted-foreground line-through md:text-sm">
                      {{ item.name }}
                    </span>
                  </div>

                  <span class="shrink-0 rounded-md bg-secondary/60 px-2 py-1 text-right text-sm font-semibold text-muted-foreground line-through tabular-nums md:bg-transparent md:px-0 md:py-0">
                    {{ item.amountLabel }}
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </template>
    </SheetContent>
  </Sheet>

  <ConfirmDialog
    v-model:open="confirmDeleteOpen"
    title="Einkaufsliste löschen?"
    :description="`Möchtest du die Einkaufsliste für „${props.title}“ wirklich löschen? Die zugehörigen Rezepte im Planer bleiben erhalten.`"
    confirm-label="Löschen"
    destructive
    @confirm="emit('delete')"
  />
</template>
