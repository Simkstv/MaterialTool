<script setup lang="ts">
import { computed } from 'vue'
import { Beef, Fish, Leaf, Sprout } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import type { RecipeDietForm } from '@/composables/useRecipes'

const props = withDefaults(defineProps<{
  dietForm: RecipeDietForm
  size?: 'default' | 'sm'
}>(), {
  size: 'default',
})

const config = computed(() => {
  switch (props.dietForm) {
    case 'Vegan':
      return { variant: 'success' as const, icon: Leaf, iconClass: 'text-brand-mint-foreground' }
    case 'Vegetarisch':
      return { variant: 'secondary' as const, icon: Sprout, iconClass: 'text-status-in-stock-foreground' }
    case 'Mit Fleisch':
      return { variant: 'secondary' as const, icon: Beef, iconClass: 'text-brand-amber-foreground' }
    case 'Mit Fisch':
      return { variant: 'secondary' as const, icon: Fish, iconClass: 'text-brand-indigo-foreground' }
    default:
      return { variant: 'secondary' as const, icon: Sprout, iconClass: 'text-muted-foreground' }
  }
})
</script>

<template>
  <Badge
    :variant="config.variant"
    :size="props.size"
  >
    <component
      :is="config.icon"
      :class="['shrink-0', config.iconClass]"
      aria-hidden="true"
    />
    <span>{{ props.dietForm }}</span>
  </Badge>
</template>
