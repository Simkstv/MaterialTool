<script setup lang="ts">
import { computed } from 'vue'
import { Check, ChevronRight } from '@lucide/vue'
import ActionTaskRow from '@/components/aktionen/ActionTaskRow.vue'
import { getAkIcon } from '@/components/aktionen/ActionWorkgroupForm.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import { useActionTaskList } from '@/composables/useActionTaskList'
import { useActionWorkgroups, type ActionWorkgroup } from '@/composables/useActionWorkgroups'
import { countActionTasks, splitActionTasks, type ActionTask } from '@/lib/actionTasks'
import { cn } from '@/lib/utils'

/** AK in der Übersicht: mobil eine Zeile der Liste, am Desktop eine Karte mit den offenen Aufgaben */
const props = defineProps<{
  group: ActionWorkgroup
  tasks: ActionTask[]
  variant: InboxVariant
}>()

const emit = defineEmits<{
  open: []
}>()

const { getMembers } = useActionWorkgroups()
const { openTask, handleTaskDone, removeTask, setAutomatic, setNotNeeded } = useActionTaskList()

const isMobile = computed(() => props.variant === 'mobile')
const counts = computed(() => countActionTasks(props.tasks))
const openTasks = computed(() => splitActionTasks(props.tasks).open)
const isDone = computed(() => counts.value.total > 0 && counts.value.done === counts.value.total)
const memberNames = computed(() => {
  const members = getMembers(props.group)
  if (members.length === 0) return 'Noch niemand dabei'
  return members.length === 1 ? members[0]!.name : members.map(person => person.shortName).join(', ')
})
</script>

<template>
  <div
    :class="cn(
      'overflow-hidden transition-colors duration-300',
      isMobile ? 'rounded-[4px]' : 'rounded-lg border',
      !isMobile && (isDone ? 'border-brand-mint-solid/35' : 'border-border'),
    )"
  >
    <button
      type="button"
      :class="cn(
        'flex min-h-16 w-full items-center gap-3 p-3 text-left transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        isDone ? 'bg-brand-mint hover:bg-brand-mint-hover' : 'bg-secondary hover:bg-secondary/80 active:bg-secondary/70',
      )"
      @click="emit('open')"
    >
      <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-background text-foreground" aria-hidden="true">
        <component :is="getAkIcon(props.group.icon)" class="size-4" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-sm font-medium leading-5 text-foreground">{{ props.group.name }}</span>
        <span class="truncate text-xs leading-4 text-muted-foreground">{{ memberNames }}</span>
      </span>
      <span
        v-if="isDone"
        role="img"
        aria-label="Alle Aufgaben erledigt"
        class="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background"
      >
        <Check class="size-3" />
      </span>
      <TaskCount v-else-if="counts.total > 0" :done="counts.done" :total="counts.total" />
      <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>

    <div v-if="!isMobile && openTasks.length > 0" class="flex flex-col divide-y divide-border border-t border-border">
      <ActionTaskRow
        v-for="task in openTasks"
        :key="task.id"
        :task="task"
        :variant="props.variant"
        @open="openTask(task)"
        @update:done="handleTaskDone(task, $event)"
        @remove="removeTask(task)"
        @automatic="setAutomatic(task)"
        @not-needed="setNotNeeded(task)"
      />
    </div>
  </div>
</template>
