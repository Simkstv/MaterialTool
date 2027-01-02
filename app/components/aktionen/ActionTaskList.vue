<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Plus } from '@lucide/vue'
import ActionTaskRow from '@/components/aktionen/ActionTaskRow.vue'
import TaskWorkgroupSelect from '@/components/aktionen/TaskWorkgroupSelect.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import InboxStatus from '@/components/inbox/InboxStatus.vue'
import TaskDoneSection from '@/components/inbox/TaskDoneSection.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import MobileModal from '@/components/common/MobileModal.vue'
import { useActionReading } from '@/composables/useActionReading'
import { useActionTaskList } from '@/composables/useActionTaskList'
import { useActionWorkgroups } from '@/composables/useActionWorkgroups'
import { splitActionTasks, type ActionTask } from '@/lib/actionTasks'

const props = defineProps<{
  variant: InboxVariant
  /** Nur die Aufgaben dieses AKs; neue Aufgaben gehören ihm */
  workgroup?: { id: string, name: string, tasks: ActionTask[] }
}>()

const emit = defineEmits<{
  /** Eine Aufgabe wurde angeklickt */
  navigate: []
}>()

const { state, groups: allGroups, openTask, reload, addTask, removeTask, handleTaskDone, setAutomatic, setNotNeeded } = useActionTaskList()

const groups = computed(() => {
  if (!props.workgroup) return allGroups.value
  const { open, done } = splitActionTasks(props.workgroup.tasks)
  return { open: open.length > 0 ? [{ title: undefined, tasks: open }] : [], done }
})

const { orderedWorkgroups } = useActionWorkgroups()
/** Ohne festen AK wählt man ihn beim Anlegen; „Nicht zugeteilt“ übernimmt keine Aufgaben. */
const workgroupOptions = computed(() => props.workgroup ? [] : orderedWorkgroups.value.filter(group => group.kind !== 'other'))
const defaultWorkgroupId = computed(() => (workgroupOptions.value.find(group => group.kind === 'lead') ?? workgroupOptions.value[0])?.id ?? '')
const selectedWorkgroupId = ref('')
const isSelectOpen = ref(false)

const { isReadOnly } = useActionReading()
const isAdding = ref(false)
const draft = ref('')
const inputRef = ref<{ $el?: HTMLElement } | null>(null)

function handleOpen(task: ActionTask) {
  emit('navigate')
  openTask(task)
}

function startAdding() {
  draft.value = ''
  selectedWorkgroupId.value = defaultWorkgroupId.value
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

/** Enter und Verlassen des Formulars speichern */
function submitDraft() {
  const title = draft.value.trim()
  const workgroup = props.workgroup
    ?? workgroupOptions.value.find(group => group.id === selectedWorkgroupId.value)
    ?? workgroupOptions.value.find(group => group.id === defaultWorkgroupId.value)
  cancelAdding()
  if (title) void addTask(title, workgroup && { id: workgroup.id, name: workgroup.name })
}

/** Der Wechsel zur AK-Auswahl verlässt das Formular nicht. */
function handleFocusOut(event: FocusEvent) {
  const form = event.currentTarget as HTMLElement
  if (isSelectOpen.value || form.contains(event.relatedTarget as Node | null)) return
  submitDraft()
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
      :key="section.title ?? 'workgroup'"
      :variant="props.variant"
      :title="section.title"
      title-size="md"
    >
      <ActionTaskRow
        v-for="task in section.tasks"
        :key="task.id"
        :task="task"
        :variant="props.variant"
        :readonly="isReadOnly"
        @open="handleOpen(task)"
        @update:done="handleTaskDone(task, $event)"
        @remove="removeTask(task)"
        @automatic="setAutomatic(task)"
        @not-needed="setNotNeeded(task)"
      />
    </InboxGroup>

    <form
      v-if="isAdding && props.variant === 'desktop'"
      class="flex items-center gap-2"
      @submit.prevent="submitDraft"
      @focusout="handleFocusOut"
      @keydown.esc.prevent.stop="cancelAdding"
    >
      <Input
        ref="inputRef"
        v-model="draft"
        placeholder="Aufgabe eingeben …"
        aria-label="Neue Aufgabe"
        maxlength="200"
        class="min-w-0 flex-1"
      />
      <TaskWorkgroupSelect
        v-if="workgroupOptions.length > 0"
        v-model="selectedWorkgroupId"
        v-model:open="isSelectOpen"
        :workgroups="workgroupOptions"
        class="w-40 shrink-0"
      />
    </form>
    <Button
      v-else-if="!isReadOnly"
      type="button"
      variant="ghost"
      size="sm"
      class="w-fit"
      @click="startAdding"
    >
      <Plus class="size-4" />
      Aufgabe hinzufügen
    </Button>

    <MobileModal v-if="props.variant === 'mobile'" v-model:open="isAdding" title="Aufgabe hinzufügen">
      <form class="flex flex-col gap-4" @submit.prevent="submitDraft">
        <Input
          ref="inputRef"
          v-model="draft"
          placeholder="Aufgabe eingeben …"
          aria-label="Neue Aufgabe"
          maxlength="200"
        />
        <div v-if="workgroupOptions.length > 0" class="flex flex-col gap-2">
          <Label for="task-workgroup">Arbeitskreis</Label>
          <TaskWorkgroupSelect
            id="task-workgroup"
            v-model="selectedWorkgroupId"
            :workgroups="workgroupOptions"
            class="w-full"
          />
        </div>
      </form>
      <template #footer>
        <Button type="button" variant="secondary" class="flex-1" @click="cancelAdding">
          Abbrechen
        </Button>
        <Button type="button" class="flex-1" :disabled="!draft.trim()" @click="submitDraft">
          Hinzufügen
        </Button>
      </template>
    </MobileModal>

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
        :readonly="isReadOnly"
        @open="handleOpen(task)"
        @update:done="handleTaskDone(task, $event)"
        @remove="removeTask(task)"
        @automatic="setAutomatic(task)"
      />
    </TaskDoneSection>
  </div>
</template>
