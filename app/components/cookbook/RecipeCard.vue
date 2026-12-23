<script setup lang="ts">
import { computed } from 'vue'
import { UtensilsCrossed } from '@lucide/vue'
import RecipeDietBadge from '@/components/cookbook/RecipeDietBadge.vue'
import { Badge } from '@/components/ui/badge'
import type { RecipeDietForm } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  name: string
  category?: string
  dietForm: RecipeDietForm
  portions: number
  ingredientsCount?: number
  usageCount?: number
  tags?: string[]
  imageUrl?: string
}>(), {
  category: undefined,
  ingredientsCount: undefined,
  usageCount: 0,
  tags: () => [],
  imageUrl: undefined,
})

const emit = defineEmits<{
  click: []
}>()

const metaLabel = computed(() => {
  const parts: string[] = [
    `${props.portions} ${props.portions === 1 ? 'Person' : 'Personen'}`,
  ]
  if (props.ingredientsCount !== undefined && props.ingredientsCount > 0) {
    parts.push(`${props.ingredientsCount} ${props.ingredientsCount === 1 ? 'Zutat' : 'Zutaten'}`)
  }
  if (props.usageCount > 0) {
    parts.push(`${props.usageCount}× gekocht`)
  }
  return parts.join(' · ')
})
</script>

<template>
  <button
    type="button"
    class="group flex w-full cursor-pointer flex-col items-start gap-2.5 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:gap-2"
    @click="emit('click')"
  >
    <div class="relative aspect-square w-full overflow-hidden rounded-lg bg-secondary">
      <img
        v-if="props.imageUrl"
        :src="props.imageUrl"
        :alt="props.name"
        class="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
      >
      <div
        v-else
        class="flex size-full items-center justify-center text-muted-foreground"
        aria-hidden="true"
      >
        <UtensilsCrossed class="size-8" />
      </div>

      <span
        v-if="props.category"
        class="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-background/85 px-2.5 py-0.5 text-xs font-medium text-foreground backdrop-blur-sm"
      >
        {{ props.category }}
      </span>
    </div>

    <div class="flex w-full min-w-0 flex-col items-start gap-1 md:gap-0.5">
      <h2 class="w-full truncate text-base font-semibold leading-6 text-foreground">
        {{ props.name }}
      </h2>
      <p class="w-full truncate text-xs font-normal leading-4 text-muted-foreground tabular-nums">
        {{ metaLabel }}
      </p>
    </div>

    <div class="flex w-full flex-wrap items-center gap-1.5">
      <RecipeDietBadge :diet-form="props.dietForm" />
      <Badge
        v-for="tag in props.tags"
        :key="tag"
        variant="outline"
      >
        {{ tag }}
      </Badge>
    </div>
  </button>
</template>
