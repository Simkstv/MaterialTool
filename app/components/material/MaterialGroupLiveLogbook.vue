<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { Info } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { materialGroupApi } from '@/services/materialGroupApi'
import { materialGroupLogApi } from '@/services/materialGroupLogApi'
import { materialLogApi } from '@/services/materialLogApi'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import {
  createMaterialGroupHistorySession,
  emptyMaterialGroupHistory,
  toGroupLockTimelineEntries,
} from '@/lib/materialGroupHistory'
import { fileToMaterialLogPhotoPayload } from '@/lib/materialLogEntries'
import {
  type MaterialGroupLogContext,
  type MaterialGroupLogEntryRecord,
  createMaterialGroupLogSession,
  emptyMaterialGroupLogState,
  isMaterialLogRevisionConflict,
  mapComposerTypeToEntryType,
  materialLogErrorMessage,
  toGroupTimelineEntry,
} from '@/lib/materialGroupLogEntries'
import { isEntryPinned, type MaterialLogEntry } from './materialConfig'
import MaterialTimelineLog, { type AddLogEntryPayload, type TimelineLogEntry } from './MaterialTimelineLog.vue'

const props = withDefaults(defineProps<{
  groupId: number
  refreshKey?: number
  logsRefreshKey?: number
  historyRefreshKey?: number
  showPinned?: boolean
  clickableSources?: boolean
}>(), {
  refreshKey: 0,
  logsRefreshKey: 0,
  historyRefreshKey: 0,
  showPinned: true,
  clickableSources: false,
})

const emit = defineEmits<{
  'update:pinned': [entries: MaterialLogEntry[]]
  'source-click': [materialId: number]
  'material-status-changed': []
}>()

const { user, fullName, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const state = ref(emptyMaterialGroupLogState())
const historyState = ref(emptyMaterialGroupHistory())
const mutationError = ref('')
const creating = ref(false)
const busyIds = ref<Set<string>>(new Set())
const timelineLogRef = ref<InstanceType<typeof MaterialTimelineLog> | null>(null)

const context = computed<MaterialGroupLogContext | null>(() => {
  const organizationId = activeOrganization.value?.id
  if (
    frontendOnly
    || !user.value.id
    || !organizationId
    || !props.groupId
    || !hasPermission('Material.view')
    || !hasPermission('Material.history')
    || !isModuleEnabled('materialGroups')
  ) {
    return null
  }
  return { userId: user.value.id, organizationId, groupId: props.groupId }
})

const contextKey = computed(() => (context.value ? JSON.stringify(context.value) : null))
const isBusy = computed(() => creating.value || busyIds.value.size > 0)
const isLoading = computed(() => state.value.status === 'loading' || historyState.value.status === 'loading')

const session = createMaterialGroupLogSession(
  () => context.value,
  (scope, signal) => materialGroupLogApi.getFeed(scope.organizationId, scope.groupId, signal),
  (next) => { state.value = next },
)

const historySession = createMaterialGroupHistorySession(
  () => context.value,
  (scope, beforeId, signal) => materialGroupApi.getHistory(scope.organizationId, scope.groupId, beforeId, signal),
  (next) => { historyState.value = next },
)

function reloadAll(options?: { silent?: boolean }) {
  void session.reload(options)
  void historySession.reload(options)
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
    const matchesGroup = !event.entityId || event.entityId === String(ctx.groupId)
    if (
      (event.type === 'material.group.log.changed' && matchesGroup)
      || event.type === 'material.log.changed'
    ) {
      void session.reload({ silent: true })
    }
    else if ((event.type === 'material.group.changed' && matchesGroup) || event.type === 'material.changed') {
      void historySession.reload({ silent: true })
    }
  },
  onReconnect() {
    if (context.value) reloadAll({ silent: true })
  },
})

const recordByTimelineId = computed(() => {
  const map = new Map<string, MaterialGroupLogEntryRecord>()
  for (const entry of state.value.entries) {
    map.set(entry.timelineId, entry)
  }
  return map
})

const timelineEntries = computed<TimelineLogEntry[]>(() => {
  const manual = state.value.entries.map(toGroupTimelineEntry)
  const lockEvents = toGroupLockTimelineEntries(historyState.value.entries)
  return [...manual, ...lockEvents]
})

const pinnedEntries = computed<MaterialLogEntry[]>(() =>
  timelineEntries.value.filter(entry => !entry.isAudit && isEntryPinned(entry)),
)

watch(pinnedEntries, (next) => {
  emit('update:pinned', next)
}, { immediate: true })

function handleSourceClick(entry: MaterialLogEntry) {
  const record = recordByTimelineId.value.get(entry.id)
  if (record?.sourceType === 'material' && record.materialId != null) {
    emit('source-click', record.materialId)
  }
}

const currentUserDisplayName = computed(() => fullName.value.trim())

function setBusy(timelineId: string, busy: boolean) {
  const next = new Set(busyIds.value)
  if (busy) next.add(timelineId)
  else next.delete(timelineId)
  busyIds.value = next
}

async function handleMutationError(error: unknown, fallback: string) {
  const message = error instanceof Error && !('statusCode' in error) && !('status' in error)
    ? error.message
    : materialLogErrorMessage(error, fallback)
  mutationError.value = message
  toast.error(message)
  if (isMaterialLogRevisionConflict(error)) {
    await session.reload({ silent: true })
  }
}

async function handleAddEntry(payload: AddLogEntryPayload) {
  const scope = context.value
  if (!scope || creating.value) {
    if (payload.photoUrl?.startsWith('blob:')) URL.revokeObjectURL(payload.photoUrl)
    return
  }
  mutationError.value = ''
  creating.value = true
  try {
    const photo = payload.photoFile
      ? await fileToMaterialLogPhotoPayload(payload.photoFile)
      : undefined
    await materialGroupLogApi.create(scope.organizationId, scope.groupId, {
      entryType: mapComposerTypeToEntryType(payload.type, payload.title),
      body: payload.text.trim(),
      isPinned: payload.type === 'damage',
      ...(photo ? { photo } : {}),
    })
    toast.success('Gruppen-Logbucheintrag gespeichert.')
    await session.reload({ silent: true })
  } catch (error) {
    await handleMutationError(error, 'Der Gruppen-Logbucheintrag konnte nicht gespeichert werden.')
  } finally {
    if (payload.photoUrl?.startsWith('blob:')) URL.revokeObjectURL(payload.photoUrl)
    creating.value = false
  }
}

async function handleUpdateNote(payload: { id: string; text: string }) {
  const scope = context.value
  const record = recordByTimelineId.value.get(payload.id)
  if (!scope || !record || record.sourceType !== 'group' || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    await materialGroupLogApi.update(scope.organizationId, scope.groupId, record.id, record.revision, {
      body: payload.text.trim(),
    })
    toast.success('Eintrag aktualisiert.')
    await session.reload({ silent: true })
  } catch (error) {
    await handleMutationError(error, 'Der Eintrag konnte nicht aktualisiert werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

async function handleDeleteNote(entryId: string) {
  const scope = context.value
  const record = recordByTimelineId.value.get(entryId)
  if (!scope || !record || record.sourceType !== 'group' || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    await materialGroupLogApi.remove(scope.organizationId, scope.groupId, record.id, record.revision)
    toast.success('Eintrag gelöscht.')
    await session.reload({ silent: true })
  } catch (error) {
    await handleMutationError(error, 'Der Eintrag konnte nicht gelöscht werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

// Resolving or pinning a material entry from inside a group updates the real
// material_log_entries row so it immediately reflects on the single material too.
async function handleTogglePin(entry: MaterialLogEntry) {
  const scope = context.value
  const record = recordByTimelineId.value.get(entry.id)
  if (!scope || !record || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    const flags = { isPinned: !record.isPinned }
    if (record.sourceType === 'material' && record.materialId != null) {
      await materialLogApi.updateFlags(scope.organizationId, record.materialId, record.id, record.revision, flags)
    } else {
      await materialGroupLogApi.updateFlags(scope.organizationId, scope.groupId, record.id, record.revision, flags)
    }
    await session.reload({ silent: true })
  } catch (error) {
    await handleMutationError(error, 'Die Markierung konnte nicht gespeichert werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

async function handleResolveEntry(entry: MaterialLogEntry) {
  const scope = context.value
  const record = recordByTimelineId.value.get(entry.id)
  if (!scope || !record || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    const flags = { isResolved: true, isPinned: false }
    if (record.sourceType === 'material' && record.materialId != null) {
      await materialLogApi.updateFlags(scope.organizationId, record.materialId, record.id, record.revision, flags)
      if (record.entryType === 'issue') emit('material-status-changed')
      toast.success(`Problem bei „${record.materialName ?? 'Material'}“ als behoben markiert.`)
    } else {
      await materialGroupLogApi.updateFlags(scope.organizationId, scope.groupId, record.id, record.revision, flags)
      toast.success('Eintrag als erledigt markiert.')
    }
    await session.reload({ silent: true })
  } catch (error) {
    await handleMutationError(error, 'Der Eintrag konnte nicht als erledigt markiert werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

let mounted = false
watch(contextKey, () => {
  mutationError.value = ''
  busyIds.value = new Set()
  creating.value = false
  timelineLogRef.value?.resetState()
  session.invalidate()
  historySession.invalidate()
  if (mounted && context.value) reloadAll()
}, { flush: 'sync' })
watch(() => props.refreshKey, (next, prev) => {
  if (mounted && context.value && next !== prev) reloadAll({ silent: true })
})
watch(() => props.logsRefreshKey, (next, prev) => {
  if (mounted && context.value && next !== prev) void session.reload({ silent: true })
})
watch(() => props.historyRefreshKey, (next, prev) => {
  if (mounted && context.value && next !== prev) void historySession.reload({ silent: true })
})
onMounted(() => { mounted = true; if (context.value) reloadAll() })
onScopeDispose(() => {
  mounted = false
  session.invalidate()
  historySession.invalidate()
})

defineExpose({
  togglePin: handleTogglePin,
  resolveEntry: handleResolveEntry,
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-if="!context">
      <div class="flex items-center gap-1.5">
        <h3 class="text-sm font-medium leading-5 text-muted-foreground">Logbuch</h3>
        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              class="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Hinweis zum Logbuch"
            >
              <Info class="size-3.5" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" class="max-w-xs">
            Eigene Gruppennotizen bleiben nur in der Gruppe. Einträge von enthaltenen Einzelmaterialien erscheinen hier live – werden Probleme dort als behoben markiert, wird das auch beim Einzelmaterial übernommen.
          </TooltipContent>
        </Tooltip>
      </div>
      <p class="text-sm text-muted-foreground">
        Du hast keine Berechtigung für das Gruppenlogbuch.
      </p>
    </template>

    <template v-else>
      <div
        v-if="(state.status === 'idle' || state.status === 'loading') && timelineEntries.length === 0"
        role="status"
        aria-busy="true"
        aria-label="Logbucheinträge werden geladen"
        class="flex flex-col gap-3"
      >
        <span class="sr-only">Logbucheinträge werden geladen …</span>
        <div class="flex items-center gap-1.5">
          <h3 class="text-sm font-medium leading-5 text-muted-foreground">Logbuch</h3>
        </div>
        <Skeleton class="h-10 w-full rounded-md" />
        <Skeleton class="h-14 w-full rounded-lg" />
        <Skeleton class="h-14 w-full rounded-lg" />
      </div>
      <p v-if="state.status === 'error'" role="alert" class="text-sm text-destructive">
        {{ state.error }}
      </p>
      <p v-if="mutationError" role="alert" class="text-sm text-destructive">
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
        :show-pinned="showPinned"
        :clickable-sources="clickableSources"
        composer-placeholder="Gruppennotiz schreiben …"
        empty-text="Noch keine Logbucheinträge in dieser Gruppe."
        @add-entry="handleAddEntry"
        @update-note="handleUpdateNote"
        @delete-note="handleDeleteNote"
        @toggle-pin="handleTogglePin"
        @resolve-entry="handleResolveEntry"
        @source-click="handleSourceClick"
      >
        <template #title-after>
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Hinweis zum Logbuch"
              >
                <Info class="size-3.5" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" class="max-w-xs">
              Eigene Gruppennotizen bleiben nur in der Gruppe. Einträge von enthaltenen Einzelmaterialien erscheinen hier live – werden Probleme dort als behoben markiert, wird das auch beim Einzelmaterial übernommen.
            </TooltipContent>
          </Tooltip>
        </template>
      </MaterialTimelineLog>

      <Button
        v-if="historyState.nextBeforeId"
        type="button"
        variant="outline"
        size="sm"
        class="self-start"
        :disabled="isLoading || isBusy"
        @click="historySession.loadOlder"
      >
        Ältere Sperr-Einträge laden
      </Button>
    </template>
  </div>
</template>
