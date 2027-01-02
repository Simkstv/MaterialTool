<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Pencil, Plus, Trash2, X } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import ActionReadBar from '@/components/aktionen/ActionReadBar.vue'
import ActionTaskList from '@/components/aktionen/ActionTaskList.vue'
import ActionWorkgroupForm, { getAkIcon, type WorkgroupDraft } from '@/components/aktionen/ActionWorkgroupForm.vue'
import WorkgroupPeoplePicker from '@/components/aktionen/WorkgroupPeoplePicker.vue'
import WorkgroupPersonRow from '@/components/aktionen/WorkgroupPersonRow.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import InboxDrawer from '@/components/inbox/InboxDrawer.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import { Button } from '@/components/ui/button'
import { useActionReading } from '@/composables/useActionReading'
import { useActionWorkgroups, type ActionWorkgroup } from '@/composables/useActionWorkgroups'
import type { ActionTask } from '@/lib/actionTasks'

/** Ein AK mit Personen und Aufgaben: mobil als ganze Seite, am Desktop als Drawer */
const props = defineProps<{
  group: ActionWorkgroup
  tasks: ActionTask[]
  canManagePeople: boolean
}>()

const open = defineModel<boolean>('open', { required: true })
const isPickingPeople = defineModel<boolean>('pickingPeople', { default: false })

const emit = defineEmits<{
  update: [draft: WorkgroupDraft]
  delete: []
  togglePerson: [personId: string]
  removePerson: [personId: string]
}>()

const { getMembers, getOtherWorkgroupNames, takenResponsibilities } = useActionWorkgroups()
const { isReadOnly } = useActionReading()
const isMobile = useMediaQuery('(max-width: 767px)')
const variant = computed(() => isMobile.value ? 'mobile' : 'desktop')

const isOpenGroup = computed(() => props.group.kind === 'other')
const canEdit = computed(() => props.canManagePeople && !props.group.isProtected && props.group.kind !== 'lead')
const members = computed(() => getMembers(props.group))

const isEditing = ref(false)
const isConfirmingDelete = ref(false)
const draft = ref<WorkgroupDraft>({ name: '', icon: 'users', responsibility: null })
const otherResponsibilities = computed(() =>
  takenResponsibilities.value.filter(responsibility => responsibility !== props.group.responsibility))

watch(open, (isOpen) => {
  if (isOpen) return
  isEditing.value = false
  isPickingPeople.value = false
})

function startEditing() {
  draft.value = { name: props.group.name, icon: props.group.icon, responsibility: props.group.responsibility ?? null }
  isPickingPeople.value = false
  isEditing.value = true
}

function saveEditing() {
  const name = draft.value.name.trim()
  if (!name) return
  isEditing.value = false
  emit('update', { ...draft.value, name })
}

function describePerson(personId: string) {
  const names = getOtherWorkgroupNames(personId, props.group.id)
  return names.length > 0 ? `auch ${names.join(', ')}` : undefined
}

const deleteDescription = computed(() => {
  const openCount = props.tasks.filter(task => task.status !== 'done').length
  const orphans = members.value.filter(person => getOtherWorkgroupNames(person.id, props.group.id).length === 0)
  return [
    openCount > 0 && `${openCount === 1 ? '1 Aufgabe geht' : `${openCount} Aufgaben gehen`} an die AK Leitung.`,
    orphans.length === 1 && `${orphans[0]!.name} ist danach „Nicht zugeteilt“.`,
    orphans.length > 1 && `${orphans.length} Personen sind danach „Nicht zugeteilt“.`,
  ].filter(Boolean).join(' ') || 'Der AK wird aus der Aktion entfernt.'
})
</script>

<template>
  <InboxDrawer
    v-model:open="open"
    :title="isEditing && !isMobile ? 'AK bearbeiten' : props.group.name"
    description="Personen und Aufgaben dieses Arbeitskreises."
    mobile-title-align="start"
  >
    <template #title-leading>
      <component :is="getAkIcon(props.group.icon)" class="size-5 shrink-0 text-foreground md:hidden" aria-hidden="true" />
    </template>
    <template v-if="canEdit && (isMobile || !isEditing)" #actions>
      <div class="flex items-center max-md:-mr-3.5 md:gap-2">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="AK bearbeiten" @click="startEditing">
          <Pencil class="size-4" />
        </Button>
        <Button type="button" variant="ghost-destructive" size="icon-sm" aria-label="AK löschen" @click="isConfirmingDelete = true">
          <Trash2 class="size-4" />
        </Button>
      </div>
    </template>

    <ActionWorkgroupForm
      v-if="isEditing && !isMobile"
      v-model="draft"
      mode="edit"
      :taken-responsibilities="otherResponsibilities"
      @submit="saveEditing"
    />

    <div v-else class="flex flex-col gap-6">
      <div class="flex flex-col gap-2">
        <InboxGroup v-if="members.length > 0" :variant="variant" title="Personen" title-size="md">
          <WorkgroupPersonRow
            v-for="person in members"
            :key="person.id"
            :person="person"
            :variant="variant"
            :description="describePerson(person.id)"
          >
            <Button
              v-if="props.canManagePeople"
              type="button"
              variant="ghost"
              size="icon-sm"
              class="-my-2 shrink-0 text-muted-foreground max-md:-mr-2"
              :aria-label="isOpenGroup ? `${person.name} aus der Aktion entfernen` : `${person.name} aus ${props.group.name} entfernen`"
              @click="emit('removePerson', person.id)"
            >
              <X class="size-4" />
            </Button>
          </WorkgroupPersonRow>
        </InboxGroup>
        <template v-else>
          <h2 class="text-sm font-medium leading-5 text-muted-foreground">
            Personen
          </h2>
          <p class="text-sm leading-5 text-foreground">
            Noch niemand dabei
          </p>
        </template>

        <template v-if="props.canManagePeople && !isOpenGroup">
          <WorkgroupPeoplePicker
            v-if="isPickingPeople && !isMobile"
            :key="props.group.id"
            :group="props.group"
            variant="desktop"
            @toggle="emit('togglePerson', $event)"
          />
          <Button v-else type="button" variant="ghost" size="sm" class="w-fit" @click="isPickingPeople = true">
            <Plus class="size-4" />
            Person hinzufügen
          </Button>
        </template>
      </div>

      <section v-if="!isOpenGroup" class="flex flex-col gap-2">
        <h2 class="text-sm font-medium leading-5 text-muted-foreground">
          Aufgaben
        </h2>
        <ActionTaskList
          :variant="variant"
          :workgroup="{ id: props.group.id, name: props.group.name, tasks: props.tasks }"
          @navigate="open = false"
        />
      </section>
    </div>

    <template v-if="isEditing && !isMobile" #footer>
      <Button type="button" variant="outline" size="sm" @click="isEditing = false">
        Abbrechen
      </Button>
      <Button type="button" size="sm" :disabled="!draft.name.trim()" @click="saveEditing">
        Speichern
      </Button>
    </template>
    <template v-else-if="isReadOnly && isMobile" #footer>
      <ActionReadBar />
    </template>
  </InboxDrawer>

  <template v-if="isMobile">
    <MobileModal
      :open="open && isPickingPeople"
      title="Person hinzufügen"
      content-class="h-[75dvh]"
      @update:open="isPickingPeople = $event"
    >
      <template #header-action>
        <Button type="button" variant="ghost" size="sm" class="-my-3 -mr-3" @click="isPickingPeople = false">
          Fertig
        </Button>
      </template>
      <WorkgroupPeoplePicker :key="props.group.id" :group="props.group" variant="mobile" @toggle="emit('togglePerson', $event)" />
    </MobileModal>

    <MobileModal v-model:open="isEditing" title="AK bearbeiten">
      <ActionWorkgroupForm v-model="draft" mode="edit" :taken-responsibilities="otherResponsibilities" @submit="saveEditing" />
      <template #footer>
        <Button type="button" variant="secondary" class="flex-1" @click="isEditing = false">
          Abbrechen
        </Button>
        <Button type="button" class="flex-1" :disabled="!draft.name.trim()" @click="saveEditing">
          Speichern
        </Button>
      </template>
    </MobileModal>
  </template>

  <ConfirmDialog
    v-model:open="isConfirmingDelete"
    :title="`${props.group.name} löschen?`"
    :description="deleteDescription"
    @confirm="emit('delete')"
  />
</template>
