<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Plus } from '@lucide/vue'
import { createReusableTemplate, useElementVisibility, useMediaQuery } from '@vueuse/core'
import { toast } from 'vue-sonner'
import ActionCard from '@/components/aktionen/ActionCard.vue'
import ActionJoinRequestCard from '@/components/aktionen/ActionJoinRequestCard.vue'
import ActionWorkgroupCard from '@/components/aktionen/ActionWorkgroupCard.vue'
import ActionWorkgroupDrawer from '@/components/aktionen/ActionWorkgroupDrawer.vue'
import type { WorkgroupDraft } from '@/components/aktionen/ActionWorkgroupForm.vue'
import ActionWorkgroupModal from '@/components/aktionen/ActionWorkgroupModal.vue'
import PlanerAttachments, { type PlanerAttachment } from '@/components/aktionen/PlanerAttachments.vue'
import type { PersonOption } from '@/components/aktionen/planerConfig'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useActionReading } from '@/composables/useActionReading'
import { useActionTaskList, useTaskTarget } from '@/composables/useActionTaskList'
import { useActionWorkgroups, type ActionWorkgroup } from '@/composables/useActionWorkgroups'
import { useDemoInbox } from '@/composables/useDemoInbox'
import { useDeviceTilt } from '@/composables/useDeviceTilt'
import type { ActionItem } from '@/lib/actionsData'
import { assignTasksToWorkgroups } from '@/lib/actionTasks'
import { formatFileSize } from '@/lib/format'

const props = withDefaults(defineProps<{
  actionTitle: string
  actionCard?: ActionItem
  /** Karten-Editor ist offen, die Karte hier ruht solange */
  isEditingCard?: boolean
  live?: boolean
  attachments?: PlanerAttachment[]
  acceptedAttachments?: string
  maxAttachmentBytes?: number
  isUploadingAttachment?: boolean
  canManagePeople?: boolean
  /** Wer beitreten möchte */
  joinRequests?: PersonOption[]
  isAnsweringRequest?: boolean
  /** Legt den AK im Backend an und liefert seine ID, `null` bei einem Fehler */
  createLiveWorkgroup?: (draft: WorkgroupDraft) => Promise<string | null>
}>(), {
  actionCard: undefined,
  live: false,
  attachments: undefined,
  acceptedAttachments: '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.gif',
  maxAttachmentBytes: 5 * 1024 * 1024,
  isUploadingAttachment: false,
  canManagePeople: true,
  joinRequests: () => [],
  isAnsweringRequest: false,
  createLiveWorkgroup: undefined,
})

const { isReadOnly } = useActionReading()
const isMobile = useMediaQuery('(max-width: 767px)')

// Mobil kippt die Aktionskarte mit dem Handy, solange sie zu sehen ist.
// Nach der Bewegungserlaubnis fragt iOS nur im Karten-Editor, nicht schon beim Öffnen der Aktion.
const cardButtonRef = ref<HTMLElement | null>(null)
const isCardVisible = useElementVisibility(cardButtonRef)
const { tilt: cardTilt } = useDeviceTilt({
  enabled: computed(() => isMobile.value && isCardVisible.value && !props.isEditingCard),
})

const emit = defineEmits<{
  editCard: []
  acceptRequest: [payload: { personId: string, workgroupId: string | null }]
  declineRequest: [personId: string]
  updateWorkgroup: [payload: WorkgroupDraft & { groupId: string }]
  deleteWorkgroup: [groupId: string]
  toggleWorkgroupMember: [payload: { groupId: string, personId: string }]
  removePersonFromWorkgroup: [payload: { groupId: string, personId: string }]
  removePersonFromAction: [personId: string]
  uploadFiles: [files: File[]]
  filesRejected: [files: File[]]
  addLink: [attachment: PlanerAttachment]
  removeAttachment: [attachmentId: string]
}>()

// ---------------------------------------------------------------------------
// AKs mit ihren Personen und Aufgaben
// ---------------------------------------------------------------------------
const {
  workgroups,
  orderedWorkgroups,
  uniqueMemberIds,
  isLastLeadMember,
  togglePersonInWorkgroup,
  removePersonFromWorkgroup,
  removePersonFromAction,
  createWorkgroup,
  updateWorkgroup,
  deleteWorkgroup,
  restoreWorkgroup,
} = useActionWorkgroups()
const { state: taskState } = useActionTaskList()

// „Nicht zugeteilt“ nur anzeigen, wenn tatsächlich Personen darin liegen
const visibleWorkgroups = computed(() =>
  orderedWorkgroups.value.filter(group => group.kind !== 'other' || group.memberIds.length > 0),
)
const customWorkgroups = computed(() => orderedWorkgroups.value.filter(group => group.kind === 'custom'))
const tasksByWorkgroup = computed(() => assignTasksToWorkgroups(taskState.value.items, visibleWorkgroups.value))
const tasksOf = (group: ActionWorkgroup) => tasksByWorkgroup.value.get(group.id) ?? []

/** Zwei möglichst gleich hohe Spalten, von oben nach unten gelesen */
const columns = computed(() => {
  const groups = visibleWorkgroups.value
  const heights = groups.map(group => 1 + tasksOf(group).filter(task => task.status !== 'done').length)
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
  let best = groups.length
  let bestHeight = Number.POSITIVE_INFINITY
  for (let index = 1; index <= groups.length; index++) {
    const height = Math.max(sum(heights.slice(0, index)), sum(heights.slice(index)))
    if (height < bestHeight) {
      best = index
      bestHeight = height
    }
  }
  return [groups.slice(0, best), groups.slice(best)].filter(column => column.length > 0)
})

// Ohne Backend verteilt die Demo ihre Aufgaben selbst auf die AKs.
if (import.meta.dev && !props.live) {
  const demoInbox = useDemoInbox()
  const route = useRoute()
  watch(() => workgroups.value.map(({ id, name, responsibility }) => ({ id, name, responsibility })), (groups) => {
    demoInbox.assignWorkgroups(String(route.params.id ?? ''), groups)
  })
}

const isCreateOpen = ref(false)
const openGroupId = ref<string | null>(null)
const isPickingPeople = ref(false)
/** Bleibt beim Schließen stehen, damit der Drawer nicht leer hinausfährt. */
const shownGroupId = ref<string | null>(null)
const shownGroup = computed(() => workgroups.value.find(group => group.id === shownGroupId.value) ?? null)

function openGroup(groupId: string, pickPeople = false) {
  shownGroupId.value = groupId
  openGroupId.value = groupId
  isPickingPeople.value = pickPeople
}

function closeGroup() {
  openGroupId.value = null
}

// „Team aufstellen“ öffnet die Personenauswahl des ersten AKs, der noch nicht besetzt ist.
useTaskTarget(['team'], () => workgroups.value.length > 0, () => {
  if (!props.canManagePeople) return
  const group = orderedWorkgroups.value.find(entry =>
    entry.kind !== 'other' && entry.memberIds.length < (entry.kind === 'lead' ? 2 : 1))
  if (group) openGroup(group.id, true)
})

async function handleCreate(draft: WorkgroupDraft) {
  const id = props.live
    ? await props.createLiveWorkgroup?.(draft)
    : createWorkgroup(draft.name, draft.icon, draft.responsibility)
  // Als Nächstes braucht der neue AK Personen.
  if (id) openGroup(id, true)
}

function handleUpdate(group: ActionWorkgroup, draft: WorkgroupDraft) {
  if (props.live) emit('updateWorkgroup', { ...draft, groupId: group.id })
  else updateWorkgroup(group.id, draft.name, draft.icon, draft.responsibility)
}

function handleDelete(group: ActionWorkgroup) {
  closeGroup()
  if (props.live) {
    emit('deleteWorkgroup', group.id)
    return
  }
  const snapshot = deleteWorkgroup(group.id)
  if (!snapshot) return
  toast.success(`${snapshot.group.name} gelöscht`, {
    action: { label: 'Rückgängig', onClick: () => restoreWorkgroup(snapshot) },
  })
}

function blockLastLeadRemoval(personId: string, groupId: string): boolean {
  if (!isLastLeadMember(personId, groupId)) return false
  toast.error('Die AK-Leitung braucht mindestens eine Person. Füge zuerst eine weitere Person zur AK-Leitung hinzu.')
  return true
}

function handleTogglePerson(group: ActionWorkgroup, personId: string) {
  if (blockLastLeadRemoval(personId, group.id)) return
  if (props.live) emit('toggleWorkgroupMember', { groupId: group.id, personId })
  else togglePersonInWorkgroup(personId, group.id)
}

/** „Nicht zugeteilt“ ist kein AK: Wer dort entfernt wird, verlässt die Aktion. */
function handleRemovePerson(group: ActionWorkgroup, personId: string) {
  if (blockLastLeadRemoval(personId, group.id)) return
  if (group.kind === 'other') {
    if (props.live) emit('removePersonFromAction', personId)
    else removePersonFromAction(personId)
    if (group.memberIds.length <= 1) closeGroup()
    return
  }
  if (props.live) emit('removePersonFromWorkgroup', { groupId: group.id, personId })
  else removePersonFromWorkgroup(personId, group.id)
}

// ---------------------------------------------------------------------------
// Anhänge (bestehende PlanerAttachments-Komponente)
// ---------------------------------------------------------------------------
const mockAttachments = ref<PlanerAttachment[]>([])

const displayedAttachments = computed<PlanerAttachment[]>(() =>
  props.live ? (props.attachments ?? []) : mockAttachments.value,
)

function handleAddFiles(files: File[]) {
  if (props.live) {
    emit('uploadFiles', files)
    return
  }
  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'file'
    const isPreviewable = ext === 'pdf' || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)
    mockAttachments.value.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      ext,
      sizeLabel: formatFileSize(file.size),
      uploadedBy: 'Du',
      url: isPreviewable ? URL.createObjectURL(file) : undefined,
      isObjectUrl: isPreviewable,
    })
  }
}

function handleFilesRejected(files: File[]) {
  if (props.live) {
    emit('filesRejected', files)
    return
  }
  toast.error(`${files[0]?.name || 'Datei'} ist größer als ${formatFileSize(props.maxAttachmentBytes)}.`)
}

function handleAddLink(attachment: PlanerAttachment) {
  if (props.live) {
    emit('addLink', attachment)
    return
  }
  mockAttachments.value.push(attachment)
}

function handleRemoveAttachment(id: string) {
  if (props.live) {
    emit('removeAttachment', id)
    return
  }
  const target = mockAttachments.value.find(item => item.id === id)
  if (target?.isObjectUrl && target.url) {
    URL.revokeObjectURL(target.url)
  }
  mockAttachments.value = mockAttachments.value.filter(item => item.id !== id)
}
</script>

<template>
  <ScrollArea class="min-h-0 flex-1">
    <div class="flex flex-col gap-6 px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+2rem)] md:px-4 lg:flex-row lg:items-start lg:gap-8 lg:pt-6 lg:pb-10">
      <section class="order-2 flex min-w-0 flex-1 flex-col gap-2 lg:order-none">
        <div v-if="props.joinRequests.length > 0" class="mb-4 flex flex-col gap-2">
          <ActionJoinRequestCard
            v-for="person in props.joinRequests"
            :key="person.id"
            :person="person"
            :workgroups="customWorkgroups"
            :disabled="props.isAnsweringRequest"
            @accept="emit('acceptRequest', { personId: person.id, workgroupId: $event })"
            @decline="emit('declineRequest', person.id)"
          />
        </div>

        <div class="flex min-h-8 items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <h2 class="text-sm font-medium leading-5 text-muted-foreground">
              Leitende &amp; Helfende
            </h2>
            <Badge variant="secondary" size="sm" class="text-muted-foreground tabular-nums">
              {{ uniqueMemberIds.size }}
            </Badge>
          </div>
          <Button v-if="props.canManagePeople" type="button" variant="ghost" size="sm" @click="isCreateOpen = true">
            <Plus class="size-4" />
            AK anlegen
          </Button>
        </div>

        <MobileListWrapper v-if="isMobile">
          <ActionWorkgroupCard
            v-for="group in visibleWorkgroups"
            :key="group.id"
            :group="group"
            :tasks="tasksOf(group)"
            variant="mobile"
            @open="openGroup(group.id)"
          />
        </MobileListWrapper>
        <div v-else class="flex flex-col gap-4 xl:flex-row xl:items-start">
          <div v-for="(column, index) in columns" :key="index" class="flex min-w-0 flex-1 flex-col gap-4">
            <ActionWorkgroupCard
              v-for="group in column"
              :key="group.id"
              :group="group"
              :tasks="tasksOf(group)"
              variant="desktop"
              @open="openGroup(group.id)"
            />
          </div>
        </div>
      </section>

      <!-- Bis zum Desktop stehen Karte, AKs und Anhänge untereinander, danach liegen Karte und Anhänge rechts. -->
      <aside class="contents lg:sticky lg:top-6 lg:flex lg:w-[344px] lg:shrink-0 lg:flex-col lg:gap-8">
        <!-- Klick öffnet die Kartengestaltung -->
        <component
          :is="isReadOnly ? 'div' : 'button'"
          v-if="props.actionCard"
          ref="cardButtonRef"
          :type="isReadOnly ? undefined : 'button'"
          :aria-label="isReadOnly ? undefined : 'Aktionskarte gestalten'"
          :class="[!isReadOnly && 'cursor-pointer', 'order-1 block w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:max-lg:max-w-[360px] lg:order-none']"
          @click="isReadOnly ? undefined : emit('editCard')"
        >
          <ActionCard
            :action="props.actionCard"
            :stickers="props.actionCard.stickers"
            :interactive="false"
            :disable-transition="true"
            :device-tilt="cardTilt"
            :soft-shadow="isMobile"
            class="aspect-[1.68/1]"
          />
        </component>

        <div v-if="!isReadOnly" class="order-3 lg:order-none">
          <PlanerAttachments
            :attachments="displayedAttachments"
            :accepted-files="props.acceptedAttachments"
            :max-file-size-bytes="props.maxAttachmentBytes"
            :show-link-action="true"
            :is-uploading="props.isUploadingAttachment"
            @add-files="handleAddFiles"
            @files-rejected="handleFilesRejected"
            @add-link="handleAddLink"
            @remove="handleRemoveAttachment"
          />
        </div>
      </aside>
    </div>

    <ActionWorkgroupModal v-model:open="isCreateOpen" @create="handleCreate" />
    <ActionWorkgroupDrawer
      v-if="shownGroup"
      v-model:picking-people="isPickingPeople"
      :open="openGroupId === shownGroup.id"
      :group="shownGroup"
      :tasks="tasksOf(shownGroup)"
      :can-manage-people="props.canManagePeople"
      @update:open="(open) => { if (!open) closeGroup() }"
      @update="handleUpdate(shownGroup, $event)"
      @delete="handleDelete(shownGroup)"
      @toggle-person="handleTogglePerson(shownGroup, $event)"
      @remove-person="handleRemovePerson(shownGroup, $event)"
    />
  </ScrollArea>
</template>
