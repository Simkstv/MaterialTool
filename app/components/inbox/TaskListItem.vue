<script setup lang="ts">
import { computed } from 'vue'
import InboxListItem, { type InboxVariant } from '@/components/inbox/InboxListItem.vue'
import TaskRing from '@/components/inbox/TaskRing.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { formatTaskDetails, formatTaskHint, getTaskLink, type ActionTask, type ActionTaskScope } from '@/lib/actionTasks'
import { cn } from '@/lib/utils'

const props = defineProps<{
  task: ActionTask
  variant: InboxVariant
  scope: ActionTaskScope
}>()

const emit = defineEmits<{
  navigate: []
  'update:done': [done: boolean]
}>()

const isDone = computed(() => props.task.status === 'done')
</script>

<template>
  <div class="relative">
    <!-- Liegt neben dem Link statt darin, damit Abhaken nicht die Aktion öffnet -->
    <label
      v-if="props.task.kind === 'custom'"
      class="absolute inset-y-0 left-0 z-10 flex w-15 cursor-pointer items-center justify-center"
    >
      <Checkbox
        :model-value="isDone"
        :disabled="!props.task.canEdit"
        :aria-label="`${props.task.title} erledigt`"
        :class="cn('bg-background', props.variant === 'mobile' && 'size-5')"
        @update:model-value="emit('update:done', $event === true)"
      />
    </label>

    <InboxListItem
      :variant="props.variant"
      :label="props.task.title"
      :description="formatTaskDetails(props.task, props.scope)"
      :value="formatTaskHint(props.task)"
      :to="getTaskLink(props.task)"
      :muted="isDone"
      @navigate="emit('navigate')"
    >
      <template #leading>
        <span v-if="props.task.kind === 'custom'" class="size-9 shrink-0" aria-hidden="true" />
        <TaskRing v-else :task="props.task" />
      </template>
    </InboxListItem>
  </div>
</template>
