<script setup lang="ts">
import { computed } from 'vue'
import { History, Users, Utensils, UtensilsCrossed } from '@lucide/vue'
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
  createdByName?: string
}>(), {
  category: undefined,
  ingredientsCount: undefined,
  usageCount: 0,
  tags: () => [],
  imageUrl: undefined,
  createdByName: undefined,
})

const emit = defineEmits<{
  click: []
}>()

const metaItems = computed(() => {
  const items = [
    {
      key: 'portions',
      icon: Users,
      label: `${props.portions} ${props.portions === 1 ? 'Person' : 'Personen'}`,
    },
  ]
  if (props.ingredientsCount !== undefined && props.ingredientsCount > 0) {
    items.push({
      key: 'ingredients',
      icon: Utensils,
      label: `${props.ingredientsCount} ${props.ingredientsCount === 1 ? 'Zutat' : 'Zutaten'}`,
    })
  }
  if (props.usageCount > 0) {
    items.push({
      key: 'usage',
      icon: History,
      label: `${props.usageCount}× gekocht`,
    })
  }
  return items
})
</script>

<template>
  <button
    type="button"
    class="group flex w-full cursor-pointer flex-col items-start gap-3 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:gap-2.5"
    @click="emit('click')"
  >
    <div class="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-secondary">
      <img
        v-if="props.imageUrl"
        :src="props.imageUrl"
        :alt="props.name"
        loading="lazy"
        decoding="async"
        class="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
      >
      <div
        v-else
        class="flex size-full items-center justify-center text-muted-foreground"
        aria-hidden="true"
      >
        <UtensilsCrossed class="size-8" />
      </div>

      <Badge
        v-if="props.category"
        variant="secondary"
        class="pointer-events-none absolute top-2.5 left-2.5 border-transparent bg-background/85 text-foreground backdrop-blur-sm"
      >
        {{ props.category }}
      </Badge>
    </div>

    <div class="flex w-full min-w-0 flex-col items-start gap-1.5">
      <h2 class="line-clamp-2 w-full text-base font-semibold leading-snug text-foreground">
        {{ props.name }}
      </h2>
      <div class="flex w-full flex-wrap items-center gap-x-3.5 gap-y-1.5 text-sm font-normal leading-5 text-muted-foreground tabular-nums md:gap-x-3 md:gap-y-1 md:text-xs md:leading-4">
        <span
          v-for="item in metaItems"
          :key="item.key"
          class="inline-flex items-center gap-1.5 md:gap-1"
        >
          <component
            :is="item.icon"
            class="size-4 shrink-0 md:size-3.5"
            aria-hidden="true"
          />
          <span>{{ item.label }}</span>
        </span>
      </div>
      <p
        v-if="props.createdByName"
        class="w-full truncate text-sm font-normal leading-5 text-muted-foreground md:text-xs md:leading-4"
      >
        Erstellt von: {{ props.createdByName }}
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
