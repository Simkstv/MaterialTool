<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  RECIPE_INGREDIENT_CHIP_CLASS,
  needsSpaceBeforeSegment,
  scaleIngredientAmount,
  splitStepTextMetrics,
} from '@/lib/recipeFormatting'
import { cn } from '@/lib/utils'
import type { RecipeStepSummary } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  steps: RecipeStepSummary[]
  scaleFactor?: number
  focusActiveStep?: boolean
  snapOffset?: number
}>(), {
  scaleFactor: 1,
  focusActiveStep: false,
  snapOffset: 28,
})

const emit = defineEmits<{
  'active-step-change': [index: number]
}>()

const listRef = ref<HTMLOListElement | null>(null)
const stepRefs = ref<(HTMLLIElement | null)[]>([])
const activeStepIndex = ref(0)

watch(
  activeStepIndex,
  (idx) => {
    emit('active-step-change', idx)
  },
  { immediate: true },
)

let scrollContainer: HTMLElement | null = null

function formatChipLabel(chip: string): string {
  return scaleIngredientAmount(chip, props.scaleFactor)
}

function setStepRef(el: unknown, idx: number) {
  if (!import.meta.client) return
  stepRefs.value[idx] = el instanceof HTMLLIElement ? el : null
}

function findScrollContainer(el: HTMLElement): HTMLElement | null {
  const viewport = el.closest('[data-slot="scroll-area-viewport"]')
  if (viewport instanceof HTMLElement) return viewport
  let parent = el.parentElement
  while (parent) {
    const style = window.getComputedStyle(parent)
    if (/(auto|scroll)/.test(style.overflowY)) return parent
    parent = parent.parentElement
  }
  return null
}

function updateActiveStep() {
  if (!props.focusActiveStep || !scrollContainer || !props.steps.length) return

  const containerRect = scrollContainer.getBoundingClientRect()
  const maxScrollTop = scrollContainer.scrollHeight - scrollContainer.clientHeight

  // At the very top -> focus first step
  if (scrollContainer.scrollTop <= 16) {
    activeStepIndex.value = 0
    return
  }

  // At the very bottom -> focus last step
  if (maxScrollTop > 0 && scrollContainer.scrollTop >= maxScrollTop - 8) {
    activeStepIndex.value = props.steps.length - 1
    return
  }

  // Match the snap anchor offset so the active state switches right on snap
  const anchorY = containerRect.top + props.snapOffset
  let nextIndex = 0
  let closestDistance = Number.POSITIVE_INFINITY

  for (let i = 0; i < stepRefs.value.length; i += 1) {
    const el = stepRefs.value[i]
    if (!el) continue
    const distance = Math.abs(el.getBoundingClientRect().top - anchorY)
    if (distance < closestDistance) {
      closestDistance = distance
      nextIndex = i
    }
  }

  activeStepIndex.value = nextIndex
}

function onScroll() {
  updateActiveStep()
}

function scrollToStep(idx: number) {
  if (!import.meta.client) return
  const el = stepRefs.value[idx]
  if (!el) return
  const container = scrollContainer ?? findScrollContainer(el)
  if (!container) return
  const targetTop = Math.max(
    0,
    container.scrollTop + el.getBoundingClientRect().top - container.getBoundingClientRect().top - props.snapOffset,
  )
  activeStepIndex.value = idx
  container.scrollTo({ top: targetTop, behavior: 'smooth' })
}

function attachScrollListener() {
  detachScrollListener()
  if (!props.focusActiveStep || !listRef.value) return
  scrollContainer = findScrollContainer(listRef.value)
  if (!scrollContainer) return
  scrollContainer.addEventListener('scroll', onScroll, { passive: true })
  updateActiveStep()
}

function detachScrollListener() {
  if (scrollContainer) {
    scrollContainer.removeEventListener('scroll', onScroll)
    scrollContainer = null
  }
}

watch(
  () => [props.focusActiveStep, props.steps.length] as const,
  async () => {
    activeStepIndex.value = 0
    await nextTick()
    attachScrollListener()
  },
)

onMounted(() => {
  attachScrollListener()
})

onBeforeUnmount(() => {
  detachScrollListener()
})
</script>

<template>
  <ol
    ref="listRef"
    class="flex flex-col"
  >
    <li
      v-for="(step, stepIdx) in steps"
      :key="`${step.title}-${stepIdx}`"
      :ref="(el) => setStepRef(el, stepIdx)"
      :class="cn(
        'grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 transition-opacity duration-150 ease-out',
        focusActiveStep && 'focus-within:opacity-100',
        focusActiveStep && (activeStepIndex === stepIdx ? 'opacity-100' : 'opacity-30'),
      )"
    >
      <!-- Step badge + vertical connector rail -->
      <div class="flex flex-col items-center">
        <button
          v-if="focusActiveStep"
          type="button"
          :aria-label="`Zu Schritt ${stepIdx + 1} springen`"
          :class="cn(
            'flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-xs font-semibold tabular-nums outline-none transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring',
            activeStepIndex === stepIdx
              ? 'bg-primary text-primary-foreground'
              : 'bg-secondary text-foreground hover:bg-accent',
          )"
          @click="scrollToStep(stepIdx)"
        >
          {{ stepIdx + 1 }}
        </button>
        <span
          v-else
          class="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-[13px] font-semibold tabular-nums text-foreground lg:text-xs"
        >
          {{ stepIdx + 1 }}
        </span>
        <span
          v-if="stepIdx < steps.length - 1"
          class="my-1.5 hidden w-px flex-1 bg-border lg:block"
          aria-hidden="true"
        />
      </div>

      <!-- Step heading + natural inline prose paragraphs -->
      <div :class="cn('min-w-0', stepIdx < steps.length - 1 ? 'pb-[18px] lg:pb-7' : 'pb-1')">
        <h4 class="flex min-h-7 items-center text-[15px] font-semibold leading-6 text-foreground lg:text-base">
          {{ step.title }}
        </h4>

        <div class="mt-1.5 flex flex-col gap-2 lg:mt-2 lg:gap-3">
          <p
            v-for="(line, lIdx) in step.lines"
            :key="lIdx"
            class="text-sm leading-[21px] text-muted-foreground lg:text-base lg:leading-8 lg:text-foreground/90"
          >
            <template
              v-for="(seg, sIdx) in line"
              :key="sIdx"
            >
              <template v-if="needsSpaceBeforeSegment(line, sIdx)">{{ ' ' }}</template>
              <span
                v-if="seg.chip"
                :class="RECIPE_INGREDIENT_CHIP_CLASS"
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
</template>
