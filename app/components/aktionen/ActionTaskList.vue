<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Plus } from '@lucide/vue'
import ActionTaskRow from '@/components/aktionen/ActionTaskRow.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import InboxStatus from '@/components/inbox/InboxStatus.vue'
import TaskDoneSection from '@/components/inbox/TaskDoneSection.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useActionTaskList } from '@/composables/useActionTaskList'
import type { ActionTask } from '@/lib/actionTasks'

const props = defineProps<{
  variant: InboxVariant
}>()

const emit = defineEmits<{
  /** Eine Aufgabe wurde angeklickt */
  navigate: []
}>()

const { state, groups, openTask, reload, addTask, removeTask, setDone, setAutoDone, setAutomatic, setNotNeeded } = useActionTaskList()

const isAdding = ref(false)
const draft = ref('')
const inputRef = ref<{ $el?: HTMLElement } | null>(null)

function handleOpen(task: ActionTask) {
  emit('navigate')
  openTask(task)
}

function handleDone(task: ActionTask, done: boolean) {
  void (task.taskKey ? setAutoDone(task.taskKey, done) : setDone(task, done))
}

function startAdding() {
  draft.value = ''
  isAdding.value = true
  void nextTick(() => {
    const element = inputRef.value?.$el
    const input = element instanceof HTMLInputElement ? element : element?.querySelector('input')
    input?.focus()
  })
}

function cancelAdding() {
  draft.value = ''
  isAdding.value = false
}

/** Enter und Verlassen des Felds speichern */
function submitDraft() {
  const title = draft.value.trim()
  cancelAdding()
  if (title) void addTask(title)
}
</script>

<template>
  <InboxStatus
    v-if="state.status !== 'ready'"
    loading-label="Aufgaben werden geladen"
    :error="state.error"
    @retry="reload"
  />

  <div v-else class="flex flex-col gap-4">
    <InboxGroup
      v-for="section in groups.open"
      :key="section.title"
      :variant="props.variant"
      :title="section.title"
      title-size="md"
    >
      <ActionTaskRow
        v-for="task in section.tasks"
        :key="task.id"
        :task="task"
        :variant="props.variant"
        @open="handleOpen(task)"
        @update:done="handleDone(task, $event)"
        @remove="removeTask(task)"
        @automatic="setAutomatic(task)"
        @not-needed="setNotNeeded(task)"
      />
    </InboxGroup>

    <form v-if="isAdding" @submit.prevent="submitDraft">
      <Input
        ref="inputRef"
        v-model="draft"
        placeholder="Aufgabe eingeben …"
        aria-label="Neue Aufgabe"
        maxlength="200"
        @blur="submitDraft"
        @keydown.esc.prevent.stop="cancelAdding"
      />
    </form>
    <Button
      v-else
      type="button"
      variant="ghost"
      size="sm"
      class="w-fit"
      @click="startAdding"
    >
      <Plus class="size-4" />
      Aufgabe hinzufügen
    </Button>

    <TaskDoneSection
      v-if="groups.done.length > 0"
      :variant="props.variant"
      :count="groups.done.length"
      title-size="md"
    >
      <ActionTaskRow
        v-for="task in groups.done"
        :key="task.id"
        :task="task"
        :variant="props.variant"
        @open="handleOpen(task)"
        @update:done="handleDone(task, $event)"
        @remove="removeTask(task)"
        @automatic="setAutomatic(task)"
      />
    </TaskDoneSection>
  </div>
</template>
