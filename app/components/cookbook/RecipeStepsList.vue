<script setup lang="ts">
import { RECIPE_INGREDIENT_CHIP_CLASS, needsSpaceBeforeSegment, splitStepTextMetrics } from '@/lib/recipeFormatting'
import { cn } from '@/lib/utils'
import type { RecipeStepSummary } from '@/composables/useRecipes'

defineProps<{
  steps: RecipeStepSummary[]
}>()
</script>

<template>
  <ol class="flex flex-col">
    <li
      v-for="(step, stepIdx) in steps"
      :key="`${step.title}-${stepIdx}`"
      class="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3"
    >
      <!-- Step badge + vertical connector rail -->
      <div class="flex flex-col items-center">
        <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold tabular-nums text-foreground">
          {{ stepIdx + 1 }}
        </span>
        <span
          v-if="stepIdx < steps.length - 1"
          class="my-1.5 w-px flex-1 bg-border"
          aria-hidden="true"
        />
      </div>

      <!-- Step heading + natural inline prose paragraphs -->
      <div :class="cn('min-w-0', stepIdx < steps.length - 1 ? 'pb-7' : 'pb-1')">
        <h4 class="flex min-h-7 items-center text-base font-semibold leading-6 text-foreground">
          {{ step.title }}
        </h4>

        <div class="mt-2 flex flex-col gap-3">
          <p
            v-for="(line, lIdx) in step.lines"
            :key="lIdx"
            class="text-base leading-8 text-foreground/90"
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
                {{ seg.chip }}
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
