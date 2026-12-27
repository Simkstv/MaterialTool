<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import RecipeDietBadge from '@/components/cookbook/RecipeDietBadge.vue'
import { Badge } from '@/components/ui/badge'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import {
  needsSpaceBeforeSegment,
  scaleIngredientAmount,
  splitStepTextMetrics,
} from '@/lib/recipeFormatting'
import { cn } from '@/lib/utils'
import type { RecipeOption } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  recipe: RecipeOption
  portions: number
  showImage?: boolean
  showCheckboxes?: boolean
  compact?: boolean
  inkSaver?: boolean
  showPageGuides?: boolean
  contextLabel?: string
  footerLabel?: string
}>(), {
  showImage: true,
  showCheckboxes: false,
  compact: false,
  inkSaver: false,
  showPageGuides: false,
  contextLabel: 'Kochbuch · Rezept',
  footerLabel: 'VatiPlani · Kochbuch',
})

const scaleFactor = computed(() => {
  if (!props.recipe.portions || props.recipe.portions <= 0) return 1
  return props.portions / props.recipe.portions
})

const isScaled = computed(() => props.portions !== props.recipe.portions)

const scaledIngredients = computed(() => {
  if (!isScaled.value) return props.recipe.ingredients
  return props.recipe.ingredients.map(item => ({
    ...item,
    amount: scaleIngredientAmount(item.amount, scaleFactor.value),
  }))
})

const portionsLabel = computed(() =>
  `${props.portions} ${props.portions === 1 ? 'Portion' : 'Portionen'}`,
)

const ingredientsCountLabel = computed(() => {
  const count = props.recipe.ingredients.length
  return `${count} ${count === 1 ? 'Zutat' : 'Zutaten'}`
})

const stepsCountLabel = computed(() => {
  const count = props.recipe.steps.length
  return `${count} ${count === 1 ? 'Schritt' : 'Schritte'}`
})

const formattedDate = computed(() => {
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date())
})

function formatChipLabel(chip: string): string {
  return scaleIngredientAmount(chip, scaleFactor.value)
}

const A4_PAGE_HEIGHT_MM = 297
const A4_PAGE_HEIGHT_PX = 1122.5
const MIN_FIT_SCALE = 0.65

const sheetRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const fitScale = ref(1)
const overflowPageCount = ref(0)
let sheetObserver: ResizeObserver | null = null
let isMeasuring = false

const isDesktopOrPrintLayout = computed(() => fitScale.value < 1)

const innerContentStyle = computed(() => {
  const s = fitScale.value
  if (s >= 0.999) return undefined
  const inv = `${(100 / s).toFixed(4)}%`
  return {
    width: inv,
    minHeight: inv,
    transform: `scale(${s.toFixed(4)})`,
    transformOrigin: 'top left',
  }
})

function getAvailableInnerHeight(sheet: HTMLElement): number {
  const cs = window.getComputedStyle(sheet)
  const padY = (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0)
  return Math.max(100, sheet.clientHeight - padY)
}

async function updateAutoFit() {
  if (!import.meta.client || isMeasuring || !sheetRef.value || !contentRef.value) return
  // Only apply fixed A4 fitting on md+ desktop viewports (mobile stays responsive)
  if (window.matchMedia('(max-width: 767px)').matches) {
    fitScale.value = 1
    overflowPageCount.value = 0
    return
  }

  isMeasuring = true
  try {
    // Pass 1: measure natural height at 100% width (scale = 1)
    fitScale.value = 1
    overflowPageCount.value = 0
    await nextTick()

    const sheet = sheetRef.value
    const content = contentRef.value
    if (!sheet || !content) return

    const availH = getAvailableInnerHeight(sheet)
    const naturalH = content.scrollHeight

    if (naturalH <= availH + 1) {
      return
    }

    // Pass 2: compute scale, widen inner content to compensate so edges stay 100% flush
    let nextScale = Math.max(MIN_FIT_SCALE, availH / naturalH)
    fitScale.value = nextScale
    await nextTick()

    // Widening by 1/s reduces line wraps, so tighten once more if needed or loosen slightly
    const scaledVisualH = content.scrollHeight * nextScale
    if (scaledVisualH > availH + 1 && nextScale > MIN_FIT_SCALE) {
      nextScale = Math.max(MIN_FIT_SCALE, (availH / content.scrollHeight))
      fitScale.value = nextScale
      await nextTick()
    }

    const finalVisualH = content.scrollHeight * fitScale.value
    overflowPageCount.value = props.showPageGuides && finalVisualH > availH + 4
      ? Math.floor((finalVisualH - 2) / A4_PAGE_HEIGHT_PX)
      : 0
  }
  finally {
    isMeasuring = false
  }
}

watch(
  () => [props.showPageGuides, props.compact, props.showImage, props.showCheckboxes, props.portions, props.recipe.id] as const,
  async () => {
    await nextTick()
    void updateAutoFit()
  },
)

onMounted(() => {
  void updateAutoFit()
  if (typeof ResizeObserver !== 'undefined' && sheetRef.value) {
    sheetObserver = new ResizeObserver(() => {
      void updateAutoFit()
    })
    sheetObserver.observe(sheetRef.value)
  }
})

onBeforeUnmount(() => {
  if (sheetObserver) {
    sheetObserver.disconnect()
    sheetObserver = null
  }
})
</script>

<template>
  <article
    ref="sheetRef"
    :data-overflows="overflowPageCount > 0 ? 'true' : undefined"
    :class="cn(
      'recipe-print-sheet recipe-print-paper relative mx-auto flex w-full max-w-[210mm] flex-col rounded-lg bg-card text-foreground shadow-sm ring-1 ring-border print:max-w-none print:rounded-none print:bg-white print:text-black print:shadow-none print:ring-0',
      props.compact
        ? 'p-5 sm:p-7 md:h-[297mm] md:overflow-hidden md:p-[10mm] print:h-[296.5mm] print:overflow-hidden print:p-[10mm]'
        : 'p-6 sm:p-10 md:h-[297mm] md:overflow-hidden md:p-[13mm] print:h-[296.5mm] print:overflow-hidden print:p-[13mm]',
      props.inkSaver && 'recipe-print-ink-saver',
    )"
  >
    <div
      ref="contentRef"
      :class="cn(
        'flex w-full flex-col',
        props.compact ? 'gap-4' : 'gap-6',
        isDesktopOrPrintLayout ? 'shrink-0 origin-top-left' : 'min-h-full flex-1',
      )"
      :style="innerContentStyle"
    >
    <!-- Header -->
    <header
      :class="cn(
        'flex flex-col gap-5 border-b border-border sm:flex-row sm:items-center sm:justify-between print:flex-row print:items-center print:justify-between print:border-border',
        props.compact ? 'pb-3.5' : 'pb-5',
      )"
    >
      <div class="flex min-w-0 flex-1 flex-col gap-2">
        <p class="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          {{ props.contextLabel }}
        </p>

        <h1
          :class="cn(
            'font-bold leading-tight tracking-tight text-foreground',
            props.compact ? 'text-lg sm:text-xl print:text-xl' : 'text-xl sm:text-2xl print:text-2xl',
          )"
        >
          {{ recipe.name }}
        </h1>

        <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
          <Badge
            :variant="props.inkSaver ? 'outline' : 'secondary'"
            size="sm"
            class="px-2"
          >
            {{ recipe.category }}
          </Badge>
          <RecipeDietBadge
            :diet-form="recipe.dietForm"
            size="sm"
            :class="cn('px-2', props.inkSaver && 'border border-border bg-transparent text-foreground')"
          />
          <Badge
            v-for="tag in recipe.tags"
            :key="tag"
            variant="outline"
            size="sm"
            class="px-2"
          >
            {{ tag }}
          </Badge>
        </div>

        <p
          :class="cn(
            'text-muted-foreground tabular-nums',
            props.compact ? 'pt-0.5 text-[11px]' : 'pt-1 text-xs',
          )"
        >
          {{ portionsLabel }} · {{ ingredientsCountLabel }} · {{ stepsCountLabel }}
          <span
            v-if="isScaled"
            class="text-muted-foreground/80"
          >
            (Basis: {{ recipe.portions }} {{ recipe.portions === 1 ? 'Portion' : 'Portionen' }})
          </span>
        </p>
      </div>

      <div
        v-if="props.showImage && recipe.imageUrl"
        :class="cn(
          'w-full shrink-0 overflow-hidden rounded-sm bg-secondary',
          props.compact
            ? 'h-24 sm:h-24 sm:w-36 print:h-24 print:w-36'
            : 'h-32 sm:h-32 sm:w-48 print:h-32 print:w-48',
          props.inkSaver && 'grayscale contrast-105',
        )"
      >
        <img
          :src="recipe.imageUrl"
          :alt="recipe.name"
          class="size-full object-cover"
        >
      </div>
    </header>

    <!-- Main 2-column print layout -->
    <div
      :class="cn(
        'grid flex-1 grid-cols-1 md:grid-cols-[minmax(0,36%)_minmax(0,1fr)] print:grid-cols-[minmax(0,36%)_minmax(0,1fr)]',
        props.compact ? 'gap-7 md:gap-8 print:gap-8' : 'gap-9 md:gap-10 print:gap-10',
      )"
    >
      <!-- Left: Ingredients -->
      <section class="flex flex-col gap-2.5">
        <div class="flex items-baseline justify-between gap-2 border-b border-border pb-1.5">
          <h2 class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Zutaten
          </h2>
          <span class="text-[11px] font-medium text-muted-foreground tabular-nums">
            {{ portionsLabel }}
          </span>
        </div>

        <ul
          v-if="scaledIngredients.length"
          class="flex flex-col"
        >
          <li
            v-for="(ing, idx) in scaledIngredients"
            :key="`${ing.name}-${idx}`"
            :class="cn(
              'grid break-inside-avoid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2.5',
              props.compact
                ? 'py-1.5 text-[11.5px]'
                : 'py-2 text-[12.5px]',
              idx < scaledIngredients.length - 1 && 'border-b border-border/70',
            )"
          >
            <span class="flex min-w-0 items-center gap-2">
              <span
                v-if="props.showCheckboxes"
                class="size-3.5 shrink-0 rounded-[3px] border border-foreground/55 bg-transparent"
                aria-hidden="true"
              />
              <component
                :is="resolveIngredientCategoryIcon(ing.category)"
                v-else
                class="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span class="font-medium leading-snug text-foreground">
                {{ ing.name }}
              </span>
            </span>
            <span class="shrink-0 text-right font-semibold tabular-nums text-foreground/85">
              {{ ing.amount }}
            </span>
          </li>
        </ul>

        <p
          v-else
          class="text-xs text-muted-foreground"
        >
          Keine Zutaten hinterlegt.
        </p>
      </section>

      <!-- Right: Preparation steps -->
      <section class="flex min-w-0 flex-col gap-2.5">
        <div class="flex items-baseline justify-between gap-2 border-b border-border pb-1.5">
          <h2 class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Zubereitung
          </h2>
          <span class="text-[11px] font-medium text-muted-foreground tabular-nums">
            {{ stepsCountLabel }}
          </span>
        </div>

        <ol
          v-if="recipe.steps.length"
          :class="cn('flex flex-col', props.compact ? 'gap-3.5' : 'gap-5')"
        >
          <li
            v-for="(step, stepIdx) in recipe.steps"
            :key="`${step.title}-${stepIdx}`"
            class="grid break-inside-avoid grid-cols-[1.375rem_minmax(0,1fr)] gap-x-3"
          >
            <span
              :class="cn(
                'mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums text-foreground',
                props.inkSaver
                  ? 'border border-foreground/45 bg-transparent'
                  : 'bg-secondary',
              )"
            >
              {{ stepIdx + 1 }}
            </span>

            <div class="min-w-0">
              <h3
                :class="cn(
                  'font-semibold text-foreground',
                  props.compact
                    ? 'text-[13px] leading-5'
                    : 'text-sm leading-6',
                )"
              >
                {{ step.title }}
              </h3>

              <div :class="cn('flex flex-col', props.compact ? 'mt-1 gap-1.5' : 'mt-1.5 gap-2')">
                <p
                  v-for="(line, lIdx) in step.lines"
                  :key="lIdx"
                  :class="cn(
                    'text-foreground/90',
                    props.compact
                      ? 'text-[11.5px] leading-[1.52]'
                      : 'text-[12.5px] leading-[1.6]',
                  )"
                >
                  <template
                    v-for="(seg, sIdx) in line"
                    :key="sIdx"
                  >
                    <template v-if="needsSpaceBeforeSegment(line, sIdx)">{{ ' ' }}</template>
                    <span
                      v-if="seg.chip"
                      :class="cn(
                        'recipe-print-chip inline-block max-w-full break-inside-avoid align-baseline rounded px-1.5 py-0.5 text-[0.92em] leading-snug',
                        props.inkSaver
                          ? 'border border-foreground/30 bg-transparent font-semibold text-foreground'
                          : 'bg-brand-mint font-medium text-brand-mint-foreground',
                      )"
                    >
                      {{ formatChipLabel(seg.chip) }}
                    </span>
                    <template v-else-if="seg.text">
                      <template
                        v-for="(part, pIdx) in splitStepTextMetrics(seg.text)"
                        :key="pIdx"
                      >
                        <strong
                          v-if="part.metric"
                          class="font-semibold text-foreground"
                        >{{ part.text }}</strong>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </template>
                  </template>
                </p>
              </div>
            </div>
          </li>
        </ol>

        <p
          v-else
          class="text-xs text-muted-foreground"
        >
          Keine Zubereitungsschritte hinterlegt.
        </p>
      </section>
    </div>

      <!-- Footer -->
      <footer class="mt-auto flex items-center justify-between gap-4 border-t border-border pt-3 text-[10.5px] text-muted-foreground">
        <span>{{ props.footerLabel }}</span>
        <span class="tabular-nums">Stand: {{ formattedDate }} · {{ portionsLabel }}</span>
      </footer>
    </div>

    <!-- A4 page-break guides (only if content still exceeds min auto-fit scale, preview only) -->
    <template v-if="props.showPageGuides && overflowPageCount > 0">
      <div
        v-for="pageIdx in overflowPageCount"
        :key="pageIdx"
        aria-hidden="true"
        class="pointer-events-none absolute inset-x-0 z-10 flex items-center border-t-2 border-dashed border-destructive/70 print:hidden"
        :style="{ top: `${pageIdx * A4_PAGE_HEIGHT_MM}mm` }"
      >
        <span class="mx-auto -translate-y-1/2 rounded-full bg-destructive px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white shadow-sm">
          Seitenende A4 · Seite {{ pageIdx + 1 }} ab hier
        </span>
      </div>
    </template>
  </article>
</template>

<style scoped>
/* Always render as white paper with dark ink, even when the app is in dark mode */
.recipe-print-paper {
  color-scheme: light;
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.145 0 0);
  --secondary: oklch(0.965 0 0);
  --secondary-foreground: oklch(0.205 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.5 0 0);
  --border: oklch(0.89 0 0);
  --brand-mint: #d6f1df;
  --brand-mint-foreground: #193b2d;
}

@media print {
  .recipe-print-sheet,
  .recipe-print-sheet * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}
</style>
