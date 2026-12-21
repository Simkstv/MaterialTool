<script setup lang="ts">
import { computed } from 'vue'
import { UtensilsCrossed } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'

const props = withDefaults(defineProps<{
  name: string
  portions: number
  tags?: string[]
  imageUrl?: string
}>(), {
  tags: () => [],
  imageUrl: undefined,
})

const emit = defineEmits<{
  click: []
}>()

const portionsLabel = computed(() =>
  `${props.portions} ${props.portions === 1 ? 'Person' : 'Personen'}`,
)
</script>

<template>
  <button
    type="button"
    class="group flex w-full cursor-pointer flex-col items-start gap-2 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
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
    </div>

    <div class="flex w-full min-w-0 flex-col items-start">
      <h2 class="w-full truncate text-base font-semibold leading-6 text-foreground">
        {{ props.name }}
      </h2>
      <p class="w-full truncate text-xs font-normal leading-4 text-muted-foreground">
        {{ portionsLabel }}
      </p>
    </div>

    <div
      v-if="props.tags.length > 0"
      class="flex w-full flex-wrap items-center gap-2"
    >
      <Badge
        v-for="tag in props.tags"
        :key="tag"
        variant="secondary"
      >
        {{ tag }}
      </Badge>
    </div>
  </button>
</template>
