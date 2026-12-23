<script setup lang="ts">
import { computed } from 'vue'
import { Beef, Fish, Leaf, Sprout } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import type { RecipeDietForm } from '@/composables/useRecipes'

const props = defineProps<{
  dietForm: RecipeDietForm
}>()

const config = computed(() => {
  switch (props.dietForm) {
    case 'Vegan':
      return { icon: Leaf, iconClass: 'text-brand-mint-foreground' }
    case 'Vegetarisch':
      return { icon: Sprout, iconClass: 'text-status-in-stock-foreground' }
    case 'Mit Fleisch':
      return { icon: Beef, iconClass: 'text-brand-amber-foreground' }
    case 'Mit Fisch':
      return { icon: Fish, iconClass: 'text-brand-indigo-foreground' }
    default:
      return { icon: Sprout, iconClass: 'text-muted-foreground' }
  }
})
</script>

<template>
  <Badge
    variant="secondary"
    class="gap-1.5"
  >
    <component
      :is="config.icon"
      :class="['size-3 shrink-0', config.iconClass]"
      aria-hidden="true"
    />
    <span>{{ props.dietForm }}</span>
  </Badge>
</template>
