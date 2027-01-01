<script setup lang="ts">
import { computed } from 'vue'
import { Check } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import InboxStatus from '@/components/inbox/InboxStatus.vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import TaskDoneSection from '@/components/inbox/TaskDoneSection.vue'
import TaskListItem from '@/components/inbox/TaskListItem.vue'
import { useActionTasks } from '@/composables/useActionTasks'
import { groupActionTasksByAction, type ActionTaskScope } from '@/lib/actionTasks'

const props = defineProps<{
  scope: ActionTaskScope
  variant: InboxVariant
}>()

const emit = defineEmits<{
  /** Eine Aufgabe wurde angeklickt */
  navigate: []
}>()

const { state, reload, setDone } = useActionTasks()

const actions = computed(() => groupActionTasksByAction(state.value.items, props.scope))
const hasOpenTasks = computed(() => actions.value.some(action => action.open.length > 0))
/** Nichts Dringendes heißt noch nicht, dass alles erledigt ist */
const hasOtherTasks = computed(() => state.value.items.some(task => task.isMine && task.status !== 'done'))
</script>

<template>
  <InboxStatus
    v-if="state.status !== 'ready'"
    loading-label="Aufgaben werden geladen"
    :error="state.error"
    @retry="reload"
  />

  <div v-else class="flex flex-col gap-6">
    <div v-if="!hasOpenTasks" class="py-12">
      <EmptyState
        compact
        :title="hasOtherTasks ? 'Nichts Dringendes!' : 'Alles erledigt!'"
        :description="hasOtherTasks
          ? 'Deine weiteren Aufgaben findest du unter „Alle“.'
          : 'Neue Aufgaben aus deinen AKs erscheinen hier.'"
      >
        <template #media>
          <span class="flex size-9 items-center justify-center rounded-full bg-brand-mint-solid text-background" aria-hidden="true">
            <Check class="size-4" />
          </span>
        </template>
      </EmptyState>
    </div>

    <section v-for="action in actions" :key="action.actionId" class="flex flex-col gap-2">
      <div class="flex items-center justify-between gap-3">
        <h2 class="min-w-0 truncate text-sm font-medium leading-5 text-foreground">
          {{ action.title }}
        </h2>
        <TaskCount :done="action.counts.done" :total="action.counts.total" class="shrink-0" />
      </div>

      <InboxGroup v-if="action.open.length > 0" :variant="props.variant">
        <TaskListItem
          v-for="task in action.open"
          :key="task.id"
          :task="task"
          :variant="props.variant"
          :scope="props.scope"
          @navigate="emit('navigate')"
          @update:done="setDone(task.id, $event)"
        />
      </InboxGroup>

      <TaskDoneSection v-if="action.done.length > 0" :variant="props.variant" :count="action.done.length">
        <TaskListItem
          v-for="task in action.done"
          :key="task.id"
          :task="task"
          :variant="props.variant"
          :scope="props.scope"
          @navigate="emit('navigate')"
          @update:done="setDone(task.id, $event)"
        />
      </TaskDoneSection>
    </section>
  </div>
</template>
