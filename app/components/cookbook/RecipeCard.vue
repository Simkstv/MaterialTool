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
      shortLabel: `${props.portions} Pers.`,
      desktopOnly: false,
    },
  ]
  if (props.ingredientsCount !== undefined && props.ingredientsCount > 0) {
    items.push({
      key: 'ingredients',
      icon: Utensils,
      label: `${props.ingredientsCount} ${props.ingredientsCount === 1 ? 'Zutat' : 'Zutaten'}`,
      shortLabel: `${props.ingredientsCount} Zut.`,
      desktopOnly: false,
    })
  }
  if (props.usageCount > 0) {
    items.push({
      key: 'usage',
      icon: History,
      label: `${props.usageCount}× gekocht`,
      shortLabel: `${props.usageCount}×`,
      desktopOnly: true,
    })
  }
  return items
})
</script>

<template>
  <button
    type="button"
    class="group flex w-full cursor-pointer flex-col items-start gap-2 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:gap-2.5 md:rounded-lg"
    @click="emit('click')"
  >
    <div class="relative aspect-[173/136] w-full overflow-hidden rounded-lg bg-secondary md:aspect-[4/3] md:rounded-lg">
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
        <UtensilsCrossed class="size-7 md:size-8" />
      </div>

      <Badge
        v-if="props.category"
        variant="secondary"
        class="pointer-events-none absolute top-2 left-2 h-[18px] rounded-full border-transparent bg-background/95 px-2 text-[11px] font-medium leading-[14px] text-foreground md:top-2.5 md:left-2.5 md:h-auto md:rounded-full md:px-2.5 md:py-0.5 md:text-xs"
      >
        {{ props.category }}
      </Badge>
    </div>

    <div class="flex w-full min-w-0 flex-col items-start gap-1 md:gap-1.5">
      <h2 class="w-full truncate text-sm font-semibold leading-[18px] text-foreground md:line-clamp-2 md:text-base md:leading-snug md:whitespace-normal">
        {{ props.name }}
      </h2>
      <div class="flex w-full flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-normal leading-4 text-muted-foreground tabular-nums md:gap-x-3">
        <span
          v-for="item in metaItems"
          :key="item.key"
          class="items-center gap-1"
          :class="item.desktopOnly ? 'hidden md:inline-flex' : 'inline-flex'"
        >
          <component
            :is="item.icon"
            class="size-3 shrink-0 md:size-3.5"
            aria-hidden="true"
          />
          <span class="md:hidden">{{ item.shortLabel }}</span>
          <span class="hidden md:inline">{{ item.label }}</span>
        </span>
      </div>
      <p
        v-if="props.createdByName"
        class="hidden w-full truncate text-xs font-normal leading-4 text-muted-foreground md:block"
      >
        Erstellt von: {{ props.createdByName }}
      </p>
    </div>

    <div class="-mt-1 flex w-full flex-wrap items-center gap-1.5 md:mt-0">
      <RecipeDietBadge
        :diet-form="props.dietForm"
        class="h-[18px] px-2 text-[11px] leading-[14px] md:h-auto md:px-2.5 md:py-0.5 md:text-xs"
      />
      <Badge
        v-for="tag in props.tags"
        :key="tag"
        variant="outline"
        class="hidden md:inline-flex"
      >
        {{ tag }}
      </Badge>
    </div>
  </button>
</template>
