<script setup lang="ts">
import { cn } from '@/lib/utils'
import MaterialIcons, { type MaterialIconName } from './MaterialIcons.vue'

const props = withDefaults(
  defineProps<{
    icon?: MaterialIconName
    class?: string
  }>(),
  {
    icon: 'Kothe',
  },
)
</script>

<template>
  <div
    :class="cn(
      'flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground',
      props.class,
    )"
  >
    <MaterialIcons :icon="props.icon" />
  </div>
</template>
