<script setup lang="ts">
import { computed } from 'vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import { useActionTasks } from '@/composables/useActionTasks'
import { countActionTasks, filterActionTasks, type ActionTaskScope } from '@/lib/actionTasks'

const props = defineProps<{
  scope: ActionTaskScope
}>()

const { state } = useActionTasks()
const counts = computed(() => countActionTasks(filterActionTasks(state.value.items, props.scope)))
</script>

<template>
  <TaskCount v-if="counts.total > 0" :done="counts.done" :total="counts.total" />
</template>
