<script setup lang="ts">
import ActionCard from '@/components/aktionen/ActionCard.vue'
import type { ActionItem } from '@/lib/actionsData'

const props = withDefaults(defineProps<{
  action: ActionItem
  disableTransition?: boolean
  enableTilt?: boolean
}>(), {
  disableTransition: false,
  enableTilt: true,
})
</script>

<template>
  <ActionCard
    :action="props.action"
    size="compact"
    variant="mobile"
    :disable-transition="props.disableTransition"
    :enable-tilt="props.enableTilt"
  />
</template>
