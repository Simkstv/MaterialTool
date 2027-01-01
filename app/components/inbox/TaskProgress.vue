<script setup lang="ts">
import { computed } from 'vue'
import ProgressRing from '@/components/inbox/ProgressRing.vue'
import { useActionTasks } from '@/composables/useActionTasks'
import { countActionTasks, filterActionTasks, type ActionTaskScope } from '@/lib/actionTasks'

const props = defineProps<{
  scope: ActionTaskScope
}>()

const { state } = useActionTasks()
const counts = computed(() => countActionTasks(filterActionTasks(state.value.items, props.scope)))
</script>

<template>
  <span
    v-if="counts.total > 0"
    role="img"
    :aria-label="`${counts.done} von ${counts.total} Aufgaben erledigt`"
    class="flex items-center gap-2 text-sm font-medium leading-5 tabular-nums text-foreground"
  >
    {{ counts.done }}/{{ counts.total }}
    <ProgressRing size="sm" :current="counts.done" :total="counts.total" />
  </span>
</template>
