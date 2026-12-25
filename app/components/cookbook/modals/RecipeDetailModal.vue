<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import {
  BookOpenText,
  Carrot,
  Check,
  History,
  Link2,
  MoreVertical,
  Pencil,
  Printer,
  UtensilsCrossed,
  X,
} from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import MobileBackButton from '@/components/common/MobileBackButton.vue'
import RecipeArchiveList from '@/components/cookbook/RecipeArchiveList.vue'
import RecipeArchivePopover from '@/components/cookbook/RecipeArchivePopover.vue'
import RecipeDietBadge from '@/components/cookbook/RecipeDietBadge.vue'
import RecipeIngredientsList from '@/components/cookbook/RecipeIngredientsList.vue'
import RecipePortionsStepper from '@/components/cookbook/RecipePortionsStepper.vue'
import RecipeStepsList from '@/components/cookbook/RecipeStepsList.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { scaleIngredientAmount } from '@/lib/recipeFormatting'
import type { RecipeOption } from '@/composables/useRecipes'

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  recipe: RecipeOption | null
  showOverlay?: boolean
  initialPortions?: number
  showEdit?: boolean
}>(), {
  showOverlay: true,
  showEdit: true,
})

const emit = defineEmits<{
  edit: [recipe: RecipeOption]
}>()

const STICKY_HEADER_HEIGHT = 64
const STICKY_CONTENT_OFFSET = 88
const CONTENT_BOTTOM_PADDING = 28

const isDesktopLayout = useMediaQuery('(min-width: 1024px)')
const displayedRecipe = ref<RecipeOption | null>(props.recipe)
const portions = ref(10)
const copiedLink = ref(false)
const archiveModalOpen = ref(false)
const headerBgProgress = ref(0)
const headerTitleProgress = ref(0)
const activeStepIndex = ref(0)
const activeMobileTab = ref<'ingredients' | 'instructions'>('ingredients')
const trailingSpacePx = ref(0)
const modalBodyRef = ref<HTMLElement | null>(null)
const titleBlockRef = ref<HTMLElement | null>(null)

const [DefineMobileActionsMenu, ReuseMobileActionsMenu] = createReusableTemplate<{
  variant: 'secondary' | 'ghost'
}>()

let scrollViewport: HTMLElement | null = null
let resizeObserver: ResizeObserver | null = null

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function updateTrailingSpace() {
  if (!import.meta.client || !scrollViewport) {
    trailingSpacePx.value = 0
    return
  }
  const stepItems = scrollViewport.querySelectorAll('ol > li')
  if (stepItems.length <= 1) {
    trailingSpacePx.value = 0
    return
  }
  const lastStep = stepItems[stepItems.length - 1]
  if (!(lastStep instanceof HTMLElement)) {
    trailingSpacePx.value = 0
    return
  }
  // Exact space so the last step can scroll cleanly to STICKY_CONTENT_OFFSET with zero extra overscroll
  const needed = Math.ceil(
    scrollViewport.clientHeight - STICKY_CONTENT_OFFSET - lastStep.offsetHeight - CONTENT_BOTTOM_PADDING,
  )
  trailingSpacePx.value = Math.max(0, needed)
}

function updateStickyHeader() {
  if (!scrollViewport || !titleBlockRef.value) {
    headerBgProgress.value = 0
    headerTitleProgress.value = 0
    return
  }
  const viewportTop = scrollViewport.getBoundingClientRect().top
  const titleRect = titleBlockRef.value.getBoundingClientRect()
  const titleTop = titleRect.top - viewportTop
  const titleBottom = titleRect.bottom - viewportTop

  // Background slides in smoothly as the title approaches the header and hits 100% opaque right at the edge
  headerBgProgress.value = clamp01((STICKY_HEADER_HEIGHT + 110 - titleTop) / 110)

  // Compact header title fades in smoothly as the main title passes behind the header
  headerTitleProgress.value = clamp01((STICKY_HEADER_HEIGHT + 56 - titleBottom) / 56)
}

function attachStickyHeaderListener() {
  if (!import.meta.client) return
  detachStickyHeaderListener()
  const viewport = modalBodyRef.value?.querySelector('[data-slot="scroll-area-viewport"]')
  if (!(viewport instanceof HTMLElement)) return
  scrollViewport = viewport
  scrollViewport.addEventListener('scroll', updateStickyHeader, { passive: true })
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      updateTrailingSpace()
      updateStickyHeader()
    })
    resizeObserver.observe(scrollViewport)
  }
  updateTrailingSpace()
  updateStickyHeader()
}

function detachStickyHeaderListener() {
  if (scrollViewport) {
    scrollViewport.removeEventListener('scroll', updateStickyHeader)
    scrollViewport = null
  }
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
}

watch(
  [modalBodyRef, () => props.recipe?.id] as const,
  async () => {
    await nextTick()
    attachStickyHeaderListener()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  detachStickyHeaderListener()
})

function resetPortionsForRecipe(recipe: RecipeOption | null) {
  if (!recipe) return
  portions.value = props.initialPortions && props.initialPortions > 0
    ? props.initialPortions
    : (recipe.portions > 0 ? recipe.portions : 10)
}

watch(
  () => [props.recipe, open.value] as const,
  ([recipe, isOpen]) => {
    if (recipe) {
      displayedRecipe.value = recipe
    }
    if (recipe && isOpen) {
      resetPortionsForRecipe(recipe)
      copiedLink.value = false
      archiveModalOpen.value = false
      activeStepIndex.value = 0
      activeMobileTab.value = 'ingredients'
    }
    else if (!isOpen) {
      archiveModalOpen.value = false
    }
  },
  { immediate: true },
)

const scaleFactor = computed(() => {
  const base = displayedRecipe.value?.portions
  if (!base || base <= 0) return 1
  return portions.value / base
})

const isScaled = computed(() =>
  Boolean(displayedRecipe.value && portions.value !== displayedRecipe.value.portions),
)

const scaledIngredients = computed(() => {
  const list = displayedRecipe.value?.ingredients ?? []
  if (!isScaled.value) return list
  return list.map(item => ({
    ...item,
    amount: scaleIngredientAmount(item.amount, scaleFactor.value),
  }))
})

const activeIngredientNames = computed<string[]>(() => {
  const step = displayedRecipe.value?.steps[activeStepIndex.value]
  const ingredients = displayedRecipe.value?.ingredients ?? []
  if (!step || !ingredients.length) return []
  const chips = step.lines
    .flat()
    .map(seg => seg.chip?.toLowerCase() ?? '')
    .filter(Boolean)
  if (!chips.length) return []
  return ingredients
    .filter((ing) => {
      const nameLower = ing.name.trim().toLowerCase()
      return nameLower.length > 0 && chips.some(chip => chip.endsWith(nameLower) || chip.includes(nameLower))
    })
    .map(ing => ing.name)
})

const portionsUnitLabel = computed(() =>
  portions.value === 1 ? 'Portion' : 'Portionen',
)

const stepsCountLabel = computed(() => {
  const count = displayedRecipe.value?.steps.length ?? 0
  return `${count} ${count === 1 ? 'Schritt' : 'Schritte'}`
})

const usageHistory = computed(() => displayedRecipe.value?.usageHistory ?? [])

const headerButtonVariant = computed<'secondary' | 'ghost'>(() =>
  headerBgProgress.value >= 0.5 ? 'ghost' : 'secondary',
)

function copyRecipeLink() {
  if (!import.meta.client) return
  navigator.clipboard?.writeText(window.location.href).catch(() => {})
  copiedLink.value = true
  window.setTimeout(() => {
    copiedLink.value = false
  }, 1600)
}

function openPrintView() {
  if (!import.meta.client || !displayedRecipe.value) return
  const params = new URLSearchParams({ portions: String(portions.value) })
  window.open(`/cookbook/${encodeURIComponent(displayedRecipe.value.id)}/print?${params.toString()}`, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <AppModal
    v-model:open="open"
    :title="displayedRecipe?.name ?? 'Rezeptdetails'"
    :description="displayedRecipe ? `${displayedRecipe.category} · ${displayedRecipe.portions} ${displayedRecipe.portions === 1 ? 'Portion' : 'Portionen'}` : 'Rezeptansicht'"
    size="2xl"
    :show-header="false"
    :show-footer="false"
    :show-handle="false"
    mobile-fullscreen
    :show-overlay="props.showOverlay"
    dialog-class="md:h-[90dvh] md:w-[calc(100%_-_3rem)]"
    content-class="flex min-h-0 flex-1 flex-col overflow-hidden p-0 md:p-0"
  >
    <DefineMobileActionsMenu v-slot="{ variant }">
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            :variant="variant"
            size="icon-sm"
            aria-label="Weitere Aktionen"
          >
            <MoreVertical class="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem @select="archiveModalOpen = true">
            <History class="size-4" />
            <span>
              {{ usageHistory.length > 0 ? `Archiv (${usageHistory.length}× gekocht)` : 'Archiv' }}
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem @select="copyRecipeLink">
            <Check
              v-if="copiedLink"
              class="size-4 text-brand-mint-solid"
            />
            <Link2
              v-else
              class="size-4"
            />
            <span>{{ copiedLink ? 'Link kopiert' : 'Teilen' }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem @select="openPrintView">
            <Printer class="size-4" />
            <span>Drucken / PDF</span>
          </DropdownMenuItem>
          <template v-if="props.showEdit && displayedRecipe">
            <DropdownMenuSeparator />
            <DropdownMenuItem @select="emit('edit', displayedRecipe)">
              <Pencil class="size-4" />
              <span>Rezept bearbeiten</span>
            </DropdownMenuItem>
          </template>
        </DropdownMenuContent>
      </DropdownMenu>
    </DefineMobileActionsMenu>

    <div
      v-if="displayedRecipe"
      ref="modalBodyRef"
      class="relative flex min-h-0 flex-1 flex-col bg-background"
    >
      <!-- Safe-area top bar: smooth scroll-linked opaque background & title reveal -->
      <header
        :class="cn(
          'absolute inset-x-0 top-0 z-20 flex min-h-16 items-center justify-between gap-3 overflow-hidden px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-8 md:h-16 md:py-0',
          headerBgProgress < 0.01 && 'pointer-events-none',
        )"
      >
        <div
          class="pointer-events-none absolute -top-px inset-x-0 bottom-0 bg-background"
          :style="{
            transform: `translateY(${(headerBgProgress - 1) * 100}%)`,
          }"
          aria-hidden="true"
        >
          <div
            class="absolute inset-x-0 bottom-0 h-px bg-border"
            aria-hidden="true"
          />
        </div>

        <div class="relative z-10 flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <MobileBackButton
            :variant="headerButtonVariant"
            class="pointer-events-auto"
            aria-label="Zurück"
            @click="open = false"
          />

          <div
            :class="cn(
              'flex min-w-0 flex-1 items-center justify-center gap-3 md:flex-none md:justify-start',
              headerTitleProgress < 0.05 && 'pointer-events-none',
            )"
            :style="{
              opacity: headerTitleProgress,
              transform: `translateY(${(1 - headerTitleProgress) * 6}px)`,
            }"
          >
            <span class="truncate text-center text-base font-semibold text-foreground md:text-left">
              {{ displayedRecipe.name }}
            </span>
            <Badge
              variant="secondary"
              class="hidden shrink-0 sm:inline-flex"
            >
              {{ displayedRecipe.category }}
            </Badge>
            <span class="hidden shrink-0 text-xs text-muted-foreground md:inline">
              {{ portions }} {{ portionsUnitLabel }} · {{ stepsCountLabel }}
            </span>
          </div>
        </div>

        <div class="relative z-10 flex shrink-0 items-center gap-2">
          <div
            :class="cn(
              'hidden items-center gap-1.5 sm:flex',
              headerTitleProgress < 0.05 && 'pointer-events-none',
            )"
            :style="{
              opacity: headerTitleProgress,
              transform: `translateY(${(1 - headerTitleProgress) * 6}px)`,
            }"
          >
            <RecipeArchivePopover
              :entries="usageHistory"
              variant="ghost"
              compact
            />

            <Separator
              orientation="vertical"
              class="mx-1 data-[orientation=vertical]:h-4"
            />

            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="px-3"
              aria-label="Rezept-Link kopieren"
              @click="copyRecipeLink"
            >
              <Check
                v-if="copiedLink"
                class="size-4 text-brand-mint-solid"
              />
              <Link2
                v-else
                class="size-4"
              />
              <span>
                {{ copiedLink ? 'Link kopiert' : 'Teilen' }}
              </span>
            </Button>

            <Tooltip>
              <TooltipTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Rezept als PDF drucken"
                  @click="openPrintView"
                >
                  <Printer class="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Drucken / PDF
              </TooltipContent>
            </Tooltip>

            <template v-if="props.showEdit">
              <Separator
                orientation="vertical"
                class="mx-1 data-[orientation=vertical]:h-4"
              />

              <Tooltip>
                <TooltipTrigger as-child>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Rezept bearbeiten"
                    @click="emit('edit', displayedRecipe)"
                  >
                    <Pencil class="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  Rezept bearbeiten
                </TooltipContent>
              </Tooltip>
            </template>

            <Separator
              orientation="vertical"
              class="mx-1 data-[orientation=vertical]:h-4"
            />
          </div>

          <div class="pointer-events-auto flex sm:hidden">
            <ReuseMobileActionsMenu :variant="headerButtonVariant" />
          </div>

          <Button
            type="button"
            :variant="headerButtonVariant"
            size="icon-sm"
            class="pointer-events-auto hidden md:inline-flex"
            aria-label="Schließen"
            @click="open = false"
          >
            <X class="size-4" />
          </Button>
        </div>
      </header>

      <ScrollArea class="min-h-0 flex-1 overflow-hidden">
        <div class="flex min-h-full flex-col bg-background">
          <!-- Hero Image (clear & unwashed) -->
          <div class="relative h-60 w-full shrink-0 overflow-hidden bg-secondary sm:h-72 lg:h-80">
            <img
              v-if="displayedRecipe.imageUrl"
              :src="displayedRecipe.imageUrl"
              :alt="displayedRecipe.name"
              class="size-full object-cover"
            >
            <div
              v-else
              class="flex size-full items-center justify-center text-muted-foreground"
              aria-hidden="true"
            >
              <UtensilsCrossed class="size-12" />
            </div>
          </div>

          <!-- Title, tags & metadata directly below the photo for full clarity -->
          <div
            ref="titleBlockRef"
            class="flex flex-col gap-2.5 px-5 pb-1 pt-5 sm:px-8 sm:pt-6"
          >
            <div class="flex items-start justify-between gap-3 sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
              <h2 class="text-2xl font-semibold leading-8 text-foreground">
                {{ displayedRecipe.name }}
              </h2>

              <div class="hidden shrink-0 items-center gap-1.5 sm:flex">
                <RecipeArchivePopover
                  :entries="usageHistory"
                  variant="outline"
                />

                <Separator
                  orientation="vertical"
                  class="mx-1 data-[orientation=vertical]:h-4"
                />

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="px-3"
                  aria-label="Rezept-Link kopieren"
                  @click="copyRecipeLink"
                >
                  <Check
                    v-if="copiedLink"
                    class="size-4 text-brand-mint-solid"
                  />
                  <Link2
                    v-else
                    class="size-4"
                  />
                  <span>
                    {{ copiedLink ? 'Link kopiert' : 'Teilen' }}
                  </span>
                </Button>

                <Tooltip>
                  <TooltipTrigger as-child>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Rezept als PDF drucken"
                      @click="openPrintView"
                    >
                      <Printer class="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    Drucken / PDF
                  </TooltipContent>
                </Tooltip>

                <template v-if="props.showEdit">
                  <Separator
                    orientation="vertical"
                    class="mx-1 data-[orientation=vertical]:h-4"
                  />

                  <Tooltip>
                    <TooltipTrigger as-child>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Rezept bearbeiten"
                        @click="emit('edit', displayedRecipe)"
                      >
                        <Pencil class="size-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      Rezept bearbeiten
                    </TooltipContent>
                  </Tooltip>
                </template>
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div class="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {{ displayedRecipe.category }}
                </Badge>
                <RecipeDietBadge :diet-form="displayedRecipe.dietForm" />
                <Badge
                  v-for="tag in displayedRecipe.tags"
                  :key="tag"
                  variant="outline"
                >
                  {{ tag }}
                </Badge>
              </div>

              <p class="shrink-0 text-sm text-muted-foreground">
                {{ displayedRecipe.ingredients.length }} {{ displayedRecipe.ingredients.length === 1 ? 'Zutat' : 'Zutaten' }}
                · {{ stepsCountLabel }}
              </p>
            </div>
          </div>

          <!-- Content body: 2-column desktop layout with generous gap & comfortable reading width -->
          <div class="grid flex-1 grid-cols-1 gap-8 px-5 pt-6 pb-24 sm:px-8 sm:pt-7 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-16 lg:py-7 lg:pr-16 xl:gap-20 xl:pr-20">
            <!-- Left column: Zutaten & Portionen-Skalierung (sticky on desktop below safe area) -->
            <section
              :class="cn(
                'flex flex-col gap-4 lg:sticky lg:top-[88px]',
                activeMobileTab !== 'ingredients' && 'hidden lg:flex',
              )"
            >
              <div class="flex h-8 items-center justify-between gap-3">
                <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                  Zutaten
                </h3>

                <RecipePortionsStepper
                  id="recipe-detail-portions"
                  v-model="portions"
                  :min="1"
                  :max="500"
                />
              </div>

              <RecipeIngredientsList
                v-if="scaledIngredients.length"
                :ingredients="scaledIngredients"
                :highlighted-names="isDesktopLayout ? activeIngredientNames : []"
              />
              <p
                v-else
                class="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground"
              >
                Für dieses Rezept sind noch keine Zutaten hinterlegt.
              </p>
            </section>

            <!-- Right column: Zubereitung (constrained for comfortable reading length) -->
            <section
              :class="cn(
                'flex min-w-0 flex-col gap-4',
                activeMobileTab !== 'instructions' && 'hidden lg:flex',
              )"
              :style="isDesktopLayout && displayedRecipe.steps.length > 1 && trailingSpacePx > 0 ? { paddingBottom: `${trailingSpacePx}px` } : undefined"
            >
              <div class="flex h-8 items-center">
                <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                  Zubereitung
                </h3>
              </div>

              <RecipeStepsList
                v-if="displayedRecipe.steps.length"
                :steps="displayedRecipe.steps"
                :scale-factor="scaleFactor"
                :snap-offset="STICKY_CONTENT_OFFSET"
                :focus-active-step="isDesktopLayout"
                @active-step-change="activeStepIndex = $event"
              />
              <p
                v-else
                class="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground"
              >
                Für dieses Rezept sind noch keine Zubereitungsschritte hinterlegt.
              </p>
            </section>
          </div>
        </div>
      </ScrollArea>

      <!-- Mobile / Tablet Floating Toolbar (M3 Expressive style) -->
      <nav
        aria-label="Rezeptansicht"
        class="pointer-events-none absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex justify-center px-4 lg:hidden"
      >
        <div class="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-border bg-popover/95 p-1.5 shadow-lg backdrop-blur-md">
          <button
            type="button"
            :aria-pressed="activeMobileTab === 'ingredients'"
            :class="cn(
              'inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeMobileTab === 'ingredients'
                ? 'bg-secondary text-foreground'
                : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
            )"
            @click="activeMobileTab = 'ingredients'"
          >
            <Carrot class="size-4 shrink-0" />
            <span>Zutaten</span>
          </button>

          <button
            type="button"
            :aria-pressed="activeMobileTab === 'instructions'"
            :class="cn(
              'inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeMobileTab === 'instructions'
                ? 'bg-secondary text-foreground'
                : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
            )"
            @click="activeMobileTab = 'instructions'"
          >
            <BookOpenText class="size-4 shrink-0" />
            <span>Anleitung</span>
          </button>
        </div>
      </nav>
    </div>
  </AppModal>

  <AppModal
    v-model:open="archiveModalOpen"
    title="Archiv"
    :description="usageHistory.length === 0 ? 'Noch nicht gekocht' : `${usageHistory.length}× gekocht`"
    size="sm"
    :show-footer="false"
    content-class="p-0 md:p-0"
  >
    <RecipeArchiveList
      :entries="usageHistory"
      list-class="max-h-[60dvh]"
    />
  </AppModal>
</template>
