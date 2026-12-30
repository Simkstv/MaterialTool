<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { RefreshCw } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { materialApi } from '@/services/materialApi'
import { materialLogApi } from '@/services/materialLogApi'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import { createMaterialHistorySession, emptyMaterialHistory } from '@/lib/materialHistory'
import {
  type MaterialLogContext,
  type MaterialLogEntryRecord,
  createMaterialLogSession,
  emptyMaterialLogState,
  fileToMaterialLogPhotoPayload,
  isMaterialLogRevisionConflict,
  mapComposerTypeToEntryType,
  mapMaterialLogEntry,
  materialLogErrorMessage,
  toTimelineLogEntry,
} from '@/lib/materialLogEntries'
import type { MaterialLogEntry } from './materialConfig'
import MaterialTimelineLog, { type AddLogEntryPayload, type TimelineLogEntry } from './MaterialTimelineLog.vue'

const props = defineProps<{ materialId: number }>()

const emit = defineEmits<{
  'material-status-changed': []
}>()

const { user, fullName, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const state = ref(emptyMaterialLogState())
const historyState = ref(emptyMaterialHistory())
const mutationError = ref('')
const busyEntryIds = ref<Set<string>>(new Set())
const creating = ref(false)
const timelineLogRef = ref<InstanceType<typeof MaterialTimelineLog> | null>(null)

const context = computed<MaterialLogContext | null>(() => {
  const organizationId = activeOrganization.value?.id
  if (
    frontendOnly
    || !user.value.id
    || !organizationId
    || !props.materialId
    || !hasPermission('Material.view')
    || !hasPermission('Material.history')
    || !isModuleEnabled('material')
  ) {
    return null
  }
  return { userId: user.value.id, organizationId, materialId: props.materialId }
})

const contextKey = computed(() => (context.value ? JSON.stringify(context.value) : null))
const isBusy = computed(() => creating.value || busyEntryIds.value.size > 0)
const isLoading = computed(() => state.value.status === 'loading' || historyState.value.status === 'loading')

const session = createMaterialLogSession(
  () => context.value,
  (scope, beforeId, signal) => materialLogApi.getPage(scope.organizationId, scope.materialId, beforeId, signal),
  (next) => { state.value = next },
)

const historySession = createMaterialHistorySession(
  () => context.value,
  (scope, beforeId, signal) => materialApi.getHistory(scope.organizationId, scope.materialId, beforeId, signal),
  (next) => { historyState.value = next },
)

function reloadAll() {
  void session.reload()
  void historySession.reload()
}

const realtimeTarget = computed(() => {
  const ctx = context.value
  if (!ctx || !isValidRealtimeId(ctx.organizationId)) return null
  return { organizationId: ctx.organizationId }
})

useRealtimeEvents({
  target: realtimeTarget,
  onEvent(event) {
    const ctx = context.value
    if (!ctx) return
    const matchesMaterial = !event.entityId || event.entityId === String(ctx.materialId)
    if (event.type === 'material.log.changed' && matchesMaterial) {
      void session.reload()
    }
    else if (event.type === 'material.changed' && matchesMaterial) {
      void historySession.reload()
    }
  },
  onReconnect() {
    if (context.value) reloadAll()
  },
})

const recordById = computed(() => {
  const map = new Map<string, MaterialLogEntryRecord>()
  for (const entry of state.value.entries) {
    map.set(entry.id, entry)
  }
  return map
})

function canEditBody(entry: MaterialLogEntryRecord): boolean {
  const isAuthor = entry.authorUserId !== null && entry.authorUserId === user.value.id
  return isAuthor || hasPermission('Material.edit')
}

function canDeleteEntry(entry: MaterialLogEntryRecord): boolean {
  const isAuthor = entry.authorUserId !== null && entry.authorUserId === user.value.id
  return isAuthor || hasPermission('Material.delete')
}

const timelineEntries = computed<TimelineLogEntry[]>(() =>
  state.value.entries.map(entry => toTimelineLogEntry(entry, {
    canModifyBody: canEditBody(entry) || canDeleteEntry(entry),
  })),
)

const currentUserDisplayName = computed(() => fullName.value.trim())

function setEntryBusy(entryId: string, busy: boolean) {
  const next = new Set(busyEntryIds.value)
  if (busy) next.add(entryId)
  else next.delete(entryId)
  busyEntryIds.value = next
}

async function handleAddEntry(payload: AddLogEntryPayload) {
  const scope = context.value
  const key = session.getContextKey()
  if (!scope || !key || creating.value) {
    if (payload.photoUrl?.startsWith('blob:')) URL.revokeObjectURL(payload.photoUrl)
    return
  }

  mutationError.value = ''
  creating.value = true
  try {
    const photo = payload.photoFile
      ? await fileToMaterialLogPhotoPayload(payload.photoFile)
      : undefined
    const entryType = mapComposerTypeToEntryType(payload.type, payload.title)
    const materialStatus = payload.type === 'damage'
      ? (payload.title === 'Defekt' ? 'Defekt' : 'Beschädigt')
      : undefined
    const raw = await materialLogApi.create(scope.organizationId, scope.materialId, {
      entryType,
      ...(materialStatus ? { materialStatus } : {}),
      body: payload.text,
      isPinned: payload.type === 'damage',
      ...(photo ? { photo } : {}),
    })
    if (!session.isCurrentKey(key)) return
    const created = mapMaterialLogEntry(raw, scope)
    session.upsert(created, key)
    if (entryType === 'issue') emit('material-status-changed')
    toast.success('Logbucheintrag gespeichert.')
  }
  catch (error) {
    if (!session.isCurrentKey(key)) return
    const message = error instanceof Error && !('statusCode' in error) && !('status' in error)
      ? error.message
      : materialLogErrorMessage(error)
    mutationError.value = message
    toast.error(message)
  }
  finally {
    if (payload.photoUrl?.startsWith('blob:')) URL.revokeObjectURL(payload.photoUrl)
    creating.value = false
  }
}

async function handleUpdateNote(payload: { id: string; text: string }) {
  const scope = context.value
  const key = session.getContextKey()
  const target = recordById.value.get(payload.id)
  if (!scope || !key || !target || busyEntryIds.value.has(target.id)) return

  mutationError.value = ''
  setEntryBusy(target.id, true)
  try {
    const raw = await materialLogApi.update(
      scope.organizationId,
      scope.materialId,
      target.id,
      target.revision,
      { body: payload.text },
    )
    if (!session.isCurrentKey(key)) return
    const updated = mapMaterialLogEntry(raw, scope)
    session.upsert(updated, key)
    if (target.entryType === 'issue' || updated.entryType === 'issue') {
      emit('material-status-changed')
    }
    toast.success('Logbucheintrag aktualisiert.')
  }
  catch (error) {
    if (!session.isCurrentKey(key)) return
    const message = materialLogErrorMessage(error)
    mutationError.value = message
    toast.error(message)
    if (isMaterialLogRevisionConflict(error)) {
      await session.reload()
    }
  }
  finally {
    setEntryBusy(target.id, false)
  }
}

async function handleDeleteNote(entryId: string) {
  const scope = context.value
  const key = session.getContextKey()
  const target = recordById.value.get(entryId)
  if (!scope || !key || !target || busyEntryIds.value.has(target.id)) return

  mutationError.value = ''
  setEntryBusy(target.id, true)
  try {
    await materialLogApi.remove(scope.organizationId, scope.materialId, target.id, target.revision)
    if (!session.isCurrentKey(key)) return
    session.remove(target.id, key)
    if (target.entryType === 'issue' && !target.isResolved) {
      emit('material-status-changed')
    }
    toast.success('Logbucheintrag gelöscht.')
  }
  catch (error) {
    if (!session.isCurrentKey(key)) return
    const message = materialLogErrorMessage(error)
    mutationError.value = message
    toast.error(message)
    if (isMaterialLogRevisionConflict(error)) {
      await session.reload()
    }
  }
  finally {
    setEntryBusy(target.id, false)
  }
}

async function handleTogglePin(entry: MaterialLogEntry) {
  const scope = context.value
  const key = session.getContextKey()
  const target = recordById.value.get(entry.id)
  if (!scope || !key || !target || busyEntryIds.value.has(target.id)) return

  const nextPinned = !target.isPinned
  mutationError.value = ''
  setEntryBusy(target.id, true)
  try {
    const raw = await materialLogApi.updateFlags(
      scope.organizationId,
      scope.materialId,
      target.id,
      target.revision,
      { isPinned: nextPinned },
    )
    if (!session.isCurrentKey(key)) return
    const updated = mapMaterialLogEntry(raw, scope)
    session.upsert(updated, key)
    toast.success(updated.isPinned ? 'Hinweis angeheftet.' : 'Hinweis gelöst.')
  }
  catch (error) {
    if (!session.isCurrentKey(key)) return
    const message = materialLogErrorMessage(error)
    mutationError.value = message
    toast.error(message)
    if (isMaterialLogRevisionConflict(error)) {
      await session.reload()
    }
  }
  finally {
    setEntryBusy(target.id, false)
  }
}

async function handleResolveEntry(entry: MaterialLogEntry) {
  const scope = context.value
  const key = session.getContextKey()
  const target = recordById.value.get(entry.id)
  if (!scope || !key || !target || target.isResolved || busyEntryIds.value.has(target.id)) return

  mutationError.value = ''
  setEntryBusy(target.id, true)
  try {
    const raw = await materialLogApi.updateFlags(
      scope.organizationId,
      scope.materialId,
      target.id,
      target.revision,
      { isResolved: true, isPinned: false },
    )
    if (!session.isCurrentKey(key)) return
    const updated = mapMaterialLogEntry(raw, scope)
    session.upsert(updated, key)
    if (target.entryType === 'issue') {
      emit('material-status-changed')
    }
    toast.success('Eintrag als erledigt markiert.')
  }
  catch (error) {
    if (!session.isCurrentKey(key)) return
    const message = materialLogErrorMessage(error)
    mutationError.value = message
    toast.error(message)
    if (isMaterialLogRevisionConflict(error)) {
      await session.reload()
    }
  }
  finally {
    setEntryBusy(target.id, false)
  }
}

function handleReload() {
  mutationError.value = ''
  reloadAll()
}

function handleLoadOlder() {
  if (state.value.nextBeforeId) void session.loadOlder()
  if (historyState.value.nextBeforeId) void historySession.loadOlder()
}

let mounted = false
watch(contextKey, () => {
  session.invalidate()
  historySession.invalidate()
  mutationError.value = ''
  busyEntryIds.value = new Set()
  creating.value = false
  timelineLogRef.value?.resetState()
  if (mounted && context.value) reloadAll()
}, { flush: 'sync' })

onMounted(() => {
  mounted = true
  if (context.value) reloadAll()
})

onScopeDispose(() => {
  mounted = false
  session.invalidate()
  historySession.invalidate()
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-if="!context">
      <h3 class="text-sm font-medium leading-5 text-muted-foreground">
        Logbuch
      </h3>
      <p class="text-sm text-muted-foreground">
        Du hast keine Berechtigung für das Materiallogbuch.
      </p>
    </template>

    <template v-else>
      <p
        v-if="(state.status === 'idle' || state.status === 'loading') && timelineEntries.length === 0"
        role="status"
        class="text-sm text-muted-foreground"
      >
        Logbucheinträge werden geladen …
      </p>

      <p
        v-if="state.status === 'error'"
        role="alert"
        class="text-sm text-destructive"
      >
        {{ state.error }}
      </p>

      <p
        v-if="mutationError"
        role="alert"
        class="text-sm text-destructive"
      >
        {{ mutationError }}
      </p>

      <MaterialTimelineLog
        v-if="state.status === 'ready' || historyState.status === 'ready' || timelineEntries.length > 0"
        ref="timelineLogRef"
        title="Logbuch"
        :entries="timelineEntries"
        :current-user-name="currentUserDisplayName"
        :show-composer="true"
        :show-filters="true"
        :show-pinned="true"
        composer-placeholder="Notiz nachtragen (z. B. noch leicht feucht) …"
        empty-text="Noch keine Logbucheinträge vorhanden."
        @add-entry="handleAddEntry"
        @update-note="handleUpdateNote"
        @delete-note="handleDeleteNote"
        @toggle-pin="handleTogglePin"
        @resolve-entry="handleResolveEntry"
      >
        <template #actions>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground hover:text-foreground"
            aria-label="Logbuch aktualisieren"
            :disabled="isLoading || isBusy"
            @click="handleReload"
          >
            <RefreshCw
              class="size-3.5"
              :class="isLoading ? 'animate-spin' : undefined"
            />
          </Button>
        </template>
      </MaterialTimelineLog>

      <Button
        v-if="state.nextBeforeId"
        type="button"
        variant="outline"
        size="sm"
        class="self-start"
        :disabled="isLoading || isBusy"
        @click="handleLoadOlder"
      >
        Ältere Einträge laden
      </Button>
    </template>
  </div>
</template>
