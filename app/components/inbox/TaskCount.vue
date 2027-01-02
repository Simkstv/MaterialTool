<script setup lang="ts">
import ProgressRing from '@/components/inbox/ProgressRing.vue'

const props = withDefaults(defineProps<{
  done: number
  total: number
  /** Was gezählt wird, für Screenreader: „2 von 8 Aufgaben erledigt“ */
  noun?: string
}>(), {
  noun: 'Aufgaben',
})
</script>

<template>
  <span
    role="img"
    data-task-count
    :aria-label="`${props.done} von ${props.total} ${props.noun} erledigt`"
    class="flex items-center gap-2 text-sm font-medium leading-5 tabular-nums text-foreground"
  >
    {{ props.done }}/{{ props.total }}
    <ProgressRing size="sm" :current="props.done" :total="props.total" />
  </span>
</template>
