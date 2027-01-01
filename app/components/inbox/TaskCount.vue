<script setup lang="ts">
import ProgressRing from '@/components/inbox/ProgressRing.vue'

const props = defineProps<{
  done: number
  total: number
}>()
</script>

<template>
  <span
    role="img"
    data-task-count
    :aria-label="`${props.done} von ${props.total} Aufgaben erledigt`"
    class="flex items-center gap-2 text-sm font-medium leading-5 tabular-nums text-foreground"
  >
    {{ props.done }}/{{ props.total }}
    <ProgressRing size="sm" :current="props.done" :total="props.total" />
  </span>
</template>
