<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, ChevronDown } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import InboxStatus from '@/components/inbox/InboxStatus.vue'
import TaskListItem from '@/components/inbox/TaskListItem.vue'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useActionTasks } from '@/composables/useActionTasks'
import { filterActionTasks, groupActionTasks, type ActionTaskScope } from '@/lib/actionTasks'
import { cn } from '@/lib/utils'

const props = defineProps<{
  scope: ActionTaskScope
  variant: InboxVariant
}>()

const emit = defineEmits<{
  /** Eine Aufgabe wurde angeklickt */
  navigate: []
}>()

const { state, reload, setDone } = useActionTasks()

const groups = computed(() => groupActionTasks(filterActionTasks(state.value.items, props.scope)))
const openSections = computed(() => [
  { title: 'Jetzt dran', tasks: groups.value.now, highlighted: true },
  { title: 'Eigene Aufgaben', tasks: groups.value.custom, highlighted: false },
  { title: 'Später', tasks: groups.value.later, highlighted: false },
].filter(section => section.tasks.length > 0))

const isDoneOpen = ref(false)
</script>

<template>
  <InboxStatus
    v-if="state.status !== 'ready'"
    loading-label="Aufgaben werden geladen"
    :error="state.error"
    @retry="reload"
  />

  <div v-else class="flex flex-col gap-6">
    <div v-if="openSections.length === 0" class="py-12">
      <EmptyState
        compact
        title="Alles erledigt!"
        :description="props.scope === 'mine'
          ? 'Neue Aufgaben aus deinen AKs erscheinen hier.'
          : 'Neue Aufgaben aus deinen Aktionen erscheinen hier.'"
      >
        <template #media>
          <span class="flex size-9 items-center justify-center rounded-full bg-brand-mint-solid text-background" aria-hidden="true">
            <Check class="size-4" />
          </span>
        </template>
      </EmptyState>
    </div>

    <InboxGroup
      v-for="section in openSections"
      :key="section.title"
      :variant="props.variant"
      :title="section.title"
      :highlighted="section.highlighted"
    >
      <TaskListItem
        v-for="task in section.tasks"
        :key="task.id"
        :task="task"
        :variant="props.variant"
        :show-workgroup="props.scope === 'all'"
        @navigate="emit('navigate')"
        @update:done="setDone(task.id, $event)"
      />
    </InboxGroup>

    <Collapsible v-if="groups.done.length > 0" v-model:open="isDoneOpen" class="flex flex-col gap-2">
      <CollapsibleTrigger as-child>
        <button
          type="button"
          class="relative flex w-full items-center justify-between gap-2 rounded-sm text-left text-[13px] font-medium leading-[18px] text-muted-foreground transition-colors before:absolute before:inset-x-0 before:-inset-y-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Erledigt · {{ groups.done.length }}
          <ChevronDown
            :class="cn('size-4 shrink-0 text-foreground transition-transform duration-150', isDoneOpen && 'rotate-180')"
            aria-hidden="true"
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <InboxGroup :variant="props.variant">
          <TaskListItem
            v-for="task in groups.done"
            :key="task.id"
            :task="task"
            :variant="props.variant"
            :show-workgroup="props.scope === 'all'"
            @navigate="emit('navigate')"
            @update:done="setDone(task.id, $event)"
          />
        </InboxGroup>
      </CollapsibleContent>
    </Collapsible>
  </div>
</template>
